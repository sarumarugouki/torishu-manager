-- Run against a disposable Supabase local/test project after the migration.
-- BEGIN/ROLLBACK means no fixture is retained. Do not run on live projects.
begin;
insert into auth.users(id,email) values
 ('11111111-1111-4111-8111-111111111111','owner@example.invalid'),
 ('22222222-2222-4222-8222-222222222222','manager@example.invalid'),
 ('33333333-3333-4333-8333-333333333333','staff@example.invalid'),
 ('44444444-4444-4444-8444-444444444444','device@example.invalid');
insert into public.stores(id,name) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','架空店舗A'),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','架空店舗B');
insert into public.workstations(id,store_id,name) values('cccccccc-cccc-4ccc-8ccc-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','架空仕込み場');
insert into public.store_members(store_id,user_id,role,station_id) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','owner',null),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','manager',null),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','33333333-3333-4333-8333-333333333333','staff',null),
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','44444444-4444-4444-8444-444444444444','device','cccccccc-cccc-4ccc-8ccc-cccccccccccc');
insert into public.products(id,store_id,client_key,code,data) values('dddddddd-dddd-4ddd-8ddd-dddddddddddd','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','fixture-product','SYNTHETIC','{}');
insert into public.product_prices values('dddddddd-dddd-4ddd-8ddd-dddddddddddd','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',100);
insert into public.product_costs values('dddddddd-dddd-4ddd-8ddd-dddddddddddd','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',20);
insert into public.daily_reports(store_id,client_key,business_date,status,data,created_by,updated_by) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','fixture-report','2000-01-01','draft','{}','11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111');
insert into auth.sessions(id,user_id,created_at,updated_at) select id,id,now(),now() from auth.users where id in('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333','44444444-4444-4444-8444-444444444444');
set local role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',true);
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('request.jwt.claim.sub'),'session_id',current_setting('request.jwt.claim.sub'))::text,true);
do $$begin
 if (select count(*) from public.stores)<>1 then raise exception 'FAIL cross-store isolation';end if;
 if exists(select 1 from public.product_prices) or exists(select 1 from public.product_costs) or exists(select 1 from public.daily_reports) then raise exception 'FAIL staff direct financial read';end if;
 begin perform public.get_store_snapshot('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');raise exception 'FAIL staff financial access';exception when insufficient_privilege then null;end;
 begin insert into public.audit_events(store_id,action) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','forged');raise exception 'FAIL direct write';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('request.jwt.claim.sub'),'session_id',current_setting('request.jwt.claim.sub'))::text,true);
do $$begin
 if exists(select 1 from public.product_prices) or exists(select 1 from public.product_costs) or exists(select 1 from public.daily_reports) then raise exception 'FAIL device direct financial read';end if;
 begin perform public.get_store_snapshot('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');raise exception 'FAIL device financial access';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('request.jwt.claim.sub'),'session_id',current_setting('request.jwt.claim.sub'))::text,true);
do $$begin
 begin perform public.save_store_snapshot('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{}',null,'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee');raise exception 'FAIL null revision accepted';exception when raise_exception then if sqlerrm<>'INVALID_REQUEST' then raise;end if;end;
 begin perform public.set_store_member('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','33333333-3333-4333-8333-333333333333','owner',true,null,false,false,false,1);raise exception 'FAIL privilege escalation';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('request.jwt.claim.sub'),'session_id',current_setting('request.jwt.claim.sub'))::text,true);
do $$begin
 begin perform public.set_store_member('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','staff',true,null,false,false,false,1);raise exception 'FAIL last owner';exception when raise_exception then if sqlerrm<>'LAST_OWNER' then raise;end if;end;
 begin perform public.get_store_snapshot('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');raise exception 'FAIL owner cross-store access';exception when insufficient_privilege then null;end;
end $$;
reset role;
delete from auth.sessions where user_id='11111111-1111-4111-8111-111111111111';
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","session_id":"11111111-1111-4111-8111-111111111111"}',true);
do $$begin
 if exists(select 1 from public.stores) or exists(select 1 from public.product_costs) then raise exception 'FAIL revoked session access';end if;
end $$;
reset role;
set local role anon;
do $$begin
 begin perform public.get_store_snapshot('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');raise exception 'FAIL anonymous access';exception when insufficient_privilege then null;end;
end $$;
rollback;
