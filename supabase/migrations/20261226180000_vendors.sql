-- Only approved vendors (and admins) can sell. Each approved vendor shows on the Meet our vendors page.
-- Safe to run more than once. Live listings stay live.
create table if not exists public.vendors (
  user_id uuid primary key references public.profiles on delete cascade,
  shop_name text not null check (char_length(shop_name) between 2 and 40),
  photo_path text,
  status text not null default 'applied' check (status in ('applied','approved','declined','paused')),
  created_at timestamptz not null default now(),
  approved_at timestamptz
);
create unique index if not exists one_shop_name on public.vendors (lower(shop_name)) where status in ('approved','paused');
alter table public.vendors enable row level security;
revoke all on public.vendors from anon, authenticated;
grant select on public.vendors to anon, authenticated;  -- changes go through the functions below
grant select, insert, update, delete on public.vendors to service_role;
drop policy if exists "see approved vendors" on public.vendors;
create policy "see approved vendors" on public.vendors for select using (status = 'approved');
drop policy if exists "see own or as admin" on public.vendors;
create policy "see own or as admin" on public.vendors for select to authenticated using (user_id = (select auth.uid()) or (select public.is_admin()));

create or replace function public.can_sell() returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin() or exists (select 1 from public.vendors v where v.user_id = auth.uid() and v.status = 'approved') $$;
revoke execute on function public.can_sell() from public, anon;
grant execute on function public.can_sell() to authenticated, service_role;

-- What the public sees: the shop name for an approved vendor, otherwise a first name and last initial.
create or replace function public.public_name(who uuid) returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select v.shop_name from public.vendors v where v.user_id = who and v.status = 'approved'),
    (select upper(left(btrim(i.first_name), 1)) || substr(btrim(i.first_name), 2) || ' ' || upper(left(btrim(i.last_name), 1)) || '.' from public.seller_info i where i.user_id = who), 'New member') $$;
revoke execute on function public.public_name(uuid) from public, anon, authenticated;

create or replace function public.show_seller() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles p set location = new.state,
    display_name = case when exists (select 1 from public.staff s where s.user_id = new.user_id and s.admin) then p.display_name else public.public_name(new.user_id) end
  where p.id = new.user_id;
  return new;
end $$;

create or replace function public.guard_seller() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user not in ('anon','authenticated') then return new; end if;
  if tg_op = 'INSERT' then
    if not public.can_sell() then raise exception 'Only approved vendors can list items'; end if;
  elsif new.status = 'pending' and old.status <> 'pending' then
    if not public.can_sell() then raise exception 'Only approved vendors can list items'; end if;
    if not exists (select 1 from public.seller_info s where s.user_id = new.seller_id) then
      raise exception 'Add your name and phone number before you send a listing for review'; end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_seller on public.listings;
create trigger guard_seller before insert or update on public.listings for each row execute function public.guard_seller();

-- Apply to be a vendor, or change a shop. Admins can change anyone's. A null photo keeps the one that is there.
create or replace function public.save_vendor(who uuid, shop text, about text, photo text default null) returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); boss boolean := public.is_admin(); v public.vendors; applied boolean := false;
begin
  if me is null or (who is distinct from me and not boss) then raise exception 'You can only change your own shop'; end if;
  shop := btrim(regexp_replace(coalesce(shop, ''), '\s+', ' ', 'g')); about := btrim(coalesce(about, ''));
  if char_length(shop) not between 2 and 40 then raise exception 'Shop names are 2 to 40 characters'; end if;
  if char_length(about) not between 10 and 500 then raise exception 'Tell people about your shop in 10 to 500 characters'; end if;
  if photo is not null and photo !~ ('^' || me || '/vendor/[0-9a-f-]{36}\.jpg$') then raise exception 'That photo could not be used'; end if;
  if not exists (select 1 from public.seller_info i where i.user_id = who) then raise exception 'Add your name and phone number first'; end if;
  select * into v from public.vendors x where x.user_id = who for update;
  if v.user_id is null then
    if who is distinct from me then raise exception 'That person has not applied'; end if;
    insert into public.vendors (user_id, shop_name, photo_path, status, approved_at)
    values (who, shop, photo, case when boss then 'approved' else 'applied' end, case when boss then now() end);
    applied := not boss;
  else
    if v.status = 'paused' and not boss then raise exception 'Your shop is paused. Write to support@billiardxchange.com'; end if;
    if v.status = 'approved' and not boss and shop <> v.shop_name then raise exception 'Write to support@billiardxchange.com to change your shop name'; end if;
    applied := v.status = 'declined' and not boss;
    update public.vendors x set shop_name = shop, photo_path = coalesce(photo, x.photo_path), status = case when applied then 'applied' else x.status end where x.user_id = who;
  end if;
  update public.profiles p set bio = about,
    display_name = case when exists (select 1 from public.staff s where s.user_id = who and s.admin) then p.display_name else public.public_name(who) end where p.id = who;
  if applied then
    insert into public.outbox (user_id, kind, data) select s.user_id, 'apply', jsonb_build_object('shop', shop, 'about', about) from public.staff s where s.admin
      and (select count(*) from public.outbox o where o.user_id = s.user_id and o.kind = 'apply' and o.created_at > now() - interval '1 day') < 25;
  end if;
exception when unique_violation then raise exception 'Another vendor already uses that shop name';
end $$;

-- Admins approve, decline, or pause a vendor. Pausing takes their listings off the site.
create or replace function public.set_vendor(who uuid, to_status text) returns void language plpgsql security definer set search_path = '' as $$
declare v public.vendors;
begin
  if not public.is_admin() then raise exception 'Only an admin can do that'; end if;
  select * into v from public.vendors x where x.user_id = who for update;
  if v.user_id is null or not ((v.status in ('applied','declined','paused') and to_status = 'approved') or (v.status = 'applied' and to_status = 'declined')
    or (v.status = 'approved' and to_status = 'paused' and who <> auth.uid())) then raise exception 'That change is not possible'; end if;
  update public.vendors x set status = to_status, approved_at = case when to_status = 'approved' then coalesce(x.approved_at, now()) else x.approved_at end where x.user_id = who;
  update public.profiles p set display_name = case when exists (select 1 from public.staff s where s.user_id = who and s.admin) then p.display_name else public.public_name(who) end where p.id = who;
  if to_status = 'paused' then update public.listings l set status = 'removed' where l.seller_id = who and l.status in ('live','pending'); end if;
  if to_status <> 'paused' then insert into public.outbox (user_id, kind, data) values (who, case to_status when 'approved' then 'vendor_yes' else 'vendor_no' end, jsonb_build_object('shop', v.shop_name)); end if;
exception when unique_violation then raise exception 'Another vendor already uses that shop name. Change one of them first';
end $$;
revoke execute on function public.save_vendor(uuid,text,text,text), public.set_vendor(uuid,text) from public, anon;
grant execute on function public.save_vendor(uuid,text,text,text), public.set_vendor(uuid,text) to authenticated;

notify pgrst, 'reload schema';
