-- Search cues and shafts by the details sellers have to describe.
-- Safe to run more than once. Adds functions only: no table or listing is changed.

create or replace function public.spec_norm(t text) returns text language sql immutable set search_path = '' as
$$ select ' ' || btrim(regexp_replace(regexp_replace(normalize(lower(coalesce(t, '')), NFD), '[\u0300-\u036f]', '', 'g'), '[^a-z0-9/]+', ' ', 'g')) || ' ' $$;

create or replace function public.spec_num(t text) returns numeric language sql immutable set search_path = '' as
$$ select case when t ~ '^\d{1,6}(\.\d{1,6})?$' then t::numeric end $$;

-- r is [from, to], and either end can be null
create or replace function public.spec_within(x numeric, r jsonb) returns boolean language sql immutable set search_path = '' as
$$ select r is null or (x is not null and x >= coalesce((r->>0)::numeric, x) and x <= coalesce((r->>1)::numeric, x)) $$;

-- w is {"any": [choices], "not": [the listed choices, when "Other" is picked]}
create or replace function public.spec_any(vals text[], w jsonb) returns boolean language sql immutable set search_path = '' as $$
  select w is null or exists (
    select 1 from unnest(vals) x, lateral (select public.spec_norm(x) v) n
    where btrim(v) <> '' and (
      exists (select 1 from jsonb_array_elements_text(w->'any') a where position(public.spec_norm(a) in v) > 0)
      or (w ? 'not' and not exists (select 1 from jsonb_array_elements_text(w->'not') a where position(public.spec_norm(a) in v) > 0)))) $$;

create or replace function public.spec_straight(d jsonb, p text) returns text language sql immutable set search_path = '' as $$
  select case when d->>(p||'str') = 'Yes' then 'Rolls straight' when d->>(p||'str') is distinct from 'No' then ''
    when d->>(p||'jl') = 'Yes' then 'Just joint lift' when d->>(p||'tl') = 'Yes' then 'Just tip lift' else 'More than lift' end $$;

-- total weight, rounded to 0.1 oz so nothing falls between two choices
create or replace function public.spec_band(oz numeric) returns text language sql immutable set search_path = '' as $$
  select case when round(oz, 1) between 17 and 18 then '17-18' when round(oz, 1) between 18.1 and 19 then '18.1-19'
    when round(oz, 1) between 19.1 and 20 then '19.1-20' when round(oz, 1) > 20 then 'Over 20' else '' end $$;

create or replace function public.spec_shaft_band(k text, x numeric) returns text language sql immutable set search_path = '' as $$
  select case when x is null then ''
    when k = 'dia' then case when round(x, 1) < 12 then 'Under 12' when round(x, 1) < 12.5 then '12-12.4' when round(x, 1) < 13 then '12.5-12.9' else '13 and up' end
    when k = 'wt' then case when round(x, 1) < 3.5 then 'Under 3.5' when round(x, 1) < 4 then '3.5-3.9' when round(x, 1) < 4.5 then '4-4.4' else '4.5 and up' end
    when k = 'len' then case when round(x, 1) < 29 then 'Under 29' when round(x, 1) < 29.5 then '29-29.4' when round(x, 1) < 30 then '29.5-29.9' else '30 and up' end end $$;

create or replace function public.cue_fits(maker text, d jsonb, f jsonb) returns boolean language plpgsql immutable set search_path = '' as $$
declare n int := case when d->>'n' ~ '^[0-4]$' then (d->>'n')::int else 1 end; p text;
begin
  if not (public.spec_any(array[maker], f->'maker') and public.spec_any(array[d->>'w1', d->>'w2'], f->'w')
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

-- Runs with the visitor's own access, so it can only return listings they could already see.
create or replace function public.find_cues(f jsonb) returns setof public.listings language sql stable set search_path = '' as
$$ select l.* from public.listings l where l.status = 'live' and l.category in ('Cues', 'Shafts') and public.cue_fits(l.maker, l.details, f) $$;

revoke execute on function public.spec_norm(text), public.spec_num(text), public.spec_band(numeric), public.spec_shaft_band(text, numeric), public.spec_within(numeric, jsonb), public.spec_any(text[], jsonb), public.spec_straight(jsonb, text), public.cue_fits(text, jsonb, jsonb), public.find_cues(jsonb) from public;
grant execute on function public.spec_norm(text), public.spec_num(text), public.spec_band(numeric), public.spec_shaft_band(text, numeric), public.spec_within(numeric, jsonb), public.spec_any(text[], jsonb), public.spec_straight(jsonb, text), public.cue_fits(text, jsonb, jsonb), public.find_cues(jsonb) to anon, authenticated, service_role;
notify pgrst, 'reload schema';
