-- Shaft material is now required for every shaft, and an admin can approve their own listings.
-- Safe to run more than once.
alter table public.staff add column if not exists admin boolean not null default false;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.staff where user_id = (select auth.uid()) and admin) $$;
revoke execute on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

create or replace function public.listing_problems(l public.listings) returns text[]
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
      if piece <> 'b' then foreach k in array array['mat','tip','fer'] loop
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

create or replace function public.guard_listing() returns trigger
language plpgsql set search_path = '' as $$
declare staff boolean; problems text[]; content_changed boolean;
begin
  if current_user not in ('anon','authenticated') then new.updated_at := now(); return new; end if;  -- server-side code
  if tg_op = 'INSERT' then
    new.status := 'draft'; new.reviewer_note := null; new.live_at := null; new.created_at := now(); new.updated_at := now();
    return new;
  end if;
  staff := public.is_staff() and old.seller_id <> (select auth.uid());  -- reviewing someone else's listing. Only an admin can approve their own.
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
            or (old.status in ('draft','pending','fixes','live') and new.status = 'removed')
            or (old.status = 'pending' and new.status = 'live' and public.is_admin())) then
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
