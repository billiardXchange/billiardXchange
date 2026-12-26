-- Emails about listings. The database writes each one to a list, and the website's server (worker/mail.js) sends them every minute.
-- Safe to run more than once.
create table if not exists public.outbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  kind text not null,
  listing_id bigint references public.listings on delete cascade,
  data jsonb not null default '{}',
  status text not null default 'waiting' check (status in ('waiting','sent','failed')),
  tries integer not null default 0,
  next_try timestamptz not null default now(),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  problem text
);
create index if not exists outbox_waiting on public.outbox (next_try) where status = 'waiting';
create index if not exists outbox_recent on public.outbox (user_id, kind, created_at);
alter table public.outbox enable row level security;  -- no policies: only the server can read it
revoke all on public.outbox from anon, authenticated;
grant select, insert, update, delete on public.outbox to service_role;

create or replace function public.listing_emails() returns trigger language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); info jsonb := jsonb_build_object('title', new.title);
begin
  if new.status = old.status then return new; end if;
  if new.status = 'pending' then
    -- Everyone who can review it, except the seller. Limits stop one person from flooding inboxes.
    insert into public.outbox (user_id, kind, listing_id, data)
    select s.user_id, 'review', new.id, info || jsonb_build_object('category', new.category, 'price_cents', new.price_cents,
      'seller', (select p.display_name from public.profiles p where p.id = new.seller_id))
    from public.staff s where s.user_id <> new.seller_id
      and not exists (select 1 from public.outbox o where o.user_id = s.user_id and o.kind = 'review' and o.listing_id = new.id and o.created_at > now() - interval '1 hour')
      and (select count(*) from public.outbox o where o.user_id = s.user_id and o.kind = 'review' and o.created_at > now() - interval '1 day') < 25;
  elsif me is distinct from new.seller_id and (new.status in ('live','fixes') or (new.status = 'removed' and old.status = 'live')) then
    insert into public.outbox (user_id, kind, listing_id, data)
    values (new.seller_id, new.status::text, new.id, info || case when new.status = 'fixes' then jsonb_build_object('note', new.reviewer_note) else '{}'::jsonb end);
  end if;
  return new;
end $$;
revoke execute on function public.listing_emails() from public, anon, authenticated;
drop trigger if exists listing_emails on public.listings;
create trigger listing_emails after update of status on public.listings for each row execute function public.listing_emails();

-- Hands the server the next emails, and sets when to try again if it never reports back.
create or replace function public.mail_next(how_many integer) returns table (id bigint, email text, kind text, listing_id bigint, data jsonb)
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.outbox o where o.created_at < now() - interval '60 days';
  update public.outbox o set status = 'failed', problem = coalesce(o.problem, 'Too old to send') where o.status = 'waiting' and o.created_at < now() - interval '3 days';
  return query
  with pick as (
    select o.id from public.outbox o where o.status = 'waiting' and o.next_try <= now() order by o.id limit least(how_many, 25) for update skip locked
  ), take as (
    update public.outbox o set tries = o.tries + 1, next_try = now() + make_interval(mins => least(5 * (2 ^ least(o.tries, 6))::integer, 120))
    from pick where o.id = pick.id returning o.id, o.user_id, o.kind, o.listing_id, o.data
  )
  select t.id, u.email::text, t.kind, t.listing_id, t.data from take t join auth.users u on u.id = t.user_id where u.email is not null order by t.id;
end $$;

-- results is [{"id": 1, "ok": true}, {"id": 2, "ok": false, "stop": true, "problem": "..."}]
create or replace function public.mail_done(results jsonb) returns void language sql security definer set search_path = '' as $$
  update public.outbox o set status = case when r.ok then 'sent' when r.stop then 'failed' else 'waiting' end,
    sent_at = case when r.ok then now() end, problem = case when not r.ok then left(r.problem, 300) end
  from jsonb_to_recordset(results) as r(id bigint, ok boolean, stop boolean, problem text) where o.id = r.id;
$$;
revoke execute on function public.mail_next(integer), public.mail_done(jsonb) from public, anon, authenticated;
grant execute on function public.mail_next(integer), public.mail_done(jsonb) to service_role;

notify pgrst, 'reload schema';
