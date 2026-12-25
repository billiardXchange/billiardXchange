-- Production and custom cues, exact maker matches, case filters, and listings with more than four shafts.
-- Safe to run more than once.

-- Like spec_any, but the whole value has to match, so Players does not find Energy by Players.
create or replace function public.spec_is(val text, w jsonb) returns boolean language sql immutable set search_path = '' as $$
  select w is null or (btrim(public.spec_norm(val)) <> '' and (
    exists (select 1 from jsonb_array_elements_text(w->'any') a where public.spec_norm(a) = public.spec_norm(val))
    or (w ? 'not' and not exists (select 1 from jsonb_array_elements_text(w->'not') a where public.spec_norm(a) = public.spec_norm(val))))) $$;

create or replace function public.cue_fits(maker text, d jsonb, f jsonb) returns boolean language plpgsql immutable set search_path = '' as $$
declare n int := case when d->>'n' ~ '^[0-4]$' then (d->>'n')::int else 1 end; p text;
begin
  if f ? 'kind' and not coalesce(f->'kind' ? (d->>'kind') and (f->'kind'->(d->>'kind') = 'true'::jsonb or public.spec_is(maker, f->'kind'->(d->>'kind'))), false) then return false; end if;
  if not (public.spec_is(maker, f->'maker') and public.spec_any(array[d->>'w1', d->>'w2'], f->'w')
    and public.spec_any(array[coalesce(nullif(btrim(d->>'ven'), ''), 'None')], f->'ven') and public.spec_any(array[d->>'ht'], f->'ht')
    and public.spec_any(array[case when d->>'ht' = 'Wrap' then d->>'hm' end], f->'wrap') and public.spec_any(array[case when d->>'ht' = 'Wood' then d->>'hm' end], f->'hw')
    and public.spec_any(array[d->>'inl'], f->'inl') and public.spec_any(array[d->>'jm'], f->'jm') and public.spec_any(array[d->>'pin'], f->'pin') and public.spec_any(array[d->>'pm'], f->'pm')
    and public.spec_within(public.spec_num(d->>'b.wt'), f->'b.wt') and public.spec_within(public.spec_num(d->>'b.len'), f->'b.len') and public.spec_any(array[public.spec_straight(d, 'b.')], f->'b.str')) then return false; end if;
  if (f ? 'b.scr' and d->>'b.scr' is distinct from 'No') or (f ? 'b.dent' and d->>'b.dent' is distinct from 'No') then return false; end if;
  if not (f ?| array['tw','s.mat','s.wt','s.len','s.dia','s.tip','s.fer','s.str','s.scr','s.dent']) then return true; end if;
  for i in 0..n-1 loop  -- one shaft has to match every shaft filter
    p := 's' || i || '.';
    if public.spec_any(array[public.spec_band(public.spec_num(d->>'b.wt') + public.spec_num(d->>(p||'wt')))], f->'tw') and public.spec_any(array[public.spec_shaft_band('wt', public.spec_num(d->>(p||'wt')))], f->'s.wt')
      and public.spec_any(array[public.spec_shaft_band('len', public.spec_num(d->>(p||'len')))], f->'s.len') and public.spec_any(array[public.spec_shaft_band('dia', public.spec_num(d->>(p||'dia')))], f->'s.dia')
      and public.spec_any(array[d->>(p||'mat')], f->'s.mat') and public.spec_any(array[d->>(p||'tip')], f->'s.tip') and public.spec_any(array[d->>(p||'fer')], f->'s.fer') and public.spec_any(array[public.spec_straight(d, p)], f->'s.str')
      and not (f ? 's.scr' and d->>(p||'scr') is distinct from 'No') and not (f ? 's.dent' and d->>(p||'dent') is distinct from 'No') then return true; end if;
  end loop;
  return false;
end $$;

create or replace function public.case_fits(maker text, d jsonb, f jsonb) returns boolean language sql immutable set search_path = '' as $$
  select public.spec_is(maker, f->'maker') and public.spec_is(d->>'Holds (butts x shafts)', f->'size') and public.spec_is(d->>'Material', f->'cmat') and public.spec_is(d->>'Case type', f->'ctype') $$;

-- Runs with the visitor's own access, so it can only return listings they could already see.
create or replace function public.find_cues(f jsonb) returns setof public.listings language sql stable set search_path = '' as $$
  select l.* from public.listings l where l.status = 'live' and l.category in ('Cues', 'Shafts', 'Cases')
    and case when l.category = 'Cases' then public.case_fits(l.maker, l.details, f) else public.cue_fits(l.maker, l.details, f) end $$;

revoke execute on function public.spec_is(text, jsonb), public.case_fits(text, jsonb, jsonb) from public;
grant execute on function public.spec_is(text, jsonb), public.case_fits(text, jsonb, jsonb) to anon, authenticated, service_role;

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

-- The two cues listed before this question existed
update public.listings set maker = 'Bob Runde', details = details || '{"kind":"Custom"}' where category = 'Cues' and maker = 'Independent maker' and title ilike '%runde%' and not details ? 'kind';
update public.listings set details = details || '{"kind":"Custom"}' where category = 'Cues' and maker ilike 'hayes%' and not details ? 'kind';

notify pgrst, 'reload schema';
