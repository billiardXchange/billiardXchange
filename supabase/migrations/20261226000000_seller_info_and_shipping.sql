-- Sellers give their name, phone, city, and state before a listing goes to review.
-- The public sees only a first name, last initial, and state.
-- Sellers also set their own shipping charge for cues, shafts, and cases at any price.
-- Safe to run more than once. Live listings stay live.

create table if not exists public.seller_info (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  first_name text not null check (char_length(btrim(first_name)) between 1 and 30),
  last_name text not null check (char_length(btrim(last_name)) between 1 and 40),
  phone text not null check (phone ~ '^\d{10}$'),
  city text not null check (char_length(btrim(city)) between 2 and 60),
  state text not null check (state = any (string_to_array('Alabama,Alaska,Arizona,Arkansas,California,Colorado,Connecticut,Delaware,District of Columbia,Florida,Georgia,Hawaii,Idaho,Illinois,Indiana,Iowa,Kansas,Kentucky,Louisiana,Maine,Maryland,Massachusetts,Michigan,Minnesota,Mississippi,Missouri,Montana,Nebraska,Nevada,New Hampshire,New Jersey,New Mexico,New York,North Carolina,North Dakota,Ohio,Oklahoma,Oregon,Pennsylvania,Rhode Island,South Carolina,South Dakota,Tennessee,Texas,Utah,Vermont,Virginia,Washington,West Virginia,Wisconsin,Wyoming', ','))),
  is_adult boolean not null check (is_adult),
  updated_at timestamptz not null default now()
);
-- Private: only the person and an admin can read it. Other reviewers cannot.
alter table public.seller_info enable row level security;
revoke all on public.seller_info from anon, authenticated;
grant select, insert, update on public.seller_info to authenticated;
grant select, insert, update, delete on public.seller_info to service_role;
drop policy if exists "see own info or as admin" on public.seller_info;
create policy "see own info or as admin" on public.seller_info for select to authenticated using (user_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "add own info" on public.seller_info;
create policy "add own info" on public.seller_info for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "change own info" on public.seller_info;
create policy "change own info" on public.seller_info for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Keeps the public name and state in step. Admins keep the public name they chose.
create or replace function public.show_seller() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles p set location = new.state,
    display_name = case when exists (select 1 from public.staff s where s.user_id = new.user_id and s.admin) then p.display_name
      else upper(left(btrim(new.first_name), 1)) || substr(btrim(new.first_name), 2) || ' ' || upper(left(btrim(new.last_name), 1)) || '.' end
  where p.id = new.user_id;
  return new;
end $$;
revoke execute on function public.show_seller() from public, anon, authenticated;
drop trigger if exists show_seller on public.seller_info;
create trigger show_seller after insert or update on public.seller_info for each row execute function public.show_seller();

-- The public name and state come from the seller's details, so nobody can post as someone else.
create or replace function public.guard_profile() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') and (new.display_name, new.location) is distinct from (old.display_name, old.location) and not public.is_admin() then
    raise exception 'Your public name and state come from your seller details'; end if;
  return new;
end $$;
drop trigger if exists guard_profile on public.profiles;
create trigger guard_profile before update on public.profiles for each row execute function public.guard_profile();

create or replace function public.guard_seller() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') and new.status = 'pending' and old.status <> 'pending'
    and not exists (select 1 from public.seller_info s where s.user_id = new.seller_id) then
    raise exception 'Add your name and phone number before you send a listing for review'; end if;
  return new;
end $$;
drop trigger if exists guard_seller on public.listings;
create trigger guard_seller before update on public.listings for each row execute function public.guard_seller();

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
  elsif l.delivery <> 'pickup' then
    -- cues, shafts, and cases are too big for the flat rate at any price
    if (l.price_cents >= 20000 or l.category in ('Cues','Shafts','Cases')) and l.ship_cents is null and l.ship_set_cents is null then out := out || 'shipping charge'::text; end if;
    if l.price_cents >= 20000 and not l.will_insure then out := out || 'insurance'::text; end if;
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
    if l.category = 'Cues' and coalesce(d->>'kind','') not in ('Production','Custom') then out := out || 'production or custom'::text; end if;
    -- 4 means 4 or more: four get the full questions, and the rest are described together
    if shafts = 4 then
      if coalesce(d->>'nt','') !~ '^([4-9]|1\d|20)$' then out := out || 'total number of shafts'::text;
      elsif d->>'nt' <> '4' then
        if coalesce(trim(d->>'xs.d'),'') = '' then out := out || 'xs.d'::text; end if;
        if coalesce(d->>'xs.flw','') not in ('Yes','No') then out := out || 'xs.flw'::text;
        elsif d->>'xs.flw' = 'Yes' then
          if coalesce(trim(d->>'xs.flwT'),'') = '' then out := out || 'xs.flwT'::text; end if;
          if not exists (select 1 from public.listing_media m where m.listing_id = l.id and m.kind = 'flaw' and m.slot = 'xs.flw') then out := out || 'flaw photo xs.flw'::text; end if;
        end if;
      end if;
    end if;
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

-- Profiles show a state, not a city
update public.profiles set location = 'Wisconsin' where location ~* ',\s*wi$';

notify pgrst, 'reload schema';
