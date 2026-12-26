-- Checks the marketplace rules as real users would hit them. Any failure stops the run.
\set ON_ERROR_STOP on
create function pg_temp.fails(q text, want text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm ilike '%'||want||'%' then raise notice 'ok   blocked: %', want; return; end if;
    raise exception 'expected "%" but got "%"', want, sqlerrm;
  end;
  raise exception 'should have been blocked: %', q;
end $$;
create function pg_temp.eq(name text, got anyelement, want anyelement) returns void language plpgsql as $$
begin if got is distinct from want then raise exception '%: got %, want %', name, got, want; end if; raise notice 'ok   %', name; end $$;

grant execute on function pg_temp.fails(text,text), pg_temp.eq(text,anyelement,anyelement) to public;

\set ana 'aaaaaaaa-0000-0000-0000-000000000001'
\set bo  'bbbbbbbb-0000-0000-0000-000000000002'
\set rev 'cccccccc-0000-0000-0000-000000000003'
insert into auth.users values (:'ana'), (:'bo'), (:'rev'); insert into public.staff values (:'rev');
select pg_temp.eq('profiles made on sign-up', (select count(*) from profiles), 3::bigint);
select pg_temp.eq('fee $600', selling_fee_cents(60000), 6000), pg_temp.eq('fee $2,000', selling_fee_cents(200000), 20000),
       pg_temp.eq('fee $2,001', selling_fee_cents(200100), 20006), pg_temp.eq('fee $5,000', selling_fee_cents(500000), 38000),
       pg_temp.eq('fee $11', selling_fee_cents(1100), 350), pg_temp.eq('fee $35', selling_fee_cents(3500), 350), pg_temp.eq('fee $36', selling_fee_cents(3600), 360);
select pg_temp.eq('ivory caught', mentions_ivory('Ivory ferrule'), true), pg_temp.eq('ivory-colored allowed', mentions_ivory('ivory-colored rings'), false);

-- vendors
set role authenticated; set test.uid = :'ana';
select pg_temp.fails('insert into listings (category) values (''Chalk'')', 'Only approved vendors'), pg_temp.fails(format('insert into vendors values (%L,''X'')', :'ana'), 'permission denied'),
  pg_temp.fails(format('select set_vendor(%L,''approved'')', :'ana'), 'Only an admin'), pg_temp.fails(format('select save_vendor(%L,''Shop'',''I make cues in my garage'')', :'bo'), 'your own shop'),
  pg_temp.fails(format('select save_vendor(%L,''Shop'',''I make cues in my garage'')', :'ana'), 'name and phone');
reset role; insert into vendors (user_id, shop_name, status) values (:'ana','Ana Cues','approved'), (:'bo','Bo Cues','approved'), (:'rev','Rev Cues','approved');
set role authenticated; set test.uid = :'ana';
insert into listings (category, status, title) values ('Shafts', 'live', 'Spare shaft') returning id as lid \gset
select pg_temp.eq('new listings start as drafts', (select status from listings where id = :lid), 'draft'::listing_status);
select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :lid), 'Not ready for review');
select pg_temp.fails(format('update listings set status=''live'' where id=%s', :lid), 'Sellers cannot');
select pg_temp.fails(format('insert into listings (category, seller_id) values (''Chalk'', %L)', :'bo'), 'row-level security');
select pg_temp.fails(format('insert into staff values (%L)', :'ana'), 'permission denied');
update listings set maker='Test', condition='Good', description=repeat('d',45), flaws='None', price_cents=25000, ship_cents=1500, will_insure=true,
  details='{"n":"1","jp":"No","jm":"Phenolic","pin":"Radial","s0.wt":"4","s0.len":"29","s0.dia":"12.75","s0.tip":"Moori Medium","s0.fer":"Aegis","s0.str":"No","s0.jl":"Yes","s0.scr":"No","s0.dent":"No"}' where id=:lid;
insert into listing_media (listing_id, kind, slot, path) select :lid, 'photo', 'p'||i, :'ana'||'/'||:lid||'/'||i from generate_series(1,4) i;
select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :lid), 'flaw photo s0.str');
insert into listing_media (listing_id, kind, slot, path) values (:lid,'flaw','s0.str',:'ana'||'/'||:lid||'/f');
select pg_temp.fails(format('insert into listing_media (listing_id,kind,slot,path,seconds) values (%s,''roll'',''s0'',%L,31)', :lid, :'ana'||'/'||:lid||'/r'), 'seconds');
insert into listing_media (listing_id, kind, slot, path, seconds) values (:lid,'roll','s0',:'ana'||'/'||:lid||'/r',10);
update listings set details = details || '{"s0.jl":"No"}' where id=:lid;
select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :lid), 's0.tl');
update listings set details = details || '{"s0.jl":"Yes","s0.fer":"Ivory"}' where id=:lid;
select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :lid), 'ivory');
update listings set details = details || '{"s0.fer":"Natural material"}' where id=:lid;
select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :lid), 's0.mat');
update listings set details = details || '{"s0.mat":"Kielwood"}' where id=:lid;
select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :lid), 'Add your name and phone');
select pg_temp.fails('insert into seller_info (first_name,last_name,phone,city,state,is_adult) values (''Ana'',''Diaz'',''555'',''Kenosha'',''Wisconsin'',true)', 'phone');
select pg_temp.fails('insert into seller_info (first_name,last_name,phone,city,state,is_adult) values (''Ana'',''Diaz'',''2625550100'',''Kenosha'',''12 Main St'',true)', 'state');
select pg_temp.fails('insert into seller_info (first_name,last_name,phone,city,state,is_adult) values (''Ana'',''Diaz'',''2625550100'',''Kenosha'',''Wisconsin'',false)', 'is_adult');
select pg_temp.fails(format('insert into seller_info (user_id,first_name,last_name,phone,city,state,is_adult) values (%L,''Ana'',''Diaz'',''2625550100'',''Kenosha'',''Wisconsin'',true)', :'bo'), 'row-level security');
insert into seller_info (first_name,last_name,phone,city,state,is_adult) values ('ana','diaz','2625550100','Kenosha','Wisconsin',true);
select pg_temp.eq('buyers see a shop name and state', (select display_name||'/'||location from profiles where id=:'ana'), 'Ana Cues/Wisconsin');
select pg_temp.fails('update profiles set display_name=''Someone Else'' where id=auth.uid()', 'come from your seller details');
update profiles set bio='Hi' where id=auth.uid();
update listings set status='pending' where id=:lid;
select pg_temp.fails(format('update listings set price_cents=99900 where id=%s', :lid), 'back to draft');
select pg_temp.fails(format('insert into listing_media (listing_id,kind,slot,path) values (%s,''photo'',''p9'',%L)', :lid, :'ana'||'/'||:lid||'/9'), 'row-level security');

set test.uid = :'bo';
select pg_temp.eq('others cannot see pending', (select count(*) from listings), 0::bigint), pg_temp.eq('or its media', (select count(*) from listing_media), 0::bigint);
update listings set status='live' where id=:lid;
select pg_temp.eq('members cannot see private details', (select count(*) from seller_info), 0::bigint);
insert into seller_info (first_name,last_name,phone,city,state,is_adult) values ('Bo','Lee','2625550101','Racine','Wisconsin',true);
set test.uid = :'rev';
select pg_temp.eq('regular reviewers cannot either', (select count(*) from seller_info), 0::bigint);
select pg_temp.eq('a buyer cannot approve', (select status from listings where id=:lid), 'pending'::listing_status);
select pg_temp.fails(format('update listings set status=''fixes'' where id=%s', :lid), 'Tell the seller');
select pg_temp.fails(format('update listings set title=''Changed by staff'' where id=%s', :lid), 'back to draft');
update listings set status='live' where id=:lid;
insert into listings (category) values ('Chalk') returning id as own \gset
select pg_temp.fails(format('update listings set status=''live'' where id=%s', :own), 'Sellers cannot');
set role anon; set test.uid = '';
select pg_temp.eq('visitors see live listings', (select count(*) from listings), 1::bigint), pg_temp.eq('search finds the tip', (select count(*) from listings where search @@ websearch_to_tsquery('english','moori')), 1::bigint);
select pg_temp.fails('insert into listings (category) values (''Chalk'')', 'permission denied');
select pg_temp.fails('select * from seller_info', 'permission denied');
set role authenticated; set test.uid = :'ana';
select pg_temp.fails(format('update listings set status=''sold'' where id=%s', :lid), 'Sellers cannot');
insert into storage.objects (bucket_id,name) values ('listing-media', :'ana'||'/'||:lid||'/r'), ('listing-media', :'ana'||'/'||:lid||'/unused');
select pg_temp.fails(format('insert into storage.objects (bucket_id,name) values (''listing-media'',%L)', :'bo'||'/1/x'), 'row-level security');
delete from storage.objects; update storage.objects set name='swapped';
select pg_temp.eq('files in use cannot be deleted or swapped', (select string_agg(name, ',') from storage.objects), :'ana'||'/'||:lid||'/r');
update listings set status='draft' where id=:lid; update listings set price_cents=19900 where id=:lid;
insert into saves (listing_id) values (:lid);
-- approving your own listing
update listings set status='pending' where id=:lid;
reset role; insert into staff values (:'ana'); set role authenticated;
select pg_temp.fails(format('update listings set status=''live'' where id=%s', :lid), 'Sellers cannot');
select pg_temp.fails('update staff set admin=true', 'permission denied');
reset role; update staff set admin=true where user_id=:'ana'; set role authenticated;
select pg_temp.fails(format('update listings set price_cents=100 where id=%s', :lid), 'back to draft');
update listings set status='live' where id=:lid;
select pg_temp.eq('an admin can approve their own listing', (select status from listings where id=:lid), 'live'::listing_status);
insert into listings (category) values ('Chalk') returning id as mine \gset
select pg_temp.fails(format('update listings set status=''live'' where id=%s', :mine), 'Sellers cannot');
set test.uid = :'bo'; select pg_temp.eq('saves are private', (select count(*) from saves), 0::bigint);
-- chalk and tips have a short form
insert into listings (category, title, maker, condition, price_cents) values ('Chalk', 'Box of chalk', 'Test', 'New', 2000) returning id as chalk \gset
select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :chalk), 'Not ready for review: photos');
insert into listing_media (listing_id, kind, slot, path) values (:chalk,'photo','p0',:'bo'||'/'||:chalk||'/1');
update listings set condition='Good' where id=:chalk; select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :chalk), 'flaws');
update listings set condition='New', delivery='pickup' where id=:chalk; select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :chalk), 'pickup area');
select pg_temp.fails(format('update listings set delivery=''drone'' where id=%s', :chalk), 'check constraint');
update listings set pickup_area='Austin, TX', price_cents=350 where id=:chalk; select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :chalk), 'price');
update listings set price_cents=30000 where id=:chalk; update listings set status='pending' where id=:chalk;
select pg_temp.eq('pickup needs no shipping charge', (select status from listings where id=:chalk), 'pending'::listing_status);
-- cue sellers can skip some questions, but a number that is given must be a number
insert into listings (category, title, maker, condition, price_cents, description, flaws, details) values ('Cues', 'Short form cue', 'Test', 'Good', 15000, repeat('d',45), 'None',
  '{"n":"1","w1":"Ebony","jm":"Phenolic","pin":"Radial","b.str":"Yes","b.scr":"No","b.dent":"No","s0.mat":"Maple","s0.dia":"12.75","s0.tip":"Kamui","s0.str":"Yes","s0.scr":"No","s0.dent":"No","b.wt":"heavy"}') returning id as cue \gset
insert into listing_media (listing_id, kind, slot, path) select :cue, 'photo', 'p'||i, :'bo'||'/'||:cue||'/'||i from generate_series(1,5) i;
select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :cue), 'Not ready for review: shipping charge, production or custom, b.wt');
update listings set details = details - 'b.wt' - 's0.dia' where id=:cue; select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :cue), 's0.dia');
update listings set details = details || '{"s0.dia":"12.75"}' where id=:cue; select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :cue), 'production or custom');
update listings set details = details || '{"kind":"Custom"}' where id=:cue; select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :cue), 'Not ready for review: shipping charge');
update listings set ship_cents=2200 where id=:cue; update listings set status='pending' where id=:cue;
select pg_temp.eq('a cue can skip the optional questions', (select status from listings where id=:cue), 'pending'::listing_status);
select pg_temp.eq('searching copes with skipped answers', (select count(*) >= 0 from find_cues('{}'::jsonb)), true);
-- more than four shafts: the rest are described together, and their flaws need a photo too
update listings set status='draft' where id=:cue;
update listings set details = (select details || '{"n":"4"}' || jsonb_object_agg('s'||i||substr(e.key,3), e.value) from generate_series(1,3) i, jsonb_each(details) e where e.key like 's0.%') where id=:cue;
select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :cue), 'Not ready for review: total number of shafts');
update listings set details = details || '{"nt":"6"}' where id=:cue; select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :cue), 'Not ready for review: xs.d, xs.flw');
update listings set details = details || '{"xs.d":"Two maple","xs.flw":"Yes","xs.flwT":"Small ding"}' where id=:cue; select pg_temp.fails(format('update listings set status=''pending'' where id=%s', :cue), 'Not ready for review: flaw photo xs.flw');
insert into listing_media (listing_id, kind, slot, path) values (:cue,'flaw','xs.flw',:'bo'||'/'||:cue||'/xs'); update listings set status='pending' where id=:cue;
select pg_temp.eq('six shafts can be listed', (select status from listings where id=:cue), 'pending'::listing_status);
-- special fees and shipping: admins only (ana is an admin, bo is not)
select pg_temp.fails(format('select set_deal(%s, 0, 0)', :chalk), 'Only an admin');
update listings set status='draft' where id=:chalk;
select pg_temp.fails(format('update listings set ship_set_cents=0 where id=%s', :chalk), 'Only an admin');
insert into listings (category, ship_set_cents) values ('Chalk', 0) returning id as sneaky \gset
select pg_temp.eq('nor on a new listing', (select ship_set_cents from listings where id=:sneaky), null::integer);
update listings set status='pending' where id=:chalk;
select pg_temp.fails(format('insert into listing_fees (listing_id, fee_cents) values (%s, 0)', :chalk), 'permission denied');
set test.uid = :'ana';
select pg_temp.eq('ana is an admin', is_admin(), true);
select pg_temp.eq('admins can see seller details', (select count(*) from seller_info), 2::bigint);
update profiles set display_name='The Shop' where id=auth.uid(); update seller_info set city='Racine' where user_id=auth.uid();
select pg_temp.eq('admins keep the public name they chose', (select display_name from profiles where id=auth.uid()), 'The Shop');
select pg_temp.fails(format('select set_deal(%s, 30000, null)', :chalk), 'less than the price');
select pg_temp.fails(format('select set_deal(%s, -1, null)', :chalk), 'check constraint');
select set_deal(:chalk, 0, 500);
select pg_temp.eq('an admin sets both', (select fee_cents||'/'||ship_set_cents from listing_fees join listings on id=listing_id where id=:chalk), '0/500');
select pg_temp.eq('without changing the status', (select status from listings where id=:chalk), 'pending'::listing_status);
set test.uid = :'bo';
select pg_temp.eq('the seller sees the fee', (select fee_cents from listing_fees where listing_id=:chalk), 0);
update listings set status='draft' where id=:chalk; update listings set price_cents=200 where id=:chalk; update listings set status='pending' where id=:chalk;
select pg_temp.eq('no fee allows a low price', (select status from listings where id=:chalk), 'pending'::listing_status);
set role anon; set test.uid = '';
select pg_temp.eq('visitors never see fees', (select count(*) from listing_fees), 0::bigint);
select pg_temp.fails(format('select set_deal(%s, 0, 0)', :chalk), 'permission denied');
reset role; set role authenticated; set test.uid = :'ana'; select set_deal(:chalk, null, null);
select pg_temp.eq('blank goes back to normal', (select count(*) from listing_fees), 0::bigint);
-- emails
reset role;
select pg_temp.eq('emails so far go to the right people', (select string_agg(distinct kind, ',' order by kind) from outbox), 'live,review');
update auth.users set email = left(id::text, 1) || '@example.com'; delete from outbox;
set role authenticated; set test.uid = :'bo'; update listings set status='draft' where id=:cue; update listings set status='pending' where id=:cue; update listings set status='draft' where id=:cue; update listings set status='pending' where id=:cue;
select pg_temp.fails('select * from outbox', 'permission denied'), pg_temp.fails('select * from mail_next(5)', 'permission denied'), pg_temp.fails('select mail_done(''[]'')', 'permission denied');
reset role; select pg_temp.eq('each reviewer gets one email, even if it is sent twice', (select string_agg(user_id::text||kind, ',' order by user_id) from outbox), :'ana'||'review,'||:'rev'||'review');
set role authenticated; set test.uid = :'rev'; update listings set status='fixes', reviewer_note='Closer photo' where id=:cue;
reset role; select pg_temp.eq('the seller gets the note', (select user_id::text||(data->>'note') from outbox where kind='fixes'), :'bo'||'Closer photo');
set role service_role;
select pg_temp.eq('the server gets each email with an address', (select string_agg(email||'/'||kind, ',' order by email) from mail_next(10)), 'a@example.com/review,b@example.com/fixes,c@example.com/review');
select pg_temp.eq('and does not get it again right away', (select count(*) from mail_next(10)), 0::bigint);
select mail_done((select jsonb_agg(jsonb_build_object('id', id, 'ok', kind='fixes', 'stop', false, 'problem', 'busy')) from outbox));
select pg_temp.eq('sent ones are done, others wait', (select string_agg(status, ',' order by id) from outbox), 'waiting,waiting,sent');
update outbox set next_try = now(); select pg_temp.eq('waiting ones are tried again', (select count(*) from mail_next(10)), 2::bigint);
update outbox set next_try = now(), created_at = now() - interval '4 days'; select pg_temp.eq('old ones are not sent late', (select count(*) from mail_next(10)), 0::bigint);
reset role; delete from outbox;
\set cy 'dddddddd-0000-0000-0000-000000000004'
insert into auth.users values (:'cy', 'd@example.com'); set role authenticated; set test.uid = :'cy';
insert into seller_info (first_name,last_name,phone,city,state,is_adult) values ('cy','young','2625550103','Racine','Wisconsin',true);
select pg_temp.eq('others are a first name and initial', (select display_name from profiles where id=auth.uid()), 'Cy Y.');
select pg_temp.fails(format('select save_vendor(%L,''Cy Cues'',''I make cues in my garage'',''%s/vendor/x.jpg'')', :'cy', :'ana'), 'photo');
select save_vendor(:'cy', 'bo  cues', 'I make cues in my garage');
select pg_temp.fails('insert into listings (category) values (''Chalk'')', 'Only approved vendors'), pg_temp.fails(format('select set_vendor(%L,''approved'')', :'cy'), 'Only an admin');
set role anon; set test.uid = ''; select pg_temp.eq('applications are private', (select count(*) from vendors where shop_name ilike 'bo  cues' or status<>'approved'), 0::bigint); select pg_temp.fails('select save_vendor(null,''Shop'',''I make cues in my garage'')', 'permission denied');
set role authenticated; set test.uid = :'ana'; select pg_temp.fails(format('select set_vendor(%L,''approved'')', :'cy'), 'already uses that shop name');
select save_vendor(:'cy', 'Cy Cues', 'I make cues in my garage'); select set_vendor(:'cy', 'approved'); select pg_temp.fails(format('select set_vendor(%L,''paused'')', :'ana'), 'not possible');
reset role; select pg_temp.eq('emails go to the admin, then the vendor', (select string_agg(left(user_id::text,1)||kind, ',' order by id) from outbox), 'aapply,dvendor_yes');
set role authenticated; set test.uid = :'cy'; select pg_temp.eq('approval shows the shop name', (select display_name from profiles where id=auth.uid()), 'Cy Cues');
insert into listings (category, title) values ('Chalk', 'Cy chalk') returning id as cyl \gset
select pg_temp.fails(format('select save_vendor(%L,''Predator'',''I make cues in my garage'')', :'cy'), 'change your shop name');
reset role; update listings set status='live' where id=:cyl; set role authenticated; set test.uid = :'ana'; select set_vendor(:'cy', 'paused');
select pg_temp.eq('pausing takes listings down', (select count(*) from listings where id=:cyl and status='live'), 0::bigint);
set test.uid = :'cy'; select pg_temp.fails('insert into listings (category) values (''Chalk'')', 'Only approved vendors'), pg_temp.fails(format('select save_vendor(%L,''Cy Cues'',''I make cues in my garage'')', :'cy'), 'paused');
reset role;
\echo ALL RULES PASS
