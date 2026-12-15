-- Ver.1.1 migration source. Generate the timestamped migration with make-migration.mjs.
-- Apply only to a NEW, isolated torishu-manager project after review.
begin;
create schema if not exists private;
alter default privileges in schema private revoke execute on functions from public;
revoke all on schema private from public,anon;
grant usage on schema private to authenticated;
create table public.stores(id uuid primary key default gen_random_uuid(),name text not null,revision bigint not null default 0,created_at timestamptz not null default now());
create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,display_name text not null default '',created_at timestamptz not null default now());
create table public.workstations(id uuid primary key default gen_random_uuid(),store_id uuid not null references public.stores, name text not null,active boolean not null default true,unique(store_id,id));
create table public.store_members(store_id uuid not null references public.stores,user_id uuid not null references auth.users on delete restrict,role text not null check(role in('owner','manager','staff','device')),active boolean not null default true,station_id uuid,can_view_costs boolean not null default false,can_view_labor boolean not null default false,can_view_profit boolean not null default false,revision bigint not null default 1,primary key(store_id,user_id),foreign key(store_id,station_id) references public.workstations(store_id,id),check(role<>'device' or station_id is not null),check(role in('owner','manager') or not(can_view_costs or can_view_labor or can_view_profit)));
create table public.store_settings(store_id uuid primary key references public.stores,value jsonb not null);
create table public.products(id uuid primary key default gen_random_uuid(),store_id uuid not null references public.stores,client_key text not null check(client_key ~ '^[A-Za-z0-9_-]{1,100}$'),code text not null,data jsonb not null,unique(store_id,client_key),unique(store_id,code),unique(store_id,id),check(not(data ? 'cost') and not(data ? 'price')));
create table public.product_prices(product_id uuid primary key,store_id uuid not null,amount bigint not null check(amount>=0),foreign key(store_id,product_id) references public.products(store_id,id) on delete cascade);
create table public.product_costs(product_id uuid primary key,store_id uuid not null,amount bigint not null check(amount>=0),foreign key(store_id,product_id) references public.products(store_id,id) on delete cascade);
create table public.daily_reports(id uuid primary key default gen_random_uuid(),store_id uuid not null references public.stores,client_key text not null,business_date date not null,is_sample boolean not null default false,status text not null check(status in('draft','submitted')),data jsonb not null,created_by uuid not null references auth.users,updated_by uuid not null references auth.users,updated_at timestamptz not null default now(),unique(store_id,client_key),unique(store_id,business_date));
create table public.handover_notices(store_id uuid not null references public.stores,business_date date not null,message text not null,is_sample boolean not null default false,primary key(store_id,business_date));
create table public.import_batches(id uuid primary key default gen_random_uuid(),store_id uuid not null references public.stores,source text not null,checksum text not null,created_by uuid not null references auth.users,created_at timestamptz not null default now(),summary jsonb not null,unique(store_id,source,checksum));
create table public.request_receipts(store_id uuid not null references public.stores,user_id uuid not null references auth.users,request_id uuid not null,payload_hash text not null,result jsonb not null,created_at timestamptz not null default now(),primary key(store_id,user_id,request_id));
create table public.audit_events(id bigint generated always as identity primary key,store_id uuid not null references public.stores,actor_id uuid references auth.users,action text not null,detail jsonb not null default '{}',created_at timestamptz not null default now());
create index store_members_user on public.store_members(user_id,store_id) where active;
create index daily_reports_date on public.daily_reports(store_id,business_date desc);
create index audit_events_store on public.audit_events(store_id,created_at desc);

-- Current membership is checked for every request, never user_metadata/JWT role claims.
create function private.has_session() returns boolean language sql stable security definer set search_path='' as $$select auth.uid() is not null and exists(select 1 from auth.sessions s where s.user_id=auth.uid() and s.id::text=(auth.jwt()->>'session_id'))$$;
create function private.member_role(s uuid) returns text language sql stable security definer set search_path='' as $$
 select m.role from public.store_members m where private.has_session() and m.store_id=s and m.user_id=auth.uid() and m.active and (m.role<>'device' or exists(select 1 from public.workstations w where w.id=m.station_id and w.store_id=s and w.active))
$$;
create function private.can_cost(s uuid) returns boolean language sql stable security definer set search_path='' as $$
 select private.has_session() and exists(select 1 from public.store_members m where m.store_id=s and m.user_id=auth.uid() and m.active and (m.role='owner' or (m.role='manager' and m.can_view_costs)))
$$;
create function private.last_owner() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.stores where id=old.store_id for update;
 if tg_op='UPDATE' and (new.store_id<>old.store_id or new.user_id<>old.user_id) then raise exception 'MEMBER_ID_IMMUTABLE';end if;
 if old.role='owner' and old.active and (tg_op='DELETE' or new.role<>'owner' or not new.active) and not exists(select 1 from public.store_members where store_id=old.store_id and user_id<>old.user_id and role='owner' and active) then raise exception 'LAST_OWNER';end if;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
create trigger protect_last_owner before update or delete on public.store_members for each row execute function private.last_owner();

alter table public.stores enable row level security;
alter table public.profiles enable row level security;
alter table public.workstations enable row level security;
alter table public.store_members enable row level security;
alter table public.store_settings enable row level security;
alter table public.products enable row level security;
alter table public.product_prices enable row level security;
alter table public.product_costs enable row level security;
alter table public.daily_reports enable row level security;
alter table public.handover_notices enable row level security;
alter table public.import_batches enable row level security;
alter table public.request_receipts enable row level security;
alter table public.audit_events enable row level security;
revoke all on public.stores,public.profiles,public.workstations,public.store_members,public.store_settings,public.products,public.product_prices,public.product_costs,public.daily_reports,public.handover_notices,public.import_batches,public.request_receipts,public.audit_events from anon,authenticated;
grant select on public.stores,public.profiles,public.workstations,public.store_members,public.store_settings,public.products,public.product_prices,public.product_costs,public.daily_reports,public.handover_notices,public.import_batches,public.request_receipts,public.audit_events to authenticated;
create policy stores_read on public.stores for select to authenticated using(private.member_role(id) is not null);
create policy profile_self on public.profiles for select to authenticated using(private.has_session() and id=(select auth.uid()));
create policy stations_read on public.workstations for select to authenticated using(private.member_role(store_id) in('owner','manager','staff') or (private.member_role(store_id)='device' and exists(select 1 from public.store_members m where m.user_id=auth.uid() and m.store_id=workstations.store_id and m.station_id=workstations.id)));
create policy members_read on public.store_members for select to authenticated using(private.has_session() and (user_id=(select auth.uid()) or private.member_role(store_id)='owner'));
create policy settings_read on public.store_settings for select to authenticated using(private.member_role(store_id) in('owner','manager'));
create policy products_read on public.products for select to authenticated using(private.member_role(store_id) is not null);
create policy prices_read on public.product_prices for select to authenticated using(private.member_role(store_id) in('owner','manager'));
create policy costs_read on public.product_costs for select to authenticated using(private.can_cost(store_id));
create policy reports_read on public.daily_reports for select to authenticated using(private.member_role(store_id) in('owner','manager'));
create policy handovers_read on public.handover_notices for select to authenticated using(private.member_role(store_id) is not null);
create policy imports_read on public.import_batches for select to authenticated using(private.member_role(store_id) in('owner','manager'));
create policy receipts_read on public.request_receipts for select to authenticated using(user_id=(select auth.uid()) and private.member_role(store_id) in('owner','manager'));
create policy audits_read on public.audit_events for select to authenticated using(private.member_role(store_id)='owner');

-- The browser cannot write tables directly. Checked RPCs below are the only write path.
create function private.check_data(d jsonb) returns void language plpgsql set search_path='' as $$
declare p jsonb;r jsonb;i jsonb;k text; t text;
begin
 if coalesce(d->>'schemaVersion','')<>'1' or jsonb_typeof(d->'settings') is distinct from 'object' or jsonb_typeof(d->'products') is distinct from 'array' or jsonb_typeof(d->'reports') is distinct from 'array' then raise exception 'INVALID_SCHEMA';end if;
 if jsonb_array_length(d->'reports')>10000 or jsonb_array_length(d->'products')>2000 then raise exception 'DATA_LIMIT';end if;
 if coalesce(length(d#>>'{settings,name}'),0)=0 or coalesce(d#>>'{settings,open}','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(d#>>'{settings,close}','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or (d#>>'{settings,open}')>=(d#>>'{settings,close}') or coalesce(d#>>'{settings,daily}','') !~ '^[0-9]+$' then raise exception 'INVALID_SETTINGS';end if;
 if jsonb_typeof(d#>'{settings,closed}') is distinct from 'array' or jsonb_typeof(d#>'{settings,holidays}') is distinct from 'array' or jsonb_typeof(d#>'{settings,weekdayTargets}') is distinct from 'object' or jsonb_typeof(d#>'{settings,reporters}') is distinct from 'array' then raise exception 'INVALID_SETTINGS';end if;
 for p in select value from jsonb_array_elements(d#>'{settings,closed}') loop if p::text !~ '^[0-6]$' then raise exception 'INVALID_WEEKDAY';end if;end loop;
 for p in select value from jsonb_array_elements(d#>'{settings,holidays}') loop t=p#>>'{}';if t !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'INVALID_DATE';end if;perform t::date;end loop;
 for k,t in select key,value from jsonb_each_text(d#>'{settings,weekdayTargets}') loop if k !~ '^[0-6]$' or coalesce(t,'') !~ '^[0-9]+$' then raise exception 'INVALID_TARGET';end if;end loop;
 for p in select value from jsonb_array_elements(d#>'{settings,reporters}') loop if jsonb_typeof(p) is distinct from 'string' then raise exception 'INVALID_REPORTER';end if;end loop;
 for p in select value from jsonb_array_elements(d->'products') loop
  if (p - array['id','code','name','category','unit','carry','order','active','sample','price','cost']::text[])<>'{}'::jsonb then raise exception 'UNKNOWN_PRODUCT_FIELDS';end if;
  foreach k in array array['id','code','name','category','unit'] loop if jsonb_typeof(p->k) is distinct from 'string' then raise exception 'INVALID_PRODUCT_TEXT';end if;end loop;
  if jsonb_typeof(p->'order') is distinct from 'number' or coalesce(p->>'order','') !~ '^[0-9]+$' then raise exception 'INVALID_ORDER';end if;
  if coalesce(p->>'id','') !~ '^[A-Za-z0-9_-]{1,100}$' or coalesce(length(p->>'code'),0)=0 or coalesce(length(p->>'name'),0)=0 or coalesce(p->>'unit','') not in('本','個','パック','kg','g','袋','枚') or jsonb_typeof(p->'sample') is distinct from 'boolean' or jsonb_typeof(p->'carry') is distinct from 'boolean' or jsonb_typeof(p->'active') is distinct from 'boolean' then raise exception 'INVALID_PRODUCT';end if;
  foreach k in array array['price','cost'] loop if jsonb_typeof(p->k) is distinct from 'number' or (p->>k) !~ '^[0-9]+$' then raise exception 'INVALID_PRICE';end if;perform (p->>k)::bigint;end loop;
 end loop;
 if exists(select 1 from jsonb_array_elements(d->'products') p group by p->>'id' having count(*)>1) or exists(select 1 from jsonb_array_elements(d->'products') p group by p->>'code' having count(*)>1) then raise exception 'DUPLICATE_PRODUCT';end if;
 for r in select value from jsonb_array_elements(d->'reports') loop
  if jsonb_typeof(r->'id') is distinct from 'string' then raise exception 'INVALID_REPORT_ID';end if;
  if coalesce(r->>'id','') !~ '^[A-Za-z0-9_-]{1,100}$' or coalesce(r->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or coalesce(r->>'status','') not in('draft','submitted') or jsonb_typeof(r->'sample') is distinct from 'boolean' or jsonb_typeof(r->'items') is distinct from 'array' then raise exception 'INVALID_REPORT';end if;perform (r->>'date')::date;
  foreach k in array array['reporter','weather','open','close','situation','busy','feedback','complaint','equipment','order','handover','notes'] loop if jsonb_typeof(r->k) is distinct from 'string' or length(r->>k)>5000 then raise exception 'INVALID_REPORT_TEXT';end if;end loop;
  foreach k in array array['cash','cashless','other','customers','target','register'] loop if jsonb_typeof(r->k) is distinct from 'number' or (r->>k) !~ '^-?[0-9]+$' or (k<>'register' and (r->>k)::numeric<0) then raise exception 'INVALID_AMOUNT';end if;perform (r->>k)::bigint;end loop;
  if r->>'status'='submitted' and (coalesce(trim(r->>'reporter'),'')='' or (r->>'open') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or (r->>'close') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or (r->>'close')<=(r->>'open') or ((r->>'cash')::numeric+(r->>'cashless')::numeric+(r->>'other')::numeric>0 and (r->>'customers')::numeric=0)) then raise exception 'INCOMPLETE_REPORT';end if;
  for i in select value from jsonb_array_elements(r->'items') loop
   foreach k in array array['productId','code','name','unit','reason','soldOut','note'] loop if jsonb_typeof(i->k) is distinct from 'string' then raise exception 'INVALID_ITEM_TEXT';end if;end loop;
   if coalesce(i->>'unit','') not in('本','個','パック','kg','g','袋','箱') or jsonb_typeof(i->'carry') is distinct from 'boolean' or jsonb_typeof(i->'reason') is distinct from 'string' then raise exception 'INVALID_ITEM';end if;
   foreach k in array array['previous','prepared','sold','waste','next'] loop if jsonb_typeof(i->k) is distinct from 'number' or (i->>k)::numeric<0 or (coalesce(i->>'unit','') not in('kg','g') and trunc((i->>k)::numeric)<>(i->>k)::numeric) then raise exception 'INVALID_QUANTITY';end if;end loop;
   if not (i->>'carry')::boolean and (i->>'next')::numeric<>0 then raise exception 'CARRY_FORBIDDEN';end if;
   if r->>'status'='submitted' and (abs((i->>'previous')::numeric+(i->>'prepared')::numeric-(i->>'sold')::numeric-(i->>'waste')::numeric-(i->>'next')::numeric)>0.000001 or ((i->>'waste')::numeric>0 and trim(i->>'reason')='')) then raise exception 'QUANTITY_MISMATCH';end if;
  end loop;
 end loop;
 if exists(select 1 from jsonb_array_elements(d->'reports') r group by r->>'date' having count(*)>1) or exists(select 1 from jsonb_array_elements(d->'reports') r group by r->>'id' having count(*)>1) then raise exception 'DUPLICATE_REPORT';end if;
end $$;

create function private.snapshot(s uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare role_name text:=private.member_role(s);d jsonb;
begin
 if auth.uid() is null or role_name not in('owner','manager') or role_name is null then raise exception 'FORBIDDEN' using errcode='42501';end if;
 select jsonb_build_object('schemaVersion',1,'settings',(select value from public.store_settings where store_id=s),'products',coalesce((select jsonb_agg(p.data||jsonb_build_object('price',pr.amount,'cost',case when private.can_cost(s) then co.amount else 0 end) order by (p.data->>'order')::numeric,p.code) from public.products p join public.product_prices pr on pr.product_id=p.id join public.product_costs co on co.product_id=p.id where p.store_id=s),'[]'::jsonb),'reports',coalesce((select jsonb_agg(r.data order by r.business_date) from public.daily_reports r where r.store_id=s),'[]'::jsonb)) into d;
 return jsonb_build_object('revision',(select revision from public.stores where id=s),'data',d,'role',role_name,'canViewCosts',private.can_cost(s));
end $$;
create function public.get_store_snapshot(p_store uuid) returns jsonb language sql security invoker set search_path='' as $$select private.snapshot(p_store)$$;

create function private.write_snapshot(s uuid,d jsonb,expected bigint,req uuid,mode text default 'replace',checksum text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare role_name text:=private.member_role(s);cur bigint;old jsonb;receipt public.request_receipts;hash text:=encode(sha256(convert_to(d::text||mode,'UTF8')),'hex');p jsonb;r jsonb;pid uuid;result jsonb;
begin
 if auth.uid() is null or role_name is null or role_name not in('owner','manager') then raise exception 'FORBIDDEN' using errcode='42501';end if;
 if expected is null or expected<0 or req is null or mode is null or d is null then raise exception 'INVALID_REQUEST';end if;
 select revision into cur from public.stores where id=s for update; role_name:=private.member_role(s); if role_name is null or role_name not in('owner','manager') then raise exception 'FORBIDDEN' using errcode='42501';end if;
 select * into receipt from public.request_receipts where store_id=s and user_id=auth.uid() and request_id=req;
 if found then if receipt.payload_hash<>hash then raise exception 'IDEMPOTENCY_KEY_REUSED';end if;return receipt.result;end if;
 if cur<>expected then raise exception 'EDIT_CONFLICT' using errcode='40001';end if;
 if mode not in('replace','import') then raise exception 'INVALID_MODE';end if;
 if mode='import' then
  if role_name<>'owner' then raise exception 'FORBIDDEN' using errcode='42501';end if;
  if checksum is null or checksum !~ '^[a-f0-9]{64}$' then raise exception 'INVALID_CHECKSUM';end if;
  if exists(select 1 from public.import_batches where store_id=s and source='v1-local' and import_batches.checksum=write_snapshot.checksum) then if exists(select 1 from public.import_batches where store_id=s and source='v1-local' and import_batches.checksum=write_snapshot.checksum and summary->>'payloadHash' is distinct from hash) then raise exception 'CHECKSUM_MISMATCH';end if;return jsonb_build_object('revision',cur,'alreadyImported',true);end if;
  if exists(select 1 from jsonb_array_elements(d->'reports') x where (x->>'sample')::boolean) or exists(select 1 from jsonb_array_elements(d->'products') x where (x->>'sample')::boolean) then raise exception 'SAMPLE_IMPORT_FORBIDDEN';end if;
  old:=private.snapshot(s)->'data';
  if exists(select 1 from jsonb_array_elements(d->'reports') x join public.daily_reports y on y.store_id=s and (y.business_date=(x->>'date')::date or y.client_key=x->>'id')) or exists(select 1 from jsonb_array_elements(d->'products') x join public.products y on y.store_id=s and (y.code=x->>'code' or y.client_key=x->>'id')) then raise exception 'IMPORT_CONFLICT';end if;
  d:=jsonb_set(jsonb_set(d,'{reports}',(old->'reports')||(d->'reports')),'{products}',(old->'products')||(d->'products'));
 end if;
 perform private.check_data(d);
 old:=private.snapshot(s)->'data';
 if role_name='manager' and (old->'settings' is distinct from d->'settings' or old->'products' is distinct from d->'products') then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if role_name='owner' then
  update public.store_settings set value=d->'settings' where store_id=s;
  update public.stores set name=d#>>'{settings,name}' where id=s;
  delete from public.products where store_id=s and client_key not in(select x->>'id' from jsonb_array_elements(d->'products') x);
  for p in select value from jsonb_array_elements(d->'products') loop
   insert into public.products(store_id,client_key,code,data) values(s,p->>'id',p->>'code',p-'cost'-'price') on conflict(store_id,client_key) do update set code=excluded.code,data=excluded.data returning id into pid;
   insert into public.product_prices values(pid,s,(p->>'price')::bigint) on conflict(product_id) do update set amount=excluded.amount;
   insert into public.product_costs values(pid,s,(p->>'cost')::bigint) on conflict(product_id) do update set amount=excluded.amount;
  end loop;
 end if;
 delete from public.daily_reports where store_id=s and client_key not in(select x->>'id' from jsonb_array_elements(d->'reports') x);
 for r in select value from jsonb_array_elements(d->'reports') loop
  insert into public.daily_reports(store_id,client_key,business_date,is_sample,status,data,created_by,updated_by) values(s,r->>'id',(r->>'date')::date,(r->>'sample')::boolean,r->>'status',r,auth.uid(),auth.uid()) on conflict(store_id,client_key) do update set business_date=excluded.business_date,is_sample=excluded.is_sample,status=excluded.status,data=excluded.data,updated_by=auth.uid(),updated_at=now();
 end loop;
 delete from public.handover_notices where store_id=s;
 insert into public.handover_notices select s,(x->>'date')::date,x->>'handover',(x->>'sample')::boolean from jsonb_array_elements(d->'reports') x where x->>'status'='submitted' and coalesce(x->>'handover','')<>'';
 update public.stores set revision=revision+1 where id=s returning revision into cur;
 result:=jsonb_build_object('revision',cur);
 insert into public.request_receipts values(s,auth.uid(),req,hash,result,now());
 if mode='import' then insert into public.import_batches(store_id,source,checksum,created_by,summary) values(s,'v1-local',checksum,auth.uid(),jsonb_build_object('reports',jsonb_array_length(d->'reports'),'payloadHash',hash));end if;
 insert into public.audit_events(store_id,actor_id,action,detail) values(s,auth.uid(),mode,jsonb_build_object('revision',cur,'request',req));
 return result;
end $$;
create function public.save_store_snapshot(p_store uuid,p_data jsonb,p_expected bigint,p_request uuid) returns jsonb language sql security invoker set search_path='' as $$select private.write_snapshot(p_store,p_data,p_expected,p_request)$$;
create function public.import_v1(p_store uuid,p_data jsonb,p_expected bigint,p_request uuid,p_checksum text) returns jsonb language sql security invoker set search_path='' as $$select private.write_snapshot(p_store,p_data,p_expected,p_request,'import',p_checksum)$$;

create function private.set_member(s uuid,u uuid,r text,a boolean,station uuid,c boolean,l boolean,p boolean,expected bigint) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or private.member_role(s) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if expected is null or expected<0 or u is null or r is null or a is null or c is null or l is null or p is null then raise exception 'INVALID_REQUEST';end if;
 perform 1 from public.stores where id=s for update; if private.member_role(s) is distinct from 'owner' then raise exception 'OWNER_ONLY' using errcode='42501';end if;
 if expected=0 then
  insert into public.store_members(store_id,user_id,role,active,station_id,can_view_costs,can_view_labor,can_view_profit) values(s,u,r,a,station,c,l,p);
 else
  update public.store_members set role=r,active=a,station_id=station,can_view_costs=c,can_view_labor=l,can_view_profit=p,revision=revision+1 where store_id=s and user_id=u and revision=expected;
  if not found then raise exception 'EDIT_CONFLICT' using errcode='40001';end if;
 end if;
 insert into public.audit_events(store_id,actor_id,action,detail) values(s,auth.uid(),'member_change',jsonb_build_object('user',u,'role',r,'active',a));
end $$;
create function public.set_store_member(p_store uuid,p_user uuid,p_role text,p_active boolean,p_station uuid,p_cost boolean,p_labor boolean,p_profit boolean,p_expected bigint) returns void language sql security invoker set search_path='' as $$select private.set_member(p_store,p_user,p_role,p_active,p_station,p_cost,p_labor,p_profit,p_expected)$$;

revoke all on all functions in schema private from public,anon,authenticated;
grant execute on function private.has_session(),private.member_role(uuid),private.can_cost(uuid),private.snapshot(uuid),private.write_snapshot(uuid,jsonb,bigint,uuid,text,text),private.set_member(uuid,uuid,text,boolean,uuid,boolean,boolean,boolean,bigint) to authenticated;
revoke all on function public.get_store_snapshot(uuid),public.save_store_snapshot(uuid,jsonb,bigint,uuid),public.import_v1(uuid,jsonb,bigint,uuid,text),public.set_store_member(uuid,uuid,text,boolean,uuid,boolean,boolean,boolean,bigint) from public,anon;
grant execute on function public.get_store_snapshot(uuid),public.save_store_snapshot(uuid,jsonb,bigint,uuid),public.import_v1(uuid,jsonb,bigint,uuid,text),public.set_store_member(uuid,uuid,text,boolean,uuid,boolean,boolean,boolean,bigint) to authenticated;
commit;
