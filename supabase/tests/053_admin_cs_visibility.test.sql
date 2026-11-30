-- Task 1 regression: admin read-only CS visibility; run BEFORE the fix.
-- Fixtures are transactional; no external customer data is used.
begin;
set local search_path to extensions, public;
select plan(12);

insert into auth.users(id,email,raw_user_meta_data) values
 ('53000000-0000-4000-8000-000000000001','admin-projection@example.invalid','{"locale":"en"}'),
 ('53000000-0000-4000-8000-000000000002','cs-projection@example.invalid','{"locale":"en"}'),
 ('53000000-0000-4000-8000-000000000003','client-projection@example.invalid','{"locale":"en"}');
update profiles set role='admin' where id='53000000-0000-4000-8000-000000000001';
update profiles set role='cs',agent_countries='{VN}' where id='53000000-0000-4000-8000-000000000002';
update profiles set role='customer',country_code='ID' where id='53000000-0000-4000-8000-000000000003';
insert into leads(id,customer_id,country_code,locale,assigned_to) values
 ('53000000-0000-4000-8000-000000000011','53000000-0000-4000-8000-000000000003','VN','en','53000000-0000-4000-8000-000000000002'),
 ('53000000-0000-4000-8000-000000000012','53000000-0000-4000-8000-000000000003','ID','en',null);
insert into quotes(id,quote_no,customer_id,lead_id,created_by) values
 ('53000000-0000-4000-8000-000000000021','CS-ADMIN-READ-VN','53000000-0000-4000-8000-000000000003','53000000-0000-4000-8000-000000000011','53000000-0000-4000-8000-000000000002'),
 ('53000000-0000-4000-8000-000000000022','CS-ADMIN-READ-ID','53000000-0000-4000-8000-000000000003','53000000-0000-4000-8000-000000000012','53000000-0000-4000-8000-000000000003');
insert into quote_items(quote_id,sku_id,qty,unit_price_usd,line_total_usd)
select q.id,'00000000-0000-0000-0000-0000000c0001',1,10,10
from quotes q where q.id in ('53000000-0000-4000-8000-000000000021','53000000-0000-4000-8000-000000000022');
insert into chat_links(id,chatwoot_conversation_id,customer_id,lead_id,country_code,locale) values
 ('53000000-0000-4000-8000-000000000031',53000031,'53000000-0000-4000-8000-000000000003','53000000-0000-4000-8000-000000000011','VN','en'),
 ('53000000-0000-4000-8000-000000000032',53000032,'53000000-0000-4000-8000-000000000003','53000000-0000-4000-8000-000000000012','ID','en');

set local role authenticated;
select set_config('request.jwt.claim.sub','53000000-0000-4000-8000-000000000001',true);
select is((select count(*)::int from leads where id::text like '53000000-%'),2,'admin reads both countries leads');
select is((select count(*)::int from quotes where id::text like '53000000-%'),2,'admin reads both countries quotes');
select is((select count(*)::int from quote_items where quote_id::text like '53000000-%'),2,'admin reads visible quote items');
select is((select count(*)::int from chat_links where id::text like '53000000-%'),2,'admin reads both countries chat links');
reset role;
update profiles set is_active=false where id='53000000-0000-4000-8000-000000000001';
set local role authenticated;
select is((select count(*)::int from leads where id::text like '53000000-%'),0,'disabled admin cannot read leads');
select is((select count(*)::int from quotes where id::text like '53000000-%'),0,'disabled admin cannot read quotes');
select is((select count(*)::int from quote_items where quote_id::text like '53000000-%'),0,'disabled admin cannot read quote items');
select is((select count(*)::int from chat_links where id::text like '53000000-%'),0,'disabled admin cannot read chats');
select set_config('request.jwt.claim.sub','53000000-0000-4000-8000-000000000002',true);
select is_empty($$select id from leads where id='53000000-0000-4000-8000-000000000012'$$,'VN agent cannot read ID lead');
select is_empty($$select id from quotes where id='53000000-0000-4000-8000-000000000022'$$,'VN agent cannot read ID quote');
select is_empty($$select id from quote_items where quote_id='53000000-0000-4000-8000-000000000022'$$,'VN agent cannot read ID quote items');
select is_empty($$select id from chat_links where id='53000000-0000-4000-8000-000000000032'$$,'VN agent cannot read ID chat');
reset role;
select * from finish();
rollback;
