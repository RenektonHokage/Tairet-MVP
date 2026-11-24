-- M052 local candidate R1. No provider calls, no existing-row writers, no backfill.
-- M052-MD01: internal cap reservations survive all post-send uncertainty.
begin;
set local lock_timeout='5s';
set local statement_timeout='120s';
do $m052_precheck$
begin
 if session_user<>'postgres' or current_user<>'postgres' then
  raise exception using errcode='42501',message='M052 requires postgres executor';
 end if;
 if current_setting('server_version_num')::integer not between 170000 and 179999 then
  raise exception using errcode='55000',message='M052 requires PostgreSQL 17';
 end if;
 if exists(select 1 from pg_class where relnamespace='public'::regnamespace and relname in('access_activity_events','access_reconciliation_cases','access_refund_cases'))
 or exists(select 1 from pg_proc where pronamespace='public'::regnamespace and (proname like 'access_m052_%' or proname in('record_access_activity','request_access_provider_refund','record_access_provider_refund_outcome','open_manual_transfer_return_case','record_manual_transfer_return_confirmation','open_access_reconciliation_case','resolve_access_reconciliation_case'))) then
  raise exception using errcode='55000',message='M052_ALREADY_PRESENT_OR_COLLISION';
 end if;
end;$m052_precheck$;
lock table public.access_orders in share row exclusive mode;
lock table public.payment_attempts in share row exclusive mode;
lock table public.event_panel_users in share mode;
lock table public.access_order_fulfillment_authorizations in share mode;
-- Expected predecessor is the independently built 001-051 catalogue, frozen
-- before M052 (b320684071adb68ed2bea7c0436f6cf30d07f95ec710600a5793a196243689f6).
-- Only unstable RI-generated trigger suffixes are normalized. No broad drift.
create or replace function pg_temp.ev_hosted_default(
 p_relation oid,p_column name,p_raw text,p_consumer text
) returns text language plpgsql volatile security invoker set search_path=''
as $ev_hosted_default$
declare v_table text;v_schema text;v_def oid;v_attnum smallint;v_seen text;
 v_fn_name text;v_args text;v_ext_name text;v_version text;v_return oid;v_nargs integer;
 v_hash text;v_candidates oid[];v_f record;v_expected_raw text;v_comparable text;v_definition text;
begin
 if p_consumer not in('050','051','052','053') then
  raise exception using errcode='55000',message='Events default consumer is not admitted';
 end if;
 select n.nspname,c.relname into v_schema,v_table from pg_catalog.pg_class c
 join pg_catalog.pg_namespace n on n.oid=c.relnamespace where c.oid=p_relation;
 if p_consumer='050' and not(v_schema='public' and v_table='access_orders' and p_column='public_ref') then return p_raw;end if;
 if v_schema is distinct from 'public' or
  not ((v_table='access_orders' and p_column='public_ref') or
   (p_column='id' and v_table in('events_public','local_daily_ops','locals','orders','panel_users','payment_events','profile_views','promos','reservations','whatsapp_clicks')) or
   (v_table='orders' and p_column='checkin_token')) then return p_raw;end if;
 select d.oid,a.attnum,pg_catalog.pg_get_expr(d.adbin,d.adrelid)
 into v_def,v_attnum,v_seen from pg_catalog.pg_attribute a
 join pg_catalog.pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
 where a.attrelid=p_relation and a.attname=p_column and a.attnum>0 and not a.attisdropped;
 if not found then raise exception using errcode='55000',message='Events nominal default is absent';end if;
 if v_table='access_orders' then
  v_fn_name:='gen_random_bytes';v_args:='integer';v_ext_name:='pgcrypto';v_version:='1.3';
  v_return:='pg_catalog.bytea'::regtype;v_nargs:=1;
  v_hash:='3e5d4a298efb95a8c94a2e47a06244bb747c33f2400461b01531b7b12bc010b6';
 else
  v_fn_name:='uuid_generate_v4';v_args:='';v_ext_name:='uuid-ossp';v_version:='1.1';
  v_return:='pg_catalog.uuid'::regtype;v_nargs:=0;
  v_hash:='80fe41bee290286ae921e41a3b53ba18510b1f28340bb13b4a4171d19ae06abb';
 end if;
 -- First edge: the stored attrdef must depend directly on this complete signature.
 -- Second edge: that function must be a member of the named extension.
 select pg_catalog.array_agg(p.oid order by p.oid) into v_candidates
 from pg_catalog.pg_depend dd
 join pg_catalog.pg_proc p on p.oid=dd.refobjid
 join pg_catalog.pg_namespace n on n.oid=p.pronamespace
 join pg_catalog.pg_depend fe on fe.classid='pg_catalog.pg_proc'::regclass and fe.objid=p.oid
  and fe.objsubid=0 and fe.refclassid='pg_catalog.pg_extension'::regclass and fe.deptype='e'
 join pg_catalog.pg_extension e on e.oid=fe.refobjid
 where dd.classid='pg_catalog.pg_attrdef'::regclass and dd.objid=v_def and dd.objsubid=0
  and dd.refclassid='pg_catalog.pg_proc'::regclass and dd.refobjsubid=0 and dd.deptype='n'
  and p.proname=v_fn_name and n.nspname in('public','extensions')
  and pg_catalog.pg_get_function_identity_arguments(p.oid)=v_args
  and p.oid=pg_catalog.to_regprocedure(pg_catalog.format('%I.%I(%s)',n.nspname,v_fn_name,v_args))
  and e.extname=v_ext_name and e.extversion=v_version and e.extnamespace=p.pronamespace
  and e.extowner='postgres'::regrole;
 if pg_catalog.cardinality(v_candidates) is distinct from 1 then
  raise exception using errcode='55000',message='Events default function or extension dependency mismatch';
 end if;
 select p.*,n.nspname,l.lanname into v_f from pg_catalog.pg_proc p
 join pg_catalog.pg_namespace n on n.oid=p.pronamespace
 join pg_catalog.pg_language l on l.oid=p.prolang where p.oid=v_candidates[1];
 if v_f.proowner<>'postgres'::regrole or v_f.prorettype<>v_return or v_f.pronargs<>v_nargs
  or v_f.prokind<>'f' or v_f.proretset or v_f.provariadic<>0 or v_f.lanname<>'c'
  or v_f.prosecdef or not v_f.proisstrict or v_f.proleakproof or v_f.provolatile<>'v'
  or v_f.proparallel<>'s' or v_f.proconfig is not null then
  raise exception using errcode='55000',message='Events extension function attributes mismatch';
 end if;
 v_definition:=pg_catalog.regexp_replace(pg_catalog.pg_get_functiondef(v_f.oid),
  '^CREATE OR REPLACE FUNCTION (public|extensions)[.]','CREATE OR REPLACE FUNCTION public.');
 if pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_definition,'UTF8')),'hex')<>v_hash then
  raise exception using errcode='55000',message='Events extension implementation mismatch';
 end if;
 -- This is a whole-expression match in the helper's fixed empty search path.
 if v_table='access_orders' then
  v_expected_raw:=pg_catalog.format('(''acc_''::text || encode(%I.gen_random_bytes(16), ''hex''::text))',v_f.nspname);
  v_comparable:=case when p_consumer='050' then '''acc_''::text || encode(gen_random_bytes(16), ''hex''::text)'
   when p_consumer='051'
   then '(''acc_''::text || encode(public.gen_random_bytes(16), ''hex''::text))'
   else '(''acc_''::text || encode(gen_random_bytes(16), ''hex''::text))' end;
 else
  v_expected_raw:=pg_catalog.format('%I.uuid_generate_v4()',v_f.nspname);
  v_comparable:=case when p_consumer='051' then 'public.uuid_generate_v4()' else 'uuid_generate_v4()' end;
 end if;
 if v_seen is distinct from v_expected_raw then
  raise exception using errcode='55000',message='Events nominal default complete expression mismatch';
 end if;
 if v_f.nspname='public' and p_consumer in('052','053') then
  v_expected_raw:=v_comparable;
 end if;
 if p_consumer='050' then
  v_expected_raw:=case when v_f.nspname='public' then v_comparable
   else '''acc_''::text || encode(extensions.gen_random_bytes(16), ''hex''::text)' end;
 end if;
 if p_raw is distinct from v_expected_raw then
  raise exception using errcode='55000',message='Events default collector raw context mismatch';
 end if;
 return v_comparable;
end;
$ev_hosted_default$;

create temporary table access_m052_predecessor(expected jsonb) on commit drop;
-- R7 closed platform/application correspondence. Raw collectors retain all fields.
-- Profile constants originate in R3/R6, adjudicated before provisioning; not this destination.
create function pg_temp.ev_hosted_platform_reference(p_catalog jsonb) returns jsonb
language plpgsql immutable security invoker set search_path='' as $ev_hosted_platform$
declare
 v_local constant jsonb:=$ev_local${"roles":[{"name":"anon","login":false,"inherit":true,"createDb":false,"bypassRls":false,"superuser":false,"createRole":false,"replication":false},{"name":"authenticated","login":false,"inherit":true,"createDb":false,"bypassRls":false,"superuser":false,"createRole":false,"replication":false},{"name":"postgres","login":true,"inherit":true,"createDb":true,"bypassRls":true,"superuser":true,"createRole":true,"replication":true},{"name":"service_role","login":false,"inherit":true,"createDb":false,"bypassRls":true,"superuser":false,"createRole":false,"replication":false}],"schemas":[{"acl":"{pg_database_owner=UC/pg_database_owner,=U/pg_database_owner}","name":"public","owner":"pg_database_owner"}],"extensions":[{"name":"pgcrypto","owner":"postgres","schema":"public","version":"1.3"},{"name":"plpgsql","owner":"postgres","schema":"pg_catalog","version":"1.0"},{"name":"uuid-ossp","owner":"postgres","schema":"public","version":"1.1"}],"defaultAcl":[]}$ev_local$::jsonb;
 v_host constant jsonb:=$ev_host${"roles":[{"bypassRls":false,"createDb":false,"createRole":false,"inherit":true,"login":false,"name":"anon","replication":false,"superuser":false},{"bypassRls":false,"createDb":false,"createRole":false,"inherit":true,"login":false,"name":"authenticated","replication":false,"superuser":false},{"bypassRls":true,"createDb":true,"createRole":true,"inherit":true,"login":true,"name":"postgres","replication":true,"superuser":false},{"bypassRls":true,"createDb":false,"createRole":false,"inherit":true,"login":false,"name":"service_role","replication":false,"superuser":false}],"schemas":[{"acl":"{supabase_admin=UC/supabase_admin,anon=U/supabase_admin,authenticated=U/supabase_admin,service_role=U/supabase_admin,supabase_auth_admin=UC/supabase_admin,dashboard_user=UC/supabase_admin,postgres=U/supabase_admin}","name":"auth","owner":"supabase_admin"},{"acl":"{postgres=UC/postgres,anon=U/postgres,authenticated=U/postgres,service_role=U/postgres,dashboard_user=UC/postgres}","name":"extensions","owner":"postgres"},{"acl":"{supabase_admin=UC/supabase_admin,postgres=U*/supabase_admin,anon=U/supabase_admin,authenticated=U/supabase_admin,service_role=U/supabase_admin}","name":"graphql","owner":"supabase_admin"},{"acl":"{supabase_admin=UC/supabase_admin,postgres=U*/supabase_admin,anon=U/supabase_admin,authenticated=U/supabase_admin,service_role=U/supabase_admin}","name":"graphql_public","owner":"supabase_admin"},{"acl":"{pg_database_owner=UC/pg_database_owner,=U/pg_database_owner,postgres=U/pg_database_owner,anon=U/pg_database_owner,authenticated=U/pg_database_owner,service_role=U/pg_database_owner}","name":"public","owner":"pg_database_owner"},{"acl":"{supabase_admin=UC/supabase_admin,postgres=U*/supabase_admin,anon=U/supabase_admin,service_role=U/supabase_admin,supabase_realtime_admin=UC/supabase_admin,authenticated=U/supabase_admin}","name":"realtime","owner":"supabase_admin"},{"acl":"{supabase_admin=UC/supabase_admin,postgres=U*/supabase_admin,anon=U/supabase_admin,authenticated=U/supabase_admin,service_role=U/supabase_admin,supabase_storage_admin=U*C*/supabase_admin,dashboard_user=UC/supabase_admin}","name":"storage","owner":"supabase_admin"},{"acl":"{supabase_admin=UC/supabase_admin,postgres=U*/supabase_admin,service_role=U/supabase_admin}","name":"vault","owner":"supabase_admin"}],"extensions":[{"name":"pg_stat_statements","owner":"postgres","schema":"extensions","version":"1.11"},{"name":"pgcrypto","owner":"postgres","schema":"extensions","version":"1.3"},{"name":"plpgsql","owner":"supabase_admin","schema":"pg_catalog","version":"1.0"},{"name":"supabase_vault","owner":"supabase_admin","schema":"vault","version":"0.3.1"},{"name":"uuid-ossp","owner":"postgres","schema":"extensions","version":"1.1"}],"defaultAcl":[{"acl":"{postgres=rwU/postgres,anon=rwU/postgres,authenticated=rwU/postgres,service_role=rwU/postgres}","objectType":"S","owner":"postgres","schema":"public"},{"acl":"{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}","objectType":"f","owner":"postgres","schema":"public"},{"acl":"{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}","objectType":"r","owner":"postgres","schema":"public"},{"acl":"{postgres=rwU/postgres,anon=rwU/postgres,authenticated=rwU/postgres,service_role=rwU/postgres}","objectType":"S","owner":"postgres","schema":"storage"},{"acl":"{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}","objectType":"f","owner":"postgres","schema":"storage"},{"acl":"{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}","objectType":"r","owner":"postgres","schema":"storage"},{"acl":"{postgres=r*w*U*/supabase_admin}","objectType":"S","owner":"supabase_admin","schema":"extensions"},{"acl":"{postgres=X*/supabase_admin}","objectType":"f","owner":"supabase_admin","schema":"extensions"},{"acl":"{postgres=a*r*w*d*D*x*t*m*/supabase_admin}","objectType":"r","owner":"supabase_admin","schema":"extensions"},{"acl":"{postgres=rwU/supabase_admin,anon=rwU/supabase_admin,authenticated=rwU/supabase_admin,service_role=rwU/supabase_admin}","objectType":"S","owner":"supabase_admin","schema":"graphql"},{"acl":"{postgres=X/supabase_admin,anon=X/supabase_admin,authenticated=X/supabase_admin,service_role=X/supabase_admin}","objectType":"f","owner":"supabase_admin","schema":"graphql"},{"acl":"{postgres=arwdDxtm/supabase_admin,anon=arwdDxtm/supabase_admin,authenticated=arwdDxtm/supabase_admin,service_role=arwdDxtm/supabase_admin}","objectType":"r","owner":"supabase_admin","schema":"graphql"},{"acl":"{postgres=rwU/supabase_admin,anon=rwU/supabase_admin,authenticated=rwU/supabase_admin,service_role=rwU/supabase_admin}","objectType":"S","owner":"supabase_admin","schema":"graphql_public"},{"acl":"{postgres=X/supabase_admin,anon=X/supabase_admin,authenticated=X/supabase_admin,service_role=X/supabase_admin}","objectType":"f","owner":"supabase_admin","schema":"graphql_public"},{"acl":"{postgres=arwdDxtm/supabase_admin,anon=arwdDxtm/supabase_admin,authenticated=arwdDxtm/supabase_admin,service_role=arwdDxtm/supabase_admin}","objectType":"r","owner":"supabase_admin","schema":"graphql_public"},{"acl":"{postgres=rwU/supabase_admin,anon=rwU/supabase_admin,authenticated=rwU/supabase_admin,service_role=rwU/supabase_admin}","objectType":"S","owner":"supabase_admin","schema":"public"},{"acl":"{postgres=X/supabase_admin,anon=X/supabase_admin,authenticated=X/supabase_admin,service_role=X/supabase_admin}","objectType":"f","owner":"supabase_admin","schema":"public"},{"acl":"{postgres=arwdDxtm/supabase_admin,anon=arwdDxtm/supabase_admin,authenticated=arwdDxtm/supabase_admin,service_role=arwdDxtm/supabase_admin}","objectType":"r","owner":"supabase_admin","schema":"public"},{"acl":"{postgres=rwU/supabase_admin,dashboard_user=rwU/supabase_admin}","objectType":"S","owner":"supabase_admin","schema":"realtime"},{"acl":"{postgres=X/supabase_admin,dashboard_user=X/supabase_admin}","objectType":"f","owner":"supabase_admin","schema":"realtime"},{"acl":"{postgres=a*r*wdDxtm/supabase_admin,dashboard_user=arwdDxtm/supabase_admin}","objectType":"r","owner":"supabase_admin","schema":"realtime"},{"acl":"{postgres=rwU/supabase_auth_admin,dashboard_user=rwU/supabase_auth_admin}","objectType":"S","owner":"supabase_auth_admin","schema":"auth"},{"acl":"{postgres=X/supabase_auth_admin,dashboard_user=X/supabase_auth_admin}","objectType":"f","owner":"supabase_auth_admin","schema":"auth"},{"acl":"{postgres=arwdDxtm/supabase_auth_admin,dashboard_user=arwdDxtm/supabase_auth_admin}","objectType":"r","owner":"supabase_auth_admin","schema":"auth"}],"hostedMemberships":[{"admin":false,"grantor":"supabase_admin","inherit":true,"member":"pg_monitor","role":"pg_read_all_settings","set":true},{"admin":false,"grantor":"supabase_admin","inherit":true,"member":"pg_monitor","role":"pg_read_all_stats","set":true},{"admin":false,"grantor":"supabase_admin","inherit":true,"member":"pg_monitor","role":"pg_stat_scan_tables","set":true},{"admin":true,"grantor":"supabase_admin","inherit":true,"member":"postgres","role":"pg_monitor","set":true},{"admin":true,"grantor":"supabase_admin","inherit":true,"member":"postgres","role":"pg_signal_backend","set":true},{"admin":true,"grantor":"supabase_admin","inherit":true,"member":"postgres","role":"pg_read_all_data","set":true},{"admin":true,"grantor":"supabase_admin","inherit":true,"member":"postgres","role":"pg_create_subscription","set":true},{"admin":true,"grantor":"supabase_admin","inherit":true,"member":"postgres","role":"anon","set":true},{"admin":true,"grantor":"supabase_admin","inherit":true,"member":"postgres","role":"authenticated","set":true},{"admin":true,"grantor":"supabase_admin","inherit":true,"member":"postgres","role":"service_role","set":true},{"admin":true,"grantor":"supabase_admin","inherit":true,"member":"postgres","role":"authenticator","set":true},{"admin":false,"grantor":"supabase_admin","inherit":true,"member":"postgres","role":"supabase_privileged_role","set":true},{"admin":false,"grantor":"supabase_admin","inherit":true,"member":"supabase_etl_admin","role":"pg_monitor","set":true},{"admin":false,"grantor":"supabase_admin","inherit":true,"member":"supabase_etl_admin","role":"pg_read_all_data","set":true},{"admin":false,"grantor":"supabase_admin","inherit":true,"member":"supabase_etl_admin","role":"supabase_privileged_role","set":true},{"admin":false,"grantor":"supabase_admin","inherit":true,"member":"supabase_read_only_user","role":"pg_monitor","set":true},{"admin":false,"grantor":"supabase_admin","inherit":true,"member":"supabase_read_only_user","role":"pg_read_all_data","set":true},{"admin":false,"grantor":"supabase_admin","inherit":false,"member":"authenticator","role":"anon","set":true},{"admin":false,"grantor":"supabase_admin","inherit":false,"member":"authenticator","role":"authenticated","set":true},{"admin":false,"grantor":"supabase_admin","inherit":false,"member":"authenticator","role":"service_role","set":true},{"admin":false,"grantor":"supabase_admin","inherit":false,"member":"supabase_storage_admin","role":"authenticator","set":true},{"admin":false,"grantor":"supabase_admin","inherit":false,"member":"supabase_realtime_admin","role":"anon","set":true},{"admin":false,"grantor":"supabase_admin","inherit":false,"member":"supabase_realtime_admin","role":"authenticated","set":true},{"admin":false,"grantor":"supabase_admin","inherit":false,"member":"supabase_realtime_admin","role":"service_role","set":true},{"admin":false,"grantor":"supabase_admin","inherit":false,"member":"cli_login_postgres","role":"postgres","set":true}]}$ev_host$::jsonb;
 v_ext constant jsonb:=$ev_ext$[{"reference":{"acl":null,"kind":"f","name":"armor","owner":"postgres","config":null,"result":"text","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"db4ffff028873da5cb47e8e2269c27ead2e43599842f9eaf1e2aaef684cb4fdf","identityArguments":"bytea"},"hostedRawDefinitionSHA256":"d234e1974776dd6433a2310e22fc1438247a370534bd67ba3b91ebe5e15ae659","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"armor","owner":"postgres","config":null,"result":"text","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, text[], text[]","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"d7149b80bc9353ae8619d6b30fe2fbf55835b2f0b8d40946a8a2ffed8cd06077","identityArguments":"bytea, text[], text[]"},"hostedRawDefinitionSHA256":"26eeb3be6a93fa7f4b65c65bf9d77e2bcda0298f1738cb571ff78434654c2380","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"crypt","owner":"postgres","config":null,"result":"text","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"text, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"591f322099cdb2147b414ab6198e871b586a92c3e6d55e922fd57598ef1ebc89","identityArguments":"text, text"},"hostedRawDefinitionSHA256":"c74e428cba70d86b11f073aac0c218241faf0b9876a422ff4da96840a13544d5","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"dearmor","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"c566a0d63cfdc19f3b793c843dbc5ac7a4efbdcb7a186628f1d8c9a340992c2e","identityArguments":"text"},"hostedRawDefinitionSHA256":"09882eddcb855e257063c0643903bd5e261b9e7ba1f64b65a2cb6fa1f508fc37","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"decrypt","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, bytea, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"ae2dcb5aec1b71b14a079106473e68332a3cedc9aeb144104695ef4f0129433c","identityArguments":"bytea, bytea, text"},"hostedRawDefinitionSHA256":"1f084f687b5d6451f0424bc5ff3c3f296c83d3827b5984999978073e26d853e2","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"decrypt_iv","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, bytea, bytea, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"479caeef667287ff402586793c50b8a731fdf4a416f4c88514f64f7dcc3edf79","identityArguments":"bytea, bytea, bytea, text"},"hostedRawDefinitionSHA256":"2b10dc631257dbf17ffd093331d0cb0d2f70859b71e7ba021cb52ff8aac3c594","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"digest","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"80ee243bb975482cebe0c882dde1cfd062a2d4fe4a66b3f96dfebbf0b29cb5ca","identityArguments":"bytea, text"},"hostedRawDefinitionSHA256":"53b6c34c27c86e4466e4b562104d9cac51febbc1bbadafa2c5d1a7ac81d015b3","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"digest","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"text, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"124dccf4fa7554899e3c698925fb8818b516daf19a0dd3507dfd94bd52909b88","identityArguments":"text, text"},"hostedRawDefinitionSHA256":"ab7a61f8768189dc1783433785f02808cfb17a200faa4ce270284f76e0156226","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"encrypt","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, bytea, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"fd10ad8c5f206ff894fd986863657dfab6f0f6c2311e9a8171d1c8f9185a366f","identityArguments":"bytea, bytea, text"},"hostedRawDefinitionSHA256":"22f7288e035e3aa9e4d88adbfede49ba18eca78684e6e11b701ef31d7815912a","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"encrypt_iv","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, bytea, bytea, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"e73397ad3aea7989236b8eb15d3e26e2a535cded042fda51a7ebe03a33680fa3","identityArguments":"bytea, bytea, bytea, text"},"hostedRawDefinitionSHA256":"988efab650c41431d3ae8259b2673a30339619f74b9710b64d04da9fd4d281de","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"gen_random_bytes","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"integer","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"3e5d4a298efb95a8c94a2e47a06244bb747c33f2400461b01531b7b12bc010b6","identityArguments":"integer"},"hostedRawDefinitionSHA256":"cbbcbd7815141ad7bd74f0d9a3b7591c57d3ed1fb4d59bd2b24c07c41c1087ec","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"gen_random_uuid","owner":"postgres","config":null,"result":"uuid","schema":"public","strict":false,"language":"c","parallel":"s","arguments":"","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"25638e75fc207943fb8c90fd9b288fc578f1895e6efa498bbbb9c348bab75ca3","identityArguments":""},"hostedRawDefinitionSHA256":"d288f9850d5014696e5edc6bdf1a62a5839cde3bf6fa3d2916ba84eb038613cb","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"gen_salt","owner":"postgres","config":null,"result":"text","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"text","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"4804fccf376c05f751913792c8aecff27c8955d6db09902c57d9723cf3db2b10","identityArguments":"text"},"hostedRawDefinitionSHA256":"2d2453e4228008fecc8f03b88a5ccd2132b3a1d0039828d02e8b1e15a713ee21","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"gen_salt","owner":"postgres","config":null,"result":"text","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"text, integer","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"18b38955c3d8ac21f639aeefbd6c345134b33e2cbe2e560673c9086015d4f643","identityArguments":"text, integer"},"hostedRawDefinitionSHA256":"d483ec933c889c27a97426ea81e3967a28c69b51ae7f6df6dd8b70e5ec739bb9","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"hmac","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, bytea, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"113fd543511a4b0e578190991d390af2653090d976f498ee65b9c0dedd9e2412","identityArguments":"bytea, bytea, text"},"hostedRawDefinitionSHA256":"8775a7fbd71cd0fdf51d9a3864c62399125361f281bbefb032287abe68a1ba1c","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"hmac","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"text, text, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"6b7a87a21f69a4f927b52b636b3b195833e70a89b995b8248a1eb540bf8aebbb","identityArguments":"text, text, text"},"hostedRawDefinitionSHA256":"9b0fa943cba1805995e3bc8dcce412a737e4abf44142936c50f60d3fef6aea9b","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_armor_headers","owner":"postgres","config":null,"result":"SETOF record","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"text, OUT key text, OUT value text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"ac60bc5af106d5c213df59d56f92e71292cfc39667ef649be6ceac4d02f4d854","identityArguments":"text, OUT key text, OUT value text"},"hostedRawDefinitionSHA256":"6c46a9766e51f792f580eeb449530fbece5de2e3ae54ef97206cbf0f737df209","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_key_id","owner":"postgres","config":null,"result":"text","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"d769d3a75aaf5dfdf00f4a1457532c56e65a0e9b04b6e968fb7958d4fc75422e","identityArguments":"bytea"},"hostedRawDefinitionSHA256":"6dcf0bfb9705dd01b0ad0e0c3d297efe7c93b4044c076c933a307b771b07b5f7","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_pub_decrypt","owner":"postgres","config":null,"result":"text","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, bytea","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"894a93085937fdf29e3a3f5570b9b906f678d59a2c469ae311347c1862967980","identityArguments":"bytea, bytea"},"hostedRawDefinitionSHA256":"1b69aef7fa862001fd9621d03bb3af6ed5f2e6b5e63c220dccc60b5248a6fbba","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_pub_decrypt","owner":"postgres","config":null,"result":"text","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, bytea, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"e3cace7ae2a8cb3472125d613935cffa1e520dbbc33c94261156357b05069b2e","identityArguments":"bytea, bytea, text"},"hostedRawDefinitionSHA256":"725f8bb539cf84ff0612aa11baaadaebcccd80e4cafbdb7889d4d65616106f9b","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_pub_decrypt","owner":"postgres","config":null,"result":"text","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, bytea, text, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"682e9df46a0297830e973abd4a799a8d667f4673d03c7c16c9b07d22c2062878","identityArguments":"bytea, bytea, text, text"},"hostedRawDefinitionSHA256":"c8fa1d061165d2410414b7d85eae56e653980fac83ab27886e920dca837e744e","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_pub_decrypt_bytea","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, bytea","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"332805431b8a49290591eac0b42cff25f5839d0c104e34daa0bb8f11d603b0c1","identityArguments":"bytea, bytea"},"hostedRawDefinitionSHA256":"6d81a9dc2ea6f18921eb5d8d3bf1b4d4b1ac73c086f511afd3a677d127c99927","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_pub_decrypt_bytea","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, bytea, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"46a1d20972c28adb7fe916b0b5d1c1ee0172fa56e7bcc1a78fde14038c248b54","identityArguments":"bytea, bytea, text"},"hostedRawDefinitionSHA256":"3554d610c4045e32540d6bee66efb451dcc284da51dea2e7cc7960968d073b15","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_pub_decrypt_bytea","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, bytea, text, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"5116c861b7912d89456065021ae8f917b61cd317aecef33ad7a59d7654941f31","identityArguments":"bytea, bytea, text, text"},"hostedRawDefinitionSHA256":"d14a6fcc41c6f442fcf60dbe65458755790a14ec0cf2d311d78755f0b4b645c1","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_pub_encrypt","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"text, bytea","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"6fc65f69a342baaf36cd9acb3377961b7d1ecd511ce3e1634c2baaba438ad2c3","identityArguments":"text, bytea"},"hostedRawDefinitionSHA256":"d45ecc65448d4ed8c0f15c055bd46415bf3de02a819a94631b198d17e5ddd269","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_pub_encrypt","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"text, bytea, text","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"690f2a590a982d99dbe8eef3e17fbbee1b1b173ae24d1ca16290690f9f87a2d4","identityArguments":"text, bytea, text"},"hostedRawDefinitionSHA256":"722df51c4914cfc14aeb435d040349cbc7384ecbd3590b1c68f9cb3490e873e7","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_pub_encrypt_bytea","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, bytea","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"27e5da163964c8fc6c7896f0d3225f126f4fd807c1046937d4a131ef9f777773","identityArguments":"bytea, bytea"},"hostedRawDefinitionSHA256":"869a8db037fa432c08fcbada16ee4bac3a8ec342f5f0a7f8f60c4d6fb0899aff","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_pub_encrypt_bytea","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, bytea, text","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"f0fb74a2f873c08eb994e5cbd4f70850b90cddd19094a19a30783a10a18045a1","identityArguments":"bytea, bytea, text"},"hostedRawDefinitionSHA256":"d677ff70c00e215bc5f047dac885723239e9de96d20658f151f9b6b1bc8f78ef","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_sym_decrypt","owner":"postgres","config":null,"result":"text","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"5a0c2ceb815303b3cbae7c555191529bde22bc202a1005ad8080d40a7273a0d5","identityArguments":"bytea, text"},"hostedRawDefinitionSHA256":"abfbbcb9b85198a62b15499abd1cc5612f9c603a3a531a3bbe8b84c06b8edcff","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_sym_decrypt","owner":"postgres","config":null,"result":"text","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, text, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"04ea7eb20d69fd20422e1fd16a6a7febfa47509dc0fc3ca27123db8574c06f62","identityArguments":"bytea, text, text"},"hostedRawDefinitionSHA256":"2488e63459e0e782af07d4f62700daaf2cefb2a521ac61a96dc949928b9f28e6","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_sym_decrypt_bytea","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"bfbc21b4c0535cccf97d1c0821fb1b0e78cba917cfa23f60a28dc4c5528437f8","identityArguments":"bytea, text"},"hostedRawDefinitionSHA256":"273cbdca18e123c9da3bffa3a2c90379db0485b2ed59b2c0e8f0e8dec746c1e2","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_sym_decrypt_bytea","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, text, text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"38060617cad7da4af3ec3c1aeb23a39f931be5a04050dd961e6a7a9ca6b8e95e","identityArguments":"bytea, text, text"},"hostedRawDefinitionSHA256":"20329e328570f6732feea01adc931c2b1275cf249ee66d1edb83fa3c7d0bbd35","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_sym_encrypt","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"text, text","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"4363b0ef60e3183efca1bef3a5516f624c4d8a28169580f7a9d78c5155cec303","identityArguments":"text, text"},"hostedRawDefinitionSHA256":"de2423eba5b23f72213d034e726ca5c7ef1b590f5d19f3efbb5f6f3010c34f02","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_sym_encrypt","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"text, text, text","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"2f016bc9276f05bc98ff9e5e9677ff83570631649a2513a3f031ec362eb43b4d","identityArguments":"text, text, text"},"hostedRawDefinitionSHA256":"921ad8caecf85d17a8ebfc3bc4cc95f09d817977f0c5ca0c37d159d78628bad8","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_sym_encrypt_bytea","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, text","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"74a3ff713523d0d61e52a97e51411708826f90d1722e1e7d08d2a9f542b7ec49","identityArguments":"bytea, text"},"hostedRawDefinitionSHA256":"4a8ac2c0d1bce778486516ad53531905c600a51aa7f9f8fecfe219b54a94a52e","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"pgp_sym_encrypt_bytea","owner":"postgres","config":null,"result":"bytea","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"bytea, text, text","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"48aa7cc7acd97708f773bd4f181d95ebba1eeef643011ac3daa8c814a6528ce3","identityArguments":"bytea, text, text"},"hostedRawDefinitionSHA256":"550b6b5f043ebceb50fe72c6abaab45223ea348d12d7411a798719fab0ad6aea","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"pgcrypto"},{"reference":{"acl":null,"kind":"f","name":"uuid_generate_v1","owner":"postgres","config":null,"result":"uuid","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"ec466cefabfac2c4f5a1e912197b6c37e3cc5301fe7a4df52cea5a067e14ede2","identityArguments":""},"hostedRawDefinitionSHA256":"cd55577866aa9b872294ca554f1e7f8f271253e89bed6b39b611067a9c24d7a3","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"uuid-ossp"},{"reference":{"acl":null,"kind":"f","name":"uuid_generate_v1mc","owner":"postgres","config":null,"result":"uuid","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"0df1a3c97455725a6f4b50d0314529bc9329c29628a90e802db4389ebc22f68e","identityArguments":""},"hostedRawDefinitionSHA256":"570dff736b22a8e0737b07ebbfdadb82495f7b0e9e2fe5db2d4ffb2596cf4282","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"uuid-ossp"},{"reference":{"acl":null,"kind":"f","name":"uuid_generate_v3","owner":"postgres","config":null,"result":"uuid","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"namespace uuid, name text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"9a27e1e10699ba39ed6a2f992412955f1078473311ea06e6420983e447aaaa77","identityArguments":"namespace uuid, name text"},"hostedRawDefinitionSHA256":"afeb9625ac77cc92ecdabb4203720a6e5f1a4b1bc7675686958efeb69ba8d68c","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"uuid-ossp"},{"reference":{"acl":null,"kind":"f","name":"uuid_generate_v4","owner":"postgres","config":null,"result":"uuid","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"80fe41bee290286ae921e41a3b53ba18510b1f28340bb13b4a4171d19ae06abb","identityArguments":""},"hostedRawDefinitionSHA256":"0b6f2e6053c31e23ec6fd0418c78f486ec0caf5575c6f115069eba77125f8142","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"uuid-ossp"},{"reference":{"acl":null,"kind":"f","name":"uuid_generate_v5","owner":"postgres","config":null,"result":"uuid","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"namespace uuid, name text","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"c5c6f4d31d7766b904f066fb623595d0ed4c8d68c836d7f00f8b8cb81b49ac33","identityArguments":"namespace uuid, name text"},"hostedRawDefinitionSHA256":"d71f84937f15fe9b2de6aa47b5b6ee7e3b9c1d64f6c1c7633ee21357ac29b40f","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"uuid-ossp"},{"reference":{"acl":null,"kind":"f","name":"uuid_nil","owner":"postgres","config":null,"result":"uuid","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"0a4b58d7136f650e64263c59f1cbb9673f2144f86502306a89bfcb36fb6dd0d1","identityArguments":""},"hostedRawDefinitionSHA256":"7ad419d3106a4c384b19075c650ebb08b6e043073974660b51ef42c8d507c8c3","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"uuid-ossp"},{"reference":{"acl":null,"kind":"f","name":"uuid_ns_dns","owner":"postgres","config":null,"result":"uuid","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"4b3ed18a1411fe5b867571a1b85a4f4b1246e0c1c59892e22ee482ead688ebf0","identityArguments":""},"hostedRawDefinitionSHA256":"ba1806c3586fe40968fad725d37b57ea05af19bac7cd9a04cdaf0fbea48bebef","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"uuid-ossp"},{"reference":{"acl":null,"kind":"f","name":"uuid_ns_oid","owner":"postgres","config":null,"result":"uuid","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"cfcff278680ae4d74d75fa9d02454c4929803b45e3d4cb0eabbb874fca079a90","identityArguments":""},"hostedRawDefinitionSHA256":"63236a8db278c50ea53ca53431955be7de4a6c7d393222e2ee3e0d42eb4bc0a2","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"uuid-ossp"},{"reference":{"acl":null,"kind":"f","name":"uuid_ns_url","owner":"postgres","config":null,"result":"uuid","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"9c570e85eb45d6f8aa9bf84803dddb613a0b1431332d8ab92cc6fa0da4a32eb6","identityArguments":""},"hostedRawDefinitionSHA256":"9adc4716fcd7a48751afe81c24f07c37cee07d9ac8733d37e634cfcbd97d7c04","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"uuid-ossp"},{"reference":{"acl":null,"kind":"f","name":"uuid_ns_x500","owner":"postgres","config":null,"result":"uuid","schema":"public","strict":true,"language":"c","parallel":"s","arguments":"","leakproof":false,"volatility":"i","securityDefiner":false,"definitionSHA256":"46ab608dfadaa5666ea475f55f4de83a4a375f7b147b93db93442ac9b3bfb1c6","identityArguments":""},"hostedRawDefinitionSHA256":"0a42502c336d4716ab42933082952fb11dc01308b82ac9ef5b6849eea5e7d331","hostedACL":"{=X/postgres,postgres=X*/postgres,dashboard_user=X/postgres}","extension":"uuid-ossp"}]$ev_ext$::jsonb;
 v_tables constant jsonb:=$ev_tables$[{"acl":null,"rls":true,"kind":"r","name":"events_public","owner":"postgres","schema":"public","options":null,"forceRls":false,"persistence":"p","replicaIdentity":"d"},{"acl":null,"rls":true,"kind":"r","name":"profile_views","owner":"postgres","schema":"public","options":null,"forceRls":false,"persistence":"p","replicaIdentity":"d"},{"acl":null,"rls":true,"kind":"r","name":"promos","owner":"postgres","schema":"public","options":null,"forceRls":false,"persistence":"p","replicaIdentity":"d"},{"acl":null,"rls":true,"kind":"r","name":"reviews","owner":"postgres","schema":"public","options":null,"forceRls":false,"persistence":"p","replicaIdentity":"d"},{"acl":null,"rls":true,"kind":"r","name":"whatsapp_clicks","owner":"postgres","schema":"public","options":null,"forceRls":false,"persistence":"p","replicaIdentity":"d"}]$ev_tables$::jsonb;
 v_functions constant jsonb:=$ev_functions$[{"acl":null,"kind":"f","name":"get_active_night_window","owner":"postgres","config":null,"result":"TABLE(intended_date date, valid_from timestamp with time zone, valid_to timestamp with time zone, window_key text)","schema":"public","strict":false,"language":"plpgsql","parallel":"u","arguments":"base_now timestamp with time zone DEFAULT now()","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"00b84c404ceb5b6faf40ab130990f2494f81646d8e0e9feb1b245ad079b59322","identityArguments":"base_now timestamp with time zone"},{"acl":null,"kind":"f","name":"get_night_window","owner":"postgres","config":null,"result":"TABLE(valid_from timestamp with time zone, valid_to timestamp with time zone, window_key text)","schema":"public","strict":false,"language":"plpgsql","parallel":"u","arguments":"intended_date date","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"ca3fca63880fd33c855c0053d6e11769506edc80bdea3ebbc54a89f36396dbd6","identityArguments":"intended_date date"},{"acl":null,"kind":"f","name":"get_weekend_window","owner":"postgres","config":null,"result":"TABLE(valid_from timestamp with time zone, valid_to timestamp with time zone, window_key text)","schema":"public","strict":false,"language":"plpgsql","parallel":"u","arguments":"selection text, base_now timestamp with time zone DEFAULT now()","leakproof":false,"volatility":"v","securityDefiner":false,"definitionSHA256":"d9fcc2f5eaf389b63b62c1726175c3a3258703e3e25668937f107a5b191a4bc8","identityArguments":"selection text, base_now timestamp with time zone"}]$ev_functions$::jsonb;
 v_profile jsonb;v_k text;v_actual jsonb;v_expected jsonb;v_item jsonb;v_ref jsonb;v_cmp jsonb;v_spec jsonb;
 v_result jsonb;v_array jsonb;v_seen text[]:=array[]::text[];v_key text;v_hosted boolean;
begin
 select coalesce(jsonb_agg(value order by value::text collate "C"),'[]') into v_actual from jsonb_array_elements(p_catalog->'roles');
 select jsonb_agg(value order by value::text collate "C") into v_expected from jsonb_array_elements(v_host->'roles');
 v_hosted:=v_actual=v_expected;
 v_profile:=case when v_hosted then v_host else v_local end;
 foreach v_k in array array['roles','schemas','extensions','defaultAcl'] loop
  if jsonb_typeof(p_catalog->v_k) is distinct from 'array' then
   raise exception using errcode='55000',message='Events platform collection missing or invalid',detail=v_k;end if;
  select coalesce(jsonb_agg(value order by value::text collate "C"),'[]') into v_actual from jsonb_array_elements(p_catalog->v_k);
  select coalesce(jsonb_agg(value order by value::text collate "C"),'[]') into v_expected from jsonb_array_elements(v_profile->v_k);
  if v_actual is distinct from v_expected then
   raise exception using errcode='55000',message='Events unclassified platform profile drift',detail=v_k;end if;
 end loop;
 if not v_hosted then
  if p_catalog ? 'hostedMemberships' or exists(select 1 from jsonb_array_elements(p_catalog->'functions') x where x ? 'hostedExtension') then
   raise exception using errcode='55000',message='Events mixed local and hosted profile';end if;
  return p_catalog;
 end if;
 if jsonb_typeof(p_catalog->'hostedMemberships') is distinct from 'array' then
  raise exception using errcode='55000',message='Events hosted memberships missing';end if;
 select coalesce(jsonb_agg(value order by value::text collate "C"),'[]') into v_actual from jsonb_array_elements(p_catalog->'hostedMemberships');
 select jsonb_agg(value order by value::text collate "C") into v_expected from jsonb_array_elements(v_host->'hostedMemberships');
 if v_actual is distinct from v_expected then raise exception using errcode='55000',message='Events hosted membership profile drift';end if;
 -- The two planes are checked separately. Only the exact admitted platform representation maps to local reference.
 v_result:=p_catalog-'hostedMemberships';
 foreach v_k in array array['roles','schemas','extensions','defaultAcl'] loop
  v_result:=jsonb_set(v_result,array[v_k],v_local->v_k);
 end loop;
 v_array:='[]';
 for v_item in select value from jsonb_array_elements(p_catalog->'functions') loop
  select value into v_spec from jsonb_array_elements(v_ext) where value->'reference'->>'name'=v_item->>'name'
   and value->'reference'->>'identityArguments'=v_item->>'identityArguments';
  if found then
   v_ref:=v_spec->'reference';
   v_key:=(v_ref->>'name')||'('||(v_ref->>'identityArguments')||')';
   select value||jsonb_build_object('resolvedIdentity',true) into v_expected from jsonb_array_elements(v_host->'extensions') where value->>'name'=v_spec->>'extension';
   if v_key=any(v_seen) or v_item->>'schema' is distinct from 'extensions'
    or v_item->'hostedExtension' is distinct from v_expected
    or v_item->>'canonicalDefinitionSHA256' is distinct from v_ref->>'definitionSHA256'
    or v_item->>'definitionSHA256' is distinct from v_spec->>'hostedRawDefinitionSHA256'
    or v_item->>'acl' is distinct from v_spec->>'hostedACL' then
    raise exception using errcode='55000',message='Events extension identity implementation or ACL drift',detail=v_key;end if;
   v_cmp:=v_item-'hostedExtension'-'canonicalDefinitionSHA256';
   v_cmp:=jsonb_set(jsonb_set(jsonb_set(v_cmp,'{schema}','"public"'),'{acl}',v_ref->'acl'),'{definitionSHA256}',v_ref->'definitionSHA256');
   if v_cmp is distinct from v_ref then raise exception using errcode='55000',message='Events extension attributes drift',detail=v_key;end if;
   v_seen:=array_append(v_seen,v_key);v_item:=v_cmp;
  elsif v_item ? 'hostedExtension' or v_item->>'schema'<>'public' then
   raise exception using errcode='55000',message='Events unclassified extension function';
  else
   select value into v_ref from jsonb_array_elements(v_functions) where value->>'name'=v_item->>'name'
    and value->>'identityArguments'=v_item->>'identityArguments';
   if found then
    if not(v_item ? 'acl') or (v_item->'acl' <> 'null'::jsonb and v_item->>'acl' <> '{=X/postgres,postgres=X/postgres}') then
     raise exception using errcode='55000',message='Events application function default ACL drift';end if;
    v_cmp:=jsonb_set(v_item,'{acl}','null');
    if v_cmp is distinct from v_ref then raise exception using errcode='55000',message='Events nominal function attributes drift';end if;
    v_item:=v_cmp;
   end if;
  end if;
  v_array:=v_array||jsonb_build_array(v_item);
 end loop;
 if cardinality(v_seen)<>jsonb_array_length(v_ext) then raise exception using errcode='55000',message='Events extension function inventory drift';end if;
 v_result:=jsonb_set(v_result,'{functions}',v_array);
 v_array:='[]';
 for v_item in select value from jsonb_array_elements(p_catalog->'tables') loop
  select value into v_ref from jsonb_array_elements(v_tables) where value->>'schema'=v_item->>'schema' and value->>'name'=v_item->>'name';
  if found then
   if not(v_item ? 'acl') or (v_item->'acl' <> 'null'::jsonb and v_item->>'acl' <> '{postgres=arwdDxtm/postgres}') then
    raise exception using errcode='55000',message='Events nominal table default ACL drift';end if;
   v_cmp:=jsonb_set(v_item,'{acl}','null');
   if v_cmp is distinct from v_ref then raise exception using errcode='55000',message='Events nominal table attributes drift';end if;
   v_item:=v_cmp;
  end if;
  v_array:=v_array||jsonb_build_array(v_item);
 end loop;
 return jsonb_set(v_result,'{tables}',v_array);
end;$ev_hosted_platform$;

create function pg_temp.access_m052_catalog_normalize(p_catalog jsonb,p_remove_new boolean) returns jsonb
language plpgsql immutable set search_path='' as $m052_temp_normalize$
declare v_k text;v_arr jsonb;v_item jsonb;v_items jsonb;v_result jsonb:='{}';
 v_tables text[]:=array['access_refund_cases','access_reconciliation_cases','access_activity_events']::text[];v_functions text[]:=array['access_m052_assert_context','access_m052_valid_reference','access_m052_valid_metadata','access_m052_guard_refund','access_m052_guard_case','access_m052_deny_mutation','record_access_activity','request_access_provider_refund','record_access_provider_refund_outcome','open_manual_transfer_return_case','record_manual_transfer_return_confirmation','open_access_reconciliation_case','resolve_access_reconciliation_case']::text[];v_constraints text[]:=array['access_refund_pkey','access_refund_scope_unique','access_refund_request_unique','access_refund_order_event_fk','access_refund_payment_event_fk','access_refund_authorization_fk','access_refund_provider_identity_unique','access_refund_values_chk','access_refund_state_chk','access_reconciliation_pkey','access_reconciliation_scope_unique','access_reconciliation_request_unique','access_reconciliation_order_event_fk','access_reconciliation_authorization_fk','access_reconciliation_refund_fk','access_reconciliation_confirmation_unique','access_reconciliation_values_chk','access_reconciliation_shape_chk','access_activity_pkey','access_activity_operation_unique','access_activity_order_event_fk','access_activity_refund_fk','access_activity_reconciliation_fk','access_activity_values_chk','access_activity_entity_action_chk']::text[];
begin
 p_catalog:=pg_temp.ev_hosted_platform_reference(p_catalog);
 for v_k,v_arr in select key,value from jsonb_each(p_catalog) loop
  v_items:='[]';
  for v_item in select value from jsonb_array_elements(v_arr) loop
   if p_remove_new and (
    (v_k='tables' and v_item->>'name'=any(v_tables))
    or(v_k in('columns','constraints','indexes','policies','rules') and v_item->>'table'=any(v_tables))
    or(v_k='triggers' and (v_item->>'table'=any(v_tables) or v_item->>'constraint'=any(v_constraints)))
    or(v_k='functions' and v_item->>'name'=any(v_functions))) then continue;end if;
   if v_k='triggers' and (v_item->>'internal')::boolean then
    v_item:=jsonb_set(v_item,'{name}',to_jsonb(regexp_replace(v_item->>'name','RI_ConstraintTrigger_([ac])_[0-9]+','RI_ConstraintTrigger_\1_N','g')));
    v_item:=jsonb_set(v_item,'{definition}',to_jsonb(regexp_replace(v_item->>'definition','RI_ConstraintTrigger_([ac])_[0-9]+','RI_ConstraintTrigger_\1_N','g')));
   end if;
   v_items:=v_items||jsonb_build_array(v_item);
  end loop;
  select coalesce(jsonb_agg(value order by value::text collate "C"),'[]') into v_items from jsonb_array_elements(v_items);
  v_result:=v_result||jsonb_build_object(v_k,v_items);
 end loop;
 return v_result;
end;$m052_temp_normalize$;

create function pg_temp.access_m052_catalog() returns jsonb
language sql volatile security invoker set search_path=pg_catalog,public as $m052_temp_catalog$
SELECT jsonb_build_object(
 'schemas',(SELECT jsonb_agg(jsonb_build_object('name',nspname,'owner',pg_get_userbyid(nspowner),'acl',nspacl::text) ORDER BY nspname) FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname <> 'information_schema'),
 'roles',(SELECT jsonb_agg(jsonb_build_object('name',rolname,'superuser',rolsuper,'inherit',rolinherit,'createRole',rolcreaterole,'createDb',rolcreatedb,'login',rolcanlogin,'replication',rolreplication,'bypassRls',rolbypassrls) ORDER BY rolname) FROM pg_roles WHERE rolname IN ('postgres','anon','authenticated','service_role')),
 'extensions',(SELECT jsonb_agg(jsonb_build_object('name',e.extname,'version',e.extversion,'schema',n.nspname,'owner',pg_get_userbyid(e.extowner)) ORDER BY e.extname) FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace),
 'tables',(SELECT jsonb_agg(jsonb_build_object('schema',n.nspname,'name',c.relname,'kind',c.relkind,'owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'forceRls',c.relforcerowsecurity,'acl',c.relacl::text,'replicaIdentity',c.relreplident,'persistence',c.relpersistence,'options',c.reloptions) ORDER BY n.nspname,c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S')),
 'columns',(SELECT jsonb_agg(jsonb_build_object('schema',n.nspname,'table',c.relname,'name',a.attname,'position',a.attnum,'type',format_type(a.atttypid,a.atttypmod),'notNull',a.attnotnull,'default',pg_temp.ev_hosted_default(a.attrelid,a.attname,pg_get_expr(d.adbin,d.adrelid),'052'),'identity',a.attidentity,'generated',a.attgenerated,'collation',co.collname,'acl',a.attacl::text) ORDER BY c.relname,a.attnum) FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum LEFT JOIN pg_collation co ON co.oid=a.attcollation WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m') AND a.attnum>0 AND NOT a.attisdropped),
 'constraints',(SELECT jsonb_agg(jsonb_build_object('schema',n.nspname,'table',c.relname,'name',k.conname,'type',k.contype,'definition',pg_get_constraintdef(k.oid,true),'deferrable',k.condeferrable,'initiallyDeferred',k.condeferred,'validated',k.convalidated,'columns',(SELECT jsonb_agg(a.attname ORDER BY p.ord) FROM unnest(k.conkey) WITH ORDINALITY p(attnum,ord) JOIN pg_attribute a ON a.attrelid=k.conrelid AND a.attnum=p.attnum),'referencedSchema',rn.nspname,'referencedTable',rc.relname,'referencedColumns',(SELECT jsonb_agg(a.attname ORDER BY p.ord) FROM unnest(k.confkey) WITH ORDINALITY p(attnum,ord) JOIN pg_attribute a ON a.attrelid=k.confrelid AND a.attnum=p.attnum),'updateAction',k.confupdtype,'deleteAction',k.confdeltype,'matchType',k.confmatchtype) ORDER BY c.relname,k.conname) FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_class rc ON rc.oid=k.confrelid LEFT JOIN pg_namespace rn ON rn.oid=rc.relnamespace WHERE n.nspname='public'),
 'indexes',(SELECT jsonb_agg(jsonb_build_object('schema',n.nspname,'table',c.relname,'name',ic.relname,'definition',pg_get_indexdef(i.indexrelid),'unique',i.indisunique,'primary',i.indisprimary,'valid',i.indisvalid,'ready',i.indisready,'immediate',i.indimmediate,'nullsNotDistinct',i.indnullsnotdistinct,'replicaIdentity',i.indisreplident,'predicate',pg_get_expr(i.indpred,i.indrelid)) ORDER BY c.relname,ic.relname) FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid JOIN pg_class ic ON ic.oid=i.indexrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'),
 'triggers',(SELECT jsonb_agg(jsonb_build_object('schema',n.nspname,'table',c.relname,'name',t.tgname,'internal',t.tgisinternal,'enabled',t.tgenabled,'definition',pg_get_triggerdef(t.oid,true),'function',t.tgfoid::regprocedure::text,'constraint',k.conname,'deferrable',t.tgdeferrable,'initiallyDeferred',t.tginitdeferred) ORDER BY c.relname,t.tgname) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_constraint k ON k.oid=t.tgconstraint WHERE n.nspname='public'),
 'functions',(SELECT jsonb_agg(jsonb_build_object('schema',n.nspname,'name',p.proname,'identityArguments',pg_get_function_identity_arguments(p.oid),'arguments',pg_get_function_arguments(p.oid),'result',pg_get_function_result(p.oid),'owner',pg_get_userbyid(p.proowner),'language',l.lanname,'kind',p.prokind,'securityDefiner',p.prosecdef,'strict',p.proisstrict,'leakproof',p.proleakproof,'volatility',p.provolatile,'parallel',p.proparallel,'config',p.proconfig,'acl',p.proacl::text,'definitionSHA256',encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')) || CASE WHEN n.nspname='extensions' THEN jsonb_build_object('hostedExtension',(SELECT jsonb_build_object('name',e.extname,'version',e.extversion,'schema',en.nspname,'owner',pg_get_userbyid(e.extowner),'resolvedIdentity',p.oid=to_regprocedure(format('%I.%I(%s)',n.nspname,p.proname,oidvectortypes(p.proargtypes)))) FROM pg_depend d JOIN pg_extension e ON e.oid=d.refobjid JOIN pg_namespace en ON en.oid=e.extnamespace WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.objsubid=0 AND d.refclassid='pg_extension'::regclass AND d.deptype='e'),'canonicalDefinitionSHA256',encode(sha256(convert_to(regexp_replace(pg_get_functiondef(p.oid),'^CREATE OR REPLACE FUNCTION extensions[.]','CREATE OR REPLACE FUNCTION public.'),'UTF8')),'hex')) ELSE '{}'::jsonb END ORDER BY p.proname,pg_get_function_identity_arguments(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang WHERE (n.nspname='public' OR (n.nspname='extensions' AND EXISTS(SELECT 1 FROM pg_depend ed JOIN pg_extension ee ON ee.oid=ed.refobjid WHERE ed.classid='pg_proc'::regclass AND ed.objid=p.oid AND ed.refclassid='pg_extension'::regclass AND ed.deptype='e' AND ee.extname IN('pgcrypto','uuid-ossp')))) AND p.prokind<>'a'),
 'policies',(SELECT coalesce(jsonb_agg(jsonb_build_object('schema',schemaname,'table',tablename,'name',policyname,'permissive',permissive,'roles',roles,'command',cmd,'using',qual,'withCheck',with_check) ORDER BY tablename,policyname),'[]'::jsonb) FROM pg_policies WHERE schemaname='public'),
 'rules',(SELECT coalesce(jsonb_agg(jsonb_build_object('table',c.relname,'name',r.rulename,'definitionSHA256',encode(sha256(convert_to(pg_get_ruledef(r.oid),'UTF8')),'hex')) ORDER BY c.relname,r.rulename),'[]'::jsonb) FROM pg_rewrite r JOIN pg_class c ON c.oid=r.ev_class JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'),
 'defaultAcl',(SELECT coalesce(jsonb_agg(jsonb_build_object('owner',pg_get_userbyid(a.defaclrole),'schema',n.nspname,'objectType',a.defaclobjtype,'acl',a.defaclacl::text) ORDER BY a.defaclrole,n.nspname,a.defaclobjtype),'[]'::jsonb) FROM pg_default_acl a LEFT JOIN pg_namespace n ON n.oid=a.defaclnamespace)
) || CASE WHEN (SELECT NOT rolsuper FROM pg_roles WHERE rolname='postgres') THEN jsonb_build_object('hostedMemberships',(SELECT jsonb_agg(jsonb_build_object('member',pg_get_userbyid(member),'role',pg_get_userbyid(roleid),'grantor',pg_get_userbyid(grantor),'admin',admin_option,'inherit',inherit_option,'set',set_option) ORDER BY member,roleid) FROM pg_auth_members)) ELSE '{}'::jsonb END
$m052_temp_catalog$;
insert into pg_temp.access_m052_predecessor values(pg_temp.access_m052_catalog_normalize($m052_frozen_predecessor$
{
  "roles": [
    {
      "name": "anon",
      "login": false,
      "inherit": true,
      "createDb": false,
      "bypassRls": false,
      "superuser": false,
      "createRole": false,
      "replication": false
    },
    {
      "name": "authenticated",
      "login": false,
      "inherit": true,
      "createDb": false,
      "bypassRls": false,
      "superuser": false,
      "createRole": false,
      "replication": false
    },
    {
      "name": "postgres",
      "login": true,
      "inherit": true,
      "createDb": true,
      "bypassRls": true,
      "superuser": true,
      "createRole": true,
      "replication": true
    },
    {
      "name": "service_role",
      "login": false,
      "inherit": true,
      "createDb": false,
      "bypassRls": true,
      "superuser": false,
      "createRole": false,
      "replication": false
    }
  ],
  "rules": [],
  "tables": [
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=arwd/postgres}",
      "rls": true,
      "kind": "r",
      "name": "access_checkout_idempotency_keys",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=r/postgres}",
      "rls": true,
      "kind": "r",
      "name": "access_email_delivery_admissions",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=r/postgres}",
      "rls": true,
      "kind": "r",
      "name": "access_email_delivery_attempts",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=r/postgres}",
      "rls": true,
      "kind": "r",
      "name": "access_entries",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=r/postgres}",
      "rls": true,
      "kind": "r",
      "name": "access_order_fulfillment_authorizations",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=r/postgres}",
      "rls": true,
      "kind": "r",
      "name": "access_order_fulfillments",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=r/postgres}",
      "rls": true,
      "kind": "r",
      "name": "access_order_items",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=r/postgres}",
      "rls": true,
      "kind": "r",
      "name": "access_orders",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=arwd/postgres}",
      "rls": true,
      "kind": "r",
      "name": "access_stock_limits",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=arwd/postgres}",
      "rls": true,
      "kind": "r",
      "name": "access_stock_reservations",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=arwd/postgres}",
      "rls": true,
      "kind": "r",
      "name": "access_ticket_availability_exceptions",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=arwd/postgres}",
      "rls": true,
      "kind": "r",
      "name": "access_ticket_availability_rule_weekdays",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=arwd/postgres}",
      "rls": true,
      "kind": "r",
      "name": "access_ticket_availability_rules",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=arwd/postgres}",
      "rls": true,
      "kind": "r",
      "name": "access_ticket_types",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=rwU/postgres,service_role=rU/postgres}",
      "rls": false,
      "kind": "S",
      "name": "bancard_shop_process_id_seq",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "n"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=arwd/postgres}",
      "rls": true,
      "kind": "r",
      "name": "event_activity_events",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres}",
      "rls": true,
      "kind": "r",
      "name": "event_order_entries",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres}",
      "rls": true,
      "kind": "r",
      "name": "event_order_items",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres}",
      "rls": true,
      "kind": "r",
      "name": "event_orders",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres}",
      "rls": true,
      "kind": "r",
      "name": "event_panel_users",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres}",
      "rls": true,
      "kind": "r",
      "name": "event_ticket_types",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres}",
      "rls": true,
      "kind": "r",
      "name": "events",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": null,
      "rls": true,
      "kind": "r",
      "name": "events_public",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres}",
      "rls": true,
      "kind": "r",
      "name": "local_daily_ops",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres}",
      "rls": true,
      "kind": "r",
      "name": "locals",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres}",
      "rls": true,
      "kind": "r",
      "name": "operational_activity_events",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres}",
      "rls": true,
      "kind": "r",
      "name": "orders",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres}",
      "rls": true,
      "kind": "r",
      "name": "panel_users",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=arwd/postgres}",
      "rls": true,
      "kind": "r",
      "name": "payment_attempts",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres}",
      "rls": true,
      "kind": "r",
      "name": "payment_events",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres,service_role=arwd/postgres}",
      "rls": true,
      "kind": "r",
      "name": "platform_admin_users",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": null,
      "rls": true,
      "kind": "r",
      "name": "profile_views",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": null,
      "rls": true,
      "kind": "r",
      "name": "promos",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres}",
      "rls": true,
      "kind": "r",
      "name": "reservations",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": null,
      "rls": true,
      "kind": "r",
      "name": "reviews",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres}",
      "rls": true,
      "kind": "r",
      "name": "table_types",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": "{postgres=arwdDxtm/postgres}",
      "rls": true,
      "kind": "r",
      "name": "ticket_types",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    },
    {
      "acl": null,
      "rls": true,
      "kind": "r",
      "name": "whatsapp_clicks",
      "owner": "postgres",
      "schema": "public",
      "options": null,
      "forceRls": false,
      "persistence": "p",
      "replicaIdentity": "d"
    }
  ],
  "columns": [
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "provider",
      "type": "text",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "provider_operation",
      "type": "text",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "idempotency_key",
      "type": "text",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "request_hash",
      "type": "text",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "status",
      "type": "text",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "order_id",
      "type": "uuid",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "payment_attempt_id",
      "type": "uuid",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "response_payload",
      "type": "jsonb",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 9,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "error_payload",
      "type": "jsonb",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "last_error",
      "type": "text",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 11,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "locked_until",
      "type": "timestamp with time zone",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 12,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "expires_at",
      "type": "timestamp with time zone",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 13,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "completed_at",
      "type": "timestamp with time zone",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 14,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "failed_at",
      "type": "timestamp with time zone",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 15,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 16,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 17,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "admission_id",
      "type": "uuid",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "delivery_attempt_id",
      "type": "uuid",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "provider_call_ordinal",
      "type": "integer",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "order_id",
      "type": "uuid",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "authorization_id",
      "type": "uuid",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "authorized_item_set_revision",
      "type": "bigint",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "payment_evidence_revision",
      "type": "bigint",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "generation",
      "type": "integer",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "reconcile_lease_token",
      "type": "uuid",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "reconcile_lease_epoch",
      "type": "bigint",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "request_payload_hash",
      "type": "text",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 11,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "idempotency_key",
      "type": "text",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 12,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "decision",
      "type": "text",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 13,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "decision_code",
      "type": "text",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 14,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "decided_at",
      "type": "timestamp with time zone",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 15,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "observed_outcome",
      "type": "text",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 16,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "observed_provider_message_id",
      "type": "text",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 17,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "observed_error_code",
      "type": "text",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 18,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "observed_retry_after_seconds",
      "type": "integer",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 19,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "outcome_observed_at",
      "type": "timestamp with time zone",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 20,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "order_id",
      "type": "uuid",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "generation",
      "type": "integer",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "trigger_type",
      "type": "text",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "status",
      "type": "text",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "idempotency_key",
      "type": "text",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "idempotency_expires_at",
      "type": "timestamp with time zone",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "provider",
      "type": "text",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "entry_ids",
      "type": "uuid[]",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "entry_count",
      "type": "integer",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "entry_snapshot_hash",
      "type": "text",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 11,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "request_payload_hash",
      "type": "text",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 12,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "template_version",
      "type": "text",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 13,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "provider_message_id",
      "type": "text",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 14,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "error_code",
      "type": "text",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 15,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "requested_by_auth_user_id",
      "type": "uuid",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 16,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "provider_call_count",
      "type": "integer",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": "1",
      "notNull": true,
      "identity": "",
      "position": 17,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "last_provider_call_at",
      "type": "timestamp with time zone",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 18,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "started_at",
      "type": "timestamp with time zone",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 19,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "finished_at",
      "type": "timestamp with time zone",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 20,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 21,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "pre051_provider_call_count",
      "type": "integer",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "default": "0",
      "notNull": false,
      "identity": "",
      "position": 22,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "access_entries",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "order_id",
      "type": "uuid",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "order_item_id",
      "type": "uuid",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "access_ticket_type_id",
      "type": "uuid",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "unit_index",
      "type": "integer",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "checkin_token",
      "type": "uuid",
      "table": "access_entries",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "attendee_name",
      "type": "text",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "attendee_last_name",
      "type": "text",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "attendee_email",
      "type": "text",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "attendee_phone",
      "type": "text",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "attendee_document",
      "type": "text",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 11,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "status",
      "type": "text",
      "table": "access_entries",
      "schema": "public",
      "default": "'issued'::text",
      "notNull": true,
      "identity": "",
      "position": 12,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "checkin_status",
      "type": "text",
      "table": "access_entries",
      "schema": "public",
      "default": "'unused'::text",
      "notNull": true,
      "identity": "",
      "position": 13,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "access_date",
      "type": "date",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 14,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "used_at",
      "type": "timestamp with time zone",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 15,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "used_by",
      "type": "uuid",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 16,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "voided_at",
      "type": "timestamp with time zone",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 17,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "void_reason",
      "type": "text",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 18,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": "{service_role=w/postgres}",
      "name": "email_status",
      "type": "text",
      "table": "access_entries",
      "schema": "public",
      "default": "'not_sent'::text",
      "notNull": true,
      "identity": "",
      "position": 19,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": "{service_role=w/postgres}",
      "name": "email_sent_at",
      "type": "timestamp with time zone",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 20,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "access_entries",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 21,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "source_type",
      "type": "text",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 22,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 23,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_id",
      "type": "uuid",
      "table": "access_entries",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 24,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "authorization_id",
      "type": "uuid",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "order_id",
      "type": "uuid",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "source_type",
      "type": "text",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_id",
      "type": "uuid",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "fulfillment_authorization_kind",
      "type": "text",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "fulfillment_authorized_at",
      "type": "timestamp with time zone",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "actor_kind",
      "type": "text",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "fulfillment_authorized_by",
      "type": "uuid",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 9,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "fulfillment_authorization_reference",
      "type": "text",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "payment_attempt_id",
      "type": "uuid",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 11,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "manual_confirmed_amount_minor",
      "type": "bigint",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 12,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "manual_currency",
      "type": "text",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 13,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "manual_confirmed_at",
      "type": "timestamp with time zone",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 14,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "manual_reconciliation_evidence_reference",
      "type": "text",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 15,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "courtesy_reason_code",
      "type": "text",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 16,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "courtesy_reason_text",
      "type": "text",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 17,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "authorized_item_set_revision",
      "type": "bigint",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 18,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "item_set_serialization_version",
      "type": "smallint",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": "1",
      "notNull": true,
      "identity": "",
      "position": 19,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "authorized_item_count",
      "type": "integer",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 20,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "authorized_commercial_unit_count",
      "type": "bigint",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 21,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "authorized_stock_unit_count",
      "type": "bigint",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 22,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "authorized_expected_entry_count",
      "type": "integer",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 23,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "authorized_total_amount_minor",
      "type": "bigint",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 24,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "authorized_currency",
      "type": "text",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 25,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "authorized_item_set_hash",
      "type": "bytea",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 26,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "approved_payment_provider",
      "type": "text",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 27,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "approved_payment_provider_operation",
      "type": "text",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 28,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "approved_payment_response_code",
      "type": "text",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 29,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "approved_payment_confirmed_at",
      "type": "timestamp with time zone",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 30,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "approved_payment_provider_attempt_ref",
      "type": "text",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 31,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "approved_payment_provider_transaction_id",
      "type": "text",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 32,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "approved_payment_provider_amount_text",
      "type": "text",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 33,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "order_id",
      "type": "uuid",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "approved_payment_attempt_id",
      "type": "uuid",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "expected_entries",
      "type": "integer",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "issued_entries",
      "type": "integer",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "issuance_status",
      "type": "text",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "issuance_attempt_count",
      "type": "integer",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "issuance_last_attempt_at",
      "type": "timestamp with time zone",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "issuance_next_attempt_at",
      "type": "timestamp with time zone",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "issuance_last_error_code",
      "type": "text",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 9,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "issuance_last_error_at",
      "type": "timestamp with time zone",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "issuance_review_status",
      "type": "text",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": "'none'::text",
      "notNull": true,
      "identity": "",
      "position": 11,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "issuance_review_error_code",
      "type": "text",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 12,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "issuance_review_error_at",
      "type": "timestamp with time zone",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 13,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "email_status",
      "type": "text",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 14,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "email_generation",
      "type": "integer",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": "1",
      "notNull": true,
      "identity": "",
      "position": 15,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "email_next_attempt_at",
      "type": "timestamp with time zone",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 16,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "email_sent_at",
      "type": "timestamp with time zone",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 17,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "email_last_error_code",
      "type": "text",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 18,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "email_last_error_at",
      "type": "timestamp with time zone",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 19,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "email_provider_message_id",
      "type": "text",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 20,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "reconcile_lease_token",
      "type": "uuid",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 21,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "reconcile_lease_expires_at",
      "type": "timestamp with time zone",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 22,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "reconcile_lease_epoch",
      "type": "bigint",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 23,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 24,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 25,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "email_preclaim_terminal_request_hash",
      "type": "text",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 26,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "authorization_id",
      "type": "uuid",
      "table": "access_order_fulfillments",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 27,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "access_order_items",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "order_id",
      "type": "uuid",
      "table": "access_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "access_ticket_type_id",
      "type": "uuid",
      "table": "access_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "name_snapshot",
      "type": "text",
      "table": "access_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "payment_kind",
      "type": "text",
      "table": "access_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "unit_price_gs",
      "type": "bigint",
      "table": "access_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "currency",
      "type": "text",
      "table": "access_order_items",
      "schema": "public",
      "default": "'PYG'::text",
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "quantity",
      "type": "integer",
      "table": "access_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "entries_per_unit",
      "type": "integer",
      "table": "access_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "subtotal_gs",
      "type": "bigint",
      "table": "access_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "access_order_items",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 11,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "source_type",
      "type": "text",
      "table": "access_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 12,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "access_order_items",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 13,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_id",
      "type": "uuid",
      "table": "access_order_items",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 14,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_product_code_snapshot",
      "type": "text",
      "table": "access_order_items",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 15,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "commercial_batch_code_snapshot",
      "type": "text",
      "table": "access_order_items",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 16,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "stock_units",
      "type": "integer",
      "table": "access_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 17,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "access_orders",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "public_ref",
      "type": "text",
      "table": "access_orders",
      "schema": "public",
      "default": "('acc_'::text || encode(gen_random_bytes(16), 'hex'::text))",
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "source_type",
      "type": "text",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_id",
      "type": "uuid",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "access_date",
      "type": "date",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "buyer_name",
      "type": "text",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "buyer_last_name",
      "type": "text",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "buyer_email",
      "type": "text",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "buyer_phone",
      "type": "text",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "buyer_document",
      "type": "text",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 11,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "amount_gs",
      "type": "bigint",
      "table": "access_orders",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 12,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "currency",
      "type": "text",
      "table": "access_orders",
      "schema": "public",
      "default": "'PYG'::text",
      "notNull": true,
      "identity": "",
      "position": 13,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "payment_required",
      "type": "boolean",
      "table": "access_orders",
      "schema": "public",
      "default": "true",
      "notNull": true,
      "identity": "",
      "position": 14,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "status",
      "type": "text",
      "table": "access_orders",
      "schema": "public",
      "default": "'pending_payment'::text",
      "notNull": true,
      "identity": "",
      "position": 15,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "expires_at",
      "type": "timestamp with time zone",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 16,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "paid_at",
      "type": "timestamp with time zone",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 17,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "cancelled_at",
      "type": "timestamp with time zone",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 18,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "expired_at",
      "type": "timestamp with time zone",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 19,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "manual_review_reason",
      "type": "text",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 20,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "access_orders",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 21,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "access_orders",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 22,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "item_set_revision",
      "type": "bigint",
      "table": "access_orders",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 23,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "payment_evidence_revision",
      "type": "bigint",
      "table": "access_orders",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 24,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "authorized_item_set_revision",
      "type": "bigint",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 25,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "fulfillment_authorization_id",
      "type": "uuid",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 26,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "order_source",
      "type": "text",
      "table": "access_orders",
      "schema": "public",
      "default": "'electronic_checkout'::text",
      "notNull": false,
      "identity": "",
      "position": 27,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "origin_idempotency_key",
      "type": "text",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 28,
      "collation": "C",
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_by_auth_user_id",
      "type": "uuid",
      "table": "access_orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 29,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "access_stock_limits",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "access_ticket_type_id",
      "type": "uuid",
      "table": "access_stock_limits",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "source_type",
      "type": "text",
      "table": "access_stock_limits",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "access_stock_limits",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_id",
      "type": "uuid",
      "table": "access_stock_limits",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "access_date",
      "type": "date",
      "table": "access_stock_limits",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "stock_mode",
      "type": "text",
      "table": "access_stock_limits",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "capacity",
      "type": "integer",
      "table": "access_stock_limits",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "access_stock_limits",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "access_stock_limits",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "access_stock_reservations",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "order_id",
      "type": "uuid",
      "table": "access_stock_reservations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "order_item_id",
      "type": "uuid",
      "table": "access_stock_reservations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "access_ticket_type_id",
      "type": "uuid",
      "table": "access_stock_reservations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "source_type",
      "type": "text",
      "table": "access_stock_reservations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "access_stock_reservations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_id",
      "type": "uuid",
      "table": "access_stock_reservations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "access_date",
      "type": "date",
      "table": "access_stock_reservations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "quantity",
      "type": "integer",
      "table": "access_stock_reservations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "status",
      "type": "text",
      "table": "access_stock_reservations",
      "schema": "public",
      "default": "'reserved'::text",
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "expires_at",
      "type": "timestamp with time zone",
      "table": "access_stock_reservations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 11,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "access_stock_reservations",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 12,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "released_at",
      "type": "timestamp with time zone",
      "table": "access_stock_reservations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 13,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "access_ticket_type_id",
      "type": "uuid",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "source_type",
      "type": "text",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_id",
      "type": "uuid",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "access_date",
      "type": "date",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "exception_mode",
      "type": "text",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "capacity",
      "type": "integer",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "reason",
      "type": "text",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 9,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "active",
      "type": "boolean",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "default": "true",
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "deleted_at",
      "type": "timestamp with time zone",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 11,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 12,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 13,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "access_ticket_availability_rule_weekdays",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "rule_id",
      "type": "uuid",
      "table": "access_ticket_availability_rule_weekdays",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "iso_weekday",
      "type": "integer",
      "table": "access_ticket_availability_rule_weekdays",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "stock_mode",
      "type": "text",
      "table": "access_ticket_availability_rule_weekdays",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "capacity",
      "type": "integer",
      "table": "access_ticket_availability_rule_weekdays",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "access_ticket_availability_rule_weekdays",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "access_ticket_availability_rule_weekdays",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "access_ticket_type_id",
      "type": "uuid",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "source_type",
      "type": "text",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_id",
      "type": "uuid",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "name",
      "type": "text",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 6,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "valid_from",
      "type": "date",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "valid_to",
      "type": "date",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "active",
      "type": "boolean",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "default": "true",
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "deleted_at",
      "type": "timestamp with time zone",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 11,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 12,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "access_ticket_types",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "source_type",
      "type": "text",
      "table": "access_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "access_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 3,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_id",
      "type": "uuid",
      "table": "access_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "name",
      "type": "text",
      "table": "access_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "description",
      "type": "text",
      "table": "access_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 6,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "price_gs",
      "type": "bigint",
      "table": "access_ticket_types",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "currency",
      "type": "text",
      "table": "access_ticket_types",
      "schema": "public",
      "default": "'PYG'::text",
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "payment_kind",
      "type": "text",
      "table": "access_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "entries_per_unit",
      "type": "integer",
      "table": "access_ticket_types",
      "schema": "public",
      "default": "1",
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "active",
      "type": "boolean",
      "table": "access_ticket_types",
      "schema": "public",
      "default": "true",
      "notNull": true,
      "identity": "",
      "position": 11,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "sort_order",
      "type": "integer",
      "table": "access_ticket_types",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 12,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "access_ticket_types",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 13,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "access_ticket_types",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 14,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_product_code",
      "type": "text",
      "table": "access_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 15,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "commercial_batch_code",
      "type": "text",
      "table": "access_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 16,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "display_name",
      "type": "text",
      "table": "access_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 17,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "sales_activation_mode",
      "type": "text",
      "table": "access_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 18,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "sales_start_at",
      "type": "timestamp with time zone",
      "table": "access_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 19,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "sales_end_at",
      "type": "timestamp with time zone",
      "table": "access_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 20,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "event_activity_events",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_id",
      "type": "uuid",
      "table": "event_activity_events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_order_id",
      "type": "uuid",
      "table": "event_activity_events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 3,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_order_item_id",
      "type": "uuid",
      "table": "event_activity_events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_order_entry_id",
      "type": "uuid",
      "table": "event_activity_events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_ticket_type_id",
      "type": "uuid",
      "table": "event_activity_events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "entity_type",
      "type": "text",
      "table": "event_activity_events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "entity_id",
      "type": "uuid",
      "table": "event_activity_events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "action",
      "type": "text",
      "table": "event_activity_events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "source",
      "type": "text",
      "table": "event_activity_events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 10,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "actor_type",
      "type": "text",
      "table": "event_activity_events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 11,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "actor_auth_user_id",
      "type": "uuid",
      "table": "event_activity_events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 12,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "actor_role",
      "type": "text",
      "table": "event_activity_events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 13,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "actor_display_name",
      "type": "text",
      "table": "event_activity_events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 14,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "message",
      "type": "text",
      "table": "event_activity_events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 15,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "metadata",
      "type": "jsonb",
      "table": "event_activity_events",
      "schema": "public",
      "default": "'{}'::jsonb",
      "notNull": true,
      "identity": "",
      "position": 16,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "event_activity_events",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 17,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "event_order_entries",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_id",
      "type": "uuid",
      "table": "event_order_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_order_id",
      "type": "uuid",
      "table": "event_order_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_ticket_type_id",
      "type": "uuid",
      "table": "event_order_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "unit_price_amount",
      "type": "bigint",
      "table": "event_order_entries",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "currency",
      "type": "text",
      "table": "event_order_entries",
      "schema": "public",
      "default": "'PYG'::text",
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "attendee_name",
      "type": "text",
      "table": "event_order_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "attendee_last_name",
      "type": "text",
      "table": "event_order_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "attendee_email",
      "type": "text",
      "table": "event_order_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "attendee_phone",
      "type": "text",
      "table": "event_order_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "attendee_document",
      "type": "text",
      "table": "event_order_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 11,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "status",
      "type": "text",
      "table": "event_order_entries",
      "schema": "public",
      "default": "'issued'::text",
      "notNull": true,
      "identity": "",
      "position": 12,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "checkin_status",
      "type": "text",
      "table": "event_order_entries",
      "schema": "public",
      "default": "'unused'::text",
      "notNull": true,
      "identity": "",
      "position": 13,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "checkin_token",
      "type": "uuid",
      "table": "event_order_entries",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 14,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "used_at",
      "type": "timestamp with time zone",
      "table": "event_order_entries",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 15,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "used_by_auth_user_id",
      "type": "uuid",
      "table": "event_order_entries",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 16,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "email_sent_at",
      "type": "timestamp with time zone",
      "table": "event_order_entries",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 17,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "event_order_entries",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 18,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "event_order_entries",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 19,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_order_item_id",
      "type": "uuid",
      "table": "event_order_entries",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 20,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "event_order_items",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_id",
      "type": "uuid",
      "table": "event_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_order_id",
      "type": "uuid",
      "table": "event_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_ticket_type_id",
      "type": "uuid",
      "table": "event_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "ticket_name",
      "type": "text",
      "table": "event_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "sales_unit_type",
      "type": "text",
      "table": "event_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "quantity",
      "type": "integer",
      "table": "event_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "unit_price_amount",
      "type": "bigint",
      "table": "event_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "currency",
      "type": "text",
      "table": "event_order_items",
      "schema": "public",
      "default": "'PYG'::text",
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "entries_per_unit",
      "type": "integer",
      "table": "event_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "total_amount",
      "type": "bigint",
      "table": "event_order_items",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 11,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "event_order_items",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 12,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "event_order_items",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 13,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "event_orders",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_id",
      "type": "uuid",
      "table": "event_orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "source",
      "type": "text",
      "table": "event_orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "payment_method",
      "type": "text",
      "table": "event_orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "payment_status",
      "type": "text",
      "table": "event_orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "total_amount",
      "type": "bigint",
      "table": "event_orders",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "currency",
      "type": "text",
      "table": "event_orders",
      "schema": "public",
      "default": "'PYG'::text",
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_by_auth_user_id",
      "type": "uuid",
      "table": "event_orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "buyer_name",
      "type": "text",
      "table": "event_orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "buyer_last_name",
      "type": "text",
      "table": "event_orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "buyer_email",
      "type": "text",
      "table": "event_orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 11,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "buyer_phone",
      "type": "text",
      "table": "event_orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 12,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "buyer_document",
      "type": "text",
      "table": "event_orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 13,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "notes",
      "type": "text",
      "table": "event_orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 14,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "event_orders",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 15,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "event_orders",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 16,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "event_panel_users",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_id",
      "type": "uuid",
      "table": "event_panel_users",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "auth_user_id",
      "type": "uuid",
      "table": "event_panel_users",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "role",
      "type": "text",
      "table": "event_panel_users",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "display_name",
      "type": "text",
      "table": "event_panel_users",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "event_panel_users",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "event_panel_users",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "event_ticket_types",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_id",
      "type": "uuid",
      "table": "event_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "name",
      "type": "text",
      "table": "event_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "description",
      "type": "text",
      "table": "event_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "price_amount",
      "type": "bigint",
      "table": "event_ticket_types",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "currency",
      "type": "text",
      "table": "event_ticket_types",
      "schema": "public",
      "default": "'PYG'::text",
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "stock",
      "type": "integer",
      "table": "event_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "active",
      "type": "boolean",
      "table": "event_ticket_types",
      "schema": "public",
      "default": "true",
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "sales_start",
      "type": "timestamp with time zone",
      "table": "event_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 9,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "sales_end",
      "type": "timestamp with time zone",
      "table": "event_ticket_types",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "sort_order",
      "type": "integer",
      "table": "event_ticket_types",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 11,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "event_ticket_types",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 12,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "event_ticket_types",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 13,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "sales_unit_type",
      "type": "text",
      "table": "event_ticket_types",
      "schema": "public",
      "default": "'single_entry'::text",
      "notNull": true,
      "identity": "",
      "position": 14,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "entries_per_unit",
      "type": "integer",
      "table": "event_ticket_types",
      "schema": "public",
      "default": "1",
      "notNull": true,
      "identity": "",
      "position": 15,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "events",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "title",
      "type": "text",
      "table": "events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "slug",
      "type": "text",
      "table": "events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "description",
      "type": "text",
      "table": "events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "starts_at",
      "type": "timestamp with time zone",
      "table": "events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "ends_at",
      "type": "timestamp with time zone",
      "table": "events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "checkin_valid_from",
      "type": "timestamp with time zone",
      "table": "events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "checkin_valid_to",
      "type": "timestamp with time zone",
      "table": "events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "timezone",
      "type": "text",
      "table": "events",
      "schema": "public",
      "default": "'America/Asuncion'::text",
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "location_name",
      "type": "text",
      "table": "events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "address",
      "type": "text",
      "table": "events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 11,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "organizer_name",
      "type": "text",
      "table": "events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 12,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 13,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "status",
      "type": "text",
      "table": "events",
      "schema": "public",
      "default": "'draft'::text",
      "notNull": true,
      "identity": "",
      "position": 14,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "cover_image_url",
      "type": "text",
      "table": "events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 15,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "metadata",
      "type": "jsonb",
      "table": "events",
      "schema": "public",
      "default": "'{}'::jsonb",
      "notNull": true,
      "identity": "",
      "position": 16,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "events",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 17,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "events",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 18,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "events_public",
      "schema": "public",
      "default": "uuid_generate_v4()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "type",
      "type": "text",
      "table": "events_public",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "events_public",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 3,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "metadata",
      "type": "jsonb",
      "table": "events_public",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "events_public",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "local_daily_ops",
      "schema": "public",
      "default": "uuid_generate_v4()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "local_daily_ops",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "day",
      "type": "date",
      "table": "local_daily_ops",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "is_open",
      "type": "boolean",
      "table": "local_daily_ops",
      "schema": "public",
      "default": "true",
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "note",
      "type": "text",
      "table": "local_daily_ops",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "local_daily_ops",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "local_daily_ops",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "club_manual_tables",
      "type": "integer",
      "table": "local_daily_ops",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "tables_whatsapp",
      "type": "integer",
      "table": "local_daily_ops",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "tables_tairet",
      "type": "integer",
      "table": "local_daily_ops",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "locals",
      "schema": "public",
      "default": "uuid_generate_v4()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "name",
      "type": "text",
      "table": "locals",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "slug",
      "type": "text",
      "table": "locals",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "panel_handle",
      "type": "text",
      "table": "locals",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "type",
      "type": "text",
      "table": "locals",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "description",
      "type": "text",
      "table": "locals",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 6,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "address",
      "type": "text",
      "table": "locals",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 7,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "location",
      "type": "text",
      "table": "locals",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 8,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "city",
      "type": "text",
      "table": "locals",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 9,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "latitude",
      "type": "double precision",
      "table": "locals",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "longitude",
      "type": "double precision",
      "table": "locals",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 11,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "phone",
      "type": "text",
      "table": "locals",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 12,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "whatsapp",
      "type": "text",
      "table": "locals",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 13,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "email",
      "type": "text",
      "table": "locals",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 14,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "ticket_price",
      "type": "numeric(10,2)",
      "table": "locals",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 15,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "hours",
      "type": "jsonb",
      "table": "locals",
      "schema": "public",
      "default": "'[]'::jsonb",
      "notNull": true,
      "identity": "",
      "position": 16,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "opening_hours",
      "type": "jsonb",
      "table": "locals",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 17,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "additional_info",
      "type": "jsonb",
      "table": "locals",
      "schema": "public",
      "default": "'[]'::jsonb",
      "notNull": true,
      "identity": "",
      "position": 18,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "gallery",
      "type": "jsonb",
      "table": "locals",
      "schema": "public",
      "default": "'[]'::jsonb",
      "notNull": true,
      "identity": "",
      "position": 19,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "attributes",
      "type": "jsonb",
      "table": "locals",
      "schema": "public",
      "default": "'[]'::jsonb",
      "notNull": true,
      "identity": "",
      "position": 20,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "min_age",
      "type": "smallint",
      "table": "locals",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 21,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "locals",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 22,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "locals",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 23,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "operational_activity_events",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "operational_activity_events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "entity_type",
      "type": "text",
      "table": "operational_activity_events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "entity_id",
      "type": "uuid",
      "table": "operational_activity_events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_type",
      "type": "text",
      "table": "operational_activity_events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "actor_type",
      "type": "text",
      "table": "operational_activity_events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "actor_user_id",
      "type": "uuid",
      "table": "operational_activity_events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "actor_role",
      "type": "text",
      "table": "operational_activity_events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 8,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "message",
      "type": "text",
      "table": "operational_activity_events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "metadata",
      "type": "jsonb",
      "table": "operational_activity_events",
      "schema": "public",
      "default": "'{}'::jsonb",
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "operational_activity_events",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 11,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "orders",
      "schema": "public",
      "default": "uuid_generate_v4()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "checkin_token",
      "type": "uuid",
      "table": "orders",
      "schema": "public",
      "default": "uuid_generate_v4()",
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "quantity",
      "type": "integer",
      "table": "orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "total_amount",
      "type": "bigint",
      "table": "orders",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "currency",
      "type": "text",
      "table": "orders",
      "schema": "public",
      "default": "'PYG'::text",
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "status",
      "type": "text",
      "table": "orders",
      "schema": "public",
      "default": "'pending'::text",
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "payment_method",
      "type": "text",
      "table": "orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 8,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "transaction_id",
      "type": "text",
      "table": "orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 9,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "used_at",
      "type": "timestamp with time zone",
      "table": "orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "customer_email",
      "type": "text",
      "table": "orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 11,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "customer_name",
      "type": "text",
      "table": "orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 12,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "customer_last_name",
      "type": "text",
      "table": "orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 13,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "customer_phone",
      "type": "text",
      "table": "orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 14,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "customer_document",
      "type": "text",
      "table": "orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 15,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "orders",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 16,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "orders",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 17,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "items",
      "type": "jsonb",
      "table": "orders",
      "schema": "public",
      "default": "'[]'::jsonb",
      "notNull": false,
      "identity": "",
      "position": 18,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "valid_from",
      "type": "timestamp with time zone",
      "table": "orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 19,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "valid_to",
      "type": "timestamp with time zone",
      "table": "orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 20,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "valid_window_key",
      "type": "text",
      "table": "orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 21,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "is_window_legacy",
      "type": "boolean",
      "table": "orders",
      "schema": "public",
      "default": "false",
      "notNull": true,
      "identity": "",
      "position": 22,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "intended_date",
      "type": "date",
      "table": "orders",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 23,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "panel_users",
      "schema": "public",
      "default": "uuid_generate_v4()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "auth_user_id",
      "type": "uuid",
      "table": "panel_users",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "email",
      "type": "text",
      "table": "panel_users",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "panel_users",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "role",
      "type": "text",
      "table": "panel_users",
      "schema": "public",
      "default": "'owner'::text",
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "panel_users",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "panel_users",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "display_name",
      "type": "text",
      "table": "panel_users",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 8,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "payment_attempts",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "order_id",
      "type": "uuid",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "source_type",
      "type": "text",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "event_id",
      "type": "uuid",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "access_date",
      "type": "date",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "attempt_number",
      "type": "integer",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "provider",
      "type": "text",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "provider_operation",
      "type": "text",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "provider_attempt_ref",
      "type": "text",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 10,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "provider_transaction_id",
      "type": "text",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 11,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "provider_status",
      "type": "text",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 12,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "provider_response_code",
      "type": "text",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 13,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "amount_gs",
      "type": "bigint",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 14,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "currency",
      "type": "text",
      "table": "payment_attempts",
      "schema": "public",
      "default": "'PYG'::text",
      "notNull": true,
      "identity": "",
      "position": 15,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "provider_amount_text",
      "type": "text",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 16,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "status",
      "type": "text",
      "table": "payment_attempts",
      "schema": "public",
      "default": "'created'::text",
      "notNull": true,
      "identity": "",
      "position": 17,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "request_payload",
      "type": "jsonb",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 18,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "response_payload",
      "type": "jsonb",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 19,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "callback_payload",
      "type": "jsonb",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 20,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "last_error",
      "type": "text",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 21,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "manual_review_reason",
      "type": "text",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 22,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "initiated_at",
      "type": "timestamp with time zone",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 23,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "provider_ready_at",
      "type": "timestamp with time zone",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 24,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "confirmed_at",
      "type": "timestamp with time zone",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 25,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "rejected_at",
      "type": "timestamp with time zone",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 26,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "cancelled_at",
      "type": "timestamp with time zone",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 27,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "expired_at",
      "type": "timestamp with time zone",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 28,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "expires_at",
      "type": "timestamp with time zone",
      "table": "payment_attempts",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 29,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "payment_attempts",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 30,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "payment_attempts",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 31,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "payment_events",
      "schema": "public",
      "default": "uuid_generate_v4()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "order_id",
      "type": "uuid",
      "table": "payment_events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "transaction_id",
      "type": "text",
      "table": "payment_events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "status",
      "type": "text",
      "table": "payment_events",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "payload",
      "type": "jsonb",
      "table": "payment_events",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "payment_events",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "platform_admin_users",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "auth_user_id",
      "type": "uuid",
      "table": "platform_admin_users",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "email",
      "type": "text",
      "table": "platform_admin_users",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "role",
      "type": "text",
      "table": "platform_admin_users",
      "schema": "public",
      "default": "'support'::text",
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "active",
      "type": "boolean",
      "table": "platform_admin_users",
      "schema": "public",
      "default": "true",
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "platform_admin_users",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "platform_admin_users",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "profile_views",
      "schema": "public",
      "default": "uuid_generate_v4()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "profile_views",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "ip_address",
      "type": "text",
      "table": "profile_views",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "user_agent",
      "type": "text",
      "table": "profile_views",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "source",
      "type": "text",
      "table": "profile_views",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "profile_views",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "promos",
      "schema": "public",
      "default": "uuid_generate_v4()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "promos",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "title",
      "type": "text",
      "table": "promos",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "description",
      "type": "text",
      "table": "promos",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "image_url",
      "type": "text",
      "table": "promos",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "start_date",
      "type": "timestamp with time zone",
      "table": "promos",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "end_date",
      "type": "timestamp with time zone",
      "table": "promos",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "promos",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "promos",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "is_active",
      "type": "boolean",
      "table": "promos",
      "schema": "public",
      "default": "true",
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "sort_order",
      "type": "integer",
      "table": "promos",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 11,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "reservations",
      "schema": "public",
      "default": "uuid_generate_v4()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "reservations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "name",
      "type": "text",
      "table": "reservations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "last_name",
      "type": "text",
      "table": "reservations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "email",
      "type": "text",
      "table": "reservations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "phone",
      "type": "text",
      "table": "reservations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "date",
      "type": "timestamp with time zone",
      "table": "reservations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "guests",
      "type": "integer",
      "table": "reservations",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "status",
      "type": "text",
      "table": "reservations",
      "schema": "public",
      "default": "'en_revision'::text",
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "notes",
      "type": "text",
      "table": "reservations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 10,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "table_note",
      "type": "text",
      "table": "reservations",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 11,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "reservations",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 12,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "reservations",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 13,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "reviews",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "venue_id",
      "type": "uuid",
      "table": "reviews",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "venue_type",
      "type": "text",
      "table": "reviews",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "display_name",
      "type": "text",
      "table": "reviews",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "rating",
      "type": "integer",
      "table": "reviews",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "title",
      "type": "text",
      "table": "reviews",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 6,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "comment",
      "type": "text",
      "table": "reviews",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "reviews",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "fingerprint",
      "type": "text",
      "table": "reviews",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "ip_hash",
      "type": "text",
      "table": "reviews",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "user_agent",
      "type": "text",
      "table": "reviews",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 11,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "table_types",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "table_types",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "name",
      "type": "text",
      "table": "table_types",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "price",
      "type": "bigint",
      "table": "table_types",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "capacity",
      "type": "integer",
      "table": "table_types",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "includes",
      "type": "text",
      "table": "table_types",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 6,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "is_active",
      "type": "boolean",
      "table": "table_types",
      "schema": "public",
      "default": "true",
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "sort_order",
      "type": "integer",
      "table": "table_types",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "table_types",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "table_types",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 10,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "ticket_types",
      "schema": "public",
      "default": "gen_random_uuid()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "ticket_types",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "name",
      "type": "text",
      "table": "ticket_types",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "price",
      "type": "bigint",
      "table": "ticket_types",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "description",
      "type": "text",
      "table": "ticket_types",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 5,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "is_active",
      "type": "boolean",
      "table": "ticket_types",
      "schema": "public",
      "default": "true",
      "notNull": true,
      "identity": "",
      "position": 6,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "sort_order",
      "type": "integer",
      "table": "ticket_types",
      "schema": "public",
      "default": "0",
      "notNull": true,
      "identity": "",
      "position": 7,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "ticket_types",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 8,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "updated_at",
      "type": "timestamp with time zone",
      "table": "ticket_types",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 9,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "id",
      "type": "uuid",
      "table": "whatsapp_clicks",
      "schema": "public",
      "default": "uuid_generate_v4()",
      "notNull": true,
      "identity": "",
      "position": 1,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "local_id",
      "type": "uuid",
      "table": "whatsapp_clicks",
      "schema": "public",
      "default": null,
      "notNull": true,
      "identity": "",
      "position": 2,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "phone",
      "type": "text",
      "table": "whatsapp_clicks",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 3,
      "collation": "default",
      "generated": ""
    },
    {
      "acl": null,
      "name": "metadata",
      "type": "jsonb",
      "table": "whatsapp_clicks",
      "schema": "public",
      "default": null,
      "notNull": false,
      "identity": "",
      "position": 4,
      "collation": null,
      "generated": ""
    },
    {
      "acl": null,
      "name": "created_at",
      "type": "timestamp with time zone",
      "table": "whatsapp_clicks",
      "schema": "public",
      "default": "now()",
      "notNull": true,
      "identity": "",
      "position": 5,
      "collation": null,
      "generated": ""
    }
  ],
  "indexes": [
    {
      "name": "access_checkout_idempotency_keys_pkey",
      "ready": true,
      "table": "access_checkout_idempotency_keys",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_checkout_idempotency_keys_pkey ON public.access_checkout_idempotency_keys USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_checkout_idempotency_provider_operation_key_unique",
      "ready": true,
      "table": "access_checkout_idempotency_keys",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_checkout_idempotency_provider_operation_key_unique ON public.access_checkout_idempotency_keys USING btree (provider, provider_operation, idempotency_key)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_checkout_idempotency_created_at_desc",
      "ready": true,
      "table": "access_checkout_idempotency_keys",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_checkout_idempotency_created_at_desc ON public.access_checkout_idempotency_keys USING btree (created_at DESC)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_checkout_idempotency_expires_at",
      "ready": true,
      "table": "access_checkout_idempotency_keys",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_checkout_idempotency_expires_at ON public.access_checkout_idempotency_keys USING btree (expires_at)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_checkout_idempotency_order_id",
      "ready": true,
      "table": "access_checkout_idempotency_keys",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(order_id IS NOT NULL)",
      "definition": "CREATE INDEX idx_access_checkout_idempotency_order_id ON public.access_checkout_idempotency_keys USING btree (order_id) WHERE (order_id IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_checkout_idempotency_payment_attempt_id",
      "ready": true,
      "table": "access_checkout_idempotency_keys",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(payment_attempt_id IS NOT NULL)",
      "definition": "CREATE INDEX idx_access_checkout_idempotency_payment_attempt_id ON public.access_checkout_idempotency_keys USING btree (payment_attempt_id) WHERE (payment_attempt_id IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_checkout_idempotency_status_locked_until",
      "ready": true,
      "table": "access_checkout_idempotency_keys",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_checkout_idempotency_status_locked_until ON public.access_checkout_idempotency_keys USING btree (status, locked_until)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_email_delivery_admissions_attempt_ordinal_unique",
      "ready": true,
      "table": "access_email_delivery_admissions",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_email_delivery_admissions_attempt_ordinal_unique ON public.access_email_delivery_admissions USING btree (delivery_attempt_id, provider_call_ordinal)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_email_delivery_admissions_pkey",
      "ready": true,
      "table": "access_email_delivery_admissions",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_email_delivery_admissions_pkey ON public.access_email_delivery_admissions USING btree (admission_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_email_delivery_attempts_id_order_unique",
      "ready": true,
      "table": "access_email_delivery_attempts",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_email_delivery_attempts_id_order_unique ON public.access_email_delivery_attempts USING btree (id, order_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_email_delivery_attempts_idempotency_key_uidx",
      "ready": true,
      "table": "access_email_delivery_attempts",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_email_delivery_attempts_idempotency_key_uidx ON public.access_email_delivery_attempts USING btree (idempotency_key)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_email_delivery_attempts_live_generation_uidx",
      "ready": true,
      "table": "access_email_delivery_attempts",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": "(status = ANY (ARRAY['processing'::text, 'ambiguous'::text, 'accepted'::text]))",
      "definition": "CREATE UNIQUE INDEX access_email_delivery_attempts_live_generation_uidx ON public.access_email_delivery_attempts USING btree (order_id, generation) WHERE (status = ANY (ARRAY['processing'::text, 'ambiguous'::text, 'accepted'::text]))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_email_delivery_attempts_pkey",
      "ready": true,
      "table": "access_email_delivery_attempts",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_email_delivery_attempts_pkey ON public.access_email_delivery_attempts USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_email_delivery_attempts_provider_message_uidx",
      "ready": true,
      "table": "access_email_delivery_attempts",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": "(provider_message_id IS NOT NULL)",
      "definition": "CREATE UNIQUE INDEX access_email_delivery_attempts_provider_message_uidx ON public.access_email_delivery_attempts USING btree (provider, provider_message_id) WHERE (provider_message_id IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_email_delivery_attempts_order_generation_created",
      "ready": true,
      "table": "access_email_delivery_attempts",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_email_delivery_attempts_order_generation_created ON public.access_email_delivery_attempts USING btree (order_id, generation, created_at)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_entries_checkin_token_unique",
      "ready": true,
      "table": "access_entries",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_entries_checkin_token_unique ON public.access_entries USING btree (checkin_token)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_entries_order_item_unit_index_unique",
      "ready": true,
      "table": "access_entries",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_entries_order_item_unit_index_unique ON public.access_entries USING btree (order_item_id, unit_index)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_entries_pkey",
      "ready": true,
      "table": "access_entries",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_entries_pkey ON public.access_entries USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_entries_access_date_status_checkin",
      "ready": true,
      "table": "access_entries",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_entries_access_date_status_checkin ON public.access_entries USING btree (access_date, status, checkin_status)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_entries_event_order_id",
      "ready": true,
      "table": "access_entries",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(event_id IS NOT NULL)",
      "definition": "CREATE INDEX idx_access_entries_event_order_id ON public.access_entries USING btree (event_id, order_id) WHERE (event_id IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_entries_event_order_item_id",
      "ready": true,
      "table": "access_entries",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(event_id IS NOT NULL)",
      "definition": "CREATE INDEX idx_access_entries_event_order_item_id ON public.access_entries USING btree (event_id, order_item_id) WHERE (event_id IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_entries_event_status_checkin_created_at",
      "ready": true,
      "table": "access_entries",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(event_id IS NOT NULL)",
      "definition": "CREATE INDEX idx_access_entries_event_status_checkin_created_at ON public.access_entries USING btree (event_id, status, checkin_status, created_at DESC) WHERE (event_id IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_entries_event_ticket_type_id",
      "ready": true,
      "table": "access_entries",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(event_id IS NOT NULL)",
      "definition": "CREATE INDEX idx_access_entries_event_ticket_type_id ON public.access_entries USING btree (event_id, access_ticket_type_id) WHERE (event_id IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_entries_lower_attendee_email",
      "ready": true,
      "table": "access_entries",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_entries_lower_attendee_email ON public.access_entries USING btree (lower(TRIM(BOTH FROM attendee_email)))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_entries_order_id",
      "ready": true,
      "table": "access_entries",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_entries_order_id ON public.access_entries USING btree (order_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_entries_order_item_id",
      "ready": true,
      "table": "access_entries",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_entries_order_item_id ON public.access_entries USING btree (order_item_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_entries_ticket_type_access_date",
      "ready": true,
      "table": "access_entries",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_entries_ticket_type_access_date ON public.access_entries USING btree (access_ticket_type_id, access_date)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_auth_id_order_entries_unique",
      "ready": true,
      "table": "access_order_fulfillment_authorizations",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_auth_id_order_entries_unique ON public.access_order_fulfillment_authorizations USING btree (authorization_id, order_id, authorized_expected_entry_count)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_auth_id_order_revision_unique",
      "ready": true,
      "table": "access_order_fulfillment_authorizations",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_auth_id_order_revision_unique ON public.access_order_fulfillment_authorizations USING btree (authorization_id, order_id, authorized_item_set_revision)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_auth_order_unique",
      "ready": true,
      "table": "access_order_fulfillment_authorizations",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_auth_order_unique ON public.access_order_fulfillment_authorizations USING btree (order_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_auth_pkey",
      "ready": true,
      "table": "access_order_fulfillment_authorizations",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_auth_pkey ON public.access_order_fulfillment_authorizations USING btree (authorization_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_auth_event_kind_authorized_at",
      "ready": true,
      "table": "access_order_fulfillment_authorizations",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(event_id IS NOT NULL)",
      "definition": "CREATE INDEX idx_access_auth_event_kind_authorized_at ON public.access_order_fulfillment_authorizations USING btree (event_id, fulfillment_authorization_kind, fulfillment_authorized_at DESC) WHERE (event_id IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_auth_payment_order",
      "ready": true,
      "table": "access_order_fulfillment_authorizations",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(payment_attempt_id IS NOT NULL)",
      "definition": "CREATE INDEX idx_access_auth_payment_order ON public.access_order_fulfillment_authorizations USING btree (payment_attempt_id, order_id) WHERE (payment_attempt_id IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_order_fulfillments_pkey",
      "ready": true,
      "table": "access_order_fulfillments",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_order_fulfillments_pkey ON public.access_order_fulfillments USING btree (order_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_fulfillments_authorization",
      "ready": true,
      "table": "access_order_fulfillments",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(authorization_id IS NOT NULL)",
      "definition": "CREATE INDEX idx_access_fulfillments_authorization ON public.access_order_fulfillments USING btree (authorization_id, order_id) WHERE (authorization_id IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_order_fulfillments_approved_attempt",
      "ready": true,
      "table": "access_order_fulfillments",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_order_fulfillments_approved_attempt ON public.access_order_fulfillments USING btree (approved_payment_attempt_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_order_fulfillments_email_due",
      "ready": true,
      "table": "access_order_fulfillments",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "((issuance_status = 'complete'::text) AND (email_status = ANY (ARRAY['pending'::text, 'failed'::text])))",
      "definition": "CREATE INDEX idx_access_order_fulfillments_email_due ON public.access_order_fulfillments USING btree (email_next_attempt_at, order_id) WHERE ((issuance_status = 'complete'::text) AND (email_status = ANY (ARRAY['pending'::text, 'failed'::text])))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_order_fulfillments_issuance_due",
      "ready": true,
      "table": "access_order_fulfillments",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(issuance_status = ANY (ARRAY['pending'::text, 'partial'::text]))",
      "definition": "CREATE INDEX idx_access_order_fulfillments_issuance_due ON public.access_order_fulfillments USING btree (issuance_next_attempt_at, order_id) WHERE (issuance_status = ANY (ARRAY['pending'::text, 'partial'::text]))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_order_fulfillments_lease_expiry",
      "ready": true,
      "table": "access_order_fulfillments",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(reconcile_lease_token IS NOT NULL)",
      "definition": "CREATE INDEX idx_access_order_fulfillments_lease_expiry ON public.access_order_fulfillments USING btree (reconcile_lease_expires_at, order_id) WHERE (reconcile_lease_token IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_order_items_entry_alignment_unique",
      "ready": true,
      "table": "access_order_items",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_order_items_entry_alignment_unique ON public.access_order_items USING btree (id, order_id, access_ticket_type_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_order_items_id_event_id_unique",
      "ready": true,
      "table": "access_order_items",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_order_items_id_event_id_unique ON public.access_order_items USING btree (id, event_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_order_items_id_local_id_unique",
      "ready": true,
      "table": "access_order_items",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_order_items_id_local_id_unique ON public.access_order_items USING btree (id, local_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_order_items_id_quantity_unique",
      "ready": true,
      "table": "access_order_items",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_order_items_id_quantity_unique ON public.access_order_items USING btree (id, quantity)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_order_items_order_ticket_type_unique",
      "ready": true,
      "table": "access_order_items",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_order_items_order_ticket_type_unique ON public.access_order_items USING btree (order_id, access_ticket_type_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_order_items_pkey",
      "ready": true,
      "table": "access_order_items",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_order_items_pkey ON public.access_order_items USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_order_items_access_ticket_type_id",
      "ready": true,
      "table": "access_order_items",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_order_items_access_ticket_type_id ON public.access_order_items USING btree (access_ticket_type_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_order_items_event_order_id",
      "ready": true,
      "table": "access_order_items",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(event_id IS NOT NULL)",
      "definition": "CREATE INDEX idx_access_order_items_event_order_id ON public.access_order_items USING btree (event_id, order_id) WHERE (event_id IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_order_items_event_ticket_type_id",
      "ready": true,
      "table": "access_order_items",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(event_id IS NOT NULL)",
      "definition": "CREATE INDEX idx_access_order_items_event_ticket_type_id ON public.access_order_items USING btree (event_id, access_ticket_type_id) WHERE (event_id IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_order_items_order_id",
      "ready": true,
      "table": "access_order_items",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_order_items_order_id ON public.access_order_items USING btree (order_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_orders_auth_pointer_unique",
      "ready": true,
      "table": "access_orders",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_orders_auth_pointer_unique ON public.access_orders USING btree (id, fulfillment_authorization_id, authorized_item_set_revision)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_orders_id_access_date_unique",
      "ready": true,
      "table": "access_orders",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_orders_id_access_date_unique ON public.access_orders USING btree (id, access_date)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_orders_id_amount_currency_unique",
      "ready": true,
      "table": "access_orders",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_orders_id_amount_currency_unique ON public.access_orders USING btree (id, amount_gs, currency)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_orders_id_event_id_unique",
      "ready": true,
      "table": "access_orders",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_orders_id_event_id_unique ON public.access_orders USING btree (id, event_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_orders_id_local_id_unique",
      "ready": true,
      "table": "access_orders",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_orders_id_local_id_unique ON public.access_orders USING btree (id, local_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_orders_pkey",
      "ready": true,
      "table": "access_orders",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_orders_pkey ON public.access_orders USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_orders_public_ref_unique",
      "ready": true,
      "table": "access_orders",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_orders_public_ref_unique ON public.access_orders USING btree (public_ref)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_orders_authorization_pointer",
      "ready": true,
      "table": "access_orders",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(fulfillment_authorization_id IS NOT NULL)",
      "definition": "CREATE INDEX idx_access_orders_authorization_pointer ON public.access_orders USING btree (fulfillment_authorization_id, id, authorized_item_set_revision) WHERE (fulfillment_authorization_id IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_orders_event_access_date_status",
      "ready": true,
      "table": "access_orders",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(source_type = 'event'::text)",
      "definition": "CREATE INDEX idx_access_orders_event_access_date_status ON public.access_orders USING btree (event_id, access_date, status) WHERE (source_type = 'event'::text)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_orders_local_access_date_status",
      "ready": true,
      "table": "access_orders",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(source_type = 'local'::text)",
      "definition": "CREATE INDEX idx_access_orders_local_access_date_status ON public.access_orders USING btree (local_id, access_date, status) WHERE (source_type = 'local'::text)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_orders_lower_buyer_email",
      "ready": true,
      "table": "access_orders",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_orders_lower_buyer_email ON public.access_orders USING btree (lower(TRIM(BOTH FROM buyer_email)))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_orders_origin_idempotency_unique",
      "ready": true,
      "table": "access_orders",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": "(origin_idempotency_key IS NOT NULL)",
      "definition": "CREATE UNIQUE INDEX idx_access_orders_origin_idempotency_unique ON public.access_orders USING btree (event_id, order_source, origin_idempotency_key) WHERE (origin_idempotency_key IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_orders_status_expires_at",
      "ready": true,
      "table": "access_orders",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_orders_status_expires_at ON public.access_orders USING btree (status, expires_at)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_stock_limits_pkey",
      "ready": true,
      "table": "access_stock_limits",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_stock_limits_pkey ON public.access_stock_limits USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_stock_limits_ticket_type_date_unique",
      "ready": true,
      "table": "access_stock_limits",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_stock_limits_ticket_type_date_unique ON public.access_stock_limits USING btree (access_ticket_type_id, access_date)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_stock_limits_event_access_date",
      "ready": true,
      "table": "access_stock_limits",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(source_type = 'event'::text)",
      "definition": "CREATE INDEX idx_access_stock_limits_event_access_date ON public.access_stock_limits USING btree (event_id, access_date) WHERE (source_type = 'event'::text)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_stock_limits_local_access_date",
      "ready": true,
      "table": "access_stock_limits",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(source_type = 'local'::text)",
      "definition": "CREATE INDEX idx_access_stock_limits_local_access_date ON public.access_stock_limits USING btree (local_id, access_date) WHERE (source_type = 'local'::text)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_stock_reservations_order_item_unique",
      "ready": true,
      "table": "access_stock_reservations",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_stock_reservations_order_item_unique ON public.access_stock_reservations USING btree (order_item_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_stock_reservations_pkey",
      "ready": true,
      "table": "access_stock_reservations",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_stock_reservations_pkey ON public.access_stock_reservations USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_stock_reservations_event_date_status",
      "ready": true,
      "table": "access_stock_reservations",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(source_type = 'event'::text)",
      "definition": "CREATE INDEX idx_access_stock_reservations_event_date_status ON public.access_stock_reservations USING btree (event_id, access_date, status) WHERE (source_type = 'event'::text)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_stock_reservations_local_date_status",
      "ready": true,
      "table": "access_stock_reservations",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(source_type = 'local'::text)",
      "definition": "CREATE INDEX idx_access_stock_reservations_local_date_status ON public.access_stock_reservations USING btree (local_id, access_date, status) WHERE (source_type = 'local'::text)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_stock_reservations_order_id",
      "ready": true,
      "table": "access_stock_reservations",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_stock_reservations_order_id ON public.access_stock_reservations USING btree (order_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_stock_reservations_status_expires_at",
      "ready": true,
      "table": "access_stock_reservations",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_stock_reservations_status_expires_at ON public.access_stock_reservations USING btree (status, expires_at)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_stock_reservations_ticket_date_status_expires",
      "ready": true,
      "table": "access_stock_reservations",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_stock_reservations_ticket_date_status_expires ON public.access_stock_reservations USING btree (access_ticket_type_id, access_date, status, expires_at)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_ticket_availability_exceptions_pkey",
      "ready": true,
      "table": "access_ticket_availability_exceptions",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_ticket_availability_exceptions_pkey ON public.access_ticket_availability_exceptions USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_ticket_availability_exceptions_active_ticket_date_un",
      "ready": true,
      "table": "access_ticket_availability_exceptions",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": "((active = true) AND (deleted_at IS NULL))",
      "definition": "CREATE UNIQUE INDEX idx_access_ticket_availability_exceptions_active_ticket_date_un ON public.access_ticket_availability_exceptions USING btree (access_ticket_type_id, access_date) WHERE ((active = true) AND (deleted_at IS NULL))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_ticket_availability_exceptions_event_ticket_date",
      "ready": true,
      "table": "access_ticket_availability_exceptions",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "((source_type = 'event'::text) AND (deleted_at IS NULL))",
      "definition": "CREATE INDEX idx_access_ticket_availability_exceptions_event_ticket_date ON public.access_ticket_availability_exceptions USING btree (event_id, access_ticket_type_id, access_date) WHERE ((source_type = 'event'::text) AND (deleted_at IS NULL))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_ticket_availability_exceptions_local_ticket_date",
      "ready": true,
      "table": "access_ticket_availability_exceptions",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "((source_type = 'local'::text) AND (deleted_at IS NULL))",
      "definition": "CREATE INDEX idx_access_ticket_availability_exceptions_local_ticket_date ON public.access_ticket_availability_exceptions USING btree (local_id, access_ticket_type_id, access_date) WHERE ((source_type = 'local'::text) AND (deleted_at IS NULL))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_ticket_availability_rule_weekdays_pkey",
      "ready": true,
      "table": "access_ticket_availability_rule_weekdays",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_ticket_availability_rule_weekdays_pkey ON public.access_ticket_availability_rule_weekdays USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_ticket_availability_rule_weekdays_rule_weekday_unique",
      "ready": true,
      "table": "access_ticket_availability_rule_weekdays",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_ticket_availability_rule_weekdays_rule_weekday_unique ON public.access_ticket_availability_rule_weekdays USING btree (rule_id, iso_weekday)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_ticket_availability_rule_weekdays_rule_id",
      "ready": true,
      "table": "access_ticket_availability_rule_weekdays",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_access_ticket_availability_rule_weekdays_rule_id ON public.access_ticket_availability_rule_weekdays USING btree (rule_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_ticket_availability_rules_pkey",
      "ready": true,
      "table": "access_ticket_availability_rules",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_ticket_availability_rules_pkey ON public.access_ticket_availability_rules USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_ticket_availability_rules_active_ticket_unique",
      "ready": true,
      "table": "access_ticket_availability_rules",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": "((active = true) AND (deleted_at IS NULL))",
      "definition": "CREATE UNIQUE INDEX idx_access_ticket_availability_rules_active_ticket_unique ON public.access_ticket_availability_rules USING btree (access_ticket_type_id) WHERE ((active = true) AND (deleted_at IS NULL))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_ticket_availability_rules_event_ticket_active_range",
      "ready": true,
      "table": "access_ticket_availability_rules",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "((source_type = 'event'::text) AND (deleted_at IS NULL))",
      "definition": "CREATE INDEX idx_access_ticket_availability_rules_event_ticket_active_range ON public.access_ticket_availability_rules USING btree (event_id, access_ticket_type_id, active, valid_from, valid_to) WHERE ((source_type = 'event'::text) AND (deleted_at IS NULL))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_ticket_availability_rules_local_ticket_active_range",
      "ready": true,
      "table": "access_ticket_availability_rules",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "((source_type = 'local'::text) AND (deleted_at IS NULL))",
      "definition": "CREATE INDEX idx_access_ticket_availability_rules_local_ticket_active_range ON public.access_ticket_availability_rules USING btree (local_id, access_ticket_type_id, active, valid_from, valid_to) WHERE ((source_type = 'local'::text) AND (deleted_at IS NULL))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_ticket_types_event_product_batch_unique",
      "ready": true,
      "table": "access_ticket_types",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_ticket_types_event_product_batch_unique ON public.access_ticket_types USING btree (event_id, event_product_code, commercial_batch_code)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_ticket_types_id_event_id_unique",
      "ready": true,
      "table": "access_ticket_types",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_ticket_types_id_event_id_unique ON public.access_ticket_types USING btree (id, event_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_ticket_types_id_local_id_unique",
      "ready": true,
      "table": "access_ticket_types",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_ticket_types_id_local_id_unique ON public.access_ticket_types USING btree (id, local_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "access_ticket_types_pkey",
      "ready": true,
      "table": "access_ticket_types",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX access_ticket_types_pkey ON public.access_ticket_types USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_ticket_types_event_active_name_unique",
      "ready": true,
      "table": "access_ticket_types",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": "((source_type = 'event'::text) AND (active = true))",
      "definition": "CREATE UNIQUE INDEX idx_access_ticket_types_event_active_name_unique ON public.access_ticket_types USING btree (event_id, lower(TRIM(BOTH FROM name))) WHERE ((source_type = 'event'::text) AND (active = true))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_ticket_types_event_active_sort",
      "ready": true,
      "table": "access_ticket_types",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(source_type = 'event'::text)",
      "definition": "CREATE INDEX idx_access_ticket_types_event_active_sort ON public.access_ticket_types USING btree (event_id, active, sort_order) WHERE (source_type = 'event'::text)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_ticket_types_local_active_name_unique",
      "ready": true,
      "table": "access_ticket_types",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": "((source_type = 'local'::text) AND (active = true))",
      "definition": "CREATE UNIQUE INDEX idx_access_ticket_types_local_active_name_unique ON public.access_ticket_types USING btree (local_id, lower(TRIM(BOTH FROM name))) WHERE ((source_type = 'local'::text) AND (active = true))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_access_ticket_types_local_active_sort",
      "ready": true,
      "table": "access_ticket_types",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(source_type = 'local'::text)",
      "definition": "CREATE INDEX idx_access_ticket_types_local_active_sort ON public.access_ticket_types USING btree (local_id, active, sort_order) WHERE (source_type = 'local'::text)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "event_activity_events_pkey",
      "ready": true,
      "table": "event_activity_events",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX event_activity_events_pkey ON public.event_activity_events USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_activity_events_action_created",
      "ready": true,
      "table": "event_activity_events",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_activity_events_action_created ON public.event_activity_events USING btree (event_id, action, created_at DESC)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_activity_events_entity_type_created",
      "ready": true,
      "table": "event_activity_events",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_activity_events_entity_type_created ON public.event_activity_events USING btree (event_id, entity_type, created_at DESC)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_activity_events_entry_created",
      "ready": true,
      "table": "event_activity_events",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_activity_events_entry_created ON public.event_activity_events USING btree (event_id, event_order_entry_id, created_at DESC)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_activity_events_event_created",
      "ready": true,
      "table": "event_activity_events",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_activity_events_event_created ON public.event_activity_events USING btree (event_id, created_at DESC)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_activity_events_order_created",
      "ready": true,
      "table": "event_activity_events",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_activity_events_order_created ON public.event_activity_events USING btree (event_id, event_order_id, created_at DESC)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_activity_events_source_created",
      "ready": true,
      "table": "event_activity_events",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_activity_events_source_created ON public.event_activity_events USING btree (event_id, source, created_at DESC)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_activity_events_ticket_type_created",
      "ready": true,
      "table": "event_activity_events",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_activity_events_ticket_type_created ON public.event_activity_events USING btree (event_id, event_ticket_type_id, created_at DESC)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "event_order_entries_id_event_id_key",
      "ready": true,
      "table": "event_order_entries",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX event_order_entries_id_event_id_key ON public.event_order_entries USING btree (id, event_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "event_order_entries_pkey",
      "ready": true,
      "table": "event_order_entries",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX event_order_entries_pkey ON public.event_order_entries USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_order_entries_checkin_token_unique",
      "ready": true,
      "table": "event_order_entries",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX idx_event_order_entries_checkin_token_unique ON public.event_order_entries USING btree (checkin_token)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_order_entries_event_attendee_document",
      "ready": true,
      "table": "event_order_entries",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_order_entries_event_attendee_document ON public.event_order_entries USING btree (event_id, TRIM(BOTH FROM attendee_document))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_order_entries_event_attendee_email",
      "ready": true,
      "table": "event_order_entries",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_order_entries_event_attendee_email ON public.event_order_entries USING btree (event_id, lower(TRIM(BOTH FROM attendee_email)))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_order_entries_event_checkin_status",
      "ready": true,
      "table": "event_order_entries",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_order_entries_event_checkin_status ON public.event_order_entries USING btree (event_id, checkin_status)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_order_entries_event_order_item",
      "ready": true,
      "table": "event_order_entries",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_order_entries_event_order_item ON public.event_order_entries USING btree (event_id, event_order_item_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_order_entries_event_ticket_type",
      "ready": true,
      "table": "event_order_entries",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_order_entries_event_ticket_type ON public.event_order_entries USING btree (event_id, event_ticket_type_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "event_order_items_entry_alignment_key",
      "ready": true,
      "table": "event_order_items",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX event_order_items_entry_alignment_key ON public.event_order_items USING btree (id, event_id, event_order_id, event_ticket_type_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "event_order_items_id_event_id_key",
      "ready": true,
      "table": "event_order_items",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX event_order_items_id_event_id_key ON public.event_order_items USING btree (id, event_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "event_order_items_pkey",
      "ready": true,
      "table": "event_order_items",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX event_order_items_pkey ON public.event_order_items USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_order_items_event_created",
      "ready": true,
      "table": "event_order_items",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_order_items_event_created ON public.event_order_items USING btree (event_id, created_at DESC)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_order_items_event_order",
      "ready": true,
      "table": "event_order_items",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_order_items_event_order ON public.event_order_items USING btree (event_id, event_order_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_order_items_event_ticket_type",
      "ready": true,
      "table": "event_order_items",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_order_items_event_ticket_type ON public.event_order_items USING btree (event_id, event_ticket_type_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "event_orders_id_event_id_key",
      "ready": true,
      "table": "event_orders",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX event_orders_id_event_id_key ON public.event_orders USING btree (id, event_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "event_orders_pkey",
      "ready": true,
      "table": "event_orders",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX event_orders_pkey ON public.event_orders USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_orders_event_created",
      "ready": true,
      "table": "event_orders",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_orders_event_created ON public.event_orders USING btree (event_id, created_at DESC)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "event_panel_users_pkey",
      "ready": true,
      "table": "event_panel_users",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX event_panel_users_pkey ON public.event_panel_users USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_panel_users_event_auth_user_unique",
      "ready": true,
      "table": "event_panel_users",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX idx_event_panel_users_event_auth_user_unique ON public.event_panel_users USING btree (event_id, auth_user_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "event_ticket_types_id_event_id_key",
      "ready": true,
      "table": "event_ticket_types",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX event_ticket_types_id_event_id_key ON public.event_ticket_types USING btree (id, event_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "event_ticket_types_pkey",
      "ready": true,
      "table": "event_ticket_types",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX event_ticket_types_pkey ON public.event_ticket_types USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_ticket_types_event_id",
      "ready": true,
      "table": "event_ticket_types",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_ticket_types_event_id ON public.event_ticket_types USING btree (event_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_ticket_types_event_lower_name_unique",
      "ready": true,
      "table": "event_ticket_types",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX idx_event_ticket_types_event_lower_name_unique ON public.event_ticket_types USING btree (event_id, lower(TRIM(BOTH FROM name)))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_event_ticket_types_event_sales_unit",
      "ready": true,
      "table": "event_ticket_types",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_event_ticket_types_event_sales_unit ON public.event_ticket_types USING btree (event_id, sales_unit_type)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "events_pkey",
      "ready": true,
      "table": "events",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX events_pkey ON public.events USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_events_slug_unique",
      "ready": true,
      "table": "events",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX idx_events_slug_unique ON public.events USING btree (lower(TRIM(BOTH FROM slug)))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "events_public_pkey",
      "ready": true,
      "table": "events_public",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX events_public_pkey ON public.events_public USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_events_public_local_id",
      "ready": true,
      "table": "events_public",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_events_public_local_id ON public.events_public USING btree (local_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_events_public_type",
      "ready": true,
      "table": "events_public",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_events_public_type ON public.events_public USING btree (type)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_local_daily_ops_day",
      "ready": true,
      "table": "local_daily_ops",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_local_daily_ops_day ON public.local_daily_ops USING btree (day)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_local_daily_ops_local_id",
      "ready": true,
      "table": "local_daily_ops",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_local_daily_ops_local_id ON public.local_daily_ops USING btree (local_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "local_daily_ops_local_id_day_key",
      "ready": true,
      "table": "local_daily_ops",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX local_daily_ops_local_id_day_key ON public.local_daily_ops USING btree (local_id, day)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "local_daily_ops_pkey",
      "ready": true,
      "table": "local_daily_ops",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX local_daily_ops_pkey ON public.local_daily_ops USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_locals_gallery",
      "ready": true,
      "table": "locals",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_locals_gallery ON public.locals USING gin (gallery)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "locals_pkey",
      "ready": true,
      "table": "locals",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX locals_pkey ON public.locals USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "locals_slug_key",
      "ready": true,
      "table": "locals",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX locals_slug_key ON public.locals USING btree (slug)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_operational_activity_events_entity",
      "ready": true,
      "table": "operational_activity_events",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_operational_activity_events_entity ON public.operational_activity_events USING btree (local_id, entity_type, entity_id, created_at DESC)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_operational_activity_events_local_created",
      "ready": true,
      "table": "operational_activity_events",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_operational_activity_events_local_created ON public.operational_activity_events USING btree (local_id, created_at DESC)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_operational_activity_events_type_created",
      "ready": true,
      "table": "operational_activity_events",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_operational_activity_events_type_created ON public.operational_activity_events USING btree (local_id, event_type, created_at DESC)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "operational_activity_events_pkey",
      "ready": true,
      "table": "operational_activity_events",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX operational_activity_events_pkey ON public.operational_activity_events USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_orders_checkin_token",
      "ready": true,
      "table": "orders",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_orders_checkin_token ON public.orders USING btree (checkin_token)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_orders_created_at",
      "ready": true,
      "table": "orders",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_orders_created_at ON public.orders USING btree (created_at)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_orders_customer_email",
      "ready": true,
      "table": "orders",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_orders_customer_email ON public.orders USING btree (customer_email)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_orders_local_id",
      "ready": true,
      "table": "orders",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_orders_local_id ON public.orders USING btree (local_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_orders_local_intended_date",
      "ready": true,
      "table": "orders",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_orders_local_intended_date ON public.orders USING btree (local_id, intended_date)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_orders_local_pending_window",
      "ready": true,
      "table": "orders",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "((used_at IS NULL) AND (valid_to IS NOT NULL))",
      "definition": "CREATE INDEX idx_orders_local_pending_window ON public.orders USING btree (local_id, valid_to) WHERE ((used_at IS NULL) AND (valid_to IS NOT NULL))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_orders_local_valid_window",
      "ready": true,
      "table": "orders",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_orders_local_valid_window ON public.orders USING btree (local_id, valid_from, valid_to)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_orders_status",
      "ready": true,
      "table": "orders",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_orders_status ON public.orders USING btree (status)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "orders_checkin_token_key",
      "ready": true,
      "table": "orders",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX orders_checkin_token_key ON public.orders USING btree (checkin_token)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "orders_pkey",
      "ready": true,
      "table": "orders",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX orders_pkey ON public.orders USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_panel_users_auth_user_id",
      "ready": true,
      "table": "panel_users",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_panel_users_auth_user_id ON public.panel_users USING btree (auth_user_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_panel_users_email",
      "ready": true,
      "table": "panel_users",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_panel_users_email ON public.panel_users USING btree (email)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_panel_users_local_id",
      "ready": true,
      "table": "panel_users",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_panel_users_local_id ON public.panel_users USING btree (local_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "panel_users_auth_user_id_key",
      "ready": true,
      "table": "panel_users",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX panel_users_auth_user_id_key ON public.panel_users USING btree (auth_user_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "panel_users_pkey",
      "ready": true,
      "table": "panel_users",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX panel_users_pkey ON public.panel_users USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_payment_attempts_blocking_provider_operation_unique",
      "ready": true,
      "table": "payment_attempts",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": "(status = ANY (ARRAY['created'::text, 'provider_ready'::text, 'pending_confirmation'::text, 'approved'::text, 'manual_review'::text]))",
      "definition": "CREATE UNIQUE INDEX idx_payment_attempts_blocking_provider_operation_unique ON public.payment_attempts USING btree (order_id, provider, provider_operation) WHERE (status = ANY (ARRAY['created'::text, 'provider_ready'::text, 'pending_confirmation'::text, 'approved'::text, 'manual_review'::text]))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_payment_attempts_created_at_desc",
      "ready": true,
      "table": "payment_attempts",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_payment_attempts_created_at_desc ON public.payment_attempts USING btree (created_at DESC)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_payment_attempts_event_access_date_status",
      "ready": true,
      "table": "payment_attempts",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(source_type = 'event'::text)",
      "definition": "CREATE INDEX idx_payment_attempts_event_access_date_status ON public.payment_attempts USING btree (event_id, access_date, status) WHERE (source_type = 'event'::text)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_payment_attempts_local_access_date_status",
      "ready": true,
      "table": "payment_attempts",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(source_type = 'local'::text)",
      "definition": "CREATE INDEX idx_payment_attempts_local_access_date_status ON public.payment_attempts USING btree (local_id, access_date, status) WHERE (source_type = 'local'::text)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_payment_attempts_order_id",
      "ready": true,
      "table": "payment_attempts",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_payment_attempts_order_id ON public.payment_attempts USING btree (order_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_payment_attempts_provider_attempt_ref_unique",
      "ready": true,
      "table": "payment_attempts",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": "(provider_attempt_ref IS NOT NULL)",
      "definition": "CREATE UNIQUE INDEX idx_payment_attempts_provider_attempt_ref_unique ON public.payment_attempts USING btree (provider, provider_operation, provider_attempt_ref) WHERE (provider_attempt_ref IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_payment_attempts_provider_operation_status",
      "ready": true,
      "table": "payment_attempts",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_payment_attempts_provider_operation_status ON public.payment_attempts USING btree (provider, provider_operation, status)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_payment_attempts_provider_transaction_unique",
      "ready": true,
      "table": "payment_attempts",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": "(provider_transaction_id IS NOT NULL)",
      "definition": "CREATE UNIQUE INDEX idx_payment_attempts_provider_transaction_unique ON public.payment_attempts USING btree (provider, provider_operation, provider_transaction_id) WHERE (provider_transaction_id IS NOT NULL)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_payment_attempts_status_expires_at",
      "ready": true,
      "table": "payment_attempts",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_payment_attempts_status_expires_at ON public.payment_attempts USING btree (status, expires_at)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "payment_attempts_id_order_event_unique",
      "ready": true,
      "table": "payment_attempts",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX payment_attempts_id_order_event_unique ON public.payment_attempts USING btree (id, order_id, event_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "payment_attempts_id_order_id_unique",
      "ready": true,
      "table": "payment_attempts",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX payment_attempts_id_order_id_unique ON public.payment_attempts USING btree (id, order_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "payment_attempts_id_order_local_unique",
      "ready": true,
      "table": "payment_attempts",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX payment_attempts_id_order_local_unique ON public.payment_attempts USING btree (id, order_id, local_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "payment_attempts_order_attempt_number_unique",
      "ready": true,
      "table": "payment_attempts",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX payment_attempts_order_attempt_number_unique ON public.payment_attempts USING btree (order_id, attempt_number)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "payment_attempts_pkey",
      "ready": true,
      "table": "payment_attempts",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX payment_attempts_pkey ON public.payment_attempts USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_payment_events_transaction_id",
      "ready": true,
      "table": "payment_events",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_payment_events_transaction_id ON public.payment_events USING btree (transaction_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "payment_events_pkey",
      "ready": true,
      "table": "payment_events",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX payment_events_pkey ON public.payment_events USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "payment_events_transaction_id_key",
      "ready": true,
      "table": "payment_events",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX payment_events_transaction_id_key ON public.payment_events USING btree (transaction_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_platform_admin_users_active_role",
      "ready": true,
      "table": "platform_admin_users",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_platform_admin_users_active_role ON public.platform_admin_users USING btree (active, role)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_platform_admin_users_lower_email_unique",
      "ready": true,
      "table": "platform_admin_users",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX idx_platform_admin_users_lower_email_unique ON public.platform_admin_users USING btree (lower(TRIM(BOTH FROM email)))",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "platform_admin_users_auth_user_id_unique",
      "ready": true,
      "table": "platform_admin_users",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX platform_admin_users_auth_user_id_unique ON public.platform_admin_users USING btree (auth_user_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "platform_admin_users_pkey",
      "ready": true,
      "table": "platform_admin_users",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX platform_admin_users_pkey ON public.platform_admin_users USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_profile_views_local_id",
      "ready": true,
      "table": "profile_views",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_profile_views_local_id ON public.profile_views USING btree (local_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "profile_views_pkey",
      "ready": true,
      "table": "profile_views",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX profile_views_pkey ON public.profile_views USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_promos_local_active_sort",
      "ready": true,
      "table": "promos",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_promos_local_active_sort ON public.promos USING btree (local_id, is_active, sort_order)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_promos_local_id",
      "ready": true,
      "table": "promos",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_promos_local_id ON public.promos USING btree (local_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "promos_pkey",
      "ready": true,
      "table": "promos",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX promos_pkey ON public.promos USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_reservations_local_id",
      "ready": true,
      "table": "reservations",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_reservations_local_id ON public.reservations USING btree (local_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_reservations_status",
      "ready": true,
      "table": "reservations",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_reservations_status ON public.reservations USING btree (status)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "reservations_pkey",
      "ready": true,
      "table": "reservations",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX reservations_pkey ON public.reservations USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_reviews_fingerprint_created_at",
      "ready": true,
      "table": "reviews",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_reviews_fingerprint_created_at ON public.reviews USING btree (fingerprint, created_at DESC)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_reviews_venue_created_at",
      "ready": true,
      "table": "reviews",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_reviews_venue_created_at ON public.reviews USING btree (venue_id, created_at DESC)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "reviews_pkey",
      "ready": true,
      "table": "reviews",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX reviews_pkey ON public.reviews USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_table_types_active",
      "ready": true,
      "table": "table_types",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(is_active = true)",
      "definition": "CREATE INDEX idx_table_types_active ON public.table_types USING btree (local_id, is_active) WHERE (is_active = true)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_table_types_local_id",
      "ready": true,
      "table": "table_types",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_table_types_local_id ON public.table_types USING btree (local_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "table_types_pkey",
      "ready": true,
      "table": "table_types",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX table_types_pkey ON public.table_types USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_ticket_types_active",
      "ready": true,
      "table": "ticket_types",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": "(is_active = true)",
      "definition": "CREATE INDEX idx_ticket_types_active ON public.ticket_types USING btree (local_id, is_active) WHERE (is_active = true)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_ticket_types_local_id",
      "ready": true,
      "table": "ticket_types",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_ticket_types_local_id ON public.ticket_types USING btree (local_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "ticket_types_pkey",
      "ready": true,
      "table": "ticket_types",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX ticket_types_pkey ON public.ticket_types USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "idx_whatsapp_clicks_local_id",
      "ready": true,
      "table": "whatsapp_clicks",
      "valid": true,
      "schema": "public",
      "unique": false,
      "primary": false,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE INDEX idx_whatsapp_clicks_local_id ON public.whatsapp_clicks USING btree (local_id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    },
    {
      "name": "whatsapp_clicks_pkey",
      "ready": true,
      "table": "whatsapp_clicks",
      "valid": true,
      "schema": "public",
      "unique": true,
      "primary": true,
      "immediate": true,
      "predicate": null,
      "definition": "CREATE UNIQUE INDEX whatsapp_clicks_pkey ON public.whatsapp_clicks USING btree (id)",
      "replicaIdentity": false,
      "nullsNotDistinct": false
    }
  ],
  "schemas": [
    {
      "acl": "{pg_database_owner=UC/pg_database_owner,=U/pg_database_owner}",
      "name": "public",
      "owner": "pg_database_owner"
    }
  ],
  "policies": [
    {
      "name": "events_public_insert_backend_only",
      "roles": [
        "anon",
        "authenticated"
      ],
      "table": "events_public",
      "using": null,
      "schema": "public",
      "command": "INSERT",
      "withCheck": "false",
      "permissive": "PERMISSIVE"
    },
    {
      "name": "events_public_select_backend_only",
      "roles": [
        "anon",
        "authenticated"
      ],
      "table": "events_public",
      "using": "false",
      "schema": "public",
      "command": "SELECT",
      "withCheck": null,
      "permissive": "PERMISSIVE"
    },
    {
      "name": "profile_views_insert_backend_only",
      "roles": [
        "anon",
        "authenticated"
      ],
      "table": "profile_views",
      "using": null,
      "schema": "public",
      "command": "INSERT",
      "withCheck": "false",
      "permissive": "PERMISSIVE"
    },
    {
      "name": "profile_views_select_backend_only",
      "roles": [
        "anon",
        "authenticated"
      ],
      "table": "profile_views",
      "using": "false",
      "schema": "public",
      "command": "SELECT",
      "withCheck": null,
      "permissive": "PERMISSIVE"
    },
    {
      "name": "promos_select_backend_only",
      "roles": [
        "anon",
        "authenticated"
      ],
      "table": "promos",
      "using": "false",
      "schema": "public",
      "command": "SELECT",
      "withCheck": null,
      "permissive": "PERMISSIVE"
    },
    {
      "name": "reviews_select_backend_only",
      "roles": [
        "anon",
        "authenticated"
      ],
      "table": "reviews",
      "using": "false",
      "schema": "public",
      "command": "SELECT",
      "withCheck": null,
      "permissive": "PERMISSIVE"
    },
    {
      "name": "whatsapp_clicks_insert_backend_only",
      "roles": [
        "anon",
        "authenticated"
      ],
      "table": "whatsapp_clicks",
      "using": null,
      "schema": "public",
      "command": "INSERT",
      "withCheck": "false",
      "permissive": "PERMISSIVE"
    },
    {
      "name": "whatsapp_clicks_select_backend_only",
      "roles": [
        "anon",
        "authenticated"
      ],
      "table": "whatsapp_clicks",
      "using": "false",
      "schema": "public",
      "command": "SELECT",
      "withCheck": null,
      "permissive": "PERMISSIVE"
    }
  ],
  "triggers": [
    {
      "name": "RI_ConstraintTrigger_c_17490",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_checkout_idempotency_keys_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17490\" AFTER INSERT ON access_checkout_idempotency_keys FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17491",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_checkout_idempotency_keys_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17491\" AFTER UPDATE ON access_checkout_idempotency_keys FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17495",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_checkout_idempotency_payment_attempt_order_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17495\" AFTER INSERT ON access_checkout_idempotency_keys FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17496",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_checkout_idempotency_payment_attempt_order_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17496\" AFTER UPDATE ON access_checkout_idempotency_keys FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17935",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_email_delivery_admissions_attempt_order_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17935\" AFTER INSERT ON access_email_delivery_admissions FROM access_email_delivery_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17936",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_email_delivery_admissions_attempt_order_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17936\" AFTER UPDATE ON access_email_delivery_admissions FROM access_email_delivery_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17940",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_email_delivery_admissions_authorization_revision_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17940\" AFTER INSERT ON access_email_delivery_admissions FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17941",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_email_delivery_admissions_authorization_revision_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17941\" AFTER UPDATE ON access_email_delivery_admissions FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "access_email_delivery_admissions_immutable",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "enabled": "O",
      "function": "guard_access_email_delivery_admissions()",
      "internal": false,
      "constraint": null,
      "deferrable": false,
      "definition": "CREATE TRIGGER access_email_delivery_admissions_immutable BEFORE DELETE OR UPDATE ON access_email_delivery_admissions FOR EACH ROW EXECUTE FUNCTION guard_access_email_delivery_admissions()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17933",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_email_delivery_admissions_attempt_order_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17933\" AFTER DELETE ON access_email_delivery_attempts FROM access_email_delivery_admissions NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17934",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_email_delivery_admissions_attempt_order_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17934\" AFTER UPDATE ON access_email_delivery_attempts FROM access_email_delivery_admissions NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17703",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_email_delivery_attempts_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17703\" AFTER INSERT ON access_email_delivery_attempts FROM access_order_fulfillments NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17704",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_email_delivery_attempts_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17704\" AFTER UPDATE ON access_email_delivery_attempts FROM access_order_fulfillments NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "access_email_delivery_attempts_append_only",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "guard_access_email_delivery_attempts()",
      "internal": false,
      "constraint": null,
      "deferrable": false,
      "definition": "CREATE TRIGGER access_email_delivery_attempts_append_only BEFORE DELETE OR UPDATE ON access_email_delivery_attempts FOR EACH ROW EXECUTE FUNCTION guard_access_email_delivery_attempts()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17220",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_entries_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17220\" AFTER INSERT ON access_entries FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17221",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_entries_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17221\" AFTER UPDATE ON access_entries FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17225",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_entries_order_item_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17225\" AFTER INSERT ON access_entries FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17226",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_entries_order_item_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17226\" AFTER UPDATE ON access_entries FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17230",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_entries_order_access_date_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17230\" AFTER INSERT ON access_entries FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17231",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_entries_order_access_date_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17231\" AFTER UPDATE ON access_entries FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17791",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_entries_order_item_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17791\" AFTER INSERT ON access_entries FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17792",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_entries_order_item_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17792\" AFTER UPDATE ON access_entries FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17796",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_entries_order_item_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17796\" AFTER INSERT ON access_entries FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17797",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_entries_order_item_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17797\" AFTER UPDATE ON access_entries FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17801",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_entries_order_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17801\" AFTER INSERT ON access_entries FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17802",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_entries_order_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17802\" AFTER UPDATE ON access_entries FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17806",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_entries_order_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17806\" AFTER INSERT ON access_entries FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17807",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_entries_order_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17807\" AFTER UPDATE ON access_entries FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17811",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_entries_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17811\" AFTER INSERT ON access_entries FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17812",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_entries_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17812\" AFTER UPDATE ON access_entries FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17816",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_entries_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17816\" AFTER INSERT ON access_entries FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17817",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_entries_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17817\" AFTER UPDATE ON access_entries FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "access_entries_derive_scope",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "derive_access_entry_scope()",
      "internal": false,
      "constraint": null,
      "deferrable": false,
      "definition": "CREATE TRIGGER access_entries_derive_scope BEFORE INSERT OR UPDATE ON access_entries FOR EACH ROW EXECUTE FUNCTION derive_access_entry_scope()",
      "initiallyDeferred": false
    },
    {
      "name": "access_entries_freeze_after_fulfillment",
      "table": "access_entries",
      "schema": "public",
      "enabled": "O",
      "function": "guard_access_entries_fulfilled()",
      "internal": false,
      "constraint": null,
      "deferrable": false,
      "definition": "CREATE TRIGGER access_entries_freeze_after_fulfillment BEFORE INSERT OR DELETE OR UPDATE ON access_entries FOR EACH ROW EXECUTE FUNCTION guard_access_entries_fulfilled()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17902",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_orders_auth_revision_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17902\" AFTER DELETE ON access_order_fulfillment_authorizations FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17903",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_orders_auth_revision_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17903\" AFTER UPDATE ON access_order_fulfillment_authorizations FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17907",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_fulfillments_authorized_entries_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17907\" AFTER DELETE ON access_order_fulfillment_authorizations FROM access_order_fulfillments NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17908",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_fulfillments_authorized_entries_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17908\" AFTER UPDATE ON access_order_fulfillment_authorizations FROM access_order_fulfillments NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17938",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_email_delivery_admissions_authorization_revision_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17938\" AFTER DELETE ON access_order_fulfillment_authorizations FROM access_email_delivery_admissions NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17939",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_email_delivery_admissions_authorization_revision_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17939\" AFTER UPDATE ON access_order_fulfillment_authorizations FROM access_email_delivery_admissions NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17874",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_auth_parent_pins_fk",
      "deferrable": true,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17874\" AFTER INSERT ON access_order_fulfillment_authorizations FROM access_orders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": true
    },
    {
      "name": "RI_ConstraintTrigger_c_17875",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_auth_parent_pins_fk",
      "deferrable": true,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17875\" AFTER UPDATE ON access_order_fulfillment_authorizations FROM access_orders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": true
    },
    {
      "name": "RI_ConstraintTrigger_c_17879",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_auth_order_local_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17879\" AFTER INSERT ON access_order_fulfillment_authorizations FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17880",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_auth_order_local_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17880\" AFTER UPDATE ON access_order_fulfillment_authorizations FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17884",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_auth_order_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17884\" AFTER INSERT ON access_order_fulfillment_authorizations FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17885",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_auth_order_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17885\" AFTER UPDATE ON access_order_fulfillment_authorizations FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17889",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_auth_order_money_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17889\" AFTER INSERT ON access_order_fulfillment_authorizations FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17890",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_auth_order_money_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17890\" AFTER UPDATE ON access_order_fulfillment_authorizations FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17894",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_auth_payment_local_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17894\" AFTER INSERT ON access_order_fulfillment_authorizations FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17895",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_auth_payment_local_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17895\" AFTER UPDATE ON access_order_fulfillment_authorizations FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17899",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_auth_payment_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17899\" AFTER INSERT ON access_order_fulfillment_authorizations FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17900",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_auth_payment_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17900\" AFTER UPDATE ON access_order_fulfillment_authorizations FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "access_authorizations_immutable",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "enabled": "O",
      "function": "guard_access_fulfillment_authorization_immutable()",
      "internal": false,
      "constraint": null,
      "deferrable": false,
      "definition": "CREATE TRIGGER access_authorizations_immutable BEFORE DELETE OR UPDATE ON access_order_fulfillment_authorizations FOR EACH ROW EXECUTE FUNCTION guard_access_fulfillment_authorization_immutable()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17701",
      "table": "access_order_fulfillments",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_cascade_del\"()",
      "internal": true,
      "constraint": "access_email_delivery_attempts_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17701\" AFTER DELETE ON access_order_fulfillments FROM access_email_delivery_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_cascade_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17702",
      "table": "access_order_fulfillments",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_email_delivery_attempts_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17702\" AFTER UPDATE ON access_order_fulfillments FROM access_email_delivery_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17666",
      "table": "access_order_fulfillments",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_order_fulfillments_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17666\" AFTER INSERT ON access_order_fulfillments FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17667",
      "table": "access_order_fulfillments",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_order_fulfillments_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17667\" AFTER UPDATE ON access_order_fulfillments FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17671",
      "table": "access_order_fulfillments",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_order_fulfillments_attempt_order_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17671\" AFTER INSERT ON access_order_fulfillments FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17672",
      "table": "access_order_fulfillments",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_order_fulfillments_attempt_order_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17672\" AFTER UPDATE ON access_order_fulfillments FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17909",
      "table": "access_order_fulfillments",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_fulfillments_authorized_entries_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17909\" AFTER INSERT ON access_order_fulfillments FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17910",
      "table": "access_order_fulfillments",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_fulfillments_authorized_entries_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17910\" AFTER UPDATE ON access_order_fulfillments FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "access_order_fulfillments_authorization_guard",
      "table": "access_order_fulfillments",
      "schema": "public",
      "enabled": "O",
      "function": "guard_access_order_fulfillment_authorization()",
      "internal": false,
      "constraint": null,
      "deferrable": false,
      "definition": "CREATE TRIGGER access_order_fulfillments_authorization_guard BEFORE INSERT OR UPDATE ON access_order_fulfillments FOR EACH ROW EXECUTE FUNCTION guard_access_order_fulfillment_authorization()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17223",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_entries_order_item_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17223\" AFTER DELETE ON access_order_items FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17224",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_entries_order_item_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17224\" AFTER UPDATE ON access_order_items FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17314",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_item_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17314\" AFTER DELETE ON access_order_items FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17315",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_item_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17315\" AFTER UPDATE ON access_order_items FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17334",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_item_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17334\" AFTER DELETE ON access_order_items FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17335",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_item_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17335\" AFTER UPDATE ON access_order_items FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17369",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_item_quantity_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17369\" AFTER DELETE ON access_order_items FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17370",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_item_quantity_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17370\" AFTER UPDATE ON access_order_items FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17789",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_entries_order_item_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17789\" AFTER DELETE ON access_order_items FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17790",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_entries_order_item_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17790\" AFTER UPDATE ON access_order_items FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17794",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_entries_order_item_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17794\" AFTER DELETE ON access_order_items FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17795",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_entries_order_item_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17795\" AFTER UPDATE ON access_order_items FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17178",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_order_items_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17178\" AFTER INSERT ON access_order_items FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17179",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_order_items_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17179\" AFTER UPDATE ON access_order_items FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17183",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_order_items_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17183\" AFTER INSERT ON access_order_items FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17184",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_order_items_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17184\" AFTER UPDATE ON access_order_items FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17769",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_order_items_order_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17769\" AFTER INSERT ON access_order_items FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17770",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_order_items_order_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17770\" AFTER UPDATE ON access_order_items FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17774",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_order_items_order_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17774\" AFTER INSERT ON access_order_items FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17775",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_order_items_order_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17775\" AFTER UPDATE ON access_order_items FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17779",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_order_items_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17779\" AFTER INSERT ON access_order_items FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17780",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_order_items_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17780\" AFTER UPDATE ON access_order_items FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17784",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_order_items_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17784\" AFTER INSERT ON access_order_items FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17785",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_order_items_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17785\" AFTER UPDATE ON access_order_items FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "access_order_items_derive_scope_snapshots",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "derive_access_order_item_scope_snapshots()",
      "internal": false,
      "constraint": null,
      "deferrable": false,
      "definition": "CREATE TRIGGER access_order_items_derive_scope_snapshots BEFORE INSERT OR UPDATE ON access_order_items FOR EACH ROW EXECUTE FUNCTION derive_access_order_item_scope_snapshots()",
      "initiallyDeferred": false
    },
    {
      "name": "access_order_items_freeze_after_approval",
      "table": "access_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "guard_access_order_items_frozen()",
      "internal": false,
      "constraint": null,
      "deferrable": false,
      "definition": "CREATE TRIGGER access_order_items_freeze_after_approval BEFORE INSERT OR DELETE OR UPDATE ON access_order_items FOR EACH ROW EXECUTE FUNCTION guard_access_order_items_frozen()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17176",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_order_items_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17176\" AFTER DELETE ON access_orders FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17177",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_order_items_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17177\" AFTER UPDATE ON access_orders FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17218",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_entries_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17218\" AFTER DELETE ON access_orders FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17219",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_entries_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17219\" AFTER UPDATE ON access_orders FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17228",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_entries_order_access_date_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17228\" AFTER DELETE ON access_orders FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17229",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_entries_order_access_date_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17229\" AFTER UPDATE ON access_orders FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17309",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17309\" AFTER DELETE ON access_orders FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17310",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17310\" AFTER UPDATE ON access_orders FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17339",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_access_date_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17339\" AFTER DELETE ON access_orders FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17340",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_access_date_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17340\" AFTER UPDATE ON access_orders FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17344",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17344\" AFTER DELETE ON access_orders FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17345",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17345\" AFTER UPDATE ON access_orders FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17349",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17349\" AFTER DELETE ON access_orders FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17350",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17350\" AFTER UPDATE ON access_orders FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17409",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "payment_attempts_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17409\" AFTER DELETE ON access_orders FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17410",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "payment_attempts_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17410\" AFTER UPDATE ON access_orders FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17424",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "payment_attempts_order_access_date_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17424\" AFTER DELETE ON access_orders FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17425",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "payment_attempts_order_access_date_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17425\" AFTER UPDATE ON access_orders FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17429",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "payment_attempts_order_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17429\" AFTER DELETE ON access_orders FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17430",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "payment_attempts_order_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17430\" AFTER UPDATE ON access_orders FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17434",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "payment_attempts_order_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17434\" AFTER DELETE ON access_orders FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17435",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "payment_attempts_order_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17435\" AFTER UPDATE ON access_orders FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17439",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "payment_attempts_order_amount_currency_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17439\" AFTER DELETE ON access_orders FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17440",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "payment_attempts_order_amount_currency_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17440\" AFTER UPDATE ON access_orders FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17488",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_checkout_idempotency_keys_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17488\" AFTER DELETE ON access_orders FROM access_checkout_idempotency_keys NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17489",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_checkout_idempotency_keys_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17489\" AFTER UPDATE ON access_orders FROM access_checkout_idempotency_keys NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17664",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_order_fulfillments_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17664\" AFTER DELETE ON access_orders FROM access_order_fulfillments NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17665",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_order_fulfillments_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17665\" AFTER UPDATE ON access_orders FROM access_order_fulfillments NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17767",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_order_items_order_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17767\" AFTER DELETE ON access_orders FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17768",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_order_items_order_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17768\" AFTER UPDATE ON access_orders FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17772",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_order_items_order_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17772\" AFTER DELETE ON access_orders FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17773",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_order_items_order_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17773\" AFTER UPDATE ON access_orders FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17799",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_entries_order_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17799\" AFTER DELETE ON access_orders FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17800",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_entries_order_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17800\" AFTER UPDATE ON access_orders FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17804",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_entries_order_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17804\" AFTER DELETE ON access_orders FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17805",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_entries_order_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17805\" AFTER UPDATE ON access_orders FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17872",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_auth_parent_pins_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17872\" AFTER DELETE ON access_orders FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17873",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_auth_parent_pins_fk",
      "deferrable": true,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17873\" AFTER UPDATE ON access_orders FROM access_order_fulfillment_authorizations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": true
    },
    {
      "name": "RI_ConstraintTrigger_a_17877",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_auth_order_local_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17877\" AFTER DELETE ON access_orders FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17878",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_auth_order_local_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17878\" AFTER UPDATE ON access_orders FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17882",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_auth_order_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17882\" AFTER DELETE ON access_orders FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17883",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_auth_order_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17883\" AFTER UPDATE ON access_orders FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17887",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_auth_order_money_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17887\" AFTER DELETE ON access_orders FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17888",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_auth_order_money_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17888\" AFTER UPDATE ON access_orders FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17142",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_orders_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17142\" AFTER INSERT ON access_orders FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17143",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_orders_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17143\" AFTER UPDATE ON access_orders FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17147",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_orders_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17147\" AFTER INSERT ON access_orders FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17148",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_orders_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17148\" AFTER UPDATE ON access_orders FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17904",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_orders_auth_revision_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17904\" AFTER INSERT ON access_orders FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17905",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_orders_auth_revision_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17905\" AFTER UPDATE ON access_orders FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "access_orders_authorization_state_guard",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "guard_access_order_authorization_state()",
      "internal": false,
      "constraint": null,
      "deferrable": false,
      "definition": "CREATE TRIGGER access_orders_authorization_state_guard BEFORE INSERT OR UPDATE ON access_orders FOR EACH ROW EXECUTE FUNCTION guard_access_order_authorization_state()",
      "initiallyDeferred": false
    },
    {
      "name": "access_orders_courtesy_authorization_required",
      "table": "access_orders",
      "schema": "public",
      "enabled": "O",
      "function": "assert_access_order_courtesy_authorization()",
      "internal": false,
      "constraint": "access_orders_courtesy_authorization_required",
      "deferrable": true,
      "definition": "CREATE CONSTRAINT TRIGGER access_orders_courtesy_authorization_required AFTER INSERT OR UPDATE ON access_orders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_access_order_courtesy_authorization()",
      "initiallyDeferred": true
    },
    {
      "name": "RI_ConstraintTrigger_a_17364",
      "table": "access_stock_limits",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_reservations_stock_limit_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17364\" AFTER DELETE ON access_stock_limits FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17365",
      "table": "access_stock_limits",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_stock_limit_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17365\" AFTER UPDATE ON access_stock_limits FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17266",
      "table": "access_stock_limits",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_limits_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17266\" AFTER INSERT ON access_stock_limits FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17267",
      "table": "access_stock_limits",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_limits_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17267\" AFTER UPDATE ON access_stock_limits FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17271",
      "table": "access_stock_limits",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_limits_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17271\" AFTER INSERT ON access_stock_limits FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17272",
      "table": "access_stock_limits",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_limits_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17272\" AFTER UPDATE ON access_stock_limits FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17276",
      "table": "access_stock_limits",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_limits_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17276\" AFTER INSERT ON access_stock_limits FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17277",
      "table": "access_stock_limits",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_limits_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17277\" AFTER UPDATE ON access_stock_limits FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17281",
      "table": "access_stock_limits",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_limits_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17281\" AFTER INSERT ON access_stock_limits FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17282",
      "table": "access_stock_limits",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_limits_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17282\" AFTER UPDATE ON access_stock_limits FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17286",
      "table": "access_stock_limits",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_limits_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17286\" AFTER INSERT ON access_stock_limits FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17287",
      "table": "access_stock_limits",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_limits_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17287\" AFTER UPDATE ON access_stock_limits FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17311",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17311\" AFTER INSERT ON access_stock_reservations FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17312",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17312\" AFTER UPDATE ON access_stock_reservations FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17316",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_item_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17316\" AFTER INSERT ON access_stock_reservations FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17317",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_item_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17317\" AFTER UPDATE ON access_stock_reservations FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17321",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_reservations_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17321\" AFTER INSERT ON access_stock_reservations FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17322",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17322\" AFTER UPDATE ON access_stock_reservations FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17326",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_reservations_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17326\" AFTER INSERT ON access_stock_reservations FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17327",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17327\" AFTER UPDATE ON access_stock_reservations FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17331",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_reservations_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17331\" AFTER INSERT ON access_stock_reservations FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17332",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17332\" AFTER UPDATE ON access_stock_reservations FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17336",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_item_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17336\" AFTER INSERT ON access_stock_reservations FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17337",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_item_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17337\" AFTER UPDATE ON access_stock_reservations FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17341",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_access_date_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17341\" AFTER INSERT ON access_stock_reservations FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17342",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_access_date_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17342\" AFTER UPDATE ON access_stock_reservations FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17346",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17346\" AFTER INSERT ON access_stock_reservations FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17347",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17347\" AFTER UPDATE ON access_stock_reservations FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17351",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17351\" AFTER INSERT ON access_stock_reservations FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17352",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17352\" AFTER UPDATE ON access_stock_reservations FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17356",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_reservations_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17356\" AFTER INSERT ON access_stock_reservations FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17357",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17357\" AFTER UPDATE ON access_stock_reservations FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17361",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_reservations_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17361\" AFTER INSERT ON access_stock_reservations FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17362",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17362\" AFTER UPDATE ON access_stock_reservations FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17366",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_reservations_stock_limit_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17366\" AFTER INSERT ON access_stock_reservations FROM access_stock_limits NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17367",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_stock_limit_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17367\" AFTER UPDATE ON access_stock_reservations FROM access_stock_limits NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17371",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_item_quantity_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17371\" AFTER INSERT ON access_stock_reservations FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17372",
      "table": "access_stock_reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_order_item_quantity_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17372\" AFTER UPDATE ON access_stock_reservations FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17589",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exception_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17589\" AFTER INSERT ON access_ticket_availability_exceptions FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17590",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exception_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17590\" AFTER UPDATE ON access_ticket_availability_exceptions FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17594",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exceptions_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17594\" AFTER INSERT ON access_ticket_availability_exceptions FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17595",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exceptions_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17595\" AFTER UPDATE ON access_ticket_availability_exceptions FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17599",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exceptions_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17599\" AFTER INSERT ON access_ticket_availability_exceptions FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17600",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exceptions_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17600\" AFTER UPDATE ON access_ticket_availability_exceptions FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17604",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exceptions_ticket_type_local_alignme",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17604\" AFTER INSERT ON access_ticket_availability_exceptions FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17605",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exceptions_ticket_type_local_alignme",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17605\" AFTER UPDATE ON access_ticket_availability_exceptions FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17609",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exceptions_ticket_type_event_alignme",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17609\" AFTER INSERT ON access_ticket_availability_exceptions FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17610",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exceptions_ticket_type_event_alignme",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17610\" AFTER UPDATE ON access_ticket_availability_exceptions FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17569",
      "table": "access_ticket_availability_rule_weekdays",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rule_weekdays_rule_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17569\" AFTER INSERT ON access_ticket_availability_rule_weekdays FROM access_ticket_availability_rules NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17570",
      "table": "access_ticket_availability_rule_weekdays",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rule_weekdays_rule_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17570\" AFTER UPDATE ON access_ticket_availability_rule_weekdays FROM access_ticket_availability_rules NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17567",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_cascade_del\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rule_weekdays_rule_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17567\" AFTER DELETE ON access_ticket_availability_rules FROM access_ticket_availability_rule_weekdays NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_cascade_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17568",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rule_weekdays_rule_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17568\" AFTER UPDATE ON access_ticket_availability_rules FROM access_ticket_availability_rule_weekdays NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17529",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17529\" AFTER INSERT ON access_ticket_availability_rules FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17530",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17530\" AFTER UPDATE ON access_ticket_availability_rules FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17534",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17534\" AFTER INSERT ON access_ticket_availability_rules FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17535",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17535\" AFTER UPDATE ON access_ticket_availability_rules FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17539",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17539\" AFTER INSERT ON access_ticket_availability_rules FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17540",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17540\" AFTER UPDATE ON access_ticket_availability_rules FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17544",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17544\" AFTER INSERT ON access_ticket_availability_rules FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17545",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17545\" AFTER UPDATE ON access_ticket_availability_rules FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17549",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17549\" AFTER INSERT ON access_ticket_availability_rules FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17550",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17550\" AFTER UPDATE ON access_ticket_availability_rules FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17181",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_order_items_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17181\" AFTER DELETE ON access_ticket_types FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17182",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_order_items_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17182\" AFTER UPDATE ON access_ticket_types FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17264",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_limits_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17264\" AFTER DELETE ON access_ticket_types FROM access_stock_limits NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17265",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_limits_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17265\" AFTER UPDATE ON access_ticket_types FROM access_stock_limits NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17279",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_limits_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17279\" AFTER DELETE ON access_ticket_types FROM access_stock_limits NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17280",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_limits_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17280\" AFTER UPDATE ON access_ticket_types FROM access_stock_limits NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17284",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_limits_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17284\" AFTER DELETE ON access_ticket_types FROM access_stock_limits NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17285",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_limits_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17285\" AFTER UPDATE ON access_ticket_types FROM access_stock_limits NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17319",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_reservations_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17319\" AFTER DELETE ON access_ticket_types FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17320",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17320\" AFTER UPDATE ON access_ticket_types FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17354",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_reservations_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17354\" AFTER DELETE ON access_ticket_types FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17355",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17355\" AFTER UPDATE ON access_ticket_types FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17359",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_reservations_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17359\" AFTER DELETE ON access_ticket_types FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17360",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17360\" AFTER UPDATE ON access_ticket_types FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17527",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17527\" AFTER DELETE ON access_ticket_types FROM access_ticket_availability_rules NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17528",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17528\" AFTER UPDATE ON access_ticket_types FROM access_ticket_availability_rules NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17542",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17542\" AFTER DELETE ON access_ticket_types FROM access_ticket_availability_rules NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17543",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17543\" AFTER UPDATE ON access_ticket_types FROM access_ticket_availability_rules NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17547",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17547\" AFTER DELETE ON access_ticket_types FROM access_ticket_availability_rules NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17548",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17548\" AFTER UPDATE ON access_ticket_types FROM access_ticket_availability_rules NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17587",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exception_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17587\" AFTER DELETE ON access_ticket_types FROM access_ticket_availability_exceptions NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17588",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exception_access_ticket_type_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17588\" AFTER UPDATE ON access_ticket_types FROM access_ticket_availability_exceptions NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17602",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exceptions_ticket_type_local_alignme",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17602\" AFTER DELETE ON access_ticket_types FROM access_ticket_availability_exceptions NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17603",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exceptions_ticket_type_local_alignme",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17603\" AFTER UPDATE ON access_ticket_types FROM access_ticket_availability_exceptions NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17607",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exceptions_ticket_type_event_alignme",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17607\" AFTER DELETE ON access_ticket_types FROM access_ticket_availability_exceptions NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17608",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exceptions_ticket_type_event_alignme",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17608\" AFTER UPDATE ON access_ticket_types FROM access_ticket_availability_exceptions NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17777",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_order_items_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17777\" AFTER DELETE ON access_ticket_types FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17778",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_order_items_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17778\" AFTER UPDATE ON access_ticket_types FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17782",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_order_items_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17782\" AFTER DELETE ON access_ticket_types FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17783",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_order_items_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17783\" AFTER UPDATE ON access_ticket_types FROM access_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17809",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_entries_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17809\" AFTER DELETE ON access_ticket_types FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17810",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_entries_ticket_type_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17810\" AFTER UPDATE ON access_ticket_types FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17814",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_entries_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17814\" AFTER DELETE ON access_ticket_types FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17815",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_entries_ticket_type_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17815\" AFTER UPDATE ON access_ticket_types FROM access_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17097",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_ticket_types_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17097\" AFTER INSERT ON access_ticket_types FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17098",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_ticket_types_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17098\" AFTER UPDATE ON access_ticket_types FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17102",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "access_ticket_types_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17102\" AFTER INSERT ON access_ticket_types FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17103",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "access_ticket_types_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17103\" AFTER UPDATE ON access_ticket_types FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "access_ticket_types_00_explicit_display_assignment_guard",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "guard_access_ticket_types_explicit_display_assignment()",
      "internal": false,
      "constraint": null,
      "deferrable": false,
      "definition": "CREATE TRIGGER access_ticket_types_00_explicit_display_assignment_guard BEFORE UPDATE OF display_name ON access_ticket_types FOR EACH ROW EXECUTE FUNCTION guard_access_ticket_types_explicit_display_assignment()",
      "initiallyDeferred": false
    },
    {
      "name": "access_ticket_types_event_contract_guard",
      "table": "access_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "guard_access_ticket_types_event_contract()",
      "internal": false,
      "constraint": null,
      "deferrable": false,
      "definition": "CREATE TRIGGER access_ticket_types_event_contract_guard BEFORE INSERT OR UPDATE ON access_ticket_types FOR EACH ROW EXECUTE FUNCTION guard_access_ticket_types_event_contract()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17024",
      "table": "event_activity_events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "event_activity_events_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17024\" AFTER INSERT ON event_activity_events FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17025",
      "table": "event_activity_events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "event_activity_events_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17025\" AFTER UPDATE ON event_activity_events FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17029",
      "table": "event_activity_events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "event_activity_events_order_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17029\" AFTER INSERT ON event_activity_events FROM event_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17030",
      "table": "event_activity_events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "event_activity_events_order_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17030\" AFTER UPDATE ON event_activity_events FROM event_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17034",
      "table": "event_activity_events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "event_activity_events_order_item_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17034\" AFTER INSERT ON event_activity_events FROM event_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17035",
      "table": "event_activity_events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "event_activity_events_order_item_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17035\" AFTER UPDATE ON event_activity_events FROM event_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17039",
      "table": "event_activity_events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "event_activity_events_order_entry_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17039\" AFTER INSERT ON event_activity_events FROM event_order_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17040",
      "table": "event_activity_events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "event_activity_events_order_entry_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17040\" AFTER UPDATE ON event_activity_events FROM event_order_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17044",
      "table": "event_activity_events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "event_activity_events_ticket_type_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17044\" AFTER INSERT ON event_activity_events FROM event_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17045",
      "table": "event_activity_events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "event_activity_events_ticket_type_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17045\" AFTER UPDATE ON event_activity_events FROM event_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17037",
      "table": "event_order_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_setnull_del\"()",
      "internal": true,
      "constraint": "event_activity_events_order_entry_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17037\" AFTER DELETE ON event_order_entries FROM event_activity_events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_setnull_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17038",
      "table": "event_order_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "event_activity_events_order_entry_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17038\" AFTER UPDATE ON event_order_entries FROM event_activity_events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16886",
      "table": "event_order_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "event_order_entries_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16886\" AFTER INSERT ON event_order_entries FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16887",
      "table": "event_order_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "event_order_entries_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16887\" AFTER UPDATE ON event_order_entries FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16891",
      "table": "event_order_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "event_order_entries_order_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16891\" AFTER INSERT ON event_order_entries FROM event_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16892",
      "table": "event_order_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "event_order_entries_order_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16892\" AFTER UPDATE ON event_order_entries FROM event_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16896",
      "table": "event_order_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "event_order_entries_ticket_type_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16896\" AFTER INSERT ON event_order_entries FROM event_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16897",
      "table": "event_order_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "event_order_entries_ticket_type_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16897\" AFTER UPDATE ON event_order_entries FROM event_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16970",
      "table": "event_order_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "event_order_entries_order_item_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16970\" AFTER INSERT ON event_order_entries FROM event_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16971",
      "table": "event_order_entries",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "event_order_entries_order_item_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16971\" AFTER UPDATE ON event_order_entries FROM event_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16968",
      "table": "event_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "event_order_entries_order_item_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16968\" AFTER DELETE ON event_order_items FROM event_order_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16969",
      "table": "event_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "event_order_entries_order_item_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16969\" AFTER UPDATE ON event_order_items FROM event_order_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17032",
      "table": "event_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_setnull_del\"()",
      "internal": true,
      "constraint": "event_activity_events_order_item_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17032\" AFTER DELETE ON event_order_items FROM event_activity_events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_setnull_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17033",
      "table": "event_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "event_activity_events_order_item_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17033\" AFTER UPDATE ON event_order_items FROM event_activity_events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16954",
      "table": "event_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "event_order_items_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16954\" AFTER INSERT ON event_order_items FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16955",
      "table": "event_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "event_order_items_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16955\" AFTER UPDATE ON event_order_items FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16959",
      "table": "event_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "event_order_items_order_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16959\" AFTER INSERT ON event_order_items FROM event_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16960",
      "table": "event_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "event_order_items_order_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16960\" AFTER UPDATE ON event_order_items FROM event_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16964",
      "table": "event_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "event_order_items_ticket_type_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16964\" AFTER INSERT ON event_order_items FROM event_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16965",
      "table": "event_order_items",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "event_order_items_ticket_type_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16965\" AFTER UPDATE ON event_order_items FROM event_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16889",
      "table": "event_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "event_order_entries_order_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16889\" AFTER DELETE ON event_orders FROM event_order_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16890",
      "table": "event_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "event_order_entries_order_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16890\" AFTER UPDATE ON event_orders FROM event_order_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16957",
      "table": "event_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "event_order_items_order_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16957\" AFTER DELETE ON event_orders FROM event_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16958",
      "table": "event_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "event_order_items_order_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16958\" AFTER UPDATE ON event_orders FROM event_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17027",
      "table": "event_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_setnull_del\"()",
      "internal": true,
      "constraint": "event_activity_events_order_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17027\" AFTER DELETE ON event_orders FROM event_activity_events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_setnull_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17028",
      "table": "event_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "event_activity_events_order_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17028\" AFTER UPDATE ON event_orders FROM event_activity_events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16854",
      "table": "event_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "event_orders_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16854\" AFTER INSERT ON event_orders FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16855",
      "table": "event_orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "event_orders_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16855\" AFTER UPDATE ON event_orders FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16913",
      "table": "event_panel_users",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "event_panel_users_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16913\" AFTER INSERT ON event_panel_users FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16914",
      "table": "event_panel_users",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "event_panel_users_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16914\" AFTER UPDATE ON event_panel_users FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16894",
      "table": "event_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "event_order_entries_ticket_type_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16894\" AFTER DELETE ON event_ticket_types FROM event_order_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16895",
      "table": "event_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "event_order_entries_ticket_type_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16895\" AFTER UPDATE ON event_ticket_types FROM event_order_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16962",
      "table": "event_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "event_order_items_ticket_type_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16962\" AFTER DELETE ON event_ticket_types FROM event_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16963",
      "table": "event_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "event_order_items_ticket_type_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16963\" AFTER UPDATE ON event_ticket_types FROM event_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17042",
      "table": "event_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_setnull_del\"()",
      "internal": true,
      "constraint": "event_activity_events_ticket_type_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17042\" AFTER DELETE ON event_ticket_types FROM event_activity_events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_setnull_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17043",
      "table": "event_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "event_activity_events_ticket_type_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17043\" AFTER UPDATE ON event_ticket_types FROM event_activity_events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16825",
      "table": "event_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "event_ticket_types_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16825\" AFTER INSERT ON event_ticket_types FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16826",
      "table": "event_ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "event_ticket_types_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16826\" AFTER UPDATE ON event_ticket_types FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16823",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "event_ticket_types_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16823\" AFTER DELETE ON events FROM event_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16824",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "event_ticket_types_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16824\" AFTER UPDATE ON events FROM event_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16852",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "event_orders_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16852\" AFTER DELETE ON events FROM event_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16853",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "event_orders_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16853\" AFTER UPDATE ON events FROM event_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16884",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "event_order_entries_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16884\" AFTER DELETE ON events FROM event_order_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16885",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "event_order_entries_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16885\" AFTER UPDATE ON events FROM event_order_entries NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16911",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_cascade_del\"()",
      "internal": true,
      "constraint": "event_panel_users_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16911\" AFTER DELETE ON events FROM event_panel_users NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_cascade_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16912",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "event_panel_users_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16912\" AFTER UPDATE ON events FROM event_panel_users NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16952",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "event_order_items_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16952\" AFTER DELETE ON events FROM event_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16953",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "event_order_items_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16953\" AFTER UPDATE ON events FROM event_order_items NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17022",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_cascade_del\"()",
      "internal": true,
      "constraint": "event_activity_events_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17022\" AFTER DELETE ON events FROM event_activity_events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_cascade_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17023",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "event_activity_events_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17023\" AFTER UPDATE ON events FROM event_activity_events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17100",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_ticket_types_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17100\" AFTER DELETE ON events FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17101",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_ticket_types_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17101\" AFTER UPDATE ON events FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17145",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_orders_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17145\" AFTER DELETE ON events FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17146",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_orders_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17146\" AFTER UPDATE ON events FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17274",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_limits_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17274\" AFTER DELETE ON events FROM access_stock_limits NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17275",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_limits_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17275\" AFTER UPDATE ON events FROM access_stock_limits NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17329",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_reservations_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17329\" AFTER DELETE ON events FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17330",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17330\" AFTER UPDATE ON events FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17419",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "payment_attempts_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17419\" AFTER DELETE ON events FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17420",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "payment_attempts_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17420\" AFTER UPDATE ON events FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17537",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17537\" AFTER DELETE ON events FROM access_ticket_availability_rules NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17538",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17538\" AFTER UPDATE ON events FROM access_ticket_availability_rules NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17597",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exceptions_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17597\" AFTER DELETE ON events FROM access_ticket_availability_exceptions NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17598",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exceptions_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17598\" AFTER UPDATE ON events FROM access_ticket_availability_exceptions NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16799",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "events_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16799\" AFTER INSERT ON events FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16800",
      "table": "events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "events_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16800\" AFTER UPDATE ON events FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16504",
      "table": "events_public",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "events_public_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16504\" AFTER INSERT ON events_public FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16505",
      "table": "events_public",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "events_public_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16505\" AFTER UPDATE ON events_public FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16568",
      "table": "local_daily_ops",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "local_daily_ops_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16568\" AFTER INSERT ON local_daily_ops FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16569",
      "table": "local_daily_ops",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "local_daily_ops_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16569\" AFTER UPDATE ON local_daily_ops FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16432",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_cascade_del\"()",
      "internal": true,
      "constraint": "promos_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16432\" AFTER DELETE ON locals FROM promos NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_cascade_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16433",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "promos_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16433\" AFTER UPDATE ON locals FROM promos NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16454",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_cascade_del\"()",
      "internal": true,
      "constraint": "orders_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16454\" AFTER DELETE ON locals FROM orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_cascade_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16455",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "orders_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16455\" AFTER UPDATE ON locals FROM orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16488",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_cascade_del\"()",
      "internal": true,
      "constraint": "reservations_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16488\" AFTER DELETE ON locals FROM reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_cascade_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16489",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "reservations_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16489\" AFTER UPDATE ON locals FROM reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16502",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_setnull_del\"()",
      "internal": true,
      "constraint": "events_public_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16502\" AFTER DELETE ON locals FROM events_public NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_setnull_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16503",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "events_public_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16503\" AFTER UPDATE ON locals FROM events_public NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16516",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_cascade_del\"()",
      "internal": true,
      "constraint": "whatsapp_clicks_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16516\" AFTER DELETE ON locals FROM whatsapp_clicks NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_cascade_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16517",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "whatsapp_clicks_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16517\" AFTER UPDATE ON locals FROM whatsapp_clicks NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16530",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_cascade_del\"()",
      "internal": true,
      "constraint": "profile_views_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16530\" AFTER DELETE ON locals FROM profile_views NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_cascade_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16531",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "profile_views_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16531\" AFTER UPDATE ON locals FROM profile_views NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16548",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_cascade_del\"()",
      "internal": true,
      "constraint": "panel_users_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16548\" AFTER DELETE ON locals FROM panel_users NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_cascade_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16549",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "panel_users_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16549\" AFTER UPDATE ON locals FROM panel_users NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16566",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_cascade_del\"()",
      "internal": true,
      "constraint": "local_daily_ops_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16566\" AFTER DELETE ON locals FROM local_daily_ops NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_cascade_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16567",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "local_daily_ops_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16567\" AFTER UPDATE ON locals FROM local_daily_ops NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16603",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_cascade_del\"()",
      "internal": true,
      "constraint": "ticket_types_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16603\" AFTER DELETE ON locals FROM ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_cascade_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16604",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "ticket_types_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16604\" AFTER UPDATE ON locals FROM ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16621",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_cascade_del\"()",
      "internal": true,
      "constraint": "table_types_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16621\" AFTER DELETE ON locals FROM table_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_cascade_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16622",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "table_types_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16622\" AFTER UPDATE ON locals FROM table_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16729",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_cascade_del\"()",
      "internal": true,
      "constraint": "reviews_venue_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16729\" AFTER DELETE ON locals FROM reviews NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_cascade_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16730",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "reviews_venue_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16730\" AFTER UPDATE ON locals FROM reviews NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16766",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_cascade_del\"()",
      "internal": true,
      "constraint": "operational_activity_events_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16766\" AFTER DELETE ON locals FROM operational_activity_events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_cascade_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16767",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "operational_activity_events_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16767\" AFTER UPDATE ON locals FROM operational_activity_events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16797",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_setnull_del\"()",
      "internal": true,
      "constraint": "events_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16797\" AFTER DELETE ON locals FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_setnull_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16798",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "events_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16798\" AFTER UPDATE ON locals FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17095",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_ticket_types_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17095\" AFTER DELETE ON locals FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17096",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_ticket_types_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17096\" AFTER UPDATE ON locals FROM access_ticket_types NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17140",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_orders_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17140\" AFTER DELETE ON locals FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17141",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_orders_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17141\" AFTER UPDATE ON locals FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17269",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_limits_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17269\" AFTER DELETE ON locals FROM access_stock_limits NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17270",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_limits_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17270\" AFTER UPDATE ON locals FROM access_stock_limits NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17324",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_stock_reservations_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17324\" AFTER DELETE ON locals FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17325",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_stock_reservations_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17325\" AFTER UPDATE ON locals FROM access_stock_reservations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17414",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "payment_attempts_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17414\" AFTER DELETE ON locals FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17415",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "payment_attempts_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17415\" AFTER UPDATE ON locals FROM payment_attempts NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17532",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17532\" AFTER DELETE ON locals FROM access_ticket_availability_rules NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17533",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_rules_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17533\" AFTER UPDATE ON locals FROM access_ticket_availability_rules NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17592",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exceptions_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17592\" AFTER DELETE ON locals FROM access_ticket_availability_exceptions NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17593",
      "table": "locals",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_ticket_availability_exceptions_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17593\" AFTER UPDATE ON locals FROM access_ticket_availability_exceptions NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16768",
      "table": "operational_activity_events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "operational_activity_events_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16768\" AFTER INSERT ON operational_activity_events FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16769",
      "table": "operational_activity_events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "operational_activity_events_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16769\" AFTER UPDATE ON operational_activity_events FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16470",
      "table": "orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_cascade_del\"()",
      "internal": true,
      "constraint": "payment_events_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16470\" AFTER DELETE ON orders FROM payment_events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_cascade_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_16471",
      "table": "orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "payment_events_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_16471\" AFTER UPDATE ON orders FROM payment_events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16456",
      "table": "orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "orders_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16456\" AFTER INSERT ON orders FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16457",
      "table": "orders",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "orders_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16457\" AFTER UPDATE ON orders FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16550",
      "table": "panel_users",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "panel_users_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16550\" AFTER INSERT ON panel_users FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16551",
      "table": "panel_users",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "panel_users_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16551\" AFTER UPDATE ON panel_users FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17493",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_checkout_idempotency_payment_attempt_order_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17493\" AFTER DELETE ON payment_attempts FROM access_checkout_idempotency_keys NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17494",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_checkout_idempotency_payment_attempt_order_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17494\" AFTER UPDATE ON payment_attempts FROM access_checkout_idempotency_keys NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17669",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_order_fulfillments_attempt_order_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17669\" AFTER DELETE ON payment_attempts FROM access_order_fulfillments NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17670",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_order_fulfillments_attempt_order_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17670\" AFTER UPDATE ON payment_attempts FROM access_order_fulfillments NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17892",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_auth_payment_local_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17892\" AFTER DELETE ON payment_attempts FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17893",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_auth_payment_local_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17893\" AFTER UPDATE ON payment_attempts FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17897",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_restrict_del\"()",
      "internal": true,
      "constraint": "access_auth_payment_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17897\" AFTER DELETE ON payment_attempts FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_restrict_del\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_a_17898",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_noaction_upd\"()",
      "internal": true,
      "constraint": "access_auth_payment_event_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_a_17898\" AFTER UPDATE ON payment_attempts FROM access_order_fulfillment_authorizations NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_noaction_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17411",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "payment_attempts_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17411\" AFTER INSERT ON payment_attempts FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17412",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "payment_attempts_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17412\" AFTER UPDATE ON payment_attempts FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17416",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "payment_attempts_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17416\" AFTER INSERT ON payment_attempts FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17417",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "payment_attempts_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17417\" AFTER UPDATE ON payment_attempts FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17421",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "payment_attempts_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17421\" AFTER INSERT ON payment_attempts FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17422",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "payment_attempts_event_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17422\" AFTER UPDATE ON payment_attempts FROM events NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17426",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "payment_attempts_order_access_date_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17426\" AFTER INSERT ON payment_attempts FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17427",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "payment_attempts_order_access_date_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17427\" AFTER UPDATE ON payment_attempts FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17431",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "payment_attempts_order_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17431\" AFTER INSERT ON payment_attempts FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17432",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "payment_attempts_order_local_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17432\" AFTER UPDATE ON payment_attempts FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17436",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "payment_attempts_order_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17436\" AFTER INSERT ON payment_attempts FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17437",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "payment_attempts_order_event_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17437\" AFTER UPDATE ON payment_attempts FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17441",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "payment_attempts_order_amount_currency_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17441\" AFTER INSERT ON payment_attempts FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_17442",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "payment_attempts_order_amount_currency_alignment_fk",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_17442\" AFTER UPDATE ON payment_attempts FROM access_orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "payment_attempts_evidence_serialization",
      "table": "payment_attempts",
      "schema": "public",
      "enabled": "O",
      "function": "serialize_access_payment_evidence()",
      "internal": false,
      "constraint": null,
      "deferrable": false,
      "definition": "CREATE TRIGGER payment_attempts_evidence_serialization BEFORE INSERT OR DELETE OR UPDATE ON payment_attempts FOR EACH ROW EXECUTE FUNCTION serialize_access_payment_evidence()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16472",
      "table": "payment_events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "payment_events_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16472\" AFTER INSERT ON payment_events FROM orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16473",
      "table": "payment_events",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "payment_events_order_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16473\" AFTER UPDATE ON payment_events FROM orders NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16532",
      "table": "profile_views",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "profile_views_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16532\" AFTER INSERT ON profile_views FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16533",
      "table": "profile_views",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "profile_views_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16533\" AFTER UPDATE ON profile_views FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16434",
      "table": "promos",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "promos_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16434\" AFTER INSERT ON promos FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16435",
      "table": "promos",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "promos_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16435\" AFTER UPDATE ON promos FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16490",
      "table": "reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "reservations_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16490\" AFTER INSERT ON reservations FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16491",
      "table": "reservations",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "reservations_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16491\" AFTER UPDATE ON reservations FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16731",
      "table": "reviews",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "reviews_venue_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16731\" AFTER INSERT ON reviews FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16732",
      "table": "reviews",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "reviews_venue_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16732\" AFTER UPDATE ON reviews FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16623",
      "table": "table_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "table_types_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16623\" AFTER INSERT ON table_types FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16624",
      "table": "table_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "table_types_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16624\" AFTER UPDATE ON table_types FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16605",
      "table": "ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "ticket_types_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16605\" AFTER INSERT ON ticket_types FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16606",
      "table": "ticket_types",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "ticket_types_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16606\" AFTER UPDATE ON ticket_types FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16518",
      "table": "whatsapp_clicks",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_ins\"()",
      "internal": true,
      "constraint": "whatsapp_clicks_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16518\" AFTER INSERT ON whatsapp_clicks FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_ins\"()",
      "initiallyDeferred": false
    },
    {
      "name": "RI_ConstraintTrigger_c_16519",
      "table": "whatsapp_clicks",
      "schema": "public",
      "enabled": "O",
      "function": "\"RI_FKey_check_upd\"()",
      "internal": true,
      "constraint": "whatsapp_clicks_local_id_fkey",
      "deferrable": false,
      "definition": "CREATE CONSTRAINT TRIGGER \"RI_ConstraintTrigger_c_16519\" AFTER UPDATE ON whatsapp_clicks FROM locals NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION \"RI_FKey_check_upd\"()",
      "initiallyDeferred": false
    }
  ],
  "functions": [
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "access_core_entry_snapshot",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "TABLE(entry_ids uuid[], entry_count integer, entry_snapshot_hash text)",
      "schema": "public",
      "strict": false,
      "language": "sql",
      "parallel": "u",
      "arguments": "p_order_id uuid",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "54334eeb3b93ba2905593f2ebfb1a30ad1d210ed3b5749b640d2332b57d22010",
      "identityArguments": "p_order_id uuid"
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "access_order_authorization_snapshot",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "TABLE(item_set_serialization_version smallint, authorized_item_count integer, authorized_commercial_unit_count bigint, authorized_stock_unit_count bigint, authorized_expected_entry_count integer, authorized_total_amount_minor bigint, authorized_currency text, authorized_item_set_hash bytea)",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_order_id uuid",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "0d986580ef384081e8329d84f3642079f4541999fc6f6ef2277902db9bfbac72",
      "identityArguments": "p_order_id uuid"
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "access_order_current_eligibility",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_order_id uuid, p_phase text",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "07a3dbb0b5351ae6f51467eb0ad0d4b0837548b6b7489e000a29f1c66edd5842",
      "identityArguments": "p_order_id uuid, p_phase text"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "admit_access_email_delivery",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_admission_id uuid, p_order_id uuid, p_delivery_attempt_id uuid, p_provider_call_ordinal integer, p_generation integer, p_reconcile_lease_token uuid, p_reconcile_lease_epoch bigint, p_request_payload_hash text, p_idempotency_key text",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "a9ecb25127ba7e13ae1f5e0e76de9df0ef3aeaf38813f8b4431a4bc2688008ce",
      "identityArguments": "p_admission_id uuid, p_order_id uuid, p_delivery_attempt_id uuid, p_provider_call_ordinal integer, p_generation integer, p_reconcile_lease_token uuid, p_reconcile_lease_epoch bigint, p_request_payload_hash text, p_idempotency_key text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "armor",
      "owner": "postgres",
      "config": null,
      "result": "text",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "db4ffff028873da5cb47e8e2269c27ead2e43599842f9eaf1e2aaef684cb4fdf",
      "identityArguments": "bytea"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "armor",
      "owner": "postgres",
      "config": null,
      "result": "text",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, text[], text[]",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "d7149b80bc9353ae8619d6b30fe2fbf55835b2f0b8d40946a8a2ffed8cd06077",
      "identityArguments": "bytea, text[], text[]"
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "assert_access_order_courtesy_authorization",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "trigger",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "0e7a4ccbd0c510c89ac3529c43cc532267869136a698f5bf6f0b7830a1efbc76",
      "identityArguments": ""
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "authorize_access_order_approved_payment",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_order_id uuid, p_expected_item_set_revision bigint",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "8fdc906854d2afa1579b30d8edab0d171462c99fa17be75647a8f4b83cf8f91c",
      "identityArguments": "p_order_id uuid, p_expected_item_set_revision bigint"
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "authorize_access_order_courtesy",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_order_id uuid, p_event_id uuid, p_authenticated_principal uuid, p_expected_item_set_revision bigint, p_courtesy_reason_code text, p_courtesy_reason_text text",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "314cf0104fbfec35be6206c3e9a0951891a614b14e4864c118798625743914c4",
      "identityArguments": "p_order_id uuid, p_event_id uuid, p_authenticated_principal uuid, p_expected_item_set_revision bigint, p_courtesy_reason_code text, p_courtesy_reason_text text"
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "authorize_access_order_manual_transfer",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_order_id uuid, p_event_id uuid, p_authenticated_principal uuid, p_expected_item_set_revision bigint, p_authorization_reference text, p_confirmed_amount_minor bigint, p_currency text, p_confirmed_at timestamp with time zone, p_evidence_reference text",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "7325a2898ead22d3d99befbc30f9f3f83da7edd46d0dc2e3ee2a59fca86cbc73",
      "identityArguments": "p_order_id uuid, p_event_id uuid, p_authenticated_principal uuid, p_expected_item_set_revision bigint, p_authorization_reference text, p_confirmed_amount_minor bigint, p_currency text, p_confirmed_at timestamp with time zone, p_evidence_reference text"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "check_in_access_entry_by_token",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_checkin_token uuid, p_actor_auth_user_id uuid, p_local_id uuid",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "e12854965bf40afe630ae4a6b915a304b0a4c12d302b2ef8a20c24379f43fb15",
      "identityArguments": "p_checkin_token uuid, p_actor_auth_user_id uuid, p_local_id uuid"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "check_in_event_entry_by_token",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_event_id uuid, p_actor_auth_user_id uuid, p_token text",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "a8d04471ce7e330aa827c5d02c31a1b9499665154605aa425c27ce1012bf1ad9",
      "identityArguments": "p_event_id uuid, p_actor_auth_user_id uuid, p_token text"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "check_in_event_entry_manually",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_event_id uuid, p_actor_auth_user_id uuid, p_entry_id uuid",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "be3aa773eee30b7be277f14acb9da047b16e634a6995236a97eeb793fc22edb8",
      "identityArguments": "p_event_id uuid, p_actor_auth_user_id uuid, p_entry_id uuid"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "claim_access_email_delivery",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_order_id uuid, p_reconcile_lease_token uuid, p_reconcile_lease_epoch bigint, p_entry_ids uuid[], p_request_payload_hash text, p_template_version text, p_provider text DEFAULT 'resend'::text",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "f964b48d837154203a7b25c6b14b1880b66d8be5237c3df09cea5150a59acd41",
      "identityArguments": "p_order_id uuid, p_reconcile_lease_token uuid, p_reconcile_lease_epoch bigint, p_entry_ids uuid[], p_request_payload_hash text, p_template_version text, p_provider text"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "claim_access_fulfillment_batch",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_reconcile_lease_token uuid, p_limit integer DEFAULT 25, p_lease_seconds integer DEFAULT 300",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "e1e82f92d5daef1a67a740022ba4211db6315c3a65129e0e8c04ec2b40b23dbb",
      "identityArguments": "p_reconcile_lease_token uuid, p_limit integer, p_lease_seconds integer"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "confirm_bancard_access_payment",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_shop_process_id text, p_amount text, p_currency text, p_response text, p_response_code text, p_response_details text, p_response_description text, p_authorization_number text, p_ticket_number text, p_callback_payload jsonb",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "889e54373044d97aa64d77538381bb96ff69f042f91d5cea691c41801d46b837",
      "identityArguments": "p_shop_process_id text, p_amount text, p_currency text, p_response text, p_response_code text, p_response_details text, p_response_description text, p_authorization_number text, p_ticket_number text, p_callback_payload jsonb"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "create_access_bancard_checkout",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_key text, p_request_hash text, p_source_type text, p_local_id uuid, p_event_id uuid, p_access_date date, p_buyer jsonb, p_items jsonb, p_reservation_ttl_seconds integer",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "e03f017bc20036d62d7c0197bfba65825eccfe2b7f9562d057f26c062e907cd2",
      "identityArguments": "p_key text, p_request_hash text, p_source_type text, p_local_id uuid, p_event_id uuid, p_access_date date, p_buyer jsonb, p_items jsonb, p_reservation_ttl_seconds integer"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "create_access_paid_checkout",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_source_type text, p_local_id uuid, p_event_id uuid, p_access_date date, p_buyer jsonb, p_items jsonb, p_provider text, p_provider_operation text, p_reservation_ttl_seconds integer DEFAULT 600",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "40f46a587b363b9183384ce411a722cc65eae7e7de5fec47dc8cb7e17995c325",
      "identityArguments": "p_source_type text, p_local_id uuid, p_event_id uuid, p_access_date date, p_buyer jsonb, p_items jsonb, p_provider text, p_provider_operation text, p_reservation_ttl_seconds integer"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "crypt",
      "owner": "postgres",
      "config": null,
      "result": "text",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "text, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "591f322099cdb2147b414ab6198e871b586a92c3e6d55e922fd57598ef1ebc89",
      "identityArguments": "text, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "dearmor",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "c566a0d63cfdc19f3b793c843dbc5ac7a4efbdcb7a186628f1d8c9a340992c2e",
      "identityArguments": "text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "decrypt",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, bytea, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "ae2dcb5aec1b71b14a079106473e68332a3cedc9aeb144104695ef4f0129433c",
      "identityArguments": "bytea, bytea, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "decrypt_iv",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, bytea, bytea, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "479caeef667287ff402586793c50b8a731fdf4a416f4c88514f64f7dcc3edf79",
      "identityArguments": "bytea, bytea, bytea, text"
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "delete_access_order_item",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "TABLE(order_id uuid, order_item_id uuid, item_set_revision bigint)",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_order_id uuid, p_expected_item_set_revision bigint, p_order_item_id uuid",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "c282f35882248339e19ff3d2aae877c1814f66e7e74fb1151d9564d1d54d7899",
      "identityArguments": "p_order_id uuid, p_expected_item_set_revision bigint, p_order_item_id uuid"
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "derive_access_entry_scope",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "trigger",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "2b2d82381753dc156866dc200ee0c73b5c5b6f4487a3ee168b918af7d92ddb21",
      "identityArguments": ""
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "derive_access_order_item_scope_snapshots",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "trigger",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "dd56a144bea83acb03ec69832ebb6f0b3d2ddaa8e7807f7cea4edf1414a3ec71",
      "identityArguments": ""
    },
    {
      "acl": null,
      "kind": "f",
      "name": "digest",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "80ee243bb975482cebe0c882dde1cfd062a2d4fe4a66b3f96dfebbf0b29cb5ca",
      "identityArguments": "bytea, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "digest",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "text, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "124dccf4fa7554899e3c698925fb8818b516daf19a0dd3507dfd94bd52909b88",
      "identityArguments": "text, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "encrypt",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, bytea, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "fd10ad8c5f206ff894fd986863657dfab6f0f6c2311e9a8171d1c8f9185a366f",
      "identityArguments": "bytea, bytea, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "encrypt_iv",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, bytea, bytea, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "e73397ad3aea7989236b8eb15d3e26e2a535cded042fda51a7ebe03a33680fa3",
      "identityArguments": "bytea, bytea, bytea, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "gen_random_bytes",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "integer",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "3e5d4a298efb95a8c94a2e47a06244bb747c33f2400461b01531b7b12bc010b6",
      "identityArguments": "integer"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "gen_random_uuid",
      "owner": "postgres",
      "config": null,
      "result": "uuid",
      "schema": "public",
      "strict": false,
      "language": "c",
      "parallel": "s",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "25638e75fc207943fb8c90fd9b288fc578f1895e6efa498bbbb9c348bab75ca3",
      "identityArguments": ""
    },
    {
      "acl": null,
      "kind": "f",
      "name": "gen_salt",
      "owner": "postgres",
      "config": null,
      "result": "text",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "text",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "4804fccf376c05f751913792c8aecff27c8955d6db09902c57d9723cf3db2b10",
      "identityArguments": "text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "gen_salt",
      "owner": "postgres",
      "config": null,
      "result": "text",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "text, integer",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "18b38955c3d8ac21f639aeefbd6c345134b33e2cbe2e560673c9086015d4f643",
      "identityArguments": "text, integer"
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "get_access_checkin_window_status",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "text",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_access_date date, p_decision_at timestamp with time zone",
      "leakproof": false,
      "volatility": "s",
      "securityDefiner": false,
      "definitionSHA256": "ff551855db407b736cf4ceb5aebffe5e93c84ce51304de2f53bf3ad5652e09d2",
      "identityArguments": "p_access_date date, p_decision_at timestamp with time zone"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "get_active_night_window",
      "owner": "postgres",
      "config": null,
      "result": "TABLE(intended_date date, valid_from timestamp with time zone, valid_to timestamp with time zone, window_key text)",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "base_now timestamp with time zone DEFAULT now()",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "00b84c404ceb5b6faf40ab130990f2494f81646d8e0e9feb1b245ad079b59322",
      "identityArguments": "base_now timestamp with time zone"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "get_night_window",
      "owner": "postgres",
      "config": null,
      "result": "TABLE(valid_from timestamp with time zone, valid_to timestamp with time zone, window_key text)",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "intended_date date",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "ca3fca63880fd33c855c0053d6e11769506edc80bdea3ebbc54a89f36396dbd6",
      "identityArguments": "intended_date date"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "get_weekend_window",
      "owner": "postgres",
      "config": null,
      "result": "TABLE(valid_from timestamp with time zone, valid_to timestamp with time zone, window_key text)",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "selection text, base_now timestamp with time zone DEFAULT now()",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "d9fcc2f5eaf389b63b62c1726175c3a3258703e3e25668937f107a5b191a4bc8",
      "identityArguments": "selection text, base_now timestamp with time zone"
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "guard_access_email_delivery_admissions",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "trigger",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "3586483589f76ea8b19a848939fd06ebeb96aded0c61516c53477395d619bdb2",
      "identityArguments": ""
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "guard_access_email_delivery_attempts",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "trigger",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "e4aac3f854b4ff9162c66920795cdb523cad650b83b777a2b0df460296f8d507",
      "identityArguments": ""
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "guard_access_entries_fulfilled",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "trigger",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "085012c3283c678e75cec72956f613790036a9a6c604f204a71ec6ba42d35fcf",
      "identityArguments": ""
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "guard_access_fulfillment_authorization_immutable",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "trigger",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "366e547eafa3ed2e44d27f5c8bacbb7c10c4f6a4dde8e5537735a5f8335095ba",
      "identityArguments": ""
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "guard_access_order_authorization_state",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "trigger",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "322bd37b927959e43748abe75f472f317cbbfac13ca83d7f66f0529243621ead",
      "identityArguments": ""
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "guard_access_order_fulfillment_authorization",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "trigger",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "bac8a4285fc9abeddde832e694f434d14f9fb9467dd27c391f2530edce8c7b7d",
      "identityArguments": ""
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "guard_access_order_items_frozen",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "trigger",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "b01fdae33d05e22ec979712772b42c6e0df52917632690ab540498a6c0fdb576",
      "identityArguments": ""
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "guard_access_ticket_types_event_contract",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "trigger",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "e8b610e34678b5b98b2546c18bc77a8e17a1d752efcc1792c53b5e0bf92bd425",
      "identityArguments": ""
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "guard_access_ticket_types_explicit_display_assignment",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "trigger",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "22f4e3de7945d8181b444c31c8861de7d149c365246fd7ec518bba4abdf4b57b",
      "identityArguments": ""
    },
    {
      "acl": null,
      "kind": "f",
      "name": "hmac",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, bytea, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "113fd543511a4b0e578190991d390af2653090d976f498ee65b9c0dedd9e2412",
      "identityArguments": "bytea, bytea, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "hmac",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "text, text, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "6b7a87a21f69a4f927b52b636b3b195833e70a89b995b8248a1eb540bf8aebbb",
      "identityArguments": "text, text, text"
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "insert_access_order_item",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "TABLE(order_id uuid, order_item_id uuid, item_set_revision bigint)",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_order_id uuid, p_expected_item_set_revision bigint, p_access_ticket_type_id uuid, p_quantity integer",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "9c2016d80693f323fd321df5313a4d1f39c503df19334ed3e31220f8f43d373f",
      "identityArguments": "p_order_id uuid, p_expected_item_set_revision bigint, p_access_ticket_type_id uuid, p_quantity integer"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "issue_access_entries_for_paid_order",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_order_id uuid, p_payment_attempt_id uuid",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "8d92fd40f6c28cf8bea6406766a4ecb23541fc7530a8009905d4ab6fafc06fc3",
      "identityArguments": "p_order_id uuid, p_payment_attempt_id uuid"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "issue_event_manual_order",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_event_id uuid, p_actor_auth_user_id uuid, p_buyer jsonb, p_items jsonb, p_notes text DEFAULT NULL::text",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "8637daa13103b314893fe47dd8d9f46aeb4cd987cde516518fd2194303a3efb9",
      "identityArguments": "p_event_id uuid, p_actor_auth_user_id uuid, p_buyer jsonb, p_items jsonb, p_notes text"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "next_bancard_shop_process_id",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "text",
      "schema": "public",
      "strict": false,
      "language": "sql",
      "parallel": "u",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "b343a4422d1077ed4adbb618e969789945c962498b78bcd63ff2614aeb439f4e",
      "identityArguments": ""
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_armor_headers",
      "owner": "postgres",
      "config": null,
      "result": "SETOF record",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "text, OUT key text, OUT value text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "ac60bc5af106d5c213df59d56f92e71292cfc39667ef649be6ceac4d02f4d854",
      "identityArguments": "text, OUT key text, OUT value text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_key_id",
      "owner": "postgres",
      "config": null,
      "result": "text",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "d769d3a75aaf5dfdf00f4a1457532c56e65a0e9b04b6e968fb7958d4fc75422e",
      "identityArguments": "bytea"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_pub_decrypt",
      "owner": "postgres",
      "config": null,
      "result": "text",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, bytea",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "894a93085937fdf29e3a3f5570b9b906f678d59a2c469ae311347c1862967980",
      "identityArguments": "bytea, bytea"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_pub_decrypt",
      "owner": "postgres",
      "config": null,
      "result": "text",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, bytea, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "e3cace7ae2a8cb3472125d613935cffa1e520dbbc33c94261156357b05069b2e",
      "identityArguments": "bytea, bytea, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_pub_decrypt",
      "owner": "postgres",
      "config": null,
      "result": "text",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, bytea, text, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "682e9df46a0297830e973abd4a799a8d667f4673d03c7c16c9b07d22c2062878",
      "identityArguments": "bytea, bytea, text, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_pub_decrypt_bytea",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, bytea",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "332805431b8a49290591eac0b42cff25f5839d0c104e34daa0bb8f11d603b0c1",
      "identityArguments": "bytea, bytea"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_pub_decrypt_bytea",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, bytea, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "46a1d20972c28adb7fe916b0b5d1c1ee0172fa56e7bcc1a78fde14038c248b54",
      "identityArguments": "bytea, bytea, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_pub_decrypt_bytea",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, bytea, text, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "5116c861b7912d89456065021ae8f917b61cd317aecef33ad7a59d7654941f31",
      "identityArguments": "bytea, bytea, text, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_pub_encrypt",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "text, bytea",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "6fc65f69a342baaf36cd9acb3377961b7d1ecd511ce3e1634c2baaba438ad2c3",
      "identityArguments": "text, bytea"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_pub_encrypt",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "text, bytea, text",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "690f2a590a982d99dbe8eef3e17fbbee1b1b173ae24d1ca16290690f9f87a2d4",
      "identityArguments": "text, bytea, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_pub_encrypt_bytea",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, bytea",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "27e5da163964c8fc6c7896f0d3225f126f4fd807c1046937d4a131ef9f777773",
      "identityArguments": "bytea, bytea"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_pub_encrypt_bytea",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, bytea, text",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "f0fb74a2f873c08eb994e5cbd4f70850b90cddd19094a19a30783a10a18045a1",
      "identityArguments": "bytea, bytea, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_sym_decrypt",
      "owner": "postgres",
      "config": null,
      "result": "text",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "5a0c2ceb815303b3cbae7c555191529bde22bc202a1005ad8080d40a7273a0d5",
      "identityArguments": "bytea, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_sym_decrypt",
      "owner": "postgres",
      "config": null,
      "result": "text",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, text, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "04ea7eb20d69fd20422e1fd16a6a7febfa47509dc0fc3ca27123db8574c06f62",
      "identityArguments": "bytea, text, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_sym_decrypt_bytea",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "bfbc21b4c0535cccf97d1c0821fb1b0e78cba917cfa23f60a28dc4c5528437f8",
      "identityArguments": "bytea, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_sym_decrypt_bytea",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, text, text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "38060617cad7da4af3ec3c1aeb23a39f931be5a04050dd961e6a7a9ca6b8e95e",
      "identityArguments": "bytea, text, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_sym_encrypt",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "text, text",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "4363b0ef60e3183efca1bef3a5516f624c4d8a28169580f7a9d78c5155cec303",
      "identityArguments": "text, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_sym_encrypt",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "text, text, text",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "2f016bc9276f05bc98ff9e5e9677ff83570631649a2513a3f031ec362eb43b4d",
      "identityArguments": "text, text, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_sym_encrypt_bytea",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, text",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "74a3ff713523d0d61e52a97e51411708826f90d1722e1e7d08d2a9f542b7ec49",
      "identityArguments": "bytea, text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "pgp_sym_encrypt_bytea",
      "owner": "postgres",
      "config": null,
      "result": "bytea",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "bytea, text, text",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "48aa7cc7acd97708f773bd4f181d95ebba1eeef643011ac3daa8c814a6528ce3",
      "identityArguments": "bytea, text, text"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "prepare_access_bancard_single_buy",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_order_id uuid, p_payment_attempt_id uuid, p_checkout_id uuid, p_dispatch_id uuid, p_provider_attempt_ref text, p_sanitized_request jsonb",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "11389ac5ee0094e48617d5c676d245a0e2af48669e1d36ce1b2d8cee2b72fbf5",
      "identityArguments": "p_order_id uuid, p_payment_attempt_id uuid, p_checkout_id uuid, p_dispatch_id uuid, p_provider_attempt_ref text, p_sanitized_request jsonb"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "read_access_bancard_callback_state",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_provider_attempt_ref text, p_frozen_callback jsonb",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "fcc5433d41a7f672b699bde77360f0f30c99e2ba5e8da5d36937df24f5f6ca5b",
      "identityArguments": "p_provider_attempt_ref text, p_frozen_callback jsonb"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "read_access_bancard_operation",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_key text, p_request_hash text, p_dispatch_id uuid",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "5226cd0efbc6984e5ed99124608b977c48cfe3ec9f834f45a25d4c78709ddcee",
      "identityArguments": "p_key text, p_request_hash text, p_dispatch_id uuid"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "reconcile_access_order_fulfillment",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_order_id uuid, p_payment_attempt_id uuid, p_reconcile_lease_token uuid DEFAULT NULL::uuid, p_reconcile_lease_epoch bigint DEFAULT NULL::bigint",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "36af3e90658f1c01d295b519c9498929ae995696f2af5dd6728dc1435812fbe5",
      "identityArguments": "p_order_id uuid, p_payment_attempt_id uuid, p_reconcile_lease_token uuid, p_reconcile_lease_epoch bigint"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "record_access_bancard_single_buy_result",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_order_id uuid, p_payment_attempt_id uuid, p_checkout_id uuid, p_dispatch_id uuid, p_provider_attempt_ref text, p_disposition text, p_http_status integer, p_sanitized_response jsonb, p_public_result jsonb",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "0f920e7b9544cecc9d5cb79e6adfc9bac69d53f3eed771ed4edd28169ac73a16",
      "identityArguments": "p_order_id uuid, p_payment_attempt_id uuid, p_checkout_id uuid, p_dispatch_id uuid, p_provider_attempt_ref text, p_disposition text, p_http_status integer, p_sanitized_response jsonb, p_public_result jsonb"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "record_access_email_admitted_outcome",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_admission_id uuid, p_order_id uuid, p_delivery_attempt_id uuid, p_reconcile_lease_token uuid, p_reconcile_lease_epoch bigint, p_outcome text, p_provider_message_id text DEFAULT NULL::text, p_error_code text DEFAULT NULL::text, p_retry_after_seconds integer DEFAULT NULL::integer",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "e45b6c74790fc3b834485c8b58f7dad4880205513983b17cff77f8ca456743af",
      "identityArguments": "p_admission_id uuid, p_order_id uuid, p_delivery_attempt_id uuid, p_reconcile_lease_token uuid, p_reconcile_lease_epoch bigint, p_outcome text, p_provider_message_id text, p_error_code text, p_retry_after_seconds integer"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "record_access_email_delivery_outcome",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_order_id uuid, p_delivery_attempt_id uuid, p_reconcile_lease_token uuid, p_reconcile_lease_epoch bigint, p_outcome text, p_provider_message_id text DEFAULT NULL::text, p_error_code text DEFAULT NULL::text, p_retry_after_seconds integer DEFAULT NULL::integer",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "69c0992f4763633eef60cb48f92878cbe88a74187af3d67788265eebd2191ba8",
      "identityArguments": "p_order_id uuid, p_delivery_attempt_id uuid, p_reconcile_lease_token uuid, p_reconcile_lease_epoch bigint, p_outcome text, p_provider_message_id text, p_error_code text, p_retry_after_seconds integer"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "record_access_email_preclaim_terminal_failure",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_order_id uuid, p_reconcile_lease_token uuid, p_reconcile_lease_epoch bigint, p_email_generation integer, p_error_code text",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "18f8b7b8e162398a631e3711bc4c037408a2db95b7c84db44e8833a47848f44f",
      "identityArguments": "p_order_id uuid, p_reconcile_lease_token uuid, p_reconcile_lease_epoch bigint, p_email_generation integer, p_error_code text"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "release_access_fulfillment_lease",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_order_id uuid, p_reconcile_lease_token uuid, p_reconcile_lease_epoch bigint, p_retry_after_seconds integer DEFAULT NULL::integer, p_error_code text DEFAULT NULL::text",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "11a740fe60092eaed513a705a885b911b6bb927af2fad8f43998903d69ffe378",
      "identityArguments": "p_order_id uuid, p_reconcile_lease_token uuid, p_reconcile_lease_epoch bigint, p_retry_after_seconds integer, p_error_code text"
    },
    {
      "acl": "{postgres=X/postgres,service_role=X/postgres}",
      "kind": "f",
      "name": "save_access_ticket_availability",
      "owner": "postgres",
      "config": [
        "search_path=public, pg_temp"
      ],
      "result": "jsonb",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_actor_auth_user_id uuid, p_local_id uuid, p_access_ticket_type_id uuid, p_valid_from date, p_valid_to date, p_weekdays jsonb, p_exceptions jsonb",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "4a2191d19c9171401773abad7b68bf05bfbdb920bf9057aba581fb44e1636dad",
      "identityArguments": "p_actor_auth_user_id uuid, p_local_id uuid, p_access_ticket_type_id uuid, p_valid_from date, p_valid_to date, p_weekdays jsonb, p_exceptions jsonb"
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "serialize_access_payment_evidence",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "trigger",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "f5b984519ea2ab933bb8197a977a80ce4df325c5471b2419876100eb5cab25d2",
      "identityArguments": ""
    },
    {
      "acl": "{postgres=X/postgres}",
      "kind": "f",
      "name": "update_access_order_item_quantity",
      "owner": "postgres",
      "config": [
        "search_path=\"\""
      ],
      "result": "TABLE(order_id uuid, order_item_id uuid, item_set_revision bigint)",
      "schema": "public",
      "strict": false,
      "language": "plpgsql",
      "parallel": "u",
      "arguments": "p_order_id uuid, p_expected_item_set_revision bigint, p_order_item_id uuid, p_quantity integer",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": true,
      "definitionSHA256": "92256399f39f1a643039c24927cc6307cbb8e7b3d960d955e7f520f6c7edd46e",
      "identityArguments": "p_order_id uuid, p_expected_item_set_revision bigint, p_order_item_id uuid, p_quantity integer"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "uuid_generate_v1",
      "owner": "postgres",
      "config": null,
      "result": "uuid",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "ec466cefabfac2c4f5a1e912197b6c37e3cc5301fe7a4df52cea5a067e14ede2",
      "identityArguments": ""
    },
    {
      "acl": null,
      "kind": "f",
      "name": "uuid_generate_v1mc",
      "owner": "postgres",
      "config": null,
      "result": "uuid",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "0df1a3c97455725a6f4b50d0314529bc9329c29628a90e802db4389ebc22f68e",
      "identityArguments": ""
    },
    {
      "acl": null,
      "kind": "f",
      "name": "uuid_generate_v3",
      "owner": "postgres",
      "config": null,
      "result": "uuid",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "namespace uuid, name text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "9a27e1e10699ba39ed6a2f992412955f1078473311ea06e6420983e447aaaa77",
      "identityArguments": "namespace uuid, name text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "uuid_generate_v4",
      "owner": "postgres",
      "config": null,
      "result": "uuid",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "",
      "leakproof": false,
      "volatility": "v",
      "securityDefiner": false,
      "definitionSHA256": "80fe41bee290286ae921e41a3b53ba18510b1f28340bb13b4a4171d19ae06abb",
      "identityArguments": ""
    },
    {
      "acl": null,
      "kind": "f",
      "name": "uuid_generate_v5",
      "owner": "postgres",
      "config": null,
      "result": "uuid",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "namespace uuid, name text",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "c5c6f4d31d7766b904f066fb623595d0ed4c8d68c836d7f00f8b8cb81b49ac33",
      "identityArguments": "namespace uuid, name text"
    },
    {
      "acl": null,
      "kind": "f",
      "name": "uuid_nil",
      "owner": "postgres",
      "config": null,
      "result": "uuid",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "0a4b58d7136f650e64263c59f1cbb9673f2144f86502306a89bfcb36fb6dd0d1",
      "identityArguments": ""
    },
    {
      "acl": null,
      "kind": "f",
      "name": "uuid_ns_dns",
      "owner": "postgres",
      "config": null,
      "result": "uuid",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "4b3ed18a1411fe5b867571a1b85a4f4b1246e0c1c59892e22ee482ead688ebf0",
      "identityArguments": ""
    },
    {
      "acl": null,
      "kind": "f",
      "name": "uuid_ns_oid",
      "owner": "postgres",
      "config": null,
      "result": "uuid",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "cfcff278680ae4d74d75fa9d02454c4929803b45e3d4cb0eabbb874fca079a90",
      "identityArguments": ""
    },
    {
      "acl": null,
      "kind": "f",
      "name": "uuid_ns_url",
      "owner": "postgres",
      "config": null,
      "result": "uuid",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "9c570e85eb45d6f8aa9bf84803dddb613a0b1431332d8ab92cc6fa0da4a32eb6",
      "identityArguments": ""
    },
    {
      "acl": null,
      "kind": "f",
      "name": "uuid_ns_x500",
      "owner": "postgres",
      "config": null,
      "result": "uuid",
      "schema": "public",
      "strict": true,
      "language": "c",
      "parallel": "s",
      "arguments": "",
      "leakproof": false,
      "volatility": "i",
      "securityDefiner": false,
      "definitionSHA256": "46ab608dfadaa5666ea475f55f4de83a4a375f7b147b93db93442ac9b3bfb1c6",
      "identityArguments": ""
    }
  ],
  "defaultAcl": [],
  "extensions": [
    {
      "name": "pgcrypto",
      "owner": "postgres",
      "schema": "public",
      "version": "1.3"
    },
    {
      "name": "plpgsql",
      "owner": "postgres",
      "schema": "pg_catalog",
      "version": "1.0"
    },
    {
      "name": "uuid-ossp",
      "owner": "postgres",
      "schema": "public",
      "version": "1.1"
    }
  ],
  "constraints": [
    {
      "name": "access_checkout_idempotency_completed_at_chk",
      "type": "c",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "completed_at",
        "created_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (completed_at IS NULL OR completed_at >= created_at)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_checkout_idempotency_expires_at_chk",
      "type": "c",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "expires_at",
        "created_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (expires_at > created_at)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_checkout_idempotency_failed_at_chk",
      "type": "c",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "failed_at",
        "created_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (failed_at IS NULL OR failed_at >= created_at)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_checkout_idempotency_key_length_chk",
      "type": "c",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "idempotency_key"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM idempotency_key)) >= 8 AND char_length(TRIM(BOTH FROM idempotency_key)) <= 128)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_checkout_idempotency_key_trimmed_chk",
      "type": "c",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "idempotency_key"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (idempotency_key = TRIM(BOTH FROM idempotency_key))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_checkout_idempotency_keys_order_id_fkey",
      "type": "f",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "order_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id) REFERENCES access_orders(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_checkout_idempotency_keys_pkey",
      "type": "p",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_checkout_idempotency_last_error_length_chk",
      "type": "c",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "last_error"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (last_error IS NULL OR char_length(last_error) <= 1000)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_checkout_idempotency_locked_until_chk",
      "type": "c",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "locked_until",
        "created_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (locked_until IS NULL OR locked_until > created_at)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_checkout_idempotency_order_attempt_pair_chk",
      "type": "c",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "order_id",
        "payment_attempt_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (order_id IS NULL AND payment_attempt_id IS NULL OR order_id IS NOT NULL AND payment_attempt_id IS NOT NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_checkout_idempotency_payment_attempt_order_fk",
      "type": "f",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "payment_attempt_id",
        "order_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (payment_attempt_id, order_id) REFERENCES payment_attempts(id, order_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "payment_attempts",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "order_id"
      ]
    },
    {
      "name": "access_checkout_idempotency_processing_lock_chk",
      "type": "c",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "status",
        "locked_until"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (status <> 'processing'::text OR locked_until IS NOT NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_checkout_idempotency_provider_length_chk",
      "type": "c",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "provider"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM provider)) >= 1 AND char_length(TRIM(BOTH FROM provider)) <= 64)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_checkout_idempotency_provider_normalized_chk",
      "type": "c",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "provider"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (provider = lower(TRIM(BOTH FROM provider)))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_checkout_idempotency_provider_operation_key_unique",
      "type": "u",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "provider",
        "provider_operation",
        "idempotency_key"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (provider, provider_operation, idempotency_key)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_checkout_idempotency_provider_operation_length_chk",
      "type": "c",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "provider_operation"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM provider_operation)) >= 1 AND char_length(TRIM(BOTH FROM provider_operation)) <= 64)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_checkout_idempotency_provider_operation_normalized_chk",
      "type": "c",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "provider_operation"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (provider_operation = lower(TRIM(BOTH FROM provider_operation)))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_checkout_idempotency_request_hash_chk",
      "type": "c",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "request_hash"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (request_hash ~ '^[0-9a-f]{64}$'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_checkout_idempotency_status_chk",
      "type": "c",
      "table": "access_checkout_idempotency_keys",
      "schema": "public",
      "columns": [
        "status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (status = ANY (ARRAY['processing'::text, 'succeeded'::text, 'failed'::text, 'manual_review'::text, 'expired'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_admissions_attempt_order_fk",
      "type": "f",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "columns": [
        "delivery_attempt_id",
        "order_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (delivery_attempt_id, order_id) REFERENCES access_email_delivery_attempts(id, order_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_email_delivery_attempts",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "order_id"
      ]
    },
    {
      "name": "access_email_delivery_admissions_attempt_ordinal_unique",
      "type": "u",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "columns": [
        "delivery_attempt_id",
        "provider_call_ordinal"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (delivery_attempt_id, provider_call_ordinal)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_admissions_authorization_revision_fk",
      "type": "f",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "columns": [
        "authorization_id",
        "order_id",
        "authorized_item_set_revision"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (authorization_id, order_id, authorized_item_set_revision) REFERENCES access_order_fulfillment_authorizations(authorization_id, order_id, authorized_item_set_revision) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_order_fulfillment_authorizations",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "authorization_id",
        "order_id",
        "authorized_item_set_revision"
      ]
    },
    {
      "name": "access_email_delivery_admissions_decision_chk",
      "type": "c",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "columns": [
        "decision",
        "decision_code"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (COALESCE(decision = 'ADMITTED'::text AND decision_code IS NULL OR decision = 'DENIED_NO_SEND'::text AND (decision_code = ANY (ARRAY['payment_ineligible'::text, 'issuance_ineligible'::text, 'payload_drift'::text, 'idempotency_window_expired'::text, 'lease_expired'::text])), false))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_admissions_outcome_chk",
      "type": "c",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "columns": [
        "observed_outcome",
        "observed_provider_message_id",
        "observed_error_code",
        "observed_retry_after_seconds",
        "outcome_observed_at",
        "decision"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (COALESCE(num_nonnulls(observed_outcome, observed_provider_message_id, observed_error_code, observed_retry_after_seconds, outcome_observed_at) = 0 OR decision = 'ADMITTED'::text AND outcome_observed_at IS NOT NULL AND isfinite(outcome_observed_at) AND (observed_outcome = 'accepted'::text AND observed_provider_message_id IS NOT NULL AND char_length(btrim(observed_provider_message_id)) > 0 AND observed_error_code IS NULL AND observed_retry_after_seconds IS NULL OR (observed_outcome = ANY (ARRAY['failed'::text, 'ambiguous'::text])) AND observed_provider_message_id IS NULL AND observed_error_code IS NOT NULL AND observed_error_code ~ '^[a-z][a-z0-9_]{0,63}$'::text AND (observed_retry_after_seconds IS NULL OR observed_retry_after_seconds >= 0 AND observed_retry_after_seconds <= 604800)), false))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_admissions_pkey",
      "type": "p",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "columns": [
        "admission_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (admission_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_admissions_values_chk",
      "type": "c",
      "table": "access_email_delivery_admissions",
      "schema": "public",
      "columns": [
        "provider_call_ordinal",
        "generation",
        "reconcile_lease_epoch",
        "authorized_item_set_revision",
        "payment_evidence_revision",
        "decided_at",
        "request_payload_hash",
        "idempotency_key",
        "delivery_attempt_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (provider_call_ordinal > 0 AND generation > 0 AND reconcile_lease_epoch > 0 AND authorized_item_set_revision >= 0 AND payment_evidence_revision >= 0 AND isfinite(decided_at) AND request_payload_hash ~ '^[0-9a-f]{64}$'::text AND idempotency_key = ('access-email-delivery/'::text || delivery_attempt_id::text))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_attempts_actor_chk",
      "type": "c",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "trigger_type",
        "requested_by_auth_user_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (trigger_type = 'automatic'::text AND requested_by_auth_user_id IS NULL OR trigger_type = 'manual'::text AND requested_by_auth_user_id IS NOT NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_attempts_call_count_chk",
      "type": "c",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "provider_call_count"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (provider_call_count > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_attempts_entry_count_chk",
      "type": "c",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "entry_count",
        "entry_ids"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (entry_count > 0 AND cardinality(entry_ids) = entry_count AND array_ndims(entry_ids) = 1 AND array_position(entry_ids, NULL::uuid) IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_attempts_generation_chk",
      "type": "c",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "generation"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (generation > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_attempts_id_order_unique",
      "type": "u",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "id",
        "order_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, order_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_attempts_key_non_empty_chk",
      "type": "c",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "idempotency_key"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM idempotency_key)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_attempts_order_id_fkey",
      "type": "f",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "order_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id) REFERENCES access_order_fulfillments(order_id) ON DELETE CASCADE",
      "deleteAction": "c",
      "updateAction": "a",
      "referencedTable": "access_order_fulfillments",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "order_id"
      ]
    },
    {
      "name": "access_email_delivery_attempts_pkey",
      "type": "p",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_attempts_pre051_call_count_chk",
      "type": "c",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "pre051_provider_call_count",
        "provider_call_count"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (pre051_provider_call_count IS NULL OR pre051_provider_call_count >= 0 AND pre051_provider_call_count <= provider_call_count)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_attempts_provider_non_empty_chk",
      "type": "c",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "provider"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM provider)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_attempts_request_hash_chk",
      "type": "c",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "request_payload_hash"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (request_payload_hash ~ '^[0-9a-f]{64}$'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_attempts_snapshot_hash_chk",
      "type": "c",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "entry_snapshot_hash"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (entry_snapshot_hash ~ '^[0-9a-f]{64}$'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_attempts_state_chk",
      "type": "c",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "status",
        "provider_message_id",
        "error_code",
        "finished_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (status = 'processing'::text AND provider_message_id IS NULL AND error_code IS NULL AND finished_at IS NULL OR status = 'accepted'::text AND provider_message_id IS NOT NULL AND char_length(TRIM(BOTH FROM provider_message_id)) > 0 AND error_code IS NULL AND finished_at IS NOT NULL OR status = 'failed'::text AND provider_message_id IS NULL AND error_code IS NOT NULL AND char_length(TRIM(BOTH FROM error_code)) > 0 AND finished_at IS NOT NULL OR status = 'ambiguous'::text AND provider_message_id IS NULL AND error_code IS NOT NULL AND char_length(TRIM(BOTH FROM error_code)) > 0 AND finished_at IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_attempts_status_chk",
      "type": "c",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (status = ANY (ARRAY['processing'::text, 'accepted'::text, 'failed'::text, 'ambiguous'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_attempts_template_version_chk",
      "type": "c",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "template_version"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM template_version)) > 0 AND template_version = TRIM(BOTH FROM template_version))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_attempts_trigger_type_chk",
      "type": "c",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "trigger_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (trigger_type = ANY (ARRAY['automatic'::text, 'manual'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_email_delivery_attempts_window_chk",
      "type": "c",
      "table": "access_email_delivery_attempts",
      "schema": "public",
      "columns": [
        "idempotency_expires_at",
        "started_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (idempotency_expires_at > started_at)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_attendee_document_non_empty_chk",
      "type": "c",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "attendee_document"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM attendee_document)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_attendee_email_non_empty_chk",
      "type": "c",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "attendee_email"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM attendee_email)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_attendee_last_name_non_empty_chk",
      "type": "c",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "attendee_last_name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM attendee_last_name)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_attendee_name_non_empty_chk",
      "type": "c",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "attendee_name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM attendee_name)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_attendee_phone_non_empty_chk",
      "type": "c",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "attendee_phone"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM attendee_phone)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_checkin_status_chk",
      "type": "c",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "checkin_status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (checkin_status = ANY (ARRAY['unused'::text, 'used'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_checkin_token_unique",
      "type": "u",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "checkin_token"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (checkin_token)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_checkin_used_at_chk",
      "type": "c",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "checkin_status",
        "used_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (checkin_status = 'used'::text AND used_at IS NOT NULL OR checkin_status = 'unused'::text AND used_at IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_email_sent_at_chk",
      "type": "c",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "email_status",
        "email_sent_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (email_status <> 'sent'::text OR email_sent_at IS NOT NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_email_status_chk",
      "type": "c",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "email_status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (email_status = ANY (ARRAY['not_sent'::text, 'sent'::text, 'failed'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_order_access_date_alignment_fk",
      "type": "f",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "order_id",
        "access_date"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id, access_date) REFERENCES access_orders(id, access_date) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "access_date"
      ]
    },
    {
      "name": "access_entries_order_event_alignment_fk",
      "type": "f",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "order_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id, event_id) REFERENCES access_orders(id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "access_entries_order_id_fkey",
      "type": "f",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "order_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id) REFERENCES access_orders(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_entries_order_item_alignment_fk",
      "type": "f",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "order_item_id",
        "order_id",
        "access_ticket_type_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_item_id, order_id, access_ticket_type_id) REFERENCES access_order_items(id, order_id, access_ticket_type_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_order_items",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "order_id",
        "access_ticket_type_id"
      ]
    },
    {
      "name": "access_entries_order_item_event_alignment_fk",
      "type": "f",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "order_item_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_item_id, event_id) REFERENCES access_order_items(id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_order_items",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "access_entries_order_item_local_alignment_fk",
      "type": "f",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "order_item_id",
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_item_id, local_id) REFERENCES access_order_items(id, local_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_order_items",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "local_id"
      ]
    },
    {
      "name": "access_entries_order_item_unit_index_unique",
      "type": "u",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "order_item_id",
        "unit_index"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (order_item_id, unit_index)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_order_local_alignment_fk",
      "type": "f",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "order_id",
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id, local_id) REFERENCES access_orders(id, local_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "local_id"
      ]
    },
    {
      "name": "access_entries_pkey",
      "type": "p",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_source_consistency_chk",
      "type": "c",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "source_type",
        "local_id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = 'local'::text AND local_id IS NOT NULL AND event_id IS NULL OR source_type = 'event'::text AND event_id IS NOT NULL AND local_id IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_source_type_chk",
      "type": "c",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "source_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = ANY (ARRAY['local'::text, 'event'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_status_chk",
      "type": "c",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (status = ANY (ARRAY['issued'::text, 'voided'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_ticket_type_event_alignment_fk",
      "type": "f",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "access_ticket_type_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id, event_id) REFERENCES access_ticket_types(id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "access_entries_ticket_type_local_alignment_fk",
      "type": "f",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "access_ticket_type_id",
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id, local_id) REFERENCES access_ticket_types(id, local_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "local_id"
      ]
    },
    {
      "name": "access_entries_unit_index_positive_chk",
      "type": "c",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "unit_index"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (unit_index > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_voided_at_chk",
      "type": "c",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "status",
        "voided_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (status = 'voided'::text AND voided_at IS NOT NULL OR status = 'issued'::text AND voided_at IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_entries_voided_not_used_chk",
      "type": "c",
      "table": "access_entries",
      "schema": "public",
      "columns": [
        "status",
        "checkin_status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (NOT (status = 'voided'::text AND checkin_status = 'used'::text))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_auth_actor_chk",
      "type": "c",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "fulfillment_authorization_kind",
        "actor_kind",
        "fulfillment_authorized_by",
        "source_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (fulfillment_authorization_kind = 'APPROVED_PAYMENT'::text AND actor_kind = 'SYSTEM_PAYMENT'::text AND fulfillment_authorized_by IS NULL OR (fulfillment_authorization_kind = ANY (ARRAY['MANUAL_TRANSFER_CONFIRMED'::text, 'COURTESY_AUTHORIZED'::text])) AND actor_kind = 'EVENT_OWNER'::text AND fulfillment_authorized_by IS NOT NULL AND source_type = 'event'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_auth_approved_payment_evidence_chk",
      "type": "c",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "fulfillment_authorization_kind",
        "approved_payment_provider",
        "approved_payment_provider_operation",
        "approved_payment_response_code",
        "approved_payment_confirmed_at",
        "approved_payment_provider_attempt_ref",
        "approved_payment_provider_transaction_id",
        "approved_payment_provider_amount_text",
        "authorized_total_amount_minor"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (COALESCE(\nCASE\n    WHEN fulfillment_authorization_kind = 'APPROVED_PAYMENT'::text THEN approved_payment_provider = 'bancard'::text AND approved_payment_provider_operation = 'single_buy'::text AND approved_payment_response_code = '00'::text AND approved_payment_confirmed_at IS NOT NULL AND isfinite(approved_payment_confirmed_at) AND approved_payment_provider_attempt_ref IS NOT NULL AND char_length(btrim(approved_payment_provider_attempt_ref)) > 0 AND (approved_payment_provider_transaction_id IS NULL OR char_length(btrim(approved_payment_provider_transaction_id)) > 0) AND approved_payment_provider_amount_text = (authorized_total_amount_minor::text || '.00'::text)\n    WHEN fulfillment_authorization_kind = ANY (ARRAY['MANUAL_TRANSFER_CONFIRMED'::text, 'COURTESY_AUTHORIZED'::text]) THEN num_nonnulls(approved_payment_provider, approved_payment_provider_operation, approved_payment_response_code, approved_payment_confirmed_at, approved_payment_provider_attempt_ref, approved_payment_provider_transaction_id, approved_payment_provider_amount_text) = 0\n    ELSE false\nEND, false))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_auth_authorized_at_chk",
      "type": "c",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "fulfillment_authorized_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (isfinite(fulfillment_authorized_at))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_auth_id_order_entries_unique",
      "type": "u",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "authorization_id",
        "order_id",
        "authorized_expected_entry_count"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (authorization_id, order_id, authorized_expected_entry_count)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_auth_id_order_revision_unique",
      "type": "u",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "authorization_id",
        "order_id",
        "authorized_item_set_revision"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (authorization_id, order_id, authorized_item_set_revision)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_auth_kind_chk",
      "type": "c",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "fulfillment_authorization_kind"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (fulfillment_authorization_kind = ANY (ARRAY['APPROVED_PAYMENT'::text, 'MANUAL_TRANSFER_CONFIRMED'::text, 'COURTESY_AUTHORIZED'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_auth_kind_fields_chk",
      "type": "c",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "fulfillment_authorization_kind",
        "payment_attempt_id",
        "authorized_total_amount_minor",
        "fulfillment_authorization_reference",
        "manual_confirmed_amount_minor",
        "manual_currency",
        "manual_confirmed_at",
        "manual_reconciliation_evidence_reference",
        "courtesy_reason_code",
        "courtesy_reason_text",
        "authorized_currency",
        "fulfillment_authorized_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (COALESCE(fulfillment_authorization_kind = 'APPROVED_PAYMENT'::text AND payment_attempt_id IS NOT NULL AND authorized_total_amount_minor > 0 AND fulfillment_authorization_reference = ('payment_attempt:'::text || payment_attempt_id::text) AND manual_confirmed_amount_minor IS NULL AND manual_currency IS NULL AND manual_confirmed_at IS NULL AND manual_reconciliation_evidence_reference IS NULL AND courtesy_reason_code IS NULL AND courtesy_reason_text IS NULL OR fulfillment_authorization_kind = 'MANUAL_TRANSFER_CONFIRMED'::text AND payment_attempt_id IS NULL AND manual_confirmed_amount_minor IS NOT NULL AND manual_confirmed_amount_minor > 0 AND manual_confirmed_amount_minor = authorized_total_amount_minor AND manual_currency IS NOT NULL AND manual_currency = authorized_currency AND manual_confirmed_at IS NOT NULL AND isfinite(manual_confirmed_at) AND manual_confirmed_at <= fulfillment_authorized_at AND manual_reconciliation_evidence_reference IS NOT NULL AND octet_length(manual_reconciliation_evidence_reference) >= 1 AND octet_length(manual_reconciliation_evidence_reference) <= 256 AND manual_reconciliation_evidence_reference = btrim(manual_reconciliation_evidence_reference) AND manual_reconciliation_evidence_reference !~ '[[:cntrl:]]'::text AND courtesy_reason_code IS NULL AND courtesy_reason_text IS NULL OR fulfillment_authorization_kind = 'COURTESY_AUTHORIZED'::text AND payment_attempt_id IS NULL AND manual_confirmed_amount_minor IS NULL AND manual_currency IS NULL AND manual_confirmed_at IS NULL AND manual_reconciliation_evidence_reference IS NULL AND courtesy_reason_code IS NOT NULL AND (courtesy_reason_code = ANY (ARRAY['ORGANIZER_ALLOCATION'::text, 'SPONSOR_ALLOCATION'::text, 'STAFF_GUEST'::text, 'CUSTOMER_SUPPORT_REPLACEMENT'::text, 'PROMOTIONAL_COMP'::text, 'OTHER'::text])) AND courtesy_reason_text IS NOT NULL AND octet_length(courtesy_reason_text) >= 1 AND octet_length(courtesy_reason_text) <= 1024 AND btrim(courtesy_reason_text) <> ''::text AND courtesy_reason_text !~ '[[:cntrl:]]'::text, false))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_auth_order_event_fk",
      "type": "f",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "order_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id, event_id) REFERENCES access_orders(id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "access_auth_order_local_fk",
      "type": "f",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "order_id",
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id, local_id) REFERENCES access_orders(id, local_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "local_id"
      ]
    },
    {
      "name": "access_auth_order_money_fk",
      "type": "f",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "order_id",
        "authorized_total_amount_minor",
        "authorized_currency"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id, authorized_total_amount_minor, authorized_currency) REFERENCES access_orders(id, amount_gs, currency) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "amount_gs",
        "currency"
      ]
    },
    {
      "name": "access_auth_order_unique",
      "type": "u",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "order_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (order_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_auth_parent_pins_fk",
      "type": "f",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "order_id",
        "authorization_id",
        "authorized_item_set_revision"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": true,
      "definition": "FOREIGN KEY (order_id, authorization_id, authorized_item_set_revision) REFERENCES access_orders(id, fulfillment_authorization_id, authorized_item_set_revision) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": true,
      "referencedColumns": [
        "id",
        "fulfillment_authorization_id",
        "authorized_item_set_revision"
      ]
    },
    {
      "name": "access_auth_payment_event_fk",
      "type": "f",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "payment_attempt_id",
        "order_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (payment_attempt_id, order_id, event_id) REFERENCES payment_attempts(id, order_id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "payment_attempts",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "order_id",
        "event_id"
      ]
    },
    {
      "name": "access_auth_payment_local_fk",
      "type": "f",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "payment_attempt_id",
        "order_id",
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (payment_attempt_id, order_id, local_id) REFERENCES payment_attempts(id, order_id, local_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "payment_attempts",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "order_id",
        "local_id"
      ]
    },
    {
      "name": "access_auth_pkey",
      "type": "p",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "authorization_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (authorization_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_auth_reference_chk",
      "type": "c",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "fulfillment_authorization_reference"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (octet_length(fulfillment_authorization_reference) >= 1 AND octet_length(fulfillment_authorization_reference) <= 256 AND fulfillment_authorization_reference = btrim(fulfillment_authorization_reference) AND fulfillment_authorization_reference !~ '[[:cntrl:]]'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_auth_revision_chk",
      "type": "c",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "authorized_item_set_revision"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (authorized_item_set_revision >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_auth_scope_chk",
      "type": "c",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "source_type",
        "local_id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = 'local'::text AND local_id IS NOT NULL AND event_id IS NULL OR source_type = 'event'::text AND event_id IS NOT NULL AND local_id IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_auth_serialization_chk",
      "type": "c",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "item_set_serialization_version",
        "authorized_item_set_hash"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (item_set_serialization_version = 1 AND octet_length(authorized_item_set_hash) = 32)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_auth_summary_chk",
      "type": "c",
      "table": "access_order_fulfillment_authorizations",
      "schema": "public",
      "columns": [
        "authorized_item_count",
        "authorized_commercial_unit_count",
        "authorized_stock_unit_count",
        "authorized_expected_entry_count",
        "authorized_total_amount_minor",
        "authorized_currency"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (authorized_item_count > 0 AND authorized_commercial_unit_count >= authorized_item_count AND authorized_stock_unit_count = authorized_commercial_unit_count AND authorized_expected_entry_count >= authorized_commercial_unit_count AND authorized_total_amount_minor >= 0 AND authorized_currency = 'PYG'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_fulfillments_authorized_entries_fk",
      "type": "f",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "authorization_id",
        "order_id",
        "expected_entries"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (authorization_id, order_id, expected_entries) REFERENCES access_order_fulfillment_authorizations(authorization_id, order_id, authorized_expected_entry_count) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_order_fulfillment_authorizations",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "authorization_id",
        "order_id",
        "authorized_expected_entry_count"
      ]
    },
    {
      "name": "access_fulfillments_unbound_shape_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "authorization_id",
        "issued_entries",
        "issuance_status",
        "email_status",
        "email_generation",
        "email_next_attempt_at",
        "email_sent_at",
        "email_last_error_code",
        "email_last_error_at",
        "email_provider_message_id",
        "email_preclaim_terminal_request_hash"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (authorization_id IS NOT NULL OR issued_entries = 0 AND (issuance_status = ANY (ARRAY['pending'::text, 'manual_review'::text])) AND email_status = 'pending'::text AND email_generation = 1 AND email_next_attempt_at IS NULL AND email_sent_at IS NULL AND email_last_error_code IS NULL AND email_last_error_at IS NULL AND email_provider_message_id IS NULL AND email_preclaim_terminal_request_hash IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_attempt_clock_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "issuance_attempt_count",
        "issuance_last_attempt_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (issuance_attempt_count = 0 AND issuance_last_attempt_at IS NULL OR issuance_attempt_count > 0 AND issuance_last_attempt_at IS NOT NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_attempt_order_fk",
      "type": "f",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "approved_payment_attempt_id",
        "order_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (approved_payment_attempt_id, order_id) REFERENCES payment_attempts(id, order_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "payment_attempts",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "order_id"
      ]
    },
    {
      "name": "access_order_fulfillments_counts_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "expected_entries",
        "issued_entries",
        "issuance_attempt_count",
        "email_generation"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (expected_entries >= 0 AND issued_entries >= 0 AND issuance_attempt_count >= 0 AND email_generation > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_email_error_pair_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "email_last_error_code",
        "email_last_error_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (email_last_error_code IS NULL AND email_last_error_at IS NULL OR email_last_error_code IS NOT NULL AND char_length(TRIM(BOTH FROM email_last_error_code)) > 0 AND email_last_error_at IS NOT NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_email_preclaim_terminal_marker_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "email_preclaim_terminal_request_hash",
        "issuance_status",
        "issuance_review_status",
        "email_status",
        "email_next_attempt_at",
        "email_sent_at",
        "email_last_error_code",
        "email_last_error_at",
        "email_provider_message_id",
        "reconcile_lease_token",
        "reconcile_lease_expires_at",
        "reconcile_lease_epoch",
        "email_generation"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (email_preclaim_terminal_request_hash IS NULL OR email_preclaim_terminal_request_hash ~ '^[0-9a-f]{64}$'::text AND issuance_status = 'complete'::text AND issuance_review_status = 'none'::text AND email_status = 'manual_review'::text AND email_next_attempt_at IS NULL AND email_sent_at IS NULL AND (email_last_error_code = 'order_invalid'::text OR email_last_error_code = 'order_items_invalid'::text OR email_last_error_code = 'entries_not_found'::text OR email_last_error_code = 'entries_invalid'::text OR email_last_error_code = 'entry_count_mismatch'::text OR email_last_error_code = 'entry_not_deliverable'::text OR email_last_error_code = 'source_invalid'::text OR email_last_error_code = 'invalid_recipient'::text) AND email_last_error_at IS NOT NULL AND email_provider_message_id IS NULL AND reconcile_lease_token IS NULL AND reconcile_lease_expires_at IS NULL AND reconcile_lease_epoch > 0 AND email_generation > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_email_state_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "issuance_status",
        "email_status",
        "email_next_attempt_at",
        "email_sent_at",
        "email_last_error_code",
        "email_last_error_at",
        "email_provider_message_id",
        "reconcile_lease_token",
        "reconcile_lease_expires_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (issuance_status <> 'complete'::text AND email_status = 'pending'::text AND email_next_attempt_at IS NULL AND email_sent_at IS NULL AND email_last_error_code IS NULL AND email_last_error_at IS NULL AND email_provider_message_id IS NULL OR issuance_status = 'complete'::text AND (email_status = 'pending'::text AND email_next_attempt_at IS NOT NULL AND email_sent_at IS NULL AND email_last_error_code IS NULL AND email_last_error_at IS NULL AND email_provider_message_id IS NULL OR email_status = 'processing'::text AND reconcile_lease_token IS NOT NULL AND reconcile_lease_expires_at IS NOT NULL AND email_next_attempt_at IS NULL AND email_sent_at IS NULL AND email_last_error_code IS NULL AND email_last_error_at IS NULL AND email_provider_message_id IS NULL OR email_status = 'failed'::text AND email_next_attempt_at IS NOT NULL AND email_sent_at IS NULL AND email_last_error_code IS NOT NULL AND email_last_error_at IS NOT NULL AND email_provider_message_id IS NULL OR email_status = 'sent'::text AND email_next_attempt_at IS NULL AND email_sent_at IS NOT NULL AND email_last_error_code IS NULL AND email_last_error_at IS NULL AND reconcile_lease_token IS NULL AND reconcile_lease_expires_at IS NULL OR email_status = 'manual_review'::text AND email_next_attempt_at IS NULL AND email_sent_at IS NULL AND email_last_error_code IS NOT NULL AND email_last_error_at IS NOT NULL AND email_provider_message_id IS NULL AND reconcile_lease_token IS NULL AND reconcile_lease_expires_at IS NULL))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_email_status_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "email_status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (email_status = ANY (ARRAY['pending'::text, 'processing'::text, 'failed'::text, 'sent'::text, 'manual_review'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_issuance_error_pair_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "issuance_last_error_code",
        "issuance_last_error_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (issuance_last_error_code IS NULL AND issuance_last_error_at IS NULL OR issuance_last_error_code IS NOT NULL AND char_length(TRIM(BOTH FROM issuance_last_error_code)) > 0 AND issuance_last_error_at IS NOT NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_issuance_review_error_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "issuance_review_status",
        "issuance_review_error_code",
        "issuance_review_error_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (issuance_review_status = 'none'::text AND issuance_review_error_code IS NULL AND issuance_review_error_at IS NULL OR issuance_review_status = 'manual_review'::text AND issuance_review_error_code IS NOT NULL AND char_length(TRIM(BOTH FROM issuance_review_error_code)) > 0 AND issuance_review_error_at IS NOT NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_issuance_review_relation_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "issuance_review_status",
        "issuance_status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (issuance_review_status = 'none'::text OR issuance_review_status = 'manual_review'::text AND issuance_status = 'complete'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_issuance_review_status_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "issuance_review_status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (issuance_review_status = ANY (ARRAY['none'::text, 'manual_review'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_issuance_state_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "issuance_status",
        "expected_entries",
        "issued_entries",
        "issuance_next_attempt_at",
        "issuance_last_error_code",
        "issuance_last_error_at",
        "issuance_review_status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (issuance_status = 'pending'::text AND expected_entries > 0 AND issued_entries = 0 AND issuance_next_attempt_at IS NOT NULL OR issuance_status = 'partial'::text AND expected_entries > 0 AND issued_entries > 0 AND issued_entries < expected_entries AND issuance_next_attempt_at IS NOT NULL OR issuance_status = 'complete'::text AND expected_entries > 0 AND issuance_next_attempt_at IS NULL AND issuance_last_error_code IS NULL AND issuance_last_error_at IS NULL AND (issuance_review_status = 'none'::text AND issued_entries = expected_entries OR issuance_review_status = 'manual_review'::text) OR issuance_status = 'manual_review'::text AND issuance_next_attempt_at IS NULL AND issuance_last_error_code IS NOT NULL AND issuance_last_error_at IS NOT NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_issuance_status_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "issuance_status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (issuance_status = ANY (ARRAY['pending'::text, 'partial'::text, 'complete'::text, 'manual_review'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_lease_epoch_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "reconcile_lease_epoch"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (reconcile_lease_epoch >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_lease_pair_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "reconcile_lease_token",
        "reconcile_lease_expires_at",
        "reconcile_lease_epoch"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (reconcile_lease_token IS NULL AND reconcile_lease_expires_at IS NULL OR reconcile_lease_token IS NOT NULL AND reconcile_lease_expires_at IS NOT NULL AND reconcile_lease_epoch > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_order_id_fkey",
      "type": "f",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "order_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id) REFERENCES access_orders(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_order_fulfillments_pkey",
      "type": "p",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "order_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (order_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_provider_message_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "email_provider_message_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (email_provider_message_id IS NULL OR char_length(TRIM(BOTH FROM email_provider_message_id)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_fulfillments_timestamps_chk",
      "type": "c",
      "table": "access_order_fulfillments",
      "schema": "public",
      "columns": [
        "updated_at",
        "created_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (updated_at >= created_at)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_access_ticket_type_id_fkey",
      "type": "f",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "access_ticket_type_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id) REFERENCES access_ticket_types(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_order_items_commercial_batch_code_snapshot_chk",
      "type": "c",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "commercial_batch_code_snapshot"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (commercial_batch_code_snapshot IS NULL OR char_length(commercial_batch_code_snapshot) >= 1 AND char_length(commercial_batch_code_snapshot) <= 64 AND commercial_batch_code_snapshot = btrim(commercial_batch_code_snapshot) AND commercial_batch_code_snapshot ~ '^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_commercial_snapshot_scope_chk",
      "type": "c",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "source_type",
        "event_product_code_snapshot",
        "commercial_batch_code_snapshot"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = 'local'::text AND event_product_code_snapshot IS NULL AND commercial_batch_code_snapshot IS NULL OR source_type = 'event'::text AND event_product_code_snapshot IS NOT NULL AND commercial_batch_code_snapshot IS NOT NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_currency_chk",
      "type": "c",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "currency"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (currency = 'PYG'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_entries_per_unit_positive_chk",
      "type": "c",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "entries_per_unit"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (entries_per_unit > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_entry_alignment_unique",
      "type": "u",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "id",
        "order_id",
        "access_ticket_type_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, order_id, access_ticket_type_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_event_product_code_snapshot_chk",
      "type": "c",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "event_product_code_snapshot"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (event_product_code_snapshot IS NULL OR char_length(event_product_code_snapshot) >= 1 AND char_length(event_product_code_snapshot) <= 64 AND event_product_code_snapshot = btrim(event_product_code_snapshot) AND event_product_code_snapshot ~ '^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_id_event_id_unique",
      "type": "u",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, event_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_id_local_id_unique",
      "type": "u",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "id",
        "local_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, local_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_id_quantity_unique",
      "type": "u",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "id",
        "quantity"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, quantity)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_name_snapshot_non_empty_chk",
      "type": "c",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "name_snapshot"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM name_snapshot)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_order_event_alignment_fk",
      "type": "f",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "order_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id, event_id) REFERENCES access_orders(id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "access_order_items_order_id_fkey",
      "type": "f",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "order_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id) REFERENCES access_orders(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_order_items_order_local_alignment_fk",
      "type": "f",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "order_id",
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id, local_id) REFERENCES access_orders(id, local_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "local_id"
      ]
    },
    {
      "name": "access_order_items_order_ticket_type_unique",
      "type": "u",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "order_id",
        "access_ticket_type_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (order_id, access_ticket_type_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_payment_kind_chk",
      "type": "c",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "payment_kind"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (payment_kind = ANY (ARRAY['paid'::text, 'free_pass'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_payment_kind_price_chk",
      "type": "c",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "payment_kind",
        "unit_price_gs"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (payment_kind = 'free_pass'::text AND unit_price_gs = 0 OR payment_kind = 'paid'::text AND unit_price_gs > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_pkey",
      "type": "p",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_quantity_positive_chk",
      "type": "c",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "quantity"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (quantity > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_source_consistency_chk",
      "type": "c",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "source_type",
        "local_id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = 'local'::text AND local_id IS NOT NULL AND event_id IS NULL OR source_type = 'event'::text AND event_id IS NOT NULL AND local_id IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_source_type_chk",
      "type": "c",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "source_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = ANY (ARRAY['local'::text, 'event'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_stock_units_positive_chk",
      "type": "c",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "stock_units"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (stock_units > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_stock_units_quantity_chk",
      "type": "c",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "stock_units",
        "quantity"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (stock_units = quantity)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_subtotal_gs_chk",
      "type": "c",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "subtotal_gs",
        "unit_price_gs",
        "quantity"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (subtotal_gs = (unit_price_gs * quantity))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_order_items_ticket_type_event_alignment_fk",
      "type": "f",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "access_ticket_type_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id, event_id) REFERENCES access_ticket_types(id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "access_order_items_ticket_type_local_alignment_fk",
      "type": "f",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "access_ticket_type_id",
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id, local_id) REFERENCES access_ticket_types(id, local_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "local_id"
      ]
    },
    {
      "name": "access_order_items_unit_price_gs_non_negative_chk",
      "type": "c",
      "table": "access_order_items",
      "schema": "public",
      "columns": [
        "unit_price_gs"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (unit_price_gs >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_amount_gs_non_negative_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "amount_gs"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (amount_gs >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_auth_pointer_unique",
      "type": "u",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "id",
        "fulfillment_authorization_id",
        "authorized_item_set_revision"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, fulfillment_authorization_id, authorized_item_set_revision)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_auth_revision_fk",
      "type": "f",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "fulfillment_authorization_id",
        "id",
        "authorized_item_set_revision"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (fulfillment_authorization_id, id, authorized_item_set_revision) REFERENCES access_order_fulfillment_authorizations(authorization_id, order_id, authorized_item_set_revision) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_order_fulfillment_authorizations",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "authorization_id",
        "order_id",
        "authorized_item_set_revision"
      ]
    },
    {
      "name": "access_orders_authorization_pins_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "authorized_item_set_revision",
        "fulfillment_authorization_id",
        "item_set_revision"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (authorized_item_set_revision IS NULL AND fulfillment_authorization_id IS NULL OR authorized_item_set_revision IS NOT NULL AND fulfillment_authorization_id IS NOT NULL AND authorized_item_set_revision = item_set_revision)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_buyer_document_non_empty_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "buyer_document"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM buyer_document)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_buyer_email_non_empty_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "buyer_email"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM buyer_email)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_buyer_last_name_non_empty_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "buyer_last_name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM buyer_last_name)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_buyer_name_non_empty_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "buyer_name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM buyer_name)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_buyer_phone_non_empty_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "buyer_phone"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM buyer_phone)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_courtesy_authorization_required",
      "type": "t",
      "table": "access_orders",
      "schema": "public",
      "columns": null,
      "matchType": " ",
      "validated": true,
      "deferrable": true,
      "definition": "TRIGGER DEFERRABLE INITIALLY DEFERRED",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": true,
      "referencedColumns": null
    },
    {
      "name": "access_orders_currency_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "currency"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (currency = 'PYG'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_event_id_fkey",
      "type": "f",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "events",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_orders_id_access_date_unique",
      "type": "u",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "id",
        "access_date"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, access_date)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_id_amount_currency_unique",
      "type": "u",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "id",
        "amount_gs",
        "currency"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, amount_gs, currency)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_id_event_id_unique",
      "type": "u",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, event_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_id_local_id_unique",
      "type": "u",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "id",
        "local_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, local_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_local_id_fkey",
      "type": "f",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_orders_order_source_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "order_source"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (order_source IS NULL OR (order_source = ANY (ARRAY['electronic_checkout'::text, 'manual_transfer'::text, 'courtesy'::text, 'organizer_allocation'::text, 'support_replacement'::text])))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_origin_key_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "origin_idempotency_key"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (origin_idempotency_key IS NULL OR octet_length(origin_idempotency_key) >= 8 AND octet_length(origin_idempotency_key) <= 128 AND origin_idempotency_key = btrim(origin_idempotency_key) AND origin_idempotency_key !~ '[[:cntrl:]]'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_origin_provenance_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "order_source",
        "source_type",
        "fulfillment_authorization_id",
        "authorized_item_set_revision",
        "origin_idempotency_key",
        "created_by_auth_user_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (COALESCE(order_source IS NULL AND source_type = 'local'::text AND fulfillment_authorization_id IS NULL AND authorized_item_set_revision IS NULL AND origin_idempotency_key IS NULL AND created_by_auth_user_id IS NULL OR order_source = 'electronic_checkout'::text AND origin_idempotency_key IS NULL AND created_by_auth_user_id IS NULL OR (order_source = ANY (ARRAY['manual_transfer'::text, 'courtesy'::text, 'organizer_allocation'::text, 'support_replacement'::text])) AND source_type = 'event'::text AND origin_idempotency_key IS NOT NULL AND created_by_auth_user_id IS NOT NULL, false))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_payment_evidence_revision_nonnegative_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "payment_evidence_revision"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (payment_evidence_revision >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_payment_required_amount_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "payment_required",
        "amount_gs"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (payment_required = true OR amount_gs = 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_pkey",
      "type": "p",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_public_ref_non_empty_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "public_ref"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM public_ref)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_public_ref_unique",
      "type": "u",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "public_ref"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (public_ref)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_revision_nonnegative_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "item_set_revision"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (item_set_revision >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_source_consistency_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "source_type",
        "local_id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = 'local'::text AND local_id IS NOT NULL AND event_id IS NULL OR source_type = 'event'::text AND event_id IS NOT NULL AND local_id IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_source_type_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "source_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = ANY (ARRAY['local'::text, 'event'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_orders_status_chk",
      "type": "c",
      "table": "access_orders",
      "schema": "public",
      "columns": [
        "status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (status = ANY (ARRAY['pending_payment'::text, 'paid'::text, 'cancelled'::text, 'expired'::text, 'manual_review'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_stock_limits_access_ticket_type_id_fkey",
      "type": "f",
      "table": "access_stock_limits",
      "schema": "public",
      "columns": [
        "access_ticket_type_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id) REFERENCES access_ticket_types(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_stock_limits_capacity_chk",
      "type": "c",
      "table": "access_stock_limits",
      "schema": "public",
      "columns": [
        "stock_mode",
        "capacity"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (stock_mode = 'unlimited'::text AND capacity IS NULL OR stock_mode = 'limited'::text AND capacity IS NOT NULL AND capacity >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_stock_limits_event_id_fkey",
      "type": "f",
      "table": "access_stock_limits",
      "schema": "public",
      "columns": [
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "events",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_stock_limits_local_id_fkey",
      "type": "f",
      "table": "access_stock_limits",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_stock_limits_pkey",
      "type": "p",
      "table": "access_stock_limits",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_stock_limits_source_consistency_chk",
      "type": "c",
      "table": "access_stock_limits",
      "schema": "public",
      "columns": [
        "source_type",
        "local_id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = 'local'::text AND local_id IS NOT NULL AND event_id IS NULL OR source_type = 'event'::text AND event_id IS NOT NULL AND local_id IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_stock_limits_source_type_chk",
      "type": "c",
      "table": "access_stock_limits",
      "schema": "public",
      "columns": [
        "source_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = ANY (ARRAY['local'::text, 'event'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_stock_limits_stock_mode_chk",
      "type": "c",
      "table": "access_stock_limits",
      "schema": "public",
      "columns": [
        "stock_mode"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (stock_mode = ANY (ARRAY['unlimited'::text, 'limited'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_stock_limits_ticket_type_date_unique",
      "type": "u",
      "table": "access_stock_limits",
      "schema": "public",
      "columns": [
        "access_ticket_type_id",
        "access_date"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (access_ticket_type_id, access_date)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_stock_limits_ticket_type_event_alignment_fk",
      "type": "f",
      "table": "access_stock_limits",
      "schema": "public",
      "columns": [
        "access_ticket_type_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id, event_id) REFERENCES access_ticket_types(id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "access_stock_limits_ticket_type_local_alignment_fk",
      "type": "f",
      "table": "access_stock_limits",
      "schema": "public",
      "columns": [
        "access_ticket_type_id",
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id, local_id) REFERENCES access_ticket_types(id, local_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "local_id"
      ]
    },
    {
      "name": "access_stock_reservations_access_ticket_type_id_fkey",
      "type": "f",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "access_ticket_type_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id) REFERENCES access_ticket_types(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_stock_reservations_event_id_fkey",
      "type": "f",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "events",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_stock_reservations_expires_at_chk",
      "type": "c",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "expires_at",
        "created_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (expires_at > created_at)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_stock_reservations_local_id_fkey",
      "type": "f",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_stock_reservations_order_access_date_alignment_fk",
      "type": "f",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "order_id",
        "access_date"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id, access_date) REFERENCES access_orders(id, access_date) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "access_date"
      ]
    },
    {
      "name": "access_stock_reservations_order_event_alignment_fk",
      "type": "f",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "order_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id, event_id) REFERENCES access_orders(id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "access_stock_reservations_order_id_fkey",
      "type": "f",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "order_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id) REFERENCES access_orders(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_stock_reservations_order_item_alignment_fk",
      "type": "f",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "order_item_id",
        "order_id",
        "access_ticket_type_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_item_id, order_id, access_ticket_type_id) REFERENCES access_order_items(id, order_id, access_ticket_type_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_order_items",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "order_id",
        "access_ticket_type_id"
      ]
    },
    {
      "name": "access_stock_reservations_order_item_id_fkey",
      "type": "f",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "order_item_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_item_id) REFERENCES access_order_items(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_order_items",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_stock_reservations_order_item_quantity_fk",
      "type": "f",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "order_item_id",
        "quantity"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_item_id, quantity) REFERENCES access_order_items(id, quantity) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_order_items",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "quantity"
      ]
    },
    {
      "name": "access_stock_reservations_order_item_unique",
      "type": "u",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "order_item_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (order_item_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_stock_reservations_order_local_alignment_fk",
      "type": "f",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "order_id",
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id, local_id) REFERENCES access_orders(id, local_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "local_id"
      ]
    },
    {
      "name": "access_stock_reservations_pkey",
      "type": "p",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_stock_reservations_quantity_positive_chk",
      "type": "c",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "quantity"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (quantity > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_stock_reservations_released_at_chk",
      "type": "c",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "status",
        "released_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK ((status = ANY (ARRAY['released'::text, 'expired'::text])) AND released_at IS NOT NULL OR (status = ANY (ARRAY['reserved'::text, 'consumed'::text, 'manual_hold'::text])) AND released_at IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_stock_reservations_source_consistency_chk",
      "type": "c",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "source_type",
        "local_id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = 'local'::text AND local_id IS NOT NULL AND event_id IS NULL OR source_type = 'event'::text AND event_id IS NOT NULL AND local_id IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_stock_reservations_source_type_chk",
      "type": "c",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "source_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = ANY (ARRAY['local'::text, 'event'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_stock_reservations_status_chk",
      "type": "c",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (status = ANY (ARRAY['reserved'::text, 'consumed'::text, 'released'::text, 'expired'::text, 'manual_hold'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_stock_reservations_stock_limit_alignment_fk",
      "type": "f",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "access_ticket_type_id",
        "access_date"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id, access_date) REFERENCES access_stock_limits(access_ticket_type_id, access_date) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_stock_limits",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "access_ticket_type_id",
        "access_date"
      ]
    },
    {
      "name": "access_stock_reservations_ticket_type_event_alignment_fk",
      "type": "f",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "access_ticket_type_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id, event_id) REFERENCES access_ticket_types(id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "access_stock_reservations_ticket_type_local_alignment_fk",
      "type": "f",
      "table": "access_stock_reservations",
      "schema": "public",
      "columns": [
        "access_ticket_type_id",
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id, local_id) REFERENCES access_ticket_types(id, local_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "local_id"
      ]
    },
    {
      "name": "access_ticket_availability_exception_access_ticket_type_id_fkey",
      "type": "f",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "columns": [
        "access_ticket_type_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id) REFERENCES access_ticket_types(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_ticket_availability_exceptions_capacity_chk",
      "type": "c",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "columns": [
        "exception_mode",
        "capacity"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK ((exception_mode = ANY (ARRAY['closed'::text, 'unlimited'::text])) AND capacity IS NULL OR exception_mode = 'limited'::text AND capacity IS NOT NULL AND capacity > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_availability_exceptions_event_id_fkey",
      "type": "f",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "columns": [
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "events",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_ticket_availability_exceptions_exception_mode_chk",
      "type": "c",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "columns": [
        "exception_mode"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (exception_mode = ANY (ARRAY['closed'::text, 'limited'::text, 'unlimited'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_availability_exceptions_local_id_fkey",
      "type": "f",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_ticket_availability_exceptions_pkey",
      "type": "p",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_availability_exceptions_source_consistency_chk",
      "type": "c",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "columns": [
        "source_type",
        "local_id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = 'local'::text AND local_id IS NOT NULL AND event_id IS NULL OR source_type = 'event'::text AND event_id IS NOT NULL AND local_id IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_availability_exceptions_source_type_chk",
      "type": "c",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "columns": [
        "source_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = ANY (ARRAY['local'::text, 'event'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_availability_exceptions_ticket_type_event_alignme",
      "type": "f",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "columns": [
        "access_ticket_type_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id, event_id) REFERENCES access_ticket_types(id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "access_ticket_availability_exceptions_ticket_type_local_alignme",
      "type": "f",
      "table": "access_ticket_availability_exceptions",
      "schema": "public",
      "columns": [
        "access_ticket_type_id",
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id, local_id) REFERENCES access_ticket_types(id, local_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "local_id"
      ]
    },
    {
      "name": "access_ticket_availability_rule_weekdays_capacity_chk",
      "type": "c",
      "table": "access_ticket_availability_rule_weekdays",
      "schema": "public",
      "columns": [
        "stock_mode",
        "capacity"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (stock_mode = 'unlimited'::text AND capacity IS NULL OR stock_mode = 'limited'::text AND capacity IS NOT NULL AND capacity > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_availability_rule_weekdays_iso_weekday_chk",
      "type": "c",
      "table": "access_ticket_availability_rule_weekdays",
      "schema": "public",
      "columns": [
        "iso_weekday"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (iso_weekday >= 1 AND iso_weekday <= 7)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_availability_rule_weekdays_pkey",
      "type": "p",
      "table": "access_ticket_availability_rule_weekdays",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_availability_rule_weekdays_rule_id_fkey",
      "type": "f",
      "table": "access_ticket_availability_rule_weekdays",
      "schema": "public",
      "columns": [
        "rule_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (rule_id) REFERENCES access_ticket_availability_rules(id) ON DELETE CASCADE",
      "deleteAction": "c",
      "updateAction": "a",
      "referencedTable": "access_ticket_availability_rules",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_ticket_availability_rule_weekdays_rule_weekday_unique",
      "type": "u",
      "table": "access_ticket_availability_rule_weekdays",
      "schema": "public",
      "columns": [
        "rule_id",
        "iso_weekday"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (rule_id, iso_weekday)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_availability_rule_weekdays_stock_mode_chk",
      "type": "c",
      "table": "access_ticket_availability_rule_weekdays",
      "schema": "public",
      "columns": [
        "stock_mode"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (stock_mode = ANY (ARRAY['unlimited'::text, 'limited'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_availability_rules_access_ticket_type_id_fkey",
      "type": "f",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "columns": [
        "access_ticket_type_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id) REFERENCES access_ticket_types(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_ticket_availability_rules_date_range_chk",
      "type": "c",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "columns": [
        "valid_from",
        "valid_to"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (valid_from <= valid_to)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_availability_rules_event_id_fkey",
      "type": "f",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "columns": [
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "events",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_ticket_availability_rules_local_id_fkey",
      "type": "f",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_ticket_availability_rules_pkey",
      "type": "p",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_availability_rules_source_consistency_chk",
      "type": "c",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "columns": [
        "source_type",
        "local_id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = 'local'::text AND local_id IS NOT NULL AND event_id IS NULL OR source_type = 'event'::text AND event_id IS NOT NULL AND local_id IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_availability_rules_source_type_chk",
      "type": "c",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "columns": [
        "source_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = ANY (ARRAY['local'::text, 'event'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_availability_rules_ticket_type_event_alignment_fk",
      "type": "f",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "columns": [
        "access_ticket_type_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id, event_id) REFERENCES access_ticket_types(id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "access_ticket_availability_rules_ticket_type_local_alignment_fk",
      "type": "f",
      "table": "access_ticket_availability_rules",
      "schema": "public",
      "columns": [
        "access_ticket_type_id",
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (access_ticket_type_id, local_id) REFERENCES access_ticket_types(id, local_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "local_id"
      ]
    },
    {
      "name": "access_ticket_types_commercial_batch_code_chk",
      "type": "c",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "commercial_batch_code"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (commercial_batch_code IS NULL OR char_length(commercial_batch_code) >= 1 AND char_length(commercial_batch_code) <= 64 AND commercial_batch_code = btrim(commercial_batch_code) AND commercial_batch_code ~ '^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_currency_chk",
      "type": "c",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "currency"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (currency = 'PYG'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_display_name_non_empty_chk",
      "type": "c",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "display_name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM display_name)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_entries_per_unit_positive_chk",
      "type": "c",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "entries_per_unit"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (entries_per_unit > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_event_commercial_fields_chk",
      "type": "c",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "source_type",
        "event_product_code",
        "commercial_batch_code"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = 'local'::text AND event_product_code IS NULL AND commercial_batch_code IS NULL OR source_type = 'event'::text AND event_product_code IS NOT NULL AND commercial_batch_code IS NOT NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_event_id_fkey",
      "type": "f",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "events",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_ticket_types_event_product_batch_unique",
      "type": "u",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "event_id",
        "event_product_code",
        "commercial_batch_code"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (event_id, event_product_code, commercial_batch_code)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_event_product_code_chk",
      "type": "c",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "event_product_code"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (event_product_code IS NULL OR char_length(event_product_code) >= 1 AND char_length(event_product_code) <= 64 AND event_product_code = btrim(event_product_code) AND event_product_code ~ '^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_id_event_id_unique",
      "type": "u",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, event_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_id_local_id_unique",
      "type": "u",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "id",
        "local_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, local_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_local_display_name_chk",
      "type": "c",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "source_type",
        "display_name",
        "name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type <> 'local'::text OR display_name = name)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_local_id_fkey",
      "type": "f",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "access_ticket_types_name_non_empty_chk",
      "type": "c",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM name)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_payment_kind_chk",
      "type": "c",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "payment_kind"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (payment_kind = ANY (ARRAY['paid'::text, 'free_pass'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_payment_kind_price_chk",
      "type": "c",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "payment_kind",
        "price_gs"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (payment_kind = 'free_pass'::text AND price_gs = 0 OR payment_kind = 'paid'::text AND price_gs > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_pkey",
      "type": "p",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_price_gs_non_negative_chk",
      "type": "c",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "price_gs"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (price_gs >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_sales_activation_chk",
      "type": "c",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "source_type",
        "sales_activation_mode",
        "sales_start_at",
        "sales_end_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = 'local'::text AND sales_activation_mode IS NULL AND sales_start_at IS NULL AND sales_end_at IS NULL OR source_type = 'event'::text AND sales_activation_mode IS NOT NULL AND sales_activation_mode = 'scheduled_window'::text AND sales_start_at IS NOT NULL AND sales_end_at IS NOT NULL AND sales_start_at < sales_end_at)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_source_consistency_chk",
      "type": "c",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "source_type",
        "local_id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = 'local'::text AND local_id IS NOT NULL AND event_id IS NULL OR source_type = 'event'::text AND event_id IS NOT NULL AND local_id IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "access_ticket_types_source_type_chk",
      "type": "c",
      "table": "access_ticket_types",
      "schema": "public",
      "columns": [
        "source_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = ANY (ARRAY['local'::text, 'event'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_activity_events_action_chk",
      "type": "c",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "action"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (action = ANY (ARRAY['event_order_manual_issued'::text, 'event_entry_issued'::text, 'event_entry_email_sent'::text, 'event_entry_email_failed'::text, 'event_entry_checked_in'::text, 'event_entry_already_used_attempt'::text, 'event_entry_outside_window_attempt'::text, 'event_entry_voided_attempt'::text, 'event_entry_invalid_token_attempt'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_activity_events_action_non_empty_chk",
      "type": "c",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "action"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM action)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_activity_events_actor_consistency_chk",
      "type": "c",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "actor_type",
        "actor_auth_user_id",
        "actor_role"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (actor_type = 'system'::text AND actor_auth_user_id IS NULL AND actor_role IS NULL OR actor_type = 'event_panel_user'::text AND actor_auth_user_id IS NOT NULL AND actor_role IS NOT NULL AND (actor_role = ANY (ARRAY['owner'::text, 'staff'::text])))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_activity_events_actor_display_name_chk",
      "type": "c",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "actor_display_name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (actor_display_name IS NULL OR char_length(TRIM(BOTH FROM actor_display_name)) >= 1 AND char_length(TRIM(BOTH FROM actor_display_name)) <= 80)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_activity_events_actor_role_chk",
      "type": "c",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "actor_role"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (actor_role IS NULL OR (actor_role = ANY (ARRAY['owner'::text, 'staff'::text])))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_activity_events_actor_type_chk",
      "type": "c",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "actor_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (actor_type = ANY (ARRAY['event_panel_user'::text, 'system'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_activity_events_actor_type_non_empty_chk",
      "type": "c",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "actor_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM actor_type)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_activity_events_entity_type_chk",
      "type": "c",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "entity_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (entity_type = ANY (ARRAY['event_order'::text, 'event_order_entry'::text, 'event_email'::text, 'event_checkin'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_activity_events_entity_type_non_empty_chk",
      "type": "c",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "entity_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM entity_type)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_activity_events_event_id_fkey",
      "type": "f",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE",
      "deleteAction": "c",
      "updateAction": "a",
      "referencedTable": "events",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "event_activity_events_message_non_empty_chk",
      "type": "c",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "message"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM message)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_activity_events_metadata_object_chk",
      "type": "c",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "metadata"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (jsonb_typeof(metadata) = 'object'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_activity_events_order_entry_event_fk",
      "type": "f",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "event_order_entry_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_order_entry_id, event_id) REFERENCES event_order_entries(id, event_id) ON DELETE SET NULL (event_order_entry_id)",
      "deleteAction": "n",
      "updateAction": "a",
      "referencedTable": "event_order_entries",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "event_activity_events_order_event_fk",
      "type": "f",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "event_order_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_order_id, event_id) REFERENCES event_orders(id, event_id) ON DELETE SET NULL (event_order_id)",
      "deleteAction": "n",
      "updateAction": "a",
      "referencedTable": "event_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "event_activity_events_order_item_event_fk",
      "type": "f",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "event_order_item_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_order_item_id, event_id) REFERENCES event_order_items(id, event_id) ON DELETE SET NULL (event_order_item_id)",
      "deleteAction": "n",
      "updateAction": "a",
      "referencedTable": "event_order_items",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "event_activity_events_pkey",
      "type": "p",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_activity_events_source_chk",
      "type": "c",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "source"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source IS NULL OR (source = ANY (ARRAY['qr'::text, 'manual'::text, 'automatic_email'::text, 'manual_email'::text, 'system'::text])))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_activity_events_ticket_type_event_fk",
      "type": "f",
      "table": "event_activity_events",
      "schema": "public",
      "columns": [
        "event_ticket_type_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_ticket_type_id, event_id) REFERENCES event_ticket_types(id, event_id) ON DELETE SET NULL (event_ticket_type_id)",
      "deleteAction": "n",
      "updateAction": "a",
      "referencedTable": "event_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "event_order_entries_attendee_document_non_empty_chk",
      "type": "c",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "attendee_document"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM attendee_document)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_entries_attendee_email_non_empty_chk",
      "type": "c",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "attendee_email"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM attendee_email)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_entries_attendee_last_name_non_empty_chk",
      "type": "c",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "attendee_last_name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM attendee_last_name)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_entries_attendee_name_non_empty_chk",
      "type": "c",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "attendee_name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM attendee_name)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_entries_attendee_phone_non_empty_chk",
      "type": "c",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "attendee_phone"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM attendee_phone)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_entries_checkin_status_chk",
      "type": "c",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "checkin_status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (checkin_status = ANY (ARRAY['unused'::text, 'used'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_entries_currency_chk",
      "type": "c",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "currency"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (currency = 'PYG'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_entries_event_id_fkey",
      "type": "f",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "events",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "event_order_entries_id_event_id_key",
      "type": "u",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, event_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_entries_order_event_fk",
      "type": "f",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "event_order_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_order_id, event_id) REFERENCES event_orders(id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "event_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "event_order_entries_order_item_alignment_fk",
      "type": "f",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "event_order_item_id",
        "event_id",
        "event_order_id",
        "event_ticket_type_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_order_item_id, event_id, event_order_id, event_ticket_type_id) REFERENCES event_order_items(id, event_id, event_order_id, event_ticket_type_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "event_order_items",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id",
        "event_order_id",
        "event_ticket_type_id"
      ]
    },
    {
      "name": "event_order_entries_pkey",
      "type": "p",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_entries_status_chk",
      "type": "c",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (status = ANY (ARRAY['issued'::text, 'voided'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_entries_ticket_type_event_fk",
      "type": "f",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "event_ticket_type_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_ticket_type_id, event_id) REFERENCES event_ticket_types(id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "event_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "event_order_entries_unit_price_amount_non_negative_chk",
      "type": "c",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "unit_price_amount"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (unit_price_amount >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_entries_used_actor_consistency_chk",
      "type": "c",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "checkin_status",
        "used_by_auth_user_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (checkin_status = 'used'::text AND used_by_auth_user_id IS NOT NULL OR checkin_status = 'unused'::text AND used_by_auth_user_id IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_entries_used_at_consistency_chk",
      "type": "c",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "checkin_status",
        "used_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (checkin_status = 'used'::text AND used_at IS NOT NULL OR checkin_status = 'unused'::text AND used_at IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_entries_voided_not_used_chk",
      "type": "c",
      "table": "event_order_entries",
      "schema": "public",
      "columns": [
        "status",
        "checkin_status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (status <> 'voided'::text OR checkin_status = 'unused'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_items_currency_chk",
      "type": "c",
      "table": "event_order_items",
      "schema": "public",
      "columns": [
        "currency"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (currency = 'PYG'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_items_entries_per_unit_positive_chk",
      "type": "c",
      "table": "event_order_items",
      "schema": "public",
      "columns": [
        "entries_per_unit"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (entries_per_unit >= 1)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_items_entry_alignment_key",
      "type": "u",
      "table": "event_order_items",
      "schema": "public",
      "columns": [
        "id",
        "event_id",
        "event_order_id",
        "event_ticket_type_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, event_id, event_order_id, event_ticket_type_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_items_event_id_fkey",
      "type": "f",
      "table": "event_order_items",
      "schema": "public",
      "columns": [
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "events",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "event_order_items_id_event_id_key",
      "type": "u",
      "table": "event_order_items",
      "schema": "public",
      "columns": [
        "id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, event_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_items_order_event_fk",
      "type": "f",
      "table": "event_order_items",
      "schema": "public",
      "columns": [
        "event_order_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_order_id, event_id) REFERENCES event_orders(id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "event_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "event_order_items_pkey",
      "type": "p",
      "table": "event_order_items",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_items_quantity_positive_chk",
      "type": "c",
      "table": "event_order_items",
      "schema": "public",
      "columns": [
        "quantity"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (quantity > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_items_sales_unit_entries_chk",
      "type": "c",
      "table": "event_order_items",
      "schema": "public",
      "columns": [
        "sales_unit_type",
        "entries_per_unit"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (sales_unit_type = 'single_entry'::text AND entries_per_unit = 1 OR sales_unit_type = 'package'::text AND entries_per_unit > 1)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_items_sales_unit_type_chk",
      "type": "c",
      "table": "event_order_items",
      "schema": "public",
      "columns": [
        "sales_unit_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (sales_unit_type = ANY (ARRAY['single_entry'::text, 'package'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_items_ticket_name_non_empty_chk",
      "type": "c",
      "table": "event_order_items",
      "schema": "public",
      "columns": [
        "ticket_name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM ticket_name)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_items_ticket_type_event_fk",
      "type": "f",
      "table": "event_order_items",
      "schema": "public",
      "columns": [
        "event_ticket_type_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_ticket_type_id, event_id) REFERENCES event_ticket_types(id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "event_ticket_types",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "event_order_items_total_amount_consistency_chk",
      "type": "c",
      "table": "event_order_items",
      "schema": "public",
      "columns": [
        "total_amount",
        "quantity",
        "unit_price_amount"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (total_amount = (quantity * unit_price_amount))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_items_total_amount_non_negative_chk",
      "type": "c",
      "table": "event_order_items",
      "schema": "public",
      "columns": [
        "total_amount"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (total_amount >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_order_items_unit_price_non_negative_chk",
      "type": "c",
      "table": "event_order_items",
      "schema": "public",
      "columns": [
        "unit_price_amount"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (unit_price_amount >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_orders_buyer_document_non_empty_chk",
      "type": "c",
      "table": "event_orders",
      "schema": "public",
      "columns": [
        "buyer_document"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM buyer_document)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_orders_buyer_email_non_empty_chk",
      "type": "c",
      "table": "event_orders",
      "schema": "public",
      "columns": [
        "buyer_email"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM buyer_email)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_orders_buyer_last_name_non_empty_chk",
      "type": "c",
      "table": "event_orders",
      "schema": "public",
      "columns": [
        "buyer_last_name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM buyer_last_name)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_orders_buyer_name_non_empty_chk",
      "type": "c",
      "table": "event_orders",
      "schema": "public",
      "columns": [
        "buyer_name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM buyer_name)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_orders_buyer_phone_non_empty_chk",
      "type": "c",
      "table": "event_orders",
      "schema": "public",
      "columns": [
        "buyer_phone"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM buyer_phone)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_orders_currency_chk",
      "type": "c",
      "table": "event_orders",
      "schema": "public",
      "columns": [
        "currency"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (currency = 'PYG'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_orders_event_id_fkey",
      "type": "f",
      "table": "event_orders",
      "schema": "public",
      "columns": [
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "events",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "event_orders_id_event_id_key",
      "type": "u",
      "table": "event_orders",
      "schema": "public",
      "columns": [
        "id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, event_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_orders_payment_method_chk",
      "type": "c",
      "table": "event_orders",
      "schema": "public",
      "columns": [
        "payment_method"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (payment_method = ANY (ARRAY['manual_transfer'::text, 'bancard'::text, 'dinelco'::text, 'other'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_orders_payment_status_chk",
      "type": "c",
      "table": "event_orders",
      "schema": "public",
      "columns": [
        "payment_status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (payment_status = ANY (ARRAY['confirmed_externally'::text, 'paid'::text, 'cancelled'::text, 'refunded'::text, 'pending'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_orders_pkey",
      "type": "p",
      "table": "event_orders",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_orders_source_chk",
      "type": "c",
      "table": "event_orders",
      "schema": "public",
      "columns": [
        "source"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source = ANY (ARRAY['manual_issue'::text, 'online_checkout'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_orders_total_amount_non_negative_chk",
      "type": "c",
      "table": "event_orders",
      "schema": "public",
      "columns": [
        "total_amount"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (total_amount >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_panel_users_display_name_chk",
      "type": "c",
      "table": "event_panel_users",
      "schema": "public",
      "columns": [
        "display_name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (display_name IS NULL OR char_length(TRIM(BOTH FROM display_name)) >= 1 AND char_length(TRIM(BOTH FROM display_name)) <= 80)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_panel_users_event_id_fkey",
      "type": "f",
      "table": "event_panel_users",
      "schema": "public",
      "columns": [
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE",
      "deleteAction": "c",
      "updateAction": "a",
      "referencedTable": "events",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "event_panel_users_pkey",
      "type": "p",
      "table": "event_panel_users",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_panel_users_role_chk",
      "type": "c",
      "table": "event_panel_users",
      "schema": "public",
      "columns": [
        "role"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (role = ANY (ARRAY['owner'::text, 'staff'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_ticket_types_currency_chk",
      "type": "c",
      "table": "event_ticket_types",
      "schema": "public",
      "columns": [
        "currency"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (currency = 'PYG'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_ticket_types_entries_per_unit_positive_chk",
      "type": "c",
      "table": "event_ticket_types",
      "schema": "public",
      "columns": [
        "entries_per_unit"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (entries_per_unit >= 1)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_ticket_types_event_id_fkey",
      "type": "f",
      "table": "event_ticket_types",
      "schema": "public",
      "columns": [
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "events",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "event_ticket_types_id_event_id_key",
      "type": "u",
      "table": "event_ticket_types",
      "schema": "public",
      "columns": [
        "id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, event_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_ticket_types_name_non_empty_chk",
      "type": "c",
      "table": "event_ticket_types",
      "schema": "public",
      "columns": [
        "name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM name)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_ticket_types_pkey",
      "type": "p",
      "table": "event_ticket_types",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_ticket_types_price_amount_non_negative_chk",
      "type": "c",
      "table": "event_ticket_types",
      "schema": "public",
      "columns": [
        "price_amount"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (price_amount >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_ticket_types_sales_unit_entries_chk",
      "type": "c",
      "table": "event_ticket_types",
      "schema": "public",
      "columns": [
        "sales_unit_type",
        "entries_per_unit"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (sales_unit_type = 'single_entry'::text AND entries_per_unit = 1 OR sales_unit_type = 'package'::text AND entries_per_unit > 1)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_ticket_types_sales_unit_type_chk",
      "type": "c",
      "table": "event_ticket_types",
      "schema": "public",
      "columns": [
        "sales_unit_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (sales_unit_type = ANY (ARRAY['single_entry'::text, 'package'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_ticket_types_sales_window_chk",
      "type": "c",
      "table": "event_ticket_types",
      "schema": "public",
      "columns": [
        "sales_start",
        "sales_end"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (sales_start IS NULL OR sales_end IS NULL OR sales_start < sales_end)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "event_ticket_types_stock_non_negative_chk",
      "type": "c",
      "table": "event_ticket_types",
      "schema": "public",
      "columns": [
        "stock"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (stock >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "events_checkin_window_bounds_chk",
      "type": "c",
      "table": "events",
      "schema": "public",
      "columns": [
        "checkin_valid_from",
        "checkin_valid_to"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (checkin_valid_from < checkin_valid_to)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "events_datetime_bounds_chk",
      "type": "c",
      "table": "events",
      "schema": "public",
      "columns": [
        "ends_at",
        "starts_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (ends_at IS NULL OR ends_at >= starts_at)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "events_local_id_fkey",
      "type": "f",
      "table": "events",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE SET NULL",
      "deleteAction": "n",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "events_location_name_non_empty_chk",
      "type": "c",
      "table": "events",
      "schema": "public",
      "columns": [
        "location_name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM location_name)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "events_metadata_object_chk",
      "type": "c",
      "table": "events",
      "schema": "public",
      "columns": [
        "metadata"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (jsonb_typeof(metadata) = 'object'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "events_organizer_name_non_empty_chk",
      "type": "c",
      "table": "events",
      "schema": "public",
      "columns": [
        "organizer_name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM organizer_name)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "events_pkey",
      "type": "p",
      "table": "events",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "events_slug_non_empty_chk",
      "type": "c",
      "table": "events",
      "schema": "public",
      "columns": [
        "slug"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM slug)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "events_status_chk",
      "type": "c",
      "table": "events",
      "schema": "public",
      "columns": [
        "status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (status = ANY (ARRAY['draft'::text, 'published'::text, 'paused'::text, 'finished'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "events_timezone_non_empty_chk",
      "type": "c",
      "table": "events",
      "schema": "public",
      "columns": [
        "timezone"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM timezone)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "events_title_non_empty_chk",
      "type": "c",
      "table": "events",
      "schema": "public",
      "columns": [
        "title"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM title)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "events_public_local_id_fkey",
      "type": "f",
      "table": "events_public",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE SET NULL",
      "deleteAction": "n",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "events_public_pkey",
      "type": "p",
      "table": "events_public",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "chk_club_manual_tables_non_negative",
      "type": "c",
      "table": "local_daily_ops",
      "schema": "public",
      "columns": [
        "club_manual_tables"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (club_manual_tables >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "chk_local_daily_ops_tables_tairet_non_negative",
      "type": "c",
      "table": "local_daily_ops",
      "schema": "public",
      "columns": [
        "tables_tairet"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (tables_tairet >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "chk_local_daily_ops_tables_whatsapp_non_negative",
      "type": "c",
      "table": "local_daily_ops",
      "schema": "public",
      "columns": [
        "tables_whatsapp"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (tables_whatsapp >= 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "local_daily_ops_local_id_day_key",
      "type": "u",
      "table": "local_daily_ops",
      "schema": "public",
      "columns": [
        "local_id",
        "day"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (local_id, day)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "local_daily_ops_local_id_fkey",
      "type": "f",
      "table": "local_daily_ops",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE CASCADE",
      "deleteAction": "c",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "local_daily_ops_pkey",
      "type": "p",
      "table": "local_daily_ops",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "locals_latitude_range_check",
      "type": "c",
      "table": "locals",
      "schema": "public",
      "columns": [
        "latitude"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (latitude IS NULL OR latitude >= '-90'::integer::double precision AND latitude <= 90::double precision)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "locals_longitude_range_check",
      "type": "c",
      "table": "locals",
      "schema": "public",
      "columns": [
        "longitude"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (longitude IS NULL OR longitude >= '-180'::integer::double precision AND longitude <= 180::double precision)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "locals_min_age_range",
      "type": "c",
      "table": "locals",
      "schema": "public",
      "columns": [
        "min_age"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (min_age IS NULL OR min_age >= 0 AND min_age <= 99)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "locals_opening_hours_is_object_check",
      "type": "c",
      "table": "locals",
      "schema": "public",
      "columns": [
        "opening_hours"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (opening_hours IS NULL OR jsonb_typeof(opening_hours) = 'object'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "locals_pkey",
      "type": "p",
      "table": "locals",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "locals_slug_key",
      "type": "u",
      "table": "locals",
      "schema": "public",
      "columns": [
        "slug"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (slug)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "locals_type_check",
      "type": "c",
      "table": "locals",
      "schema": "public",
      "columns": [
        "type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (type = ANY (ARRAY['bar'::text, 'club'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "operational_activity_events_actor_role_chk",
      "type": "c",
      "table": "operational_activity_events",
      "schema": "public",
      "columns": [
        "actor_role"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (actor_role IS NULL OR (actor_role = ANY (ARRAY['owner'::text, 'staff'::text])))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "operational_activity_events_actor_type_chk",
      "type": "c",
      "table": "operational_activity_events",
      "schema": "public",
      "columns": [
        "actor_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (actor_type = ANY (ARRAY['panel_user'::text, 'customer'::text, 'system'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "operational_activity_events_entity_type_chk",
      "type": "c",
      "table": "operational_activity_events",
      "schema": "public",
      "columns": [
        "entity_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (entity_type = ANY (ARRAY['order'::text, 'reservation'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "operational_activity_events_event_type_non_empty_chk",
      "type": "c",
      "table": "operational_activity_events",
      "schema": "public",
      "columns": [
        "event_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM event_type)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "operational_activity_events_local_id_fkey",
      "type": "f",
      "table": "operational_activity_events",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE CASCADE",
      "deleteAction": "c",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "operational_activity_events_message_non_empty_chk",
      "type": "c",
      "table": "operational_activity_events",
      "schema": "public",
      "columns": [
        "message"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM message)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "operational_activity_events_pkey",
      "type": "p",
      "table": "operational_activity_events",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "orders_checkin_token_key",
      "type": "u",
      "table": "orders",
      "schema": "public",
      "columns": [
        "checkin_token"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (checkin_token)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "orders_local_id_fkey",
      "type": "f",
      "table": "orders",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE CASCADE",
      "deleteAction": "c",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "orders_pkey",
      "type": "p",
      "table": "orders",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "orders_quantity_check",
      "type": "c",
      "table": "orders",
      "schema": "public",
      "columns": [
        "quantity"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (quantity > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "orders_status_check",
      "type": "c",
      "table": "orders",
      "schema": "public",
      "columns": [
        "status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (status = ANY (ARRAY['pending'::text, 'paid'::text, 'failed'::text, 'cancelled'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "orders_valid_window_all_or_nothing_chk",
      "type": "c",
      "table": "orders",
      "schema": "public",
      "columns": [
        "valid_from",
        "valid_to",
        "valid_window_key"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (valid_from IS NULL AND valid_to IS NULL AND valid_window_key IS NULL OR valid_from IS NOT NULL AND valid_to IS NOT NULL AND valid_window_key IS NOT NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "orders_valid_window_bounds_chk",
      "type": "c",
      "table": "orders",
      "schema": "public",
      "columns": [
        "valid_from",
        "valid_to"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (valid_from IS NULL OR valid_to IS NULL OR valid_to > valid_from)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "panel_users_auth_user_id_key",
      "type": "u",
      "table": "panel_users",
      "schema": "public",
      "columns": [
        "auth_user_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (auth_user_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "panel_users_display_name_chk",
      "type": "c",
      "table": "panel_users",
      "schema": "public",
      "columns": [
        "display_name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (display_name IS NULL OR char_length(TRIM(BOTH FROM display_name)) >= 1 AND char_length(TRIM(BOTH FROM display_name)) <= 80)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "panel_users_local_id_fkey",
      "type": "f",
      "table": "panel_users",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE CASCADE",
      "deleteAction": "c",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "panel_users_pkey",
      "type": "p",
      "table": "panel_users",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_amount_gs_positive_chk",
      "type": "c",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "amount_gs"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (amount_gs > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_attempt_number_positive_chk",
      "type": "c",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "attempt_number"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (attempt_number > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_currency_chk",
      "type": "c",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "currency"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (currency = 'PYG'::text)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_event_id_fkey",
      "type": "f",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "events",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "payment_attempts_expires_at_chk",
      "type": "c",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "expires_at",
        "created_at"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (expires_at IS NULL OR expires_at > created_at)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_id_order_event_unique",
      "type": "u",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "id",
        "order_id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, order_id, event_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_id_order_id_unique",
      "type": "u",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "id",
        "order_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, order_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_id_order_local_unique",
      "type": "u",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "id",
        "order_id",
        "local_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (id, order_id, local_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_local_id_fkey",
      "type": "f",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "payment_attempts_order_access_date_alignment_fk",
      "type": "f",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "order_id",
        "access_date"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id, access_date) REFERENCES access_orders(id, access_date) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "access_date"
      ]
    },
    {
      "name": "payment_attempts_order_amount_currency_alignment_fk",
      "type": "f",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "order_id",
        "amount_gs",
        "currency"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id, amount_gs, currency) REFERENCES access_orders(id, amount_gs, currency) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "amount_gs",
        "currency"
      ]
    },
    {
      "name": "payment_attempts_order_attempt_number_unique",
      "type": "u",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "order_id",
        "attempt_number"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (order_id, attempt_number)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_order_event_alignment_fk",
      "type": "f",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "order_id",
        "event_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id, event_id) REFERENCES access_orders(id, event_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "event_id"
      ]
    },
    {
      "name": "payment_attempts_order_id_fkey",
      "type": "f",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "order_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id) REFERENCES access_orders(id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "payment_attempts_order_local_alignment_fk",
      "type": "f",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "order_id",
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id, local_id) REFERENCES access_orders(id, local_id) ON DELETE RESTRICT",
      "deleteAction": "r",
      "updateAction": "a",
      "referencedTable": "access_orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id",
        "local_id"
      ]
    },
    {
      "name": "payment_attempts_pkey",
      "type": "p",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_provider_amount_text_non_empty_chk",
      "type": "c",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "provider_amount_text"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM provider_amount_text)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_provider_attempt_ref_non_empty_chk",
      "type": "c",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "provider_attempt_ref"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (provider_attempt_ref IS NULL OR char_length(TRIM(BOTH FROM provider_attempt_ref)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_provider_non_empty_chk",
      "type": "c",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "provider"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM provider)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_provider_operation_non_empty_chk",
      "type": "c",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "provider_operation"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM provider_operation)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_provider_response_code_non_empty_chk",
      "type": "c",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "provider_response_code"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (provider_response_code IS NULL OR char_length(TRIM(BOTH FROM provider_response_code)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_provider_status_non_empty_chk",
      "type": "c",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "provider_status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (provider_status IS NULL OR char_length(TRIM(BOTH FROM provider_status)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_provider_transaction_id_non_empty_chk",
      "type": "c",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "provider_transaction_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (provider_transaction_id IS NULL OR char_length(TRIM(BOTH FROM provider_transaction_id)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_source_consistency_chk",
      "type": "c",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "source_type",
        "local_id",
        "event_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = 'local'::text AND local_id IS NOT NULL AND event_id IS NULL OR source_type = 'event'::text AND event_id IS NOT NULL AND local_id IS NULL)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_source_type_chk",
      "type": "c",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "source_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (source_type = ANY (ARRAY['local'::text, 'event'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_attempts_status_chk",
      "type": "c",
      "table": "payment_attempts",
      "schema": "public",
      "columns": [
        "status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (status = ANY (ARRAY['created'::text, 'provider_ready'::text, 'pending_confirmation'::text, 'approved'::text, 'rejected'::text, 'cancelled'::text, 'expired'::text, 'technical_error'::text, 'manual_review'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_events_order_id_fkey",
      "type": "f",
      "table": "payment_events",
      "schema": "public",
      "columns": [
        "order_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE",
      "deleteAction": "c",
      "updateAction": "a",
      "referencedTable": "orders",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "payment_events_pkey",
      "type": "p",
      "table": "payment_events",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "payment_events_transaction_id_key",
      "type": "u",
      "table": "payment_events",
      "schema": "public",
      "columns": [
        "transaction_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (transaction_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "platform_admin_users_auth_user_id_unique",
      "type": "u",
      "table": "platform_admin_users",
      "schema": "public",
      "columns": [
        "auth_user_id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "UNIQUE (auth_user_id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "platform_admin_users_email_non_empty_chk",
      "type": "c",
      "table": "platform_admin_users",
      "schema": "public",
      "columns": [
        "email"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM email)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "platform_admin_users_pkey",
      "type": "p",
      "table": "platform_admin_users",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "platform_admin_users_role_chk",
      "type": "c",
      "table": "platform_admin_users",
      "schema": "public",
      "columns": [
        "role"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (role = ANY (ARRAY['admin'::text, 'support'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "profile_views_local_id_fkey",
      "type": "f",
      "table": "profile_views",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE CASCADE",
      "deleteAction": "c",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "profile_views_pkey",
      "type": "p",
      "table": "profile_views",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "promos_local_id_fkey",
      "type": "f",
      "table": "promos",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE CASCADE",
      "deleteAction": "c",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "promos_pkey",
      "type": "p",
      "table": "promos",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "reservations_guests_check",
      "type": "c",
      "table": "reservations",
      "schema": "public",
      "columns": [
        "guests"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (guests > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "reservations_local_id_fkey",
      "type": "f",
      "table": "reservations",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE CASCADE",
      "deleteAction": "c",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "reservations_pkey",
      "type": "p",
      "table": "reservations",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "reservations_status_check",
      "type": "c",
      "table": "reservations",
      "schema": "public",
      "columns": [
        "status"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (status = ANY (ARRAY['en_revision'::text, 'confirmed'::text, 'cancelled'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "reviews_comment_non_empty",
      "type": "c",
      "table": "reviews",
      "schema": "public",
      "columns": [
        "comment"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM comment)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "reviews_display_name_non_empty",
      "type": "c",
      "table": "reviews",
      "schema": "public",
      "columns": [
        "display_name"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (char_length(TRIM(BOTH FROM display_name)) > 0)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "reviews_pkey",
      "type": "p",
      "table": "reviews",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "reviews_rating_check",
      "type": "c",
      "table": "reviews",
      "schema": "public",
      "columns": [
        "rating"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (rating >= 1 AND rating <= 5)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "reviews_venue_id_fkey",
      "type": "f",
      "table": "reviews",
      "schema": "public",
      "columns": [
        "venue_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (venue_id) REFERENCES locals(id) ON DELETE CASCADE",
      "deleteAction": "c",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "reviews_venue_type_check",
      "type": "c",
      "table": "reviews",
      "schema": "public",
      "columns": [
        "venue_type"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (venue_type = ANY (ARRAY['bar'::text, 'club'::text]))",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "table_types_local_id_fkey",
      "type": "f",
      "table": "table_types",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE CASCADE",
      "deleteAction": "c",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "table_types_pkey",
      "type": "p",
      "table": "table_types",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "table_types_price_check",
      "type": "c",
      "table": "table_types",
      "schema": "public",
      "columns": [
        "price"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (price::numeric >= 0::numeric)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "ticket_types_local_id_fkey",
      "type": "f",
      "table": "ticket_types",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE CASCADE",
      "deleteAction": "c",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "ticket_types_pkey",
      "type": "p",
      "table": "ticket_types",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "ticket_types_price_check",
      "type": "c",
      "table": "ticket_types",
      "schema": "public",
      "columns": [
        "price"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "CHECK (price::numeric >= 0::numeric)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    },
    {
      "name": "whatsapp_clicks_local_id_fkey",
      "type": "f",
      "table": "whatsapp_clicks",
      "schema": "public",
      "columns": [
        "local_id"
      ],
      "matchType": "s",
      "validated": true,
      "deferrable": false,
      "definition": "FOREIGN KEY (local_id) REFERENCES locals(id) ON DELETE CASCADE",
      "deleteAction": "c",
      "updateAction": "a",
      "referencedTable": "locals",
      "referencedSchema": "public",
      "initiallyDeferred": false,
      "referencedColumns": [
        "id"
      ]
    },
    {
      "name": "whatsapp_clicks_pkey",
      "type": "p",
      "table": "whatsapp_clicks",
      "schema": "public",
      "columns": [
        "id"
      ],
      "matchType": " ",
      "validated": true,
      "deferrable": false,
      "definition": "PRIMARY KEY (id)",
      "deleteAction": " ",
      "updateAction": " ",
      "referencedTable": null,
      "referencedSchema": null,
      "initiallyDeferred": false,
      "referencedColumns": null
    }
  ]
}
$m052_frozen_predecessor$::jsonb,false));
do $m052_assert_predecessor$
begin
 if pg_temp.access_m052_catalog_normalize(pg_temp.access_m052_catalog(),false)
  is distinct from (select expected from pg_temp.access_m052_predecessor) then
  raise exception using errcode='55000',message='M052 exact predecessor catalogue mismatch';
 end if;
 if not exists(select 1 from pg_constraint where conrelid='public.payment_attempts'::regclass and conname='payment_attempts_id_order_event_unique'
  and contype='u' and convalidated and not condeferrable
  and(select array_agg(a.attname::text order by u.ord) from unnest(conkey) with ordinality u(attnum,ord) join pg_attribute a on a.attrelid=conrelid and a.attnum=u.attnum)=array['id','order_id','event_id']) then
  raise exception using errcode='55000',message='M052 original attempt candidate key mismatch';
 end if;
end;$m052_assert_predecessor$;
-- M052_TEST_EARLY_ROLLBACK_POINT

create function public.access_m052_valid_reference(p_value text) returns boolean
language plpgsql immutable security invoker set search_path='' as $m052_access_m052_valid_reference$
begin
 return coalesce(p_value ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$',false);
end;$m052_access_m052_valid_reference$;

create function public.access_m052_valid_metadata(p_value jsonb) returns boolean
language plpgsql immutable security invoker set search_path='' as $m052_access_m052_valid_metadata$
declare v_key text;v_value jsonb;
begin
 if p_value is null or jsonb_typeof(p_value)<>'object' or octet_length(p_value::text)>512 then return false;end if;
 for v_key,v_value in select key,value from jsonb_each(p_value) loop
  if v_key in('status','from_status') then
   if jsonb_typeof(v_value)<>'string' or v_value#>>'{}' not in('requested','submitted','pending','manual_review','completed','rejected','cancelled','open','retrying','resolved') then return false;end if;
  elsif v_key='amount_minor' then
   if jsonb_typeof(v_value)<>'number' or (v_value#>>'{}') !~ '^[1-9][0-9]{0,18}$' then return false;end if;
  elsif v_key='currency' then
   if v_value<>'"PYG"'::jsonb then return false;end if;
  elsif v_key in('released','conflict') then
   if jsonb_typeof(v_value)<>'boolean' then return false;end if;
  else return false;end if;
 end loop;
 return true;
end;$m052_access_m052_valid_metadata$;

create table public.access_refund_cases(
 id uuid not null default gen_random_uuid(),
 event_id uuid not null,
 order_id uuid not null,
 authorization_id uuid not null,
 authorized_item_set_revision bigint not null,
 original_payment_attempt_id uuid not null,
 request_key text collate "C" not null,
 request_digest bytea not null,
 amount_minor bigint not null,
 currency text collate "C" not null,
 reason_code text collate "C" not null,
 requested_by uuid not null,
 requested_at timestamptz not null default clock_timestamp(),
 original_provider text collate "C" not null,
 original_provider_operation text collate "C" not null,
 original_provider_attempt_ref text collate "C" not null,
 original_provider_transaction_id text collate "C",
 original_amount_minor bigint not null,
 original_currency text collate "C" not null,
 original_approved_at timestamptz not null,
 status text collate "C" not null default 'requested',
 send_possible_at timestamptz,
 capacity_released_at timestamptz,
 provider_refund_ref text collate "C",
 provider_outcome text collate "C",
 provider_outcome_at timestamptz,
 evidence_reference text collate "C",
 updated_at timestamptz not null default clock_timestamp()
);

create table public.access_reconciliation_cases(
 id uuid not null default gen_random_uuid(),
 event_id uuid not null,
 order_id uuid not null,
 authorization_id uuid,
 authorized_item_set_revision bigint,
 refund_case_id uuid,
 kind text collate "C" not null,
 status text collate "C" not null default 'open',
 request_key text collate "C" not null,
 request_digest bytea not null,
 reason_code text collate "C" not null,
 amount_minor bigint,
 currency text collate "C",
 opened_by uuid not null,
 opened_at timestamptz not null default clock_timestamp(),
 evidence_reference text collate "C" not null,
 external_confirmation_reference text collate "C",
 confirmed_at timestamptz,
 resolved_by uuid,
 resolved_at timestamptz,
 resolution_code text collate "C",
 resolution_evidence_reference text collate "C",
 observed_outcome text collate "C",
 observed_provider_ref text collate "C",
 observed_amount_minor bigint,
 observed_currency text collate "C",
 observed_at timestamptz
);

create table public.access_activity_events(
 id uuid not null default gen_random_uuid(),
 event_id uuid not null,
 order_id uuid not null,
 refund_case_id uuid,
 reconciliation_case_id uuid,
 entity_type text collate "C" not null,
 action text collate "C" not null,
 source text collate "C" not null default 'M052',
 actor_kind text collate "C" not null default 'EVENT_OWNER',
 actor_id uuid not null,
 operation_key_digest bytea not null,
 request_digest bytea not null,
 metadata jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default clock_timestamp()
);
alter table public.access_refund_cases add constraint access_refund_pkey primary key(id);
alter table public.access_refund_cases add constraint access_refund_scope_unique unique(id,order_id,event_id);
alter table public.access_refund_cases add constraint access_refund_request_unique unique(event_id,order_id,request_key);
alter table public.access_refund_cases add constraint access_refund_order_event_fk foreign key(order_id,event_id) references public.access_orders(id,event_id) match simple on update no action on delete restrict;
alter table public.access_refund_cases add constraint access_refund_payment_event_fk foreign key(original_payment_attempt_id,order_id,event_id) references public.payment_attempts(id,order_id,event_id) match simple on update no action on delete restrict;
alter table public.access_refund_cases add constraint access_refund_authorization_fk foreign key(authorization_id,order_id,authorized_item_set_revision) references public.access_order_fulfillment_authorizations(authorization_id,order_id,authorized_item_set_revision) match simple on update no action on delete restrict;
alter table public.access_refund_cases add constraint access_refund_provider_identity_unique unique(original_provider,provider_refund_ref);
alter table public.access_refund_cases add constraint access_refund_values_chk check(amount_minor>0 and original_amount_minor>0 and amount_minor<=original_amount_minor and currency='PYG' and original_currency=currency and original_provider='bancard' and original_provider_operation='single_buy' and public.access_m052_valid_reference(request_key) and octet_length(request_digest)=32 and reason_code in('CUSTOMER_REQUEST','EVENT_CANCELLATION','DUPLICATE_PAYMENT','OPERATOR_REVIEW') and btrim(original_provider_attempt_ref)<>'' and (original_provider_transaction_id is null or btrim(original_provider_transaction_id)<>'') and (provider_refund_ref is null or public.access_m052_valid_reference(provider_refund_ref)) and isfinite(requested_at) and isfinite(original_approved_at) and original_approved_at<=requested_at and isfinite(updated_at) and updated_at>=requested_at and (send_possible_at is null or (isfinite(send_possible_at) and send_possible_at>=requested_at)) and (capacity_released_at is null or (isfinite(capacity_released_at) and capacity_released_at>=requested_at)) and (provider_outcome_at is null or isfinite(provider_outcome_at)) and (evidence_reference is null or public.access_m052_valid_reference(evidence_reference)));
alter table public.access_refund_cases add constraint access_refund_state_chk check(coalesce(status in('requested','submitted','pending','manual_review','completed','rejected','cancelled') and ((status='requested' and num_nonnulls(send_possible_at,capacity_released_at,provider_refund_ref,provider_outcome,provider_outcome_at,evidence_reference)=0) or (status<>'requested' and provider_outcome=status and provider_outcome_at is not null and evidence_reference is not null)) and ((capacity_released_at is not null and status='cancelled' and send_possible_at is null and provider_refund_ref is null) or (capacity_released_at is null and (status='requested' or send_possible_at is not null))) and (status<>'completed' or (provider_refund_ref is not null and send_possible_at is not null)),false));
create index idx_access_refund_attempt_status_requested on public.access_refund_cases(original_payment_attempt_id,status,requested_at);
create index idx_access_refund_event_order_status_requested on public.access_refund_cases(event_id,order_id,status,requested_at DESC);
create index idx_access_refund_authorization on public.access_refund_cases(authorization_id,order_id,authorized_item_set_revision);
create index idx_access_refund_order_event on public.access_refund_cases(order_id,event_id);
alter table public.access_reconciliation_cases add constraint access_reconciliation_pkey primary key(id);
alter table public.access_reconciliation_cases add constraint access_reconciliation_scope_unique unique(id,order_id,event_id);
alter table public.access_reconciliation_cases add constraint access_reconciliation_request_unique unique(event_id,order_id,request_key);
alter table public.access_reconciliation_cases add constraint access_reconciliation_order_event_fk foreign key(order_id,event_id) references public.access_orders(id,event_id) match simple on update no action on delete restrict;
alter table public.access_reconciliation_cases add constraint access_reconciliation_authorization_fk foreign key(authorization_id,order_id,authorized_item_set_revision) references public.access_order_fulfillment_authorizations(authorization_id,order_id,authorized_item_set_revision) match simple on update no action on delete restrict;
alter table public.access_reconciliation_cases add constraint access_reconciliation_refund_fk foreign key(refund_case_id,order_id,event_id) references public.access_refund_cases(id,order_id,event_id) match simple on update no action on delete restrict;
alter table public.access_reconciliation_cases add constraint access_reconciliation_confirmation_unique unique(kind,external_confirmation_reference);
alter table public.access_reconciliation_cases add constraint access_reconciliation_values_chk check(public.access_m052_valid_reference(request_key) and octet_length(request_digest)=32 and public.access_m052_valid_reference(evidence_reference) and (authorization_id is null)=(authorized_item_set_revision is null) and kind in('PAYMENT_REVIEW','FULFILLMENT_REVIEW','DELIVERY_REVIEW','REFUND_OUTCOME_CONFLICT','MANUAL_TRANSFER_RETURN') and status in('open','retrying','manual_review','resolved') and reason_code in('OPERATOR_REVIEW','PAYMENT_MISMATCH','FULFILLMENT_FAILURE','DELIVERY_FAILURE','MANUAL_RETURN','OUTCOME_CONFLICT') and isfinite(opened_at) and (resolved_at is null or (isfinite(resolved_at) and resolved_at>=opened_at)) and (confirmed_at is null or isfinite(confirmed_at)) and (resolution_evidence_reference is null or public.access_m052_valid_reference(resolution_evidence_reference)) and (external_confirmation_reference is null or public.access_m052_valid_reference(external_confirmation_reference)) and (observed_provider_ref is null or public.access_m052_valid_reference(observed_provider_ref)) and (observed_at is null or isfinite(observed_at)));
alter table public.access_reconciliation_cases add constraint access_reconciliation_shape_chk check(coalesce(((kind='MANUAL_TRANSFER_RETURN' and authorization_id is not null and refund_case_id is null and amount_minor>0 and currency='PYG' and num_nonnulls(observed_outcome,observed_provider_ref,observed_amount_minor,observed_currency,observed_at)=0) or (kind='REFUND_OUTCOME_CONFLICT' and authorization_id is not null and refund_case_id is not null and amount_minor is null and currency is null and observed_outcome in('submitted','pending','manual_review','completed','rejected','cancelled') and observed_amount_minor>0 and observed_currency='PYG' and observed_at is not null) or (kind in('PAYMENT_REVIEW','FULFILLMENT_REVIEW','DELIVERY_REVIEW') and num_nonnulls(refund_case_id,amount_minor,currency,observed_outcome,observed_provider_ref,observed_amount_minor,observed_currency,observed_at)=0)) and ((status='resolved' and resolved_by is not null and resolved_at is not null and resolution_code in('RETURN_CONFIRMED','VERIFIED_NO_ACTION','LINKED_CORRECTION','ACKNOWLEDGED_EXTERNAL_DISCREPANCY') and resolution_evidence_reference is not null) or (status<>'resolved' and num_nonnulls(resolved_by,resolved_at,resolution_code,resolution_evidence_reference)=0)) and ((kind='MANUAL_TRANSFER_RETURN' and status='resolved' and external_confirmation_reference is not null and confirmed_at is not null and resolution_code='RETURN_CONFIRMED') or ((kind<>'MANUAL_TRANSFER_RETURN' or status<>'resolved') and external_confirmation_reference is null and confirmed_at is null)),false));
create index idx_access_reconciliation_open on public.access_reconciliation_cases(event_id,status,opened_at DESC) where status <> 'resolved';
create index idx_access_reconciliation_order_event on public.access_reconciliation_cases(order_id,event_id);
create index idx_access_reconciliation_authorization on public.access_reconciliation_cases(authorization_id,order_id,authorized_item_set_revision);
create index idx_access_reconciliation_refund on public.access_reconciliation_cases(refund_case_id,order_id,event_id);
alter table public.access_activity_events add constraint access_activity_pkey primary key(id);
alter table public.access_activity_events add constraint access_activity_operation_unique unique(event_id,order_id,action,operation_key_digest);
alter table public.access_activity_events add constraint access_activity_order_event_fk foreign key(order_id,event_id) references public.access_orders(id,event_id) match simple on update no action on delete restrict;
alter table public.access_activity_events add constraint access_activity_refund_fk foreign key(refund_case_id,order_id,event_id) references public.access_refund_cases(id,order_id,event_id) match simple on update no action on delete restrict;
alter table public.access_activity_events add constraint access_activity_reconciliation_fk foreign key(reconciliation_case_id,order_id,event_id) references public.access_reconciliation_cases(id,order_id,event_id) match simple on update no action on delete restrict;
alter table public.access_activity_events add constraint access_activity_values_chk check(source='M052' and actor_kind='EVENT_OWNER' and isfinite(created_at) and octet_length(operation_key_digest)=32 and octet_length(request_digest)=32 and public.access_m052_valid_metadata(metadata));
alter table public.access_activity_events add constraint access_activity_entity_action_chk check(coalesce((refund_case_id is not null and reconciliation_case_id is null and entity_type='REFUND_CASE' and action in('REFUND_REQUESTED','REFUND_OUTCOME')) or (refund_case_id is null and reconciliation_case_id is not null and entity_type='RECONCILIATION_CASE' and action in('REFUND_CONTRADICTION','MANUAL_RETURN_OPENED','MANUAL_RETURN_CONFIRMED','RECONCILIATION_OPENED','RECONCILIATION_RESOLVED')),false));
create index idx_access_activity_event_created on public.access_activity_events(event_id,created_at DESC,id DESC);
create index idx_access_activity_order_event on public.access_activity_events(order_id,event_id);
create index idx_access_activity_refund on public.access_activity_events(refund_case_id,order_id,event_id);
create index idx_access_activity_reconciliation on public.access_activity_events(reconciliation_case_id,order_id,event_id);

create function public.access_m052_assert_context(p_event_id uuid,p_order_id uuid,p_actor_id uuid) returns void
language plpgsql volatile security definer set search_path='' as $m052_access_m052_assert_context$
declare v_o public.access_orders%rowtype;
begin
 if current_setting('transaction_isolation')<>'read committed' then
  raise exception using errcode='25001',message='M052 requires READ COMMITTED';
 end if;
 if p_event_id is null or p_order_id is null or p_actor_id is null then
  raise exception using errcode='22023',message='M052 scope and actor required';
 end if;
 select * into v_o from public.access_orders where id=p_order_id for update;
 if not found or v_o.source_type<>'event' or v_o.local_id is not null or v_o.event_id is distinct from p_event_id then
  raise exception using errcode='P0002',message='M052 scoped order not found';
 end if;
 perform 1 from public.payment_attempts where order_id=p_order_id order by id for update;
 -- The authenticated principal is asserted by the trusted service caller,
 -- never inferred from editable labels or accepted from public/anon callers.
 perform 1 from public.event_panel_users where event_id=p_event_id and auth_user_id=p_actor_id and role='owner' for share;
 if not found then raise exception using errcode='42501',message='M052 event owner required';end if;
end;$m052_access_m052_assert_context$;

create function public.access_m052_deny_mutation() returns trigger
language plpgsql volatile security definer set search_path='' as $m052_access_m052_deny_mutation$
begin
 raise exception using errcode='55000',message='M052 immutable ledger operation';
end;$m052_access_m052_deny_mutation$;

create function public.access_m052_guard_refund() returns trigger
language plpgsql volatile security definer set search_path='' as $m052_access_m052_guard_refund$
declare v_o public.access_orders%rowtype;v_a public.access_order_fulfillment_authorizations%rowtype;
 v_p public.payment_attempts%rowtype;v_total numeric;v_snapshot record;
begin
 if tg_op='DELETE' then raise exception using errcode='55000',message='M052 refund cannot be deleted';end if;
 if current_setting('transaction_isolation')<>'read committed' then raise exception using errcode='25001',message='M052 requires READ COMMITTED';end if;
 select * into v_o from public.access_orders where id=new.order_id for update nowait;
 if not found or v_o.source_type<>'event' or v_o.event_id is distinct from new.event_id then
  raise exception using errcode='23503',message='M052 refund order scope mismatch';end if;
 if tg_op='UPDATE' then
  if (to_jsonb(new)-array['status','send_possible_at','capacity_released_at','provider_refund_ref','provider_outcome','provider_outcome_at','evidence_reference','updated_at'])
    is distinct from (to_jsonb(old)-array['status','send_possible_at','capacity_released_at','provider_refund_ref','provider_outcome','provider_outcome_at','evidence_reference','updated_at'])
   or old.status in('completed','rejected','cancelled')
   or (old.send_possible_at is not null and new.send_possible_at is distinct from old.send_possible_at)
   or (old.provider_refund_ref is not null and new.provider_refund_ref is distinct from old.provider_refund_ref)
   or old.capacity_released_at is not null then
   raise exception using errcode='55000',message='M052 refund identity or terminal fact immutable';end if;
  if old.status='requested' then
   if new.status='cancelled' and new.send_possible_at is null then
    if new.send_possible_at is not null or new.capacity_released_at is null or new.provider_refund_ref is not null then
     raise exception using errcode='55000',message='M052 pre-send cancellation invalid';end if;
   elsif new.status in('submitted','pending','manual_review','completed','rejected','cancelled') then
    if new.send_possible_at is null or new.capacity_released_at is not null then
     raise exception using errcode='55000',message='M052 send reservation invalid';end if;
   else raise exception using errcode='55000',message='M052 refund transition invalid';end if;
  elsif new.status not in('submitted','pending','manual_review','completed','rejected','cancelled')
    or new.send_possible_at is distinct from old.send_possible_at or new.capacity_released_at is not null then
   raise exception using errcode='55000',message='M052 post-send capacity must remain reserved';
  end if;
  return new;
 end if;
 if new.status is distinct from 'requested' then raise exception using errcode='55000',message='M052 refund must start requested';end if;
 perform 1 from public.payment_attempts where order_id=new.order_id order by id for update nowait;
 select * into v_a from public.access_order_fulfillment_authorizations where authorization_id=new.authorization_id and order_id=new.order_id;
 if not found or v_a.fulfillment_authorization_kind<>'APPROVED_PAYMENT' or v_a.source_type<>'event' or v_a.event_id is distinct from new.event_id
  or v_o.fulfillment_authorization_id is distinct from v_a.authorization_id
  or v_o.authorized_item_set_revision is distinct from v_a.authorized_item_set_revision
  or v_o.item_set_revision is distinct from v_a.authorized_item_set_revision
  or new.authorized_item_set_revision is distinct from v_a.authorized_item_set_revision
  or v_a.payment_attempt_id is distinct from new.original_payment_attempt_id
  or v_o.order_source is distinct from 'electronic_checkout' or v_o.payment_required is not true then
  raise exception using errcode='55000',message='M052 approved authorization required';end if;
 select * into v_p from public.payment_attempts where id=new.original_payment_attempt_id and order_id=new.order_id;
 if not found or v_p.event_id is distinct from new.event_id or v_p.source_type<>'event' or v_p.local_id is not null
  or v_p.status<>'approved' or v_p.provider<>'bancard' or v_p.provider_operation<>'single_buy'
  or v_p.provider_response_code is distinct from '00' or v_p.confirmed_at is null or not isfinite(v_p.confirmed_at)
  or v_p.provider_attempt_ref is null or btrim(v_p.provider_attempt_ref)=''
  or v_p.last_error is not null or v_p.manual_review_reason is not null
  or (select count(*) from public.payment_attempts where order_id=new.order_id and status='approved')<>1
  or row(v_p.amount_gs,v_p.currency,v_p.access_date) is distinct from row(v_o.amount_gs,v_o.currency,v_o.access_date)
  or v_p.provider_amount_text is distinct from v_o.amount_gs::text||'.00'
  or row(v_a.approved_payment_provider,v_a.approved_payment_provider_operation,v_a.approved_payment_response_code)
    is distinct from row(v_p.provider,v_p.provider_operation,v_p.provider_response_code) then
  raise exception using errcode='55000',message='M052 current approved payment ineligible';end if;
 if row(v_a.approved_payment_confirmed_at,v_a.approved_payment_provider_attempt_ref,v_a.approved_payment_provider_transaction_id,v_a.approved_payment_provider_amount_text)
   is distinct from row(v_p.confirmed_at,v_p.provider_attempt_ref,v_p.provider_transaction_id,v_p.provider_amount_text)
  or row(new.original_provider,new.original_provider_operation,new.original_provider_attempt_ref,new.original_provider_transaction_id,new.original_amount_minor,new.original_currency,new.original_approved_at)
   is distinct from row(v_a.approved_payment_provider,v_a.approved_payment_provider_operation,v_a.approved_payment_provider_attempt_ref,v_a.approved_payment_provider_transaction_id,v_a.authorized_total_amount_minor,v_a.authorized_currency,v_a.approved_payment_confirmed_at)
  or new.currency is distinct from v_a.authorized_currency or new.original_amount_minor<=0 then
  raise exception using errcode='55000',message='M052 immutable payment snapshots mismatch';end if;
 select * into v_snapshot from public.access_order_authorization_snapshot(new.order_id);
 if row(v_snapshot.item_set_serialization_version,v_snapshot.authorized_item_count,v_snapshot.authorized_commercial_unit_count,v_snapshot.authorized_stock_unit_count,v_snapshot.authorized_expected_entry_count,v_snapshot.authorized_total_amount_minor,v_snapshot.authorized_currency,v_snapshot.authorized_item_set_hash)
  is distinct from row(v_a.item_set_serialization_version,v_a.authorized_item_count,v_a.authorized_commercial_unit_count,v_a.authorized_stock_unit_count,v_a.authorized_expected_entry_count,v_a.authorized_total_amount_minor,v_a.authorized_currency,v_a.authorized_item_set_hash) then
  raise exception using errcode='55000',message='M052 authorization snapshot mismatch';end if;
 select coalesce(sum(amount_minor::numeric),0) into v_total from public.access_refund_cases where original_payment_attempt_id=new.original_payment_attempt_id and capacity_released_at is null;
 if v_total+new.amount_minor::numeric>new.original_amount_minor::numeric then raise exception using errcode='55000',message='M052 refund cap exceeded';end if;
 perform 1 from public.event_panel_users where event_id=new.event_id and auth_user_id=new.requested_by and role='owner' for share;
 if not found then raise exception using errcode='42501',message='M052 event owner required';end if;
 return new;
end;$m052_access_m052_guard_refund$;

create function public.access_m052_guard_case() returns trigger
language plpgsql volatile security definer set search_path='' as $m052_access_m052_guard_case$
declare v_o public.access_orders%rowtype;v_a public.access_order_fulfillment_authorizations%rowtype;v_total numeric;
begin
 if tg_op='DELETE' then raise exception using errcode='55000',message='M052 reconciliation cannot be deleted';end if;
 if current_setting('transaction_isolation')<>'read committed' then raise exception using errcode='25001',message='M052 requires READ COMMITTED';end if;
 select * into v_o from public.access_orders where id=new.order_id for update nowait;
 if not found or v_o.source_type<>'event' or v_o.event_id is distinct from new.event_id then raise exception using errcode='23503',message='M052 case order scope mismatch';end if;
 if new.authorization_id is not null then
  select * into v_a from public.access_order_fulfillment_authorizations where authorization_id=new.authorization_id and order_id=new.order_id;
  if not found or v_a.event_id is distinct from new.event_id or v_a.source_type<>'event'
   or v_a.authorized_item_set_revision is distinct from new.authorized_item_set_revision
   or v_o.fulfillment_authorization_id is distinct from v_a.authorization_id
   or v_o.authorized_item_set_revision is distinct from v_a.authorized_item_set_revision
   or v_o.item_set_revision is distinct from v_a.authorized_item_set_revision then
   raise exception using errcode='55000',message='M052 case authorization mismatch';end if;
 end if;
 if tg_op='UPDATE' then
  if (to_jsonb(new)-array['status','external_confirmation_reference','confirmed_at','resolved_by','resolved_at','resolution_code','resolution_evidence_reference'])
   is distinct from (to_jsonb(old)-array['status','external_confirmation_reference','confirmed_at','resolved_by','resolved_at','resolution_code','resolution_evidence_reference'])
   or old.status='resolved' or new.status<>'resolved' then raise exception using errcode='55000',message='M052 case is immutable except resolution';end if;
  perform 1 from public.event_panel_users where event_id=new.event_id and auth_user_id=new.resolved_by and role='owner' for share;
  if not found then raise exception using errcode='42501',message='M052 event owner required';end if;
  if new.kind='MANUAL_TRANSFER_RETURN' and (v_a.fulfillment_authorization_kind is distinct from 'MANUAL_TRANSFER_CONFIRMED'
   or new.confirmed_at<v_a.manual_confirmed_at or new.confirmed_at>clock_timestamp()) then
   raise exception using errcode='55000',message='M052 manual confirmation mismatch';end if;
  return new;
 end if;
 if new.status not in('open','manual_review') then raise exception using errcode='55000',message='M052 initial case state invalid';end if;
 if new.kind='MANUAL_TRANSFER_RETURN' then
  if v_a.fulfillment_authorization_kind is distinct from 'MANUAL_TRANSFER_CONFIRMED' or v_a.payment_attempt_id is not null
   or new.amount_minor is null or new.amount_minor<=0 or new.currency is distinct from v_a.manual_currency
   or v_a.manual_confirmed_amount_minor is null or v_a.manual_reconciliation_evidence_reference is null
   or v_o.order_source is distinct from 'manual_transfer' then raise exception using errcode='55000',message='M052 manual authorization required';end if;
  select coalesce(sum(amount_minor::numeric),0) into v_total from public.access_reconciliation_cases where authorization_id=new.authorization_id and kind='MANUAL_TRANSFER_RETURN';
  if v_total+new.amount_minor::numeric>v_a.manual_confirmed_amount_minor::numeric then raise exception using errcode='55000',message='M052 manual return cap exceeded';end if;
 elsif new.kind='REFUND_OUTCOME_CONFLICT' then
  if not exists(select 1 from public.access_refund_cases where id=new.refund_case_id and order_id=new.order_id and event_id=new.event_id and authorization_id=new.authorization_id) then
   raise exception using errcode='23503',message='M052 conflict refund scope mismatch';end if;
 end if;
 perform 1 from public.event_panel_users where event_id=new.event_id and auth_user_id=new.opened_by and role='owner' for share;
 if not found then raise exception using errcode='42501',message='M052 event owner required';end if;
 return new;
end;$m052_access_m052_guard_case$;

create function public.record_access_activity(p_event_id uuid,p_order_id uuid,p_actor_id uuid,p_refund_case_id uuid,p_reconciliation_case_id uuid,p_action text,p_operation_key text,p_request_digest bytea,p_metadata jsonb) returns uuid
language plpgsql volatile security definer set search_path='' as $m052_record_access_activity$
declare v_e public.access_activity_events%rowtype;v_id uuid;
begin
 if p_event_id is null or p_order_id is null or p_actor_id is null or p_action is null
  or not public.access_m052_valid_reference(p_operation_key) or p_request_digest is null or octet_length(p_request_digest)<>32
  or not public.access_m052_valid_metadata(p_metadata) then raise exception using errcode='22023',message='M052 invalid activity';end if;
 perform 1 from public.event_panel_users where event_id=p_event_id and auth_user_id=p_actor_id and role='owner' for share;
 if not found then raise exception using errcode='42501',message='M052 event owner required';end if;
 select * into v_e from public.access_activity_events where event_id=p_event_id and order_id=p_order_id and action=p_action and operation_key_digest=sha256(convert_to(p_operation_key,'UTF8'));
 if found then
  if row(v_e.actor_id,v_e.refund_case_id,v_e.reconciliation_case_id,v_e.request_digest,v_e.metadata) is distinct from row(p_actor_id,p_refund_case_id,p_reconciliation_case_id,p_request_digest,p_metadata) then
   raise exception using errcode='22023',message='M052 activity replay mismatch';end if;
  return v_e.id;
 end if;
 insert into public.access_activity_events(event_id,order_id,refund_case_id,reconciliation_case_id,entity_type,action,actor_id,operation_key_digest,request_digest,metadata)
 values(p_event_id,p_order_id,p_refund_case_id,p_reconciliation_case_id,case when p_refund_case_id is not null then 'REFUND_CASE' else 'RECONCILIATION_CASE' end,p_action,p_actor_id,sha256(convert_to(p_operation_key,'UTF8')),p_request_digest,p_metadata) returning id into v_id;
 return v_id;
end;$m052_record_access_activity$;

create function public.request_access_provider_refund(p_event_id uuid,p_order_id uuid,p_actor_id uuid,p_original_payment_attempt_id uuid,p_request_key text,p_amount_minor bigint,p_currency text,p_reason_code text) returns jsonb
language plpgsql volatile security definer set search_path='' as $m052_request_access_provider_refund$
declare v_r public.access_refund_cases%rowtype;v_a public.access_order_fulfillment_authorizations%rowtype;v_digest bytea;
begin
 if p_original_payment_attempt_id is null or not public.access_m052_valid_reference(p_request_key)
  or p_amount_minor is null or p_amount_minor<=0 or p_currency is distinct from 'PYG'
  or p_reason_code is null or p_reason_code not in('CUSTOMER_REQUEST','EVENT_CANCELLATION','DUPLICATE_PAYMENT','OPERATOR_REVIEW') then
  raise exception using errcode='22023',message='M052 invalid refund request';end if;
 perform public.access_m052_assert_context(p_event_id,p_order_id,p_actor_id);
 v_digest:=sha256(convert_to(jsonb_build_array(p_event_id,p_order_id,p_actor_id,p_original_payment_attempt_id,p_request_key,p_amount_minor,p_currency,p_reason_code)::text,'UTF8'));
 select * into v_r from public.access_refund_cases where event_id=p_event_id and order_id=p_order_id and request_key=p_request_key for update;
 if found then
  if v_r.request_digest is distinct from v_digest then raise exception using errcode='22023',message='M052 refund replay mismatch';end if;
  return jsonb_build_object('ok',true,'refund_case_id',v_r.id,'status',v_r.status,'idempotent',true,'capacity_released',v_r.capacity_released_at is not null);
 end if;
 select * into v_a from public.access_order_fulfillment_authorizations where order_id=p_order_id and event_id=p_event_id and payment_attempt_id=p_original_payment_attempt_id;
 if not found then raise exception using errcode='55000',message='M052 exact approved authorization required';end if;
 insert into public.access_refund_cases(event_id,order_id,authorization_id,authorized_item_set_revision,original_payment_attempt_id,request_key,request_digest,amount_minor,currency,reason_code,requested_by,
 original_provider,original_provider_operation,original_provider_attempt_ref,original_provider_transaction_id,original_amount_minor,original_currency,original_approved_at)
 values(p_event_id,p_order_id,v_a.authorization_id,v_a.authorized_item_set_revision,p_original_payment_attempt_id,p_request_key,v_digest,p_amount_minor,p_currency,p_reason_code,p_actor_id,
 v_a.approved_payment_provider,v_a.approved_payment_provider_operation,v_a.approved_payment_provider_attempt_ref,v_a.approved_payment_provider_transaction_id,v_a.authorized_total_amount_minor,v_a.authorized_currency,v_a.approved_payment_confirmed_at)
 returning * into v_r;
 perform public.record_access_activity(p_event_id,p_order_id,p_actor_id,v_r.id,null,'REFUND_REQUESTED',p_request_key,v_digest,jsonb_build_object('status',v_r.status,'amount_minor',v_r.amount_minor,'currency',v_r.currency));
 return jsonb_build_object('ok',true,'refund_case_id',v_r.id,'status',v_r.status,'idempotent',false,'capacity_released',false);
end;$m052_request_access_provider_refund$;

create function public.record_access_provider_refund_outcome(p_event_id uuid,p_order_id uuid,p_actor_id uuid,p_refund_case_id uuid,p_operation_key text,p_outcome text,p_provider_refund_ref text,p_amount_minor bigint,p_currency text,p_evidence_reference text,p_observed_at timestamptz) returns jsonb
language plpgsql volatile security definer set search_path='' as $m052_record_access_provider_refund_outcome$
declare v_r public.access_refund_cases%rowtype;v_receipt public.access_activity_events%rowtype;v_digest bytea;v_now timestamptz;
 v_state text;v_before text;v_conflict boolean:=false;v_case uuid;v_key text;v_same_terminal boolean:=false;
begin
 if p_refund_case_id is null or not public.access_m052_valid_reference(p_operation_key)
  or p_outcome is null or p_outcome not in('submitted','pending','manual_review','completed','rejected','cancelled','cancel_before_send')
  or (p_provider_refund_ref is not null and not public.access_m052_valid_reference(p_provider_refund_ref))
  or p_amount_minor is null or p_amount_minor<=0 or p_currency is distinct from 'PYG'
  or not public.access_m052_valid_reference(p_evidence_reference) or p_observed_at is null or not isfinite(p_observed_at)
  or p_observed_at>clock_timestamp() or (p_outcome='completed' and p_provider_refund_ref is null)
  or (p_outcome='cancel_before_send' and p_provider_refund_ref is not null) then
  raise exception using errcode='22023',message='M052 invalid refund observation';end if;
 perform public.access_m052_assert_context(p_event_id,p_order_id,p_actor_id);
 select * into v_r from public.access_refund_cases where id=p_refund_case_id and event_id=p_event_id and order_id=p_order_id for update;
 if not found then raise exception using errcode='P0002',message='M052 scoped refund not found';end if;
 if p_amount_minor<>v_r.amount_minor or p_currency<>v_r.currency or p_observed_at<v_r.original_approved_at then
  raise exception using errcode='22023',message='M052 refund observation identity mismatch';end if;
 -- Outcome facts depend on immutable case/authorization snapshots. Current P
 -- drift never rewrites or suppresses an observation of already requested work.
 v_digest:=sha256(convert_to(jsonb_build_array(p_event_id,p_order_id,p_actor_id,p_refund_case_id,p_operation_key,p_outcome,p_provider_refund_ref,p_amount_minor,p_currency,p_evidence_reference,extract(epoch from p_observed_at))::text,'UTF8'));
 v_key:='conflict-'||encode(sha256(convert_to(p_refund_case_id::text||':'||p_operation_key,'UTF8')),'hex');
 select * into v_receipt from public.access_activity_events where event_id=p_event_id and order_id=p_order_id and action='REFUND_OUTCOME' and operation_key_digest=sha256(convert_to(p_operation_key,'UTF8'));
 if found then
  if v_receipt.request_digest is distinct from v_digest or v_receipt.refund_case_id is distinct from v_r.id then
   raise exception using errcode='22023',message='M052 outcome replay mismatch';end if;
  select id into v_case from public.access_reconciliation_cases where event_id=p_event_id and order_id=p_order_id and request_key=v_key;
  return jsonb_build_object('ok',true,'refund_case_id',v_r.id,'status',v_r.status,'idempotent',true,'capacity_released',v_r.capacity_released_at is not null,'conflict',coalesce((v_receipt.metadata->>'conflict')::boolean,false),'reconciliation_case_id',v_case);
 end if;
 v_now:=clock_timestamp();v_before:=v_r.status;v_state:=case when p_outcome='cancel_before_send' then 'cancelled' else p_outcome end;
 if p_outcome='cancel_before_send' then
  if v_r.status<>'requested' or v_r.send_possible_at is not null or v_r.capacity_released_at is not null then
   raise exception using errcode='55000',message='M052 pre-send cancellation no longer eligible';end if;
 elsif v_r.capacity_released_at is not null and p_outcome in('submitted','pending','manual_review') then
  raise exception using errcode='55000',message='M052 released refund cannot authorize sending';
 end if;
 if v_r.status in('completed','rejected','cancelled') then
  v_same_terminal:=row(v_r.provider_outcome,v_r.provider_refund_ref,v_r.evidence_reference,v_r.provider_outcome_at)
    is not distinct from row(v_state,p_provider_refund_ref,p_evidence_reference,p_observed_at);
  v_conflict:=not v_same_terminal;
 elsif v_r.provider_refund_ref is not null and p_provider_refund_ref is distinct from v_r.provider_refund_ref then
  v_conflict:=true;
 end if;
 if v_conflict then
  insert into public.access_reconciliation_cases(event_id,order_id,authorization_id,authorized_item_set_revision,refund_case_id,kind,status,request_key,request_digest,reason_code,opened_by,evidence_reference,
   observed_outcome,observed_provider_ref,observed_amount_minor,observed_currency,observed_at)
  values(p_event_id,p_order_id,v_r.authorization_id,v_r.authorized_item_set_revision,v_r.id,'REFUND_OUTCOME_CONFLICT','manual_review',v_key,v_digest,'OUTCOME_CONFLICT',p_actor_id,p_evidence_reference,
   v_state,p_provider_refund_ref,p_amount_minor,p_currency,p_observed_at) returning id into v_case;
  perform public.record_access_activity(p_event_id,p_order_id,p_actor_id,null,v_case,'REFUND_CONTRADICTION',p_operation_key,v_digest,jsonb_build_object('status','manual_review','conflict',true));
 elsif not v_same_terminal then
  update public.access_refund_cases set status=v_state,
   send_possible_at=case when p_outcome='cancel_before_send' then null else coalesce(send_possible_at,v_now) end,
   capacity_released_at=case when p_outcome='cancel_before_send' then v_now else null end,
   provider_refund_ref=p_provider_refund_ref,provider_outcome=v_state,provider_outcome_at=p_observed_at,evidence_reference=p_evidence_reference,updated_at=v_now
  where id=v_r.id returning * into v_r;
 end if;
 perform public.record_access_activity(p_event_id,p_order_id,p_actor_id,v_r.id,null,'REFUND_OUTCOME',p_operation_key,v_digest,
  jsonb_build_object('from_status',v_before,'status',v_r.status,'amount_minor',v_r.amount_minor,'currency',v_r.currency,'released',v_r.capacity_released_at is not null,'conflict',v_conflict));
 return jsonb_build_object('ok',true,'refund_case_id',v_r.id,'status',v_r.status,'idempotent',v_same_terminal,'capacity_released',v_r.capacity_released_at is not null,'conflict',v_conflict,'reconciliation_case_id',v_case);
end;$m052_record_access_provider_refund_outcome$;

create function public.open_manual_transfer_return_case(p_event_id uuid,p_order_id uuid,p_actor_id uuid,p_authorization_id uuid,p_request_key text,p_amount_minor bigint,p_currency text,p_evidence_reference text) returns jsonb
language plpgsql volatile security definer set search_path='' as $m052_open_manual_transfer_return_case$
declare v_c public.access_reconciliation_cases%rowtype;v_a public.access_order_fulfillment_authorizations%rowtype;v_digest bytea;
begin
 if p_authorization_id is null or not public.access_m052_valid_reference(p_request_key) or not public.access_m052_valid_reference(p_evidence_reference)
  or p_amount_minor is null or p_amount_minor<=0 or p_currency is distinct from 'PYG' then
  raise exception using errcode='22023',message='M052 invalid manual return request';end if;
 perform public.access_m052_assert_context(p_event_id,p_order_id,p_actor_id);
 v_digest:=sha256(convert_to(jsonb_build_array(p_event_id,p_order_id,p_actor_id,p_authorization_id,p_request_key,p_amount_minor,p_currency,p_evidence_reference)::text,'UTF8'));
 select * into v_c from public.access_reconciliation_cases where event_id=p_event_id and order_id=p_order_id and request_key=p_request_key for update;
 if found then
  if v_c.kind<>'MANUAL_TRANSFER_RETURN' or v_c.request_digest is distinct from v_digest then raise exception using errcode='22023',message='M052 manual return replay mismatch';end if;
  return jsonb_build_object('ok',true,'case_id',v_c.id,'status',v_c.status,'idempotent',true);
 end if;
 select * into v_a from public.access_order_fulfillment_authorizations where authorization_id=p_authorization_id and order_id=p_order_id and event_id=p_event_id;
 if not found or v_a.fulfillment_authorization_kind<>'MANUAL_TRANSFER_CONFIRMED' then
  raise exception using errcode='55000',message='M052 manual transfer authorization required';end if;
 insert into public.access_reconciliation_cases(event_id,order_id,authorization_id,authorized_item_set_revision,kind,request_key,request_digest,reason_code,amount_minor,currency,opened_by,evidence_reference)
 values(p_event_id,p_order_id,p_authorization_id,v_a.authorized_item_set_revision,'MANUAL_TRANSFER_RETURN',p_request_key,v_digest,'MANUAL_RETURN',p_amount_minor,p_currency,p_actor_id,p_evidence_reference) returning * into v_c;
 perform public.record_access_activity(p_event_id,p_order_id,p_actor_id,null,v_c.id,'MANUAL_RETURN_OPENED',p_request_key,v_digest,jsonb_build_object('status',v_c.status,'amount_minor',v_c.amount_minor,'currency',v_c.currency));
 return jsonb_build_object('ok',true,'case_id',v_c.id,'status',v_c.status,'idempotent',false);
end;$m052_open_manual_transfer_return_case$;

create function public.record_manual_transfer_return_confirmation(p_event_id uuid,p_order_id uuid,p_actor_id uuid,p_case_id uuid,p_operation_key text,p_amount_minor bigint,p_currency text,p_confirmation_reference text,p_evidence_reference text,p_confirmed_at timestamptz) returns jsonb
language plpgsql volatile security definer set search_path='' as $m052_record_manual_transfer_return_confirmation$
declare v_c public.access_reconciliation_cases%rowtype;v_e public.access_activity_events%rowtype;v_digest bytea;
begin
 if p_case_id is null or not public.access_m052_valid_reference(p_operation_key) or not public.access_m052_valid_reference(p_confirmation_reference)
  or not public.access_m052_valid_reference(p_evidence_reference) or p_amount_minor is null or p_amount_minor<=0 or p_currency is distinct from 'PYG'
  or p_confirmed_at is null or not isfinite(p_confirmed_at) or p_confirmed_at>clock_timestamp() then
  raise exception using errcode='22023',message='M052 invalid manual confirmation';end if;
 perform public.access_m052_assert_context(p_event_id,p_order_id,p_actor_id);
 select * into v_c from public.access_reconciliation_cases where id=p_case_id and order_id=p_order_id and event_id=p_event_id for update;
 if not found then raise exception using errcode='P0002',message='M052 scoped case not found';end if;
 if v_c.kind<>'MANUAL_TRANSFER_RETURN' or v_c.amount_minor<>p_amount_minor or v_c.currency<>p_currency then
  raise exception using errcode='55000',message='M052 manual confirmation identity mismatch';end if;
 v_digest:=sha256(convert_to(jsonb_build_array(p_event_id,p_order_id,p_actor_id,p_case_id,p_operation_key,p_amount_minor,p_currency,p_confirmation_reference,p_evidence_reference,extract(epoch from p_confirmed_at))::text,'UTF8'));
 select * into v_e from public.access_activity_events where event_id=p_event_id and order_id=p_order_id and action='MANUAL_RETURN_CONFIRMED' and operation_key_digest=sha256(convert_to(p_operation_key,'UTF8'));
 if found then
  if v_e.request_digest is distinct from v_digest or v_e.reconciliation_case_id is distinct from p_case_id then raise exception using errcode='22023',message='M052 confirmation replay mismatch';end if;
  return jsonb_build_object('ok',true,'case_id',v_c.id,'status',v_c.status,'idempotent',true);
 end if;
 if v_c.status='resolved' then raise exception using errcode='55000',message='M052 confirmation already terminal';end if;
 update public.access_reconciliation_cases set status='resolved',external_confirmation_reference=p_confirmation_reference,confirmed_at=p_confirmed_at,
 resolved_by=p_actor_id,resolved_at=clock_timestamp(),resolution_code='RETURN_CONFIRMED',resolution_evidence_reference=p_evidence_reference
 where id=p_case_id returning * into v_c;
 perform public.record_access_activity(p_event_id,p_order_id,p_actor_id,null,v_c.id,'MANUAL_RETURN_CONFIRMED',p_operation_key,v_digest,jsonb_build_object('status','resolved','amount_minor',v_c.amount_minor,'currency',v_c.currency));
 return jsonb_build_object('ok',true,'case_id',v_c.id,'status',v_c.status,'idempotent',false);
end;$m052_record_manual_transfer_return_confirmation$;

create function public.open_access_reconciliation_case(p_event_id uuid,p_order_id uuid,p_actor_id uuid,p_authorization_id uuid,p_request_key text,p_kind text,p_reason_code text,p_evidence_reference text) returns jsonb
language plpgsql volatile security definer set search_path='' as $m052_open_access_reconciliation_case$
declare v_c public.access_reconciliation_cases%rowtype;v_a public.access_order_fulfillment_authorizations%rowtype;v_digest bytea;
begin
 if not public.access_m052_valid_reference(p_request_key) or not public.access_m052_valid_reference(p_evidence_reference)
  or p_kind is null or p_kind not in('PAYMENT_REVIEW','FULFILLMENT_REVIEW','DELIVERY_REVIEW')
  or p_reason_code is null or p_reason_code not in('OPERATOR_REVIEW','PAYMENT_MISMATCH','FULFILLMENT_FAILURE','DELIVERY_FAILURE') then
  raise exception using errcode='22023',message='M052 invalid reconciliation request';end if;
 perform public.access_m052_assert_context(p_event_id,p_order_id,p_actor_id);
 v_digest:=sha256(convert_to(jsonb_build_array(p_event_id,p_order_id,p_actor_id,p_authorization_id,p_request_key,p_kind,p_reason_code,p_evidence_reference)::text,'UTF8'));
 select * into v_c from public.access_reconciliation_cases where event_id=p_event_id and order_id=p_order_id and request_key=p_request_key for update;
 if found then
  if v_c.request_digest is distinct from v_digest then raise exception using errcode='22023',message='M052 reconciliation replay mismatch';end if;
  return jsonb_build_object('ok',true,'case_id',v_c.id,'status',v_c.status,'idempotent',true);
 end if;
 if p_authorization_id is not null then
  select * into v_a from public.access_order_fulfillment_authorizations where authorization_id=p_authorization_id and order_id=p_order_id and event_id=p_event_id;
  if not found then raise exception using errcode='55000',message='M052 scoped authorization required';end if;
 end if;
 insert into public.access_reconciliation_cases(event_id,order_id,authorization_id,authorized_item_set_revision,kind,request_key,request_digest,reason_code,opened_by,evidence_reference)
 values(p_event_id,p_order_id,p_authorization_id,v_a.authorized_item_set_revision,p_kind,p_request_key,v_digest,p_reason_code,p_actor_id,p_evidence_reference) returning * into v_c;
 perform public.record_access_activity(p_event_id,p_order_id,p_actor_id,null,v_c.id,'RECONCILIATION_OPENED',p_request_key,v_digest,jsonb_build_object('status',v_c.status));
 return jsonb_build_object('ok',true,'case_id',v_c.id,'status',v_c.status,'idempotent',false);
end;$m052_open_access_reconciliation_case$;

create function public.resolve_access_reconciliation_case(p_event_id uuid,p_order_id uuid,p_actor_id uuid,p_case_id uuid,p_operation_key text,p_resolution_code text,p_evidence_reference text) returns jsonb
language plpgsql volatile security definer set search_path='' as $m052_resolve_access_reconciliation_case$
declare v_c public.access_reconciliation_cases%rowtype;v_e public.access_activity_events%rowtype;v_digest bytea;
begin
 if p_case_id is null or not public.access_m052_valid_reference(p_operation_key) or not public.access_m052_valid_reference(p_evidence_reference)
  or p_resolution_code is null or p_resolution_code not in('VERIFIED_NO_ACTION','LINKED_CORRECTION','ACKNOWLEDGED_EXTERNAL_DISCREPANCY') then
  raise exception using errcode='22023',message='M052 invalid reconciliation resolution';end if;
 perform public.access_m052_assert_context(p_event_id,p_order_id,p_actor_id);
 select * into v_c from public.access_reconciliation_cases where id=p_case_id and order_id=p_order_id and event_id=p_event_id for update;
 if not found then raise exception using errcode='P0002',message='M052 scoped case not found';end if;
 if v_c.kind='MANUAL_TRANSFER_RETURN' then raise exception using errcode='55000',message='M052 manual return requires confirmation';end if;
 v_digest:=sha256(convert_to(jsonb_build_array(p_event_id,p_order_id,p_actor_id,p_case_id,p_operation_key,p_resolution_code,p_evidence_reference)::text,'UTF8'));
 select * into v_e from public.access_activity_events where event_id=p_event_id and order_id=p_order_id and action='RECONCILIATION_RESOLVED' and operation_key_digest=sha256(convert_to(p_operation_key,'UTF8'));
 if found then
  if v_e.request_digest is distinct from v_digest or v_e.reconciliation_case_id is distinct from p_case_id then raise exception using errcode='22023',message='M052 resolution replay mismatch';end if;
  return jsonb_build_object('ok',true,'case_id',v_c.id,'status',v_c.status,'idempotent',true);
 end if;
 if v_c.status='resolved' then raise exception using errcode='55000',message='M052 case already terminal';end if;
 update public.access_reconciliation_cases set status='resolved',resolved_by=p_actor_id,resolved_at=clock_timestamp(),resolution_code=p_resolution_code,resolution_evidence_reference=p_evidence_reference
 where id=p_case_id returning * into v_c;
 perform public.record_access_activity(p_event_id,p_order_id,p_actor_id,null,v_c.id,'RECONCILIATION_RESOLVED',p_operation_key,v_digest,jsonb_build_object('status','resolved'));
 return jsonb_build_object('ok',true,'case_id',v_c.id,'status',v_c.status,'idempotent',false);
end;$m052_resolve_access_reconciliation_case$;
create trigger access_refund_guard before insert or update or delete on public.access_refund_cases for each row execute function public.access_m052_guard_refund();
create trigger access_refund_no_truncate before truncate on public.access_refund_cases for each statement execute function public.access_m052_deny_mutation();
alter table public.access_refund_cases owner to postgres;
alter table public.access_refund_cases enable row level security;
revoke all privileges on table public.access_refund_cases from public,anon,authenticated,service_role;
grant select on table public.access_refund_cases to service_role;
create trigger access_reconciliation_guard before insert or update or delete on public.access_reconciliation_cases for each row execute function public.access_m052_guard_case();
create trigger access_reconciliation_no_truncate before truncate on public.access_reconciliation_cases for each statement execute function public.access_m052_deny_mutation();
alter table public.access_reconciliation_cases owner to postgres;
alter table public.access_reconciliation_cases enable row level security;
revoke all privileges on table public.access_reconciliation_cases from public,anon,authenticated,service_role;
grant select on table public.access_reconciliation_cases to service_role;
create trigger access_activity_append_only before update or delete on public.access_activity_events for each row execute function public.access_m052_deny_mutation();
create trigger access_activity_no_truncate before truncate on public.access_activity_events for each statement execute function public.access_m052_deny_mutation();
alter table public.access_activity_events owner to postgres;
alter table public.access_activity_events enable row level security;
revoke all privileges on table public.access_activity_events from public,anon,authenticated,service_role;
grant select on table public.access_activity_events to service_role;
alter function public.access_m052_assert_context(uuid,uuid,uuid) owner to postgres;
revoke all on function public.access_m052_assert_context(uuid,uuid,uuid) from public,anon,authenticated,service_role;
alter function public.access_m052_valid_reference(text) owner to postgres;
revoke all on function public.access_m052_valid_reference(text) from public,anon,authenticated,service_role;
alter function public.access_m052_valid_metadata(jsonb) owner to postgres;
revoke all on function public.access_m052_valid_metadata(jsonb) from public,anon,authenticated,service_role;
alter function public.access_m052_guard_refund() owner to postgres;
revoke all on function public.access_m052_guard_refund() from public,anon,authenticated,service_role;
alter function public.access_m052_guard_case() owner to postgres;
revoke all on function public.access_m052_guard_case() from public,anon,authenticated,service_role;
alter function public.access_m052_deny_mutation() owner to postgres;
revoke all on function public.access_m052_deny_mutation() from public,anon,authenticated,service_role;
alter function public.record_access_activity(uuid,uuid,uuid,uuid,uuid,text,text,bytea,jsonb) owner to postgres;
revoke all on function public.record_access_activity(uuid,uuid,uuid,uuid,uuid,text,text,bytea,jsonb) from public,anon,authenticated,service_role;
alter function public.request_access_provider_refund(uuid,uuid,uuid,uuid,text,bigint,text,text) owner to postgres;
revoke all on function public.request_access_provider_refund(uuid,uuid,uuid,uuid,text,bigint,text,text) from public,anon,authenticated,service_role;
grant execute on function public.request_access_provider_refund(uuid,uuid,uuid,uuid,text,bigint,text,text) to service_role;
alter function public.record_access_provider_refund_outcome(uuid,uuid,uuid,uuid,text,text,text,bigint,text,text,timestamptz) owner to postgres;
revoke all on function public.record_access_provider_refund_outcome(uuid,uuid,uuid,uuid,text,text,text,bigint,text,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.record_access_provider_refund_outcome(uuid,uuid,uuid,uuid,text,text,text,bigint,text,text,timestamptz) to service_role;
alter function public.open_manual_transfer_return_case(uuid,uuid,uuid,uuid,text,bigint,text,text) owner to postgres;
revoke all on function public.open_manual_transfer_return_case(uuid,uuid,uuid,uuid,text,bigint,text,text) from public,anon,authenticated,service_role;
grant execute on function public.open_manual_transfer_return_case(uuid,uuid,uuid,uuid,text,bigint,text,text) to service_role;
alter function public.record_manual_transfer_return_confirmation(uuid,uuid,uuid,uuid,text,bigint,text,text,text,timestamptz) owner to postgres;
revoke all on function public.record_manual_transfer_return_confirmation(uuid,uuid,uuid,uuid,text,bigint,text,text,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.record_manual_transfer_return_confirmation(uuid,uuid,uuid,uuid,text,bigint,text,text,text,timestamptz) to service_role;
alter function public.open_access_reconciliation_case(uuid,uuid,uuid,uuid,text,text,text,text) owner to postgres;
revoke all on function public.open_access_reconciliation_case(uuid,uuid,uuid,uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.open_access_reconciliation_case(uuid,uuid,uuid,uuid,text,text,text,text) to service_role;
alter function public.resolve_access_reconciliation_case(uuid,uuid,uuid,uuid,text,text,text) owner to postgres;
revoke all on function public.resolve_access_reconciliation_case(uuid,uuid,uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.resolve_access_reconciliation_case(uuid,uuid,uuid,uuid,text,text,text) to service_role;

do $m052_final$
declare v_expected jsonb:=$m052_manifest${"access_refund_cases":{"columns":[["id","uuid",true],["event_id","uuid",true],["order_id","uuid",true],["authorization_id","uuid",true],["authorized_item_set_revision","bigint",true],["original_payment_attempt_id","uuid",true],["request_key","text",true],["request_digest","bytea",true],["amount_minor","bigint",true],["currency","text",true],["reason_code","text",true],["requested_by","uuid",true],["requested_at","timestamptz",true],["original_provider","text",true],["original_provider_operation","text",true],["original_provider_attempt_ref","text",true],["original_provider_transaction_id","text",false],["original_amount_minor","bigint",true],["original_currency","text",true],["original_approved_at","timestamptz",true],["status","text",true],["send_possible_at","timestamptz",false],["capacity_released_at","timestamptz",false],["provider_refund_ref","text",false],["provider_outcome","text",false],["provider_outcome_at","timestamptz",false],["evidence_reference","text",false],["updated_at","timestamptz",true]],"constraints":[["access_refund_pkey","PRIMARY KEY"],["access_refund_scope_unique","UNIQUE"],["access_refund_request_unique","UNIQUE"],["access_refund_order_event_fk","FOREIGN KEY"],["access_refund_payment_event_fk","FOREIGN KEY"],["access_refund_authorization_fk","FOREIGN KEY"],["access_refund_provider_identity_unique","UNIQUE"],["access_refund_values_chk","CHECK"],["access_refund_state_chk","CHECK"]],"indexes":["idx_access_refund_attempt_status_requested","idx_access_refund_event_order_status_requested","idx_access_refund_authorization","idx_access_refund_order_event","access_refund_pkey","access_refund_scope_unique","access_refund_request_unique","access_refund_provider_identity_unique"],"triggers":["access_refund_guard","access_refund_no_truncate"]},"access_reconciliation_cases":{"columns":[["id","uuid",true],["event_id","uuid",true],["order_id","uuid",true],["authorization_id","uuid",false],["authorized_item_set_revision","bigint",false],["refund_case_id","uuid",false],["kind","text",true],["status","text",true],["request_key","text",true],["request_digest","bytea",true],["reason_code","text",true],["amount_minor","bigint",false],["currency","text",false],["opened_by","uuid",true],["opened_at","timestamptz",true],["evidence_reference","text",true],["external_confirmation_reference","text",false],["confirmed_at","timestamptz",false],["resolved_by","uuid",false],["resolved_at","timestamptz",false],["resolution_code","text",false],["resolution_evidence_reference","text",false],["observed_outcome","text",false],["observed_provider_ref","text",false],["observed_amount_minor","bigint",false],["observed_currency","text",false],["observed_at","timestamptz",false]],"constraints":[["access_reconciliation_pkey","PRIMARY KEY"],["access_reconciliation_scope_unique","UNIQUE"],["access_reconciliation_request_unique","UNIQUE"],["access_reconciliation_order_event_fk","FOREIGN KEY"],["access_reconciliation_authorization_fk","FOREIGN KEY"],["access_reconciliation_refund_fk","FOREIGN KEY"],["access_reconciliation_confirmation_unique","UNIQUE"],["access_reconciliation_values_chk","CHECK"],["access_reconciliation_shape_chk","CHECK"]],"indexes":["idx_access_reconciliation_open","idx_access_reconciliation_order_event","idx_access_reconciliation_authorization","idx_access_reconciliation_refund","access_reconciliation_pkey","access_reconciliation_scope_unique","access_reconciliation_request_unique","access_reconciliation_confirmation_unique"],"triggers":["access_reconciliation_guard","access_reconciliation_no_truncate"]},"access_activity_events":{"columns":[["id","uuid",true],["event_id","uuid",true],["order_id","uuid",true],["refund_case_id","uuid",false],["reconciliation_case_id","uuid",false],["entity_type","text",true],["action","text",true],["source","text",true],["actor_kind","text",true],["actor_id","uuid",true],["operation_key_digest","bytea",true],["request_digest","bytea",true],["metadata","jsonb",true],["created_at","timestamptz",true]],"constraints":[["access_activity_pkey","PRIMARY KEY"],["access_activity_operation_unique","UNIQUE"],["access_activity_order_event_fk","FOREIGN KEY"],["access_activity_refund_fk","FOREIGN KEY"],["access_activity_reconciliation_fk","FOREIGN KEY"],["access_activity_values_chk","CHECK"],["access_activity_entity_action_chk","CHECK"]],"indexes":["idx_access_activity_event_created","idx_access_activity_order_event","idx_access_activity_refund","idx_access_activity_reconciliation","access_activity_pkey","access_activity_operation_unique"],"triggers":["access_activity_append_only","access_activity_no_truncate"]}}$m052_manifest$::jsonb;v_table text;v_m jsonb;v_cols jsonb;v_names jsonb;v_col jsonb;v_sig text;v_f record;
begin
 if pg_temp.access_m052_catalog_normalize(pg_temp.access_m052_catalog(),true) is distinct from (select expected from pg_temp.access_m052_predecessor) then
  raise exception using errcode='55000',message='M052 predecessor catalogue changed outside declared FK effects';
 end if;
 for v_table,v_m in select key,value from jsonb_each(v_expected) loop
  if not exists(select 1 from pg_class where oid=('public.'||v_table)::regclass and relkind='r' and relowner='postgres'::regrole and relrowsecurity and not relforcerowsecurity) then
   raise exception using errcode='55000',message='M052 table security mismatch';end if;
  select jsonb_agg(jsonb_build_array(attname,format_type(atttypid,atttypmod),attnotnull) order by attnum) into v_cols from pg_attribute where attrelid=('public.'||v_table)::regclass and attnum>0 and not attisdropped;
  -- PostgreSQL renders timestamptz as timestamp with time zone.
  select jsonb_agg(jsonb_build_array(value->0,case when value->>1='timestamptz' then 'timestamp with time zone' else value->>1 end,value->2)) into v_col from jsonb_array_elements(v_m->'columns');
  if v_cols is distinct from v_col then raise exception using errcode='55000',message='M052 column manifest mismatch';end if;
  if exists(select 1 from pg_policy where polrelid=('public.'||v_table)::regclass) then raise exception using errcode='55000',message='M052 unexpected RLS policy';end if;
  if exists(select 1 from pg_class c cross join lateral aclexplode(coalesce(c.relacl,acldefault('r',c.relowner)))x where c.oid=('public.'||v_table)::regclass
   and(x.grantor<>'postgres'::regrole or x.is_grantable or x.grantee not in('postgres'::regrole,'service_role'::regrole) or(x.grantee='service_role'::regrole and x.privilege_type<>'SELECT')))
   or not has_table_privilege('service_role',('public.'||v_table)::regclass,'SELECT')
   or exists(select 1 from pg_attribute where attrelid=('public.'||v_table)::regclass and attacl is not null) then
   raise exception using errcode='55000',message='M052 table privilege mismatch';end if;
  select jsonb_agg(conname order by conname collate "C") into v_names from pg_constraint where conrelid=('public.'||v_table)::regclass;
  select jsonb_agg(value->0 order by (value->>0) collate "C") into v_col from jsonb_array_elements(v_m->'constraints');
  if v_names is distinct from v_col or exists(select 1 from pg_constraint where conrelid=('public.'||v_table)::regclass and (not convalidated or condeferrable)) then
   raise exception using errcode='55000',message='M052 constraint manifest mismatch';end if;
  select jsonb_agg(c.relname order by c.relname collate "C") into v_names from pg_index i join pg_class c on c.oid=i.indexrelid where i.indrelid=('public.'||v_table)::regclass;
  select jsonb_agg(value order by value::text collate "C") into v_col from jsonb_array_elements(v_m->'indexes');
  if v_names is distinct from v_col or exists(select 1 from pg_index where indrelid=('public.'||v_table)::regclass and (not indisvalid or not indisready)) then raise exception using errcode='55000',message='M052 index manifest mismatch';end if;
  select jsonb_agg(tgname order by tgname collate "C") into v_names from pg_trigger where tgrelid=('public.'||v_table)::regclass and not tgisinternal;
  select jsonb_agg(value order by value::text collate "C") into v_col from jsonb_array_elements(v_m->'triggers');
  if v_names is distinct from v_col or exists(select 1 from pg_trigger where tgrelid=('public.'||v_table)::regclass and tgenabled<>'O') then raise exception using errcode='55000',message='M052 trigger manifest mismatch';end if;
 end loop;

 select * into v_f from pg_proc where oid='public.access_m052_assert_context(uuid,uuid,uuid)'::regprocedure;
 if v_f.proowner<>'postgres'::regrole or v_f.prosecdef is distinct from true or v_f.provolatile<>'v' or v_f.proconfig is distinct from array['search_path=""']::text[]
 or exists(select 1 from aclexplode(coalesce(v_f.proacl,acldefault('f',v_f.proowner)))x where x.grantor<>'postgres'::regrole or x.is_grantable or x.privilege_type<>'EXECUTE' or x.grantee not in('postgres'::regrole))
  then
 raise exception using errcode='55000',message='M052 function privilege manifest mismatch: access_m052_assert_context';end if;

 select * into v_f from pg_proc where oid='public.access_m052_valid_reference(text)'::regprocedure;
 if v_f.proowner<>'postgres'::regrole or v_f.prosecdef is distinct from false or v_f.provolatile<>'i' or v_f.proconfig is distinct from array['search_path=""']::text[]
 or exists(select 1 from aclexplode(coalesce(v_f.proacl,acldefault('f',v_f.proowner)))x where x.grantor<>'postgres'::regrole or x.is_grantable or x.privilege_type<>'EXECUTE' or x.grantee not in('postgres'::regrole))
  then
 raise exception using errcode='55000',message='M052 function privilege manifest mismatch: access_m052_valid_reference';end if;

 select * into v_f from pg_proc where oid='public.access_m052_valid_metadata(jsonb)'::regprocedure;
 if v_f.proowner<>'postgres'::regrole or v_f.prosecdef is distinct from false or v_f.provolatile<>'i' or v_f.proconfig is distinct from array['search_path=""']::text[]
 or exists(select 1 from aclexplode(coalesce(v_f.proacl,acldefault('f',v_f.proowner)))x where x.grantor<>'postgres'::regrole or x.is_grantable or x.privilege_type<>'EXECUTE' or x.grantee not in('postgres'::regrole))
  then
 raise exception using errcode='55000',message='M052 function privilege manifest mismatch: access_m052_valid_metadata';end if;

 select * into v_f from pg_proc where oid='public.access_m052_guard_refund()'::regprocedure;
 if v_f.proowner<>'postgres'::regrole or v_f.prosecdef is distinct from true or v_f.provolatile<>'v' or v_f.proconfig is distinct from array['search_path=""']::text[]
 or exists(select 1 from aclexplode(coalesce(v_f.proacl,acldefault('f',v_f.proowner)))x where x.grantor<>'postgres'::regrole or x.is_grantable or x.privilege_type<>'EXECUTE' or x.grantee not in('postgres'::regrole))
  then
 raise exception using errcode='55000',message='M052 function privilege manifest mismatch: access_m052_guard_refund';end if;

 select * into v_f from pg_proc where oid='public.access_m052_guard_case()'::regprocedure;
 if v_f.proowner<>'postgres'::regrole or v_f.prosecdef is distinct from true or v_f.provolatile<>'v' or v_f.proconfig is distinct from array['search_path=""']::text[]
 or exists(select 1 from aclexplode(coalesce(v_f.proacl,acldefault('f',v_f.proowner)))x where x.grantor<>'postgres'::regrole or x.is_grantable or x.privilege_type<>'EXECUTE' or x.grantee not in('postgres'::regrole))
  then
 raise exception using errcode='55000',message='M052 function privilege manifest mismatch: access_m052_guard_case';end if;

 select * into v_f from pg_proc where oid='public.access_m052_deny_mutation()'::regprocedure;
 if v_f.proowner<>'postgres'::regrole or v_f.prosecdef is distinct from true or v_f.provolatile<>'v' or v_f.proconfig is distinct from array['search_path=""']::text[]
 or exists(select 1 from aclexplode(coalesce(v_f.proacl,acldefault('f',v_f.proowner)))x where x.grantor<>'postgres'::regrole or x.is_grantable or x.privilege_type<>'EXECUTE' or x.grantee not in('postgres'::regrole))
  then
 raise exception using errcode='55000',message='M052 function privilege manifest mismatch: access_m052_deny_mutation';end if;

 select * into v_f from pg_proc where oid='public.record_access_activity(uuid,uuid,uuid,uuid,uuid,text,text,bytea,jsonb)'::regprocedure;
 if v_f.proowner<>'postgres'::regrole or v_f.prosecdef is distinct from true or v_f.provolatile<>'v' or v_f.proconfig is distinct from array['search_path=""']::text[]
 or exists(select 1 from aclexplode(coalesce(v_f.proacl,acldefault('f',v_f.proowner)))x where x.grantor<>'postgres'::regrole or x.is_grantable or x.privilege_type<>'EXECUTE' or x.grantee not in('postgres'::regrole))
  then
 raise exception using errcode='55000',message='M052 function privilege manifest mismatch: record_access_activity';end if;

 select * into v_f from pg_proc where oid='public.request_access_provider_refund(uuid,uuid,uuid,uuid,text,bigint,text,text)'::regprocedure;
 if v_f.proowner<>'postgres'::regrole or v_f.prosecdef is distinct from true or v_f.provolatile<>'v' or v_f.proconfig is distinct from array['search_path=""']::text[]
 or exists(select 1 from aclexplode(coalesce(v_f.proacl,acldefault('f',v_f.proowner)))x where x.grantor<>'postgres'::regrole or x.is_grantable or x.privilege_type<>'EXECUTE' or x.grantee not in('postgres'::regrole,'service_role'::regrole))
 or not has_function_privilege('service_role','public.request_access_provider_refund(uuid,uuid,uuid,uuid,text,bigint,text,text)','EXECUTE') then
 raise exception using errcode='55000',message='M052 function privilege manifest mismatch: request_access_provider_refund';end if;

 select * into v_f from pg_proc where oid='public.record_access_provider_refund_outcome(uuid,uuid,uuid,uuid,text,text,text,bigint,text,text,timestamptz)'::regprocedure;
 if v_f.proowner<>'postgres'::regrole or v_f.prosecdef is distinct from true or v_f.provolatile<>'v' or v_f.proconfig is distinct from array['search_path=""']::text[]
 or exists(select 1 from aclexplode(coalesce(v_f.proacl,acldefault('f',v_f.proowner)))x where x.grantor<>'postgres'::regrole or x.is_grantable or x.privilege_type<>'EXECUTE' or x.grantee not in('postgres'::regrole,'service_role'::regrole))
 or not has_function_privilege('service_role','public.record_access_provider_refund_outcome(uuid,uuid,uuid,uuid,text,text,text,bigint,text,text,timestamptz)','EXECUTE') then
 raise exception using errcode='55000',message='M052 function privilege manifest mismatch: record_access_provider_refund_outcome';end if;

 select * into v_f from pg_proc where oid='public.open_manual_transfer_return_case(uuid,uuid,uuid,uuid,text,bigint,text,text)'::regprocedure;
 if v_f.proowner<>'postgres'::regrole or v_f.prosecdef is distinct from true or v_f.provolatile<>'v' or v_f.proconfig is distinct from array['search_path=""']::text[]
 or exists(select 1 from aclexplode(coalesce(v_f.proacl,acldefault('f',v_f.proowner)))x where x.grantor<>'postgres'::regrole or x.is_grantable or x.privilege_type<>'EXECUTE' or x.grantee not in('postgres'::regrole,'service_role'::regrole))
 or not has_function_privilege('service_role','public.open_manual_transfer_return_case(uuid,uuid,uuid,uuid,text,bigint,text,text)','EXECUTE') then
 raise exception using errcode='55000',message='M052 function privilege manifest mismatch: open_manual_transfer_return_case';end if;

 select * into v_f from pg_proc where oid='public.record_manual_transfer_return_confirmation(uuid,uuid,uuid,uuid,text,bigint,text,text,text,timestamptz)'::regprocedure;
 if v_f.proowner<>'postgres'::regrole or v_f.prosecdef is distinct from true or v_f.provolatile<>'v' or v_f.proconfig is distinct from array['search_path=""']::text[]
 or exists(select 1 from aclexplode(coalesce(v_f.proacl,acldefault('f',v_f.proowner)))x where x.grantor<>'postgres'::regrole or x.is_grantable or x.privilege_type<>'EXECUTE' or x.grantee not in('postgres'::regrole,'service_role'::regrole))
 or not has_function_privilege('service_role','public.record_manual_transfer_return_confirmation(uuid,uuid,uuid,uuid,text,bigint,text,text,text,timestamptz)','EXECUTE') then
 raise exception using errcode='55000',message='M052 function privilege manifest mismatch: record_manual_transfer_return_confirmation';end if;

 select * into v_f from pg_proc where oid='public.open_access_reconciliation_case(uuid,uuid,uuid,uuid,text,text,text,text)'::regprocedure;
 if v_f.proowner<>'postgres'::regrole or v_f.prosecdef is distinct from true or v_f.provolatile<>'v' or v_f.proconfig is distinct from array['search_path=""']::text[]
 or exists(select 1 from aclexplode(coalesce(v_f.proacl,acldefault('f',v_f.proowner)))x where x.grantor<>'postgres'::regrole or x.is_grantable or x.privilege_type<>'EXECUTE' or x.grantee not in('postgres'::regrole,'service_role'::regrole))
 or not has_function_privilege('service_role','public.open_access_reconciliation_case(uuid,uuid,uuid,uuid,text,text,text,text)','EXECUTE') then
 raise exception using errcode='55000',message='M052 function privilege manifest mismatch: open_access_reconciliation_case';end if;

 select * into v_f from pg_proc where oid='public.resolve_access_reconciliation_case(uuid,uuid,uuid,uuid,text,text,text)'::regprocedure;
 if v_f.proowner<>'postgres'::regrole or v_f.prosecdef is distinct from true or v_f.provolatile<>'v' or v_f.proconfig is distinct from array['search_path=""']::text[]
 or exists(select 1 from aclexplode(coalesce(v_f.proacl,acldefault('f',v_f.proowner)))x where x.grantor<>'postgres'::regrole or x.is_grantable or x.privilege_type<>'EXECUTE' or x.grantee not in('postgres'::regrole,'service_role'::regrole))
 or not has_function_privilege('service_role','public.resolve_access_reconciliation_case(uuid,uuid,uuid,uuid,text,text,text)','EXECUTE') then
 raise exception using errcode='55000',message='M052 function privilege manifest mismatch: resolve_access_reconciliation_case';end if;
end;$m052_final$;

-- M052_TEST_LATE_ROLLBACK_POINT
commit;
