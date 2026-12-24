-- The selling fee is now at least $3.50, and a price must be more than the fee.
-- An admin can also set a special selling fee or shipping charge for one listing.
-- Safe to run more than once. Existing listings stay as they are.
create or replace function public.selling_fee_cents(price_cents integer) returns integer
language sql immutable set search_path = '' as
$$ select case when price_cents > 0 then greatest(350, round(least(price_cents, 200000) * 0.10 + greatest(price_cents - 200000, 0) * 0.06)::integer) else 0 end $$;

-- Special selling fees. Only the seller and our team can see them, and only set_deal() can change them.
create table if not exists public.listing_fees (
  listing_id bigint primary key references public.listings on delete cascade,
  fee_cents integer not null check (fee_cents between 0 and 10000000),
  set_by uuid references auth.users on delete set null,
  set_at timestamptz not null default now()
);
alter table public.listing_fees enable row level security;
revoke all on public.listing_fees from anon, authenticated;
grant select on public.listing_fees to anon, authenticated;
grant select, insert, update, delete on public.listing_fees to service_role;
drop policy if exists "seller and staff see the fee" on public.listing_fees;
create policy "seller and staff see the fee" on public.listing_fees for select using (public.is_staff()
  or exists (select 1 from public.listings l where l.id = listing_id and l.seller_id = (select auth.uid())));

-- A special shipping charge. Blank means the normal rules. Buyers see it, so it sits on the listing.
alter table public.listings add column if not exists ship_set_cents integer check (ship_set_cents between 0 and 100000);
create or replace function public.guard_ship_set() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') then
    if tg_op = 'INSERT' then new.ship_set_cents := null;
    elsif new.ship_set_cents is distinct from old.ship_set_cents then raise exception 'Only an admin can set a special shipping charge'; end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_ship_set on public.listings;
create trigger guard_ship_set before insert or update on public.listings for each row execute function public.guard_ship_set();

create or replace function public.set_deal(listing bigint, fee_cents integer, ship_cents integer) returns void
language plpgsql security definer set search_path = '' as $$
declare price integer;
begin
  if not public.is_admin() then raise exception 'Only an admin can change the fee or shipping'; end if;
  select l.price_cents into price from public.listings l where l.id = listing and l.status <> 'sold' for update;
  if not found then raise exception 'That listing cannot be changed'; end if;
  if set_deal.fee_cents >= price then raise exception 'The fee has to be less than the price'; end if;
  if set_deal.fee_cents is null then delete from public.listing_fees f where f.listing_id = listing;
  else
    insert into public.listing_fees as f (listing_id, fee_cents, set_by) values (listing, set_deal.fee_cents, auth.uid())
    on conflict (listing_id) do update set fee_cents = excluded.fee_cents, set_by = excluded.set_by, set_at = now();
  end if;
  update public.listings l set ship_set_cents = set_deal.ship_cents where l.id = listing;
end $$;
revoke execute on function public.set_deal(bigint, integer, integer) from public, anon;
grant execute on function public.set_deal(bigint, integer, integer) to authenticated;

create or replace function public.listing_problems(l public.listings) returns text[]
language plpgsql stable set search_path = '' as $$
declare
  out text[] := '{}'; d jsonb := l.details; shafts int; i int; piece text; pieces text[] := '{}'; k text; need int;
  has_q boolean := l.category in ('Cues','Shafts'); simple boolean := l.category in ('Chalk','Tips');
  fee integer := coalesce((select f.fee_cents from public.listing_fees f where f.listing_id = l.id), public.selling_fee_cents(l.price_cents));
begin
  if char_length(trim(l.title)) < 8 then out := out || 'title'::text; end if;
  if trim(l.maker) = '' then out := out || 'maker'::text; end if;
  if l.condition is null then out := out || 'condition'::text; end if;
  if not simple and char_length(trim(l.description)) < 40 then out := out || 'description'::text; end if;
  if trim(l.flaws) = '' and not (simple and l.condition = 'New') then out := out || 'flaws'::text; end if;
  if l.price_cents is null or l.price_cents <= fee then out := out || 'price'::text;
  elsif l.seller_pays_escrow then
    if simple or l.delivery = 'pickup' then out := out || 'BX Inspection is not offered for this item'::text; end if;
    if l.price_cents <= fee + 20000 then out := out || 'price does not cover fees'::text; end if;
  elsif l.delivery <> 'pickup' and l.price_cents >= 20000 and ((l.ship_cents is null and l.ship_set_cents is null) or not l.will_insure) then
    out := out || 'shipping charge and insurance'::text;
  end if;
  if l.delivery <> 'ship' and char_length(trim(l.pickup_area)) < 3 then out := out || 'pickup area'::text; end if;
  if public.mentions_ivory(concat_ws(' ', l.title, l.maker, l.description, l.flaws, d::text)) then out := out || 'ivory'::text; end if;

  need := case l.category when 'Cues' then 5 when 'Shafts' then 4 when 'Cases' then 4 when 'Tips' then 1 when 'Chalk' then 1 else 3 end;
  if (select count(*) from public.listing_media m where m.listing_id = l.id and m.kind = 'photo') < need then out := out || 'photos'::text; end if;

  if has_q then
    if l.category = 'Shafts' and coalesce(d->>'jp','') not in ('Yes','No') then out := out || 'joint protectors'::text; end if;
    if coalesce(d->>'n','') !~ '^[0-4]$' or (l.category = 'Shafts' and d->>'n' = '0') then
      return out || 'number of shafts'::text;
    end if;
    shafts := (d->>'n')::int;
    foreach k in array case when l.category = 'Cues' then array['w1','jm','pin'] else array['jm','pin'] end loop
      if coalesce(trim(d->>k),'') = '' then out := out || k; end if;
    end loop;
    if l.category = 'Cues' then pieces := array['b']; end if;
    for i in 0 .. shafts - 1 loop pieces := pieces || ('s' || i); end loop;
    foreach piece in array pieces loop
      foreach k in array case when piece = 'b' then array['wt','len'] else array['wt','len','dia'] end loop
        continue when l.category = 'Cues' and k in ('wt','len') and coalesce(trim(d->>(piece||'.'||k)),'') = '';
        if coalesce(d->>(piece||'.'||k),'') !~ '^\d{1,3}(\.\d+)?$' then out := out || (piece||'.'||k); end if;
      end loop;
      if piece <> 'b' then foreach k in array array['mat','tip','fer'] loop
        continue when l.category = 'Cues' and k = 'fer';
        if coalesce(trim(d->>(piece||'.'||k)),'') = '' then out := out || (piece||'.'||k); end if;
      end loop; end if;
      foreach k in array array['str','scr','dent'] loop
        if coalesce(d->>(piece||'.'||k),'') not in ('Yes','No') then out := out || (piece||'.'||k);
        elsif (k = 'str') = (d->>(piece||'.'||k) = 'No') then  -- a disclosed flaw
          if not exists (select 1 from public.listing_media m where m.listing_id = l.id and m.kind = 'flaw' and m.slot = piece||'.'||k) then
            out := out || ('flaw photo '||piece||'.'||k); end if;
          if k <> 'str' and coalesce(trim(d->>(piece||'.'||k||'T')),'') = '' then out := out || (piece||'.'||k||'T'); end if;
        end if;
      end loop;
      -- if it does not roll straight: just joint lift? For shafts, if not, just tip lift?
      if d->>(piece||'.str') = 'No' then
        if coalesce(d->>(piece||'.jl'),'') not in ('Yes','No') then out := out || (piece||'.jl');
        elsif piece <> 'b' and d->>(piece||'.jl') = 'No' and coalesce(d->>(piece||'.tl'),'') not in ('Yes','No') then out := out || (piece||'.tl');
        end if;
      end if;
    end loop;
  end if;
  if trim(l.flaws) <> '' and l.flaws !~* '^\s*(none|n/a|nothing|no (flaws|issues|damage|repairs|changes))\M'
     and not exists (select 1 from public.listing_media m where m.listing_id = l.id and m.kind = 'flaw' and m.slot = 'other') then
    out := out || 'flaw photo other'::text; end if;
  return out;
end $$;

notify pgrst, 'reload schema';
