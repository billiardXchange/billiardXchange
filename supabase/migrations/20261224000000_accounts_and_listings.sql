-- Accounts, listings, media, and listing review.
-- The rules in README.md are enforced here, so they hold no matter what the website sends.

create type listing_category as enum ('Cues','Shafts','Cases','Tips','Chalk','Gloves','Extensions','Accessories');
create type listing_condition as enum ('New','Mint','Excellent','Good','Player');
create type listing_status as enum ('draft','pending','fixes','live','removed','sold');
create type media_kind as enum ('photo','flaw','video','roll');

-- People ---------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null default 'New member' check (char_length(display_name) between 1 and 40),
  location text check (char_length(location) <= 60),
  bio text check (char_length(bio) <= 500),
  created_at timestamptz not null default now()
);

-- Staff are added by hand in the Supabase dashboard. There is no way to join from the website.
create table public.staff (user_id uuid primary key references auth.users on delete cascade);

create function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.staff where user_id = (select auth.uid())) $$;

-- Every new account gets a neutral profile. Names from Google are not copied, because profiles are public.
create function public.new_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, handle)
  values (new.id, 'player_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  return new;
end $$;
create trigger new_profile after insert on auth.users for each row execute function public.new_profile();

-- Rules ----------------------------------------------------------------
-- 10% of the first $2,000, then 6% of the part above it.
create function public.selling_fee_cents(price_cents integer) returns integer
language sql immutable set search_path = '' as
$$ select round(least(price_cents, 200000) * 0.10 + greatest(price_cents - 200000, 0) * 0.06)::integer $$;

create function public.mentions_ivory(t text) returns boolean
language sql immutable set search_path = '' as $$
  select regexp_replace(coalesce(t, ''),
    '(faux|fake|imitation|synthetic|alternative)\s+ivory|ivory[- ](colou?red|substitute|alternative)', '', 'gi') ~* 'ivory'
$$;

-- Listings -------------------------------------------------------------
create table public.listings (
  id bigint generated always as identity primary key,
  seller_id uuid not null default auth.uid() references public.profiles on delete cascade,
  category listing_category not null,
  condition listing_condition,
  title text not null default '' check (char_length(title) <= 80),
  maker text not null default '' check (char_length(maker) <= 80),
  description text not null default '' check (char_length(description) <= 5000),
  flaws text not null default '' check (char_length(flaws) <= 3000),
  details jsonb not null default '{}' check (jsonb_typeof(details) = 'object' and pg_column_size(details) < 20000),
  price_cents integer check (price_cents between 100 and 10000000),
  ship_cents integer check (ship_cents between 0 and 100000),
  will_insure boolean not null default false,
  seller_pays_escrow boolean not null default false,
  status listing_status not null default 'draft',
  reviewer_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  live_at timestamptz,
  search tsvector generated always as (
    to_tsvector('english'::regconfig, title || ' ' || maker || ' ' || description)
    || jsonb_to_tsvector('english'::regconfig, details, '["string"]')) stored
);
create index on public.listings (status, live_at desc);
create index on public.listings (seller_id);
create index on public.listings using gin (search);

create table public.listing_media (
  id bigint generated always as identity primary key,
  listing_id bigint not null references public.listings on delete cascade,
  kind media_kind not null,
  slot text not null check (slot ~ '^[a-z0-9.]{1,20}$'),  -- which photo, flaw, or piece this shows
  path text not null unique,                             -- file in the listing-media bucket
  seconds numeric check (seconds > 0 and seconds <= 30.5),
  unique (listing_id, kind, slot),
  check ((kind in ('video','roll')) = (seconds is not null))
);

create table public.saves (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  listing_id bigint not null references public.listings on delete cascade,
  primary key (user_id, listing_id)
);
create table public.follows (
  follower_id uuid not null default auth.uid() references public.profiles on delete cascade,
  seller_id uuid not null references public.profiles on delete cascade,
  primary key (follower_id, seller_id), check (follower_id <> seller_id)
);

-- What still stops a listing from going to review. An empty result means it is ready.
create function public.listing_problems(l public.listings) returns text[]
language plpgsql stable set search_path = '' as $$
declare
  out text[] := '{}'; d jsonb := l.details; shafts int; i int; piece text; pieces text[] := '{}'; k text; need int;
  has_q boolean := l.category in ('Cues','Shafts');
begin
  if char_length(trim(l.title)) < 8 then out := out || 'title'::text; end if;
  if trim(l.maker) = '' then out := out || 'maker'::text; end if;
  if l.condition is null then out := out || 'condition'::text; end if;
  if char_length(trim(l.description)) < 40 then out := out || 'description'::text; end if;
  if trim(l.flaws) = '' then out := out || 'flaws'::text; end if;
  if l.price_cents is null then out := out || 'price'::text;
  elsif l.seller_pays_escrow then
    if l.price_cents <= public.selling_fee_cents(l.price_cents) + 20000 then out := out || 'price does not cover fees'::text; end if;
  elsif l.price_cents >= 20000 and (l.ship_cents is null or not l.will_insure) then
    out := out || 'shipping charge and insurance'::text;
  end if;
  if public.mentions_ivory(concat_ws(' ', l.title, l.maker, l.description, l.flaws, d::text)) then out := out || 'ivory'::text; end if;

  need := case l.category when 'Cues' then 5 when 'Shafts' then 4 when 'Cases' then 4 when 'Tips' then 2 when 'Chalk' then 2 else 3 end;
  if (select count(*) from public.listing_media m where m.listing_id = l.id and m.kind = 'photo') < need then out := out || 'photos'::text; end if;

  if has_q then
    if d->>'noiv' is distinct from 'Yes' then out := out || 'ivory statement'::text; end if;
    if coalesce(d->>'jp','') not in ('Yes','No') then out := out || 'joint protectors'::text; end if;
    if coalesce(d->>'n','') !~ '^[0-4]$' or (l.category = 'Shafts' and d->>'n' = '0') then
      return out || 'number of shafts'::text;
    end if;
    shafts := (d->>'n')::int;
    foreach k in array case when l.category = 'Cues' then array['w1','ht','hm','inl','jm','pin','pm'] else array['jm','pin'] end loop
      if coalesce(trim(d->>k),'') = '' then out := out || k; end if;
    end loop;
    if l.category = 'Cues' then pieces := array['b']; end if;
    for i in 0 .. shafts - 1 loop pieces := pieces || ('s' || i); end loop;
    foreach piece in array pieces loop
      foreach k in array case when piece = 'b' then array['wt','len'] else array['wt','len','dia'] end loop
        if coalesce(d->>(piece||'.'||k),'') !~ '^\d{1,3}(\.\d+)?$' then out := out || (piece||'.'||k); end if;
      end loop;
      if piece <> 'b' then foreach k in array array['tip','fer'] loop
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
      if l.price_cents >= 20000 and not exists (select 1 from public.listing_media m where m.listing_id = l.id and m.kind = 'roll' and m.slot = piece) then
        out := out || ('roll video '||piece); end if;
    end loop;
  end if;
  if trim(l.flaws) <> '' and l.flaws !~* '^\s*(none|n/a|nothing|no (flaws|issues|damage|repairs|changes))\M'
     and not exists (select 1 from public.listing_media m where m.listing_id = l.id and m.kind = 'flaw' and m.slot = 'other') then
    out := out || 'flaw photo other'::text; end if;
  return out;
end $$;

-- Who may change what. Content is locked while a listing is in review or live: to edit, the seller moves it back to draft.
create function public.guard_listing() returns trigger
language plpgsql set search_path = '' as $$
declare staff boolean; problems text[]; content_changed boolean;
begin
  if current_user not in ('anon','authenticated') then new.updated_at := now(); return new; end if;  -- server-side code
  if tg_op = 'INSERT' then
    new.status := 'draft'; new.reviewer_note := null; new.live_at := null; new.created_at := now(); new.updated_at := now();
    return new;
  end if;
  staff := public.is_staff() and old.seller_id <> (select auth.uid());  -- nobody reviews their own listing
  content_changed := (to_jsonb(new) - array['status','reviewer_note','updated_at','live_at','search'])
                  is distinct from (to_jsonb(old) - array['status','reviewer_note','updated_at','live_at','search']);
  if (new.id, new.seller_id, new.created_at) is distinct from (old.id, old.seller_id, old.created_at) then raise exception 'These fields cannot change'; end if;
  if content_changed and (staff or old.status not in ('draft','fixes')) then raise exception 'Move the listing back to draft to edit it'; end if;
  new.live_at := old.live_at; new.updated_at := now();
  if not staff then new.reviewer_note := old.reviewer_note; end if;

  if new.status <> old.status then
    if staff then
      if not ((old.status = 'pending' and new.status in ('live','fixes')) or (old.status = 'live' and new.status in ('fixes','removed'))) then
        raise exception 'Reviewers cannot make that change'; end if;
      if new.status = 'fixes' and coalesce(trim(new.reviewer_note),'') = '' then raise exception 'Tell the seller what to fix'; end if;
    elsif not ((old.status in ('draft','fixes') and new.status = 'pending')
            or (old.status in ('pending','live','fixes','removed') and new.status = 'draft')
            or (old.status in ('draft','pending','fixes','live') and new.status = 'removed')) then
      raise exception 'Sellers cannot make that change';
    end if;
    if new.status in ('pending','live') then
      problems := public.listing_problems(new);
      if cardinality(problems) > 0 then raise exception 'Not ready for review: %', array_to_string(problems, ', '); end if;
    end if;
    if new.status = 'live' then new.live_at := now(); new.reviewer_note := null; end if;
  end if;
  return new;
end $$;
create trigger guard_listing before insert or update on public.listings for each row execute function public.guard_listing();

create function public.can_edit_listing(lid bigint) returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.listings where id = lid and seller_id = (select auth.uid()) and status in ('draft','fixes')) $$;

-- Access ---------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.staff enable row level security;
alter table public.listings enable row level security;
alter table public.listing_media enable row level security;
alter table public.saves enable row level security;
alter table public.follows enable row level security;

revoke all on public.profiles, public.staff, public.listings, public.listing_media, public.saves, public.follows from anon, authenticated;
grant select on public.profiles, public.listings, public.listing_media to anon, authenticated;
grant update (handle, display_name, location, bio) on public.profiles to authenticated;
grant insert, update on public.listings to authenticated;
grant insert, delete on public.listing_media to authenticated;
grant select, insert, delete on public.saves, public.follows to authenticated;

-- Spelled out because this project does not grant access to new tables automatically.
grant execute on function public.is_staff(), public.can_edit_listing(bigint), public.selling_fee_cents(integer),
  public.mentions_ivory(text), public.listing_problems(public.listings) to anon, authenticated, service_role;
grant select, insert, update, delete on public.profiles, public.staff, public.listings, public.listing_media, public.saves, public.follows to service_role;

create policy "profiles are public" on public.profiles for select using (true);
create policy "edit own profile" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "see live, own, or as staff" on public.listings for select
  using (status in ('live','sold') or seller_id = (select auth.uid()) or (select public.is_staff()));
create policy "list as yourself" on public.listings for insert to authenticated with check (seller_id = (select auth.uid()));
create policy "sellers and staff update" on public.listings for update to authenticated
  using (seller_id = (select auth.uid()) or (select public.is_staff())) with check (seller_id = (select auth.uid()) or (select public.is_staff()));

create policy "see media of visible listings" on public.listing_media for select
  using (exists (select 1 from public.listings l where l.id = listing_id));
create policy "add media to own draft" on public.listing_media for insert to authenticated
  with check (public.can_edit_listing(listing_id) and path like (select auth.uid())::text || '/' || listing_id || '/%');
create policy "remove media from own draft" on public.listing_media for delete to authenticated using (public.can_edit_listing(listing_id));

create policy "own saves" on public.saves for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own follows" on public.follows for all to authenticated using (follower_id = (select auth.uid())) with check (follower_id = (select auth.uid()));

-- Files ----------------------------------------------------------------
-- Stored as <seller id>/<listing id>/<random name>. Files can never be overwritten, so a photo cannot be swapped after review.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-media', 'listing-media', true, 52428800, array['image/jpeg','image/png','image/webp','video/mp4','video/quicktime','video/webm']);

create policy "upload to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'listing-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "see own files" on storage.objects for select to authenticated
  using (bucket_id = 'listing-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "delete own unused files" on storage.objects for delete to authenticated
  using (bucket_id = 'listing-media' and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.listing_media m where m.path = name));
