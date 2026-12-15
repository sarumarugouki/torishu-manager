-- Run ONLY after the dedicated project and an Auth administrator user exist.
-- Replace the UUID below with the invited user's Auth UID before running.
-- No emails or passwords are stored in this source.
begin;
do $$declare store_uuid uuid;admin_uuid uuid:='00000000-0000-0000-0000-000000000000';begin
 if not exists(select 1 from auth.users where id=admin_uuid) then raise exception 'Replace admin_uuid with an existing Auth UID';end if;
 if exists(select 1 from public.stores) then raise exception 'Bootstrap is only for an empty dedicated project';end if;
 insert into public.stores(name) values('鳥周 茂原東郷店') returning id into store_uuid;
 insert into public.profiles(id,display_name) values(admin_uuid,'管理者') on conflict do nothing;
 insert into public.workstations(store_id,name) values(store_uuid,'仕込み場'),(store_uuid,'焼き場'),(store_uuid,'販売場所'),(store_uuid,'その他');
 insert into public.store_members(store_id,user_id,role) values(store_uuid,admin_uuid,'owner');
 insert into public.store_settings values(store_uuid,'{"name":"鳥周 茂原東郷店","open":"11:00","close":"20:00","closed":[3],"holidays":[],"daily":150000,"weekdayTargets":{},"reporters":[]}'::jsonb);
end $$;
commit;
