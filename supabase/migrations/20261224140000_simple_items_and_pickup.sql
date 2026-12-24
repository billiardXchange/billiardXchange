-- Chalk and tips get a short form, and any listing can offer local pickup.
-- Sellers are no longer asked whether every part is free of ivory. Mentions of ivory are still blocked.
-- Safe to run more than once. Existing listings stay as they are: shipping only.
alter table public.listings add column if not exists delivery text not null default 'ship' check (delivery in ('ship','both','pickup'));
alter table public.listings add column if not exists pickup_area text not null default '' check (char_length(pickup_area) <= 60);

create or replace function public.listing_problems(l public.listings) returns text[]
language plpgsql stable set search_path = '' as $$
declare
  out text[] := '{}'; d jsonb := l.details; shafts int; i int; piece text; pieces text[] := '{}'; k text; need int;
  has_q boolean := l.category in ('Cues','Shafts'); simple boolean := l.category in ('Chalk','Tips');
begin
  if char_length(trim(l.title)) < 8 then out := out || 'title'::text; end if;
  if trim(l.maker) = '' then out := out || 'maker'::text; end if;
  if l.condition is null then out := out || 'condition'::text; end if;
  if not simple and char_length(trim(l.description)) < 40 then out := out || 'description'::text; end if;
  if trim(l.flaws) = '' and not (simple and l.condition = 'New') then out := out || 'flaws'::text; end if;
  if l.price_cents is null then out := out || 'price'::text;
  elsif l.seller_pays_escrow then
    if simple or l.delivery = 'pickup' then out := out || 'escrow is not offered for this item'::text; end if;
    if l.price_cents <= public.selling_fee_cents(l.price_cents) + 20000 then out := out || 'price does not cover fees'::text; end if;
  elsif l.delivery <> 'pickup' and l.price_cents >= 20000 and (l.ship_cents is null or not l.will_insure) then
    out := out || 'shipping charge and insurance'::text;
  end if;
  if l.delivery <> 'ship' and char_length(trim(l.pickup_area)) < 3 then out := out || 'pickup area'::text; end if;
  if public.mentions_ivory(concat_ws(' ', l.title, l.maker, l.description, l.flaws, d::text)) then out := out || 'ivory'::text; end if;

  need := case l.category when 'Cues' then 5 when 'Shafts' then 4 when 'Cases' then 4 when 'Tips' then 1 when 'Chalk' then 1 else 3 end;
  if (select count(*) from public.listing_media m where m.listing_id = l.id and m.kind = 'photo') < need then out := out || 'photos'::text; end if;

  if has_q then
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

notify pgrst, 'reload schema';
