-- One person must never see, change or link to another person's data.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@example.test', '{"display_name":"Ada"}'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'b@example.test', '{}');

create function pg_temp.act_as(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', who, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

select is((select display_name from public.profiles where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 'Ada', 'sign-up creates a profile');

-- Ada fills every table
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
insert into public.documents (id, name, category, storage_path, mime_type, size_bytes)
  values ('d0000000-0000-4000-8000-000000000001', 'Receipt', 'receipt', 'aaaaaaaa-0000-4000-8000-000000000001/files/r.pdf', 'application/pdf', 10);
insert into public.purchases (id, product_name, price, currency, purchase_date, receipt_id)
  values ('e0000000-0000-4000-8000-000000000001', 'Jacket', 3300, 'SEK', '2026-12-20', 'd0000000-0000-4000-8000-000000000001');
insert into public.returns (purchase_id) values ('e0000000-0000-4000-8000-000000000001');
insert into public.warranties (purchase_id, product_name, starts_on, expires_on) values ('e0000000-0000-4000-8000-000000000001', 'Jacket', '2026-12-20', '2027-12-19');
insert into public.subscriptions (name, price, currency, next_payment_date) values ('Spotify', 129, 'SEK', '2027-01-20');
insert into public.notification_reads (key) values ('k');
insert into storage.objects (bucket_id, name) values ('vault', 'aaaaaaaa-0000-4000-8000-000000000001/files/r.pdf');
select is((select return_deadline from public.purchases), null, 'a return deadline is never filled in by default');
select throws_ok($$insert into public.purchases (product_name, price, currency, purchase_date, return_deadline) values ('x', 1, 'SEK', '2026-12-20', '2026-12-01')$$, '23514', null, 'a deadline before the purchase is rejected');

-- Ben looks for them
select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000002');
select is_empty('select 1 from public.purchases', 'cannot read purchases');
select is_empty('select 1 from public.documents', 'cannot read documents');
select is_empty('select 1 from public.returns', 'cannot read returns');
select is_empty('select 1 from public.warranties', 'cannot read warranties');
select is_empty('select 1 from public.subscriptions', 'cannot read subscriptions');
select is_empty('select 1 from public.notification_reads', 'cannot read notification state');
select is_empty($$select 1 from public.profiles where user_id <> 'bbbbbbbb-0000-4000-8000-000000000002'$$, 'cannot read other profiles');
select is_empty($$select 1 from storage.objects where bucket_id = 'vault'$$, 'cannot see files');
select is_empty($$update public.purchases set price = 0 returning 1$$, 'cannot change purchases');
select is_empty($$delete from public.purchases returning 1$$, 'cannot delete purchases');
select throws_ok($$insert into public.purchases (user_id, product_name, price, currency, purchase_date) values ('aaaaaaaa-0000-4000-8000-000000000001', 'x', 1, 'SEK', '2026-12-20')$$, '42501', null, 'cannot add to someone else''s archive');
select throws_ok($$insert into public.purchases (product_name, price, currency, purchase_date, receipt_id) values ('x', 1, 'SEK', '2026-12-20', 'd0000000-0000-4000-8000-000000000001')$$, '23503', null, 'cannot link someone else''s receipt');
select throws_ok($$insert into public.documents (name, storage_path, mime_type, size_bytes) values ('x', 'aaaaaaaa-0000-4000-8000-000000000001/files/r2.pdf', 'application/pdf', 1)$$, '23514', null, 'cannot register a file in someone else''s folder');
select throws_ok($$insert into storage.objects (bucket_id, name) values ('vault', 'aaaaaaaa-0000-4000-8000-000000000001/files/evil.pdf')$$, '42501', null, 'cannot upload into someone else''s folder');
select throws_ok('select * from public.ai_usage', '42501', null, 'cannot read AI allowances');
select throws_ok($$select public.use_ai_allowance('bbbbbbbb-0000-4000-8000-000000000002', 'ask', 999)$$, '42501', null, 'cannot spend or raise an allowance directly');

-- Signed out
select set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('role', 'anon', true);
select throws_ok('select 1 from public.purchases', '42501', null, 'signed-out visitors get nothing');

reset role;
select is((select public from storage.buckets where id = 'vault'), false, 'the vault is private');
select ok(public.use_ai_allowance('aaaaaaaa-0000-4000-8000-000000000001', 'ask', 1), 'the first question is allowed');
select ok(not public.use_ai_allowance('aaaaaaaa-0000-4000-8000-000000000001', 'ask', 1), 'the next one is over the limit');
delete from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000001';
select is_empty('select 1 from public.purchases union all select 1 from public.documents', 'deleting an account deletes its rows');

select * from finish();
rollback;
