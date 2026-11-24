-- Migration 051: typed immutable authorization and parent revision serialization.
-- Accepted R1C1 physical manifest with R1C2 exact payment-attempt ACL preservation.
-- Local capability only: no provider calls, Event activation, or 052-055 behavior.
-- Material predecessor closure: 641 objects; 158 regression-only; 6 observational.
-- PostgreSQL 17.11 baseline acquired independently from exact committed 001-050.
-- Applying requires an authorized quiesce window and a qualified postgres executor.
begin;
set local search_path='';

-- R4 FRESH_INSTALLATION_CONTROLLED_DDL_EXCLUSIVITY.
-- One controller coordinates all participating installers and all DDL on this QA.
-- This transaction-scoped lock does not block a non-participating administrator.
-- Two-int namespace EVNT/INST; stable across migrations and connections.
do $events_installation_lock$
begin
 if session_user<>'postgres' or current_user<>'postgres' then
  raise exception using errcode='42501',message='Events installation requires postgres session and executor';
 end if;
 if pg_catalog.current_setting('transaction_isolation')<>'read committed' then
  raise exception using errcode='55000',message='Events installation requires READ COMMITTED post-wait visibility';
 end if;
 if not pg_catalog.has_function_privilege(current_user,'pg_catalog.pg_advisory_xact_lock(integer,integer)','EXECUTE') then
  raise exception using errcode='42501',message='Events installation advisory lock execution unavailable';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(1163284052,1229869908);
end;
$events_installation_lock$;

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

do $migration$
declare
 v_catalog jsonb;
 v_resolved_function_oids oid[] := array[]::oid[];
 v_final_material jsonb;
 v_final_functions jsonb;
 v_current_functions jsonb;
 v_before_material jsonb;
 v_before_inventory jsonb;
 v_before_rules jsonb;
 v_rules_query constant text := $m051_rules$
select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(
 c.oid::regclass::text,r.rulename,r.ev_type,r.is_instead,r.ev_enabled,
 pg_catalog.pg_get_ruledef(r.oid,false))
 order by c.oid::regclass::text collate "C",r.rulename collate "C"),'[]'::jsonb)
from pg_catalog.pg_rewrite r join pg_catalog.pg_class c on c.oid=r.ev_class
where c.relnamespace='public'::regnamespace$m051_rules$;
 v_preservation_query text;
 v_inventory_query constant text := $m051_inventory$
with identities as(
 select 'relation:'||n.nspname||'.'||c.relname||':'||c.relkind::text as ident
 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public'
 union all
 select 'column:'||n.nspname||'.'||c.relname||'.'||a.attname
 from pg_catalog.pg_attribute a join pg_catalog.pg_class c on c.oid=a.attrelid join pg_catalog.pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relkind in('r','p','v','m','f','S') and a.attnum>0 and not a.attisdropped
 union all
 select 'constraint:'||c.conrelid::regclass::text||'.'||c.conname from pg_catalog.pg_constraint c where c.connamespace='public'::regnamespace
 union all
 select 'function:'||p.oid::regprocedure::text from pg_catalog.pg_proc p where p.pronamespace='public'::regnamespace
 union all
 select 'trigger:'||t.tgrelid::regclass::text||'.'||t.tgname from pg_catalog.pg_trigger t
 join pg_catalog.pg_class c on c.oid=t.tgrelid where c.relnamespace='public'::regnamespace and not t.tgisinternal
 union all
 select 'ri:'||c.conrelid::regclass::text||'.'||c.conname||'.'||t.tgrelid::regclass::text||'.'||p.proname
 from pg_catalog.pg_trigger t join pg_catalog.pg_constraint c on c.oid=t.tgconstraint join pg_catalog.pg_proc p on p.oid=t.tgfoid
 where c.connamespace='public'::regnamespace and c.contype='f' and t.tgisinternal
 union all
 select 'type:'||n.nspname||'.'||t.typname from pg_catalog.pg_type t join pg_catalog.pg_namespace n on n.oid=t.typnamespace where n.nspname='public'
 union all
 select 'policy:'||p.polrelid::regclass::text||'.'||p.polname from pg_catalog.pg_policy p join pg_catalog.pg_class c on c.oid=p.polrelid where c.relnamespace='public'::regnamespace
 union all
 select 'rule:'||c.oid::regclass::text||'.'||r.rulename
 from pg_catalog.pg_rewrite r join pg_catalog.pg_class c on c.oid=r.ev_class
 where c.relnamespace='public'::regnamespace
 union all
 select 'inheritance:'||i.inhrelid::regclass::text||':'||i.inhparent::regclass::text
 from pg_catalog.pg_inherits i join pg_catalog.pg_class c on c.oid=i.inhrelid
 where c.relnamespace='public'::regnamespace
)
select coalesce(pg_catalog.jsonb_agg(ident order by ident collate "C"),'[]'::jsonb) from identities$m051_inventory$;
 v_before_privileges jsonb;
 v_privileges_query constant text := $m051_privileges$
with privilege_objects as(
 select 'table:'||c.oid::regclass::text as ident,pg_catalog.jsonb_build_array(pg_catalog.pg_get_userbyid(c.relowner),c.relrowsecurity,c.relforcerowsecurity,
 (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.grantee,a.grantor,a.privilege_type,a.is_grantable) order by a.grantee,a.grantor,a.privilege_type),'[]'::jsonb)
 from pg_catalog.aclexplode(coalesce(c.relacl,pg_catalog.acldefault('r',c.relowner)))a)) as val
 from pg_catalog.pg_class c where c.relnamespace='public'::regnamespace and c.relkind in('r','p','v','m','f')
 and c.relname not in('access_orders','access_order_items','access_entries','access_order_fulfillment_authorizations')
 union all
 select 'column:'||c.oid::regclass::text||'.'||attr.attname,
 (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.grantee,a.grantor,a.privilege_type,a.is_grantable) order by a.grantee,a.grantor,a.privilege_type),'[]'::jsonb)
 from pg_catalog.aclexplode(case when pg_catalog.cardinality(attr.attacl)>0 then attr.attacl else null::aclitem[] end)a)
 from pg_catalog.pg_class c join pg_catalog.pg_attribute attr on attr.attrelid=c.oid
 where c.relnamespace='public'::regnamespace and c.relkind in('r','p','v','m','f') and attr.attnum>0 and not attr.attisdropped
 and c.relname not in('access_orders','access_order_items','access_entries','access_order_fulfillment_authorizations')
 union all
 select 'function:'||p.oid::regprocedure::text,pg_catalog.jsonb_build_array(pg_catalog.pg_get_userbyid(p.proowner),p.prosecdef,p.proconfig,
 (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.grantee,a.grantor,a.privilege_type,a.is_grantable) order by a.grantee,a.grantor,a.privilege_type),'[]'::jsonb)
 from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner)))a))
 from pg_catalog.pg_proc p where p.pronamespace='public'::regnamespace
 and p.proname not in('serialize_access_payment_evidence','guard_access_email_delivery_admissions','access_order_authorization_snapshot','access_order_current_eligibility','guard_access_order_authorization_state','guard_access_fulfillment_authorization_immutable','assert_access_order_courtesy_authorization','guard_access_order_items_frozen','guard_access_order_fulfillment_authorization','insert_access_order_item','update_access_order_item_quantity','delete_access_order_item','authorize_access_order_approved_payment','authorize_access_order_manual_transfer','authorize_access_order_courtesy','reconcile_access_order_fulfillment','claim_access_fulfillment_batch','create_access_paid_checkout','claim_access_email_delivery','guard_access_email_delivery_attempts','record_access_email_delivery_outcome','release_access_fulfillment_lease','record_access_email_preclaim_terminal_failure','read_access_bancard_operation','create_access_bancard_checkout','prepare_access_bancard_single_buy','record_access_bancard_single_buy_result','read_access_bancard_callback_state','admit_access_email_delivery','record_access_email_admitted_outcome')
 union all
 select 'policy:'||p.polrelid::regclass::text||'.'||p.polname,
 pg_catalog.jsonb_build_array(p.polcmd,p.polpermissive,p.polroles,
  pg_catalog.pg_get_expr(p.polqual,p.polrelid,false),pg_catalog.pg_get_expr(p.polwithcheck,p.polrelid,false))
 from pg_catalog.pg_policy p join pg_catalog.pg_class c on c.oid=p.polrelid where c.relnamespace='public'::regnamespace
)
select coalesce(pg_catalog.jsonb_object_agg(ident,val),'{}'::jsonb) from privilege_objects$m051_privileges$;
 v_proc record;
 v_rel text;
 v_columns text;
 v_order record;
 v_attempt record;
 v_snapshot record;
 v_auth_id uuid;
 v_count bigint;
 v_expected constant jsonb := '{"ri":[200,"468a67c33750a73e12f33a42db428890f2054b712c54bd3454d18ea43de34a82"],"index":[37,"dac0fb2d0bb658f2e01b940216c71feeb75ddae1002e7ca9a3c2c3248ee401bb"],"column":[178,"96609da418ea3cc5ff8a876b00cf0f500f6f51f5869eb58aad37d6777a0d649b"],"trigger":[6,"0b0c2c629512b01a2ae2df0154d1d9a69d7c19b2140c10fb1e51e8c3eedc9250"],"function":[17,"b4d2e966db5dec9501b36b4da285beca08ad507f59d3708e18642326b42fbc8a"],"relation":[14,"78c8b6dc329b0283917970aff65f9cca2e19aa1fcbd20cb638cb39f43f5bc2fc"],"sequence":[1,"0e91fcea36530cba5f3685fbd33c246c8b5ec7f3dededfc4cc027e24a67be583"],"constraint":[188,"9a13fbfab00fd8224b8b1dc6be9192bf88ce75ac5935ab31779aa4442bcfc4e4"]}'::jsonb;
 v_definition_hashes constant jsonb:='{"public.access_core_entry_snapshot(uuid)":"54334eeb3b93ba2905593f2ebfb1a30ad1d210ed3b5749b640d2332b57d22010","public.claim_access_email_delivery(uuid,uuid,bigint,uuid[],text,text,text)":"547cb9509b8b558cf1e6bb18195df8fac08a116051adb533d1c39d6085f2e986","public.claim_access_fulfillment_batch(uuid,integer,integer)":"3c671f41c65acf5a713901c54f51586a39e98d041df3558ab7825e853adf5eaf","public.confirm_bancard_access_payment(text,text,text,text,text,text,text,text,text,jsonb)":"889e54373044d97aa64d77538381bb96ff69f042f91d5cea691c41801d46b837","public.create_access_paid_checkout(text,uuid,uuid,date,jsonb,jsonb,text,text,integer)":"39fe960c70d4f6dff79aa4910f913762831745191f4c6634e77a987b327123ad","public.derive_access_entry_scope()":"2b2d82381753dc156866dc200ee0c73b5c5b6f4487a3ee168b918af7d92ddb21","public.derive_access_order_item_scope_snapshots()":"dd56a144bea83acb03ec69832ebb6f0b3d2ddaa8e7807f7cea4edf1414a3ec71","public.guard_access_email_delivery_attempts()":"f8d16d2a24cea2455db9fe66a03d60a3813b4537093f9d1fc03b8bb8aaa33a33","public.guard_access_entries_fulfilled()":"085012c3283c678e75cec72956f613790036a9a6c604f204a71ec6ba42d35fcf","public.guard_access_order_items_frozen()":"5f188496b3014f8c52f86fe1bddf5fda9228aa0a4d52e5e95086d0edd626aeed","public.guard_access_ticket_types_event_contract()":"e8b610e34678b5b98b2546c18bc77a8e17a1d752efcc1792c53b5e0bf92bd425","public.issue_access_entries_for_paid_order(uuid,uuid)":"8d92fd40f6c28cf8bea6406766a4ecb23541fc7530a8009905d4ab6fafc06fc3","public.next_bancard_shop_process_id()":"b343a4422d1077ed4adbb618e969789945c962498b78bcd63ff2614aeb439f4e","public.reconcile_access_order_fulfillment(uuid,uuid,uuid,bigint)":"8629fb4ce091ac106062e199cb3b9b95151b0c82aa336383969d582fbd55a47e","public.record_access_email_delivery_outcome(uuid,uuid,uuid,bigint,text,text,text,integer)":"ee110c7d36623678323357139410038b3f3e85ef626e8b20d790e10d2b1aa6cb","public.record_access_email_preclaim_terminal_failure(uuid,uuid,bigint,integer,text)":"d4ce5f3a232e8703950e71b889ed259c81a61e474bd87dc8c8bae2b471099b4b","public.release_access_fulfillment_lease(uuid,uuid,bigint,integer,text)":"e0efd403a2c34a049a80200b7687ea6940b955e1dbe2195d00debc64bee08c59"}'::jsonb;
 v_catalog_query constant text := $catalogue$
with
    rel as(select c.* from pg_catalog.pg_class c where c.relnamespace='public'::regnamespace and c.relname in ('access_checkout_idempotency_keys','access_email_delivery_attempts','access_entries','access_order_fulfillments','access_order_items','access_orders','access_stock_limits','access_stock_reservations','access_ticket_types','event_panel_users','events','locals','payment_attempts','bancard_shop_process_id_seq')),
    all_fk as(select c.* from pg_catalog.pg_constraint c where c.contype='f' and
      (c.conrelid in(select oid from rel) or c.confrelid in('public.access_orders'::regclass,'public.access_order_items'::regclass,'public.payment_attempts'::regclass,'public.access_order_fulfillments'::regclass))),
    fk as(select * from all_fk where not(conrelid='public.events'::regclass and conname='events_local_id_fkey')),
    keys as(select c.* from pg_catalog.pg_constraint c where c.contype in('p','u') and
      (c.conindid in(select conindid from fk) or(c.conrelid in(select oid from rel) and c.conname in(
      'access_order_items_order_ticket_type_unique','access_ticket_types_event_product_batch_unique',
      'access_stock_reservations_order_item_unique','payment_attempts_order_attempt_number_unique',
      'access_entries_order_item_unit_index_unique','payment_attempts_pkey','access_entries_pkey',
      'access_stock_reservations_pkey','access_email_delivery_attempts_pkey',
      'access_checkout_idempotency_keys_pkey','access_checkout_idempotency_provider_operation_key_unique',
      'access_orders_public_ref_unique')))),
    constraints as(select * from fk union all select * from keys union all select c.* from pg_catalog.pg_constraint c
      where c.conrelid in(select oid from rel) and c.conname in('access_checkout_idempotency_completed_at_chk','access_checkout_idempotency_expires_at_chk','access_checkout_idempotency_failed_at_chk','access_checkout_idempotency_key_length_chk','access_checkout_idempotency_key_trimmed_chk','access_checkout_idempotency_last_error_length_chk','access_checkout_idempotency_locked_until_chk','access_checkout_idempotency_order_attempt_pair_chk','access_checkout_idempotency_processing_lock_chk','access_checkout_idempotency_provider_length_chk','access_checkout_idempotency_provider_normalized_chk','access_checkout_idempotency_provider_operation_length_chk','access_checkout_idempotency_provider_operation_normalized_chk','access_checkout_idempotency_request_hash_chk','access_checkout_idempotency_status_chk','access_email_delivery_attempts_actor_chk','access_email_delivery_attempts_call_count_chk','access_email_delivery_attempts_entry_count_chk','access_email_delivery_attempts_generation_chk','access_email_delivery_attempts_key_non_empty_chk','access_email_delivery_attempts_provider_non_empty_chk','access_email_delivery_attempts_request_hash_chk','access_email_delivery_attempts_snapshot_hash_chk','access_email_delivery_attempts_state_chk','access_email_delivery_attempts_status_chk','access_email_delivery_attempts_template_version_chk','access_email_delivery_attempts_trigger_type_chk','access_email_delivery_attempts_window_chk','access_entries_email_sent_at_chk','access_entries_email_status_chk','access_entries_source_consistency_chk','access_entries_source_type_chk','access_entries_status_chk','access_entries_unit_index_positive_chk','access_order_fulfillments_attempt_clock_chk','access_order_fulfillments_counts_chk','access_order_fulfillments_email_error_pair_chk','access_order_fulfillments_email_preclaim_terminal_marker_chk','access_order_fulfillments_email_state_chk','access_order_fulfillments_email_status_chk','access_order_fulfillments_issuance_error_pair_chk','access_order_fulfillments_issuance_review_error_chk','access_order_fulfillments_issuance_review_relation_chk','access_order_fulfillments_issuance_review_status_chk','access_order_fulfillments_issuance_state_chk','access_order_fulfillments_issuance_status_chk','access_order_fulfillments_lease_epoch_chk','access_order_fulfillments_lease_pair_chk','access_order_fulfillments_provider_message_chk','access_order_fulfillments_timestamps_chk','access_order_items_commercial_batch_code_snapshot_chk','access_order_items_commercial_snapshot_scope_chk','access_order_items_currency_chk','access_order_items_entries_per_unit_positive_chk','access_order_items_event_product_code_snapshot_chk','access_order_items_name_snapshot_non_empty_chk','access_order_items_payment_kind_chk','access_order_items_payment_kind_price_chk','access_order_items_quantity_positive_chk','access_order_items_source_consistency_chk','access_order_items_source_type_chk','access_order_items_stock_units_positive_chk','access_order_items_stock_units_quantity_chk','access_order_items_subtotal_gs_chk','access_order_items_unit_price_gs_non_negative_chk','access_orders_amount_gs_non_negative_chk','access_orders_currency_chk','access_orders_payment_required_amount_chk','access_orders_source_consistency_chk','access_orders_source_type_chk','access_orders_status_chk','access_stock_limits_capacity_chk','access_stock_limits_source_consistency_chk','access_stock_limits_source_type_chk','access_stock_limits_stock_mode_chk','access_stock_reservations_quantity_positive_chk','access_stock_reservations_released_at_chk','access_stock_reservations_source_consistency_chk','access_stock_reservations_source_type_chk','access_stock_reservations_status_chk','access_ticket_types_commercial_batch_code_chk','access_ticket_types_currency_chk','access_ticket_types_display_name_non_empty_chk','access_ticket_types_entries_per_unit_positive_chk','access_ticket_types_event_commercial_fields_chk','access_ticket_types_event_product_code_chk','access_ticket_types_local_display_name_chk','access_ticket_types_name_non_empty_chk','access_ticket_types_payment_kind_chk','access_ticket_types_payment_kind_price_chk','access_ticket_types_price_gs_non_negative_chk','access_ticket_types_source_consistency_chk','access_ticket_types_source_type_chk','event_panel_users_role_chk','payment_attempts_amount_gs_positive_chk','payment_attempts_attempt_number_positive_chk','payment_attempts_currency_chk','payment_attempts_expires_at_chk','payment_attempts_provider_amount_text_non_empty_chk','payment_attempts_provider_attempt_ref_non_empty_chk','payment_attempts_provider_non_empty_chk','payment_attempts_provider_operation_non_empty_chk','payment_attempts_provider_response_code_non_empty_chk','payment_attempts_provider_status_non_empty_chk','payment_attempts_provider_transaction_id_non_empty_chk','payment_attempts_source_consistency_chk','payment_attempts_source_type_chk','payment_attempts_status_chk')),
    idx as(select i.* from pg_catalog.pg_index i join pg_catalog.pg_class c on c.oid=i.indexrelid where
      i.indexrelid in(select conindid from keys) or(i.indrelid in(select oid from rel) and c.relname in(
      'idx_payment_attempts_provider_attempt_ref_unique','idx_payment_attempts_provider_transaction_unique',
      'idx_payment_attempts_blocking_provider_operation_unique','idx_event_panel_users_event_auth_user_unique',
      'access_email_delivery_attempts_live_generation_uidx','access_email_delivery_attempts_idempotency_key_uidx',
      'access_email_delivery_attempts_provider_message_uidx'))),
    objects(kind,ident,val) as(
      select 'relation',r.relname::text,jsonb_build_array(r.relname,r.relkind,r.relispartition,r.relrowsecurity,r.relforcerowsecurity,pg_get_userbyid(r.relowner),
        (select jsonb_agg(jsonb_build_array(case a.grantee when 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,
          pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable) order by a.grantee,a.privilege_type)
          from aclexplode(coalesce(r.relacl,acldefault(case when r.relkind='S' then 'S'::"char" else 'r'::"char" end,r.relowner))) a),
        (select count(*) from pg_policy where polrelid=r.oid)) from rel r
      union all select 'column',r.relname||'.'||a.attname,jsonb_build_array(r.relname,a.attname,format_type(a.atttypid,a.atttypmod),a.atttypmod,
        a.attnotnull,a.attidentity,a.attgenerated,coalesce(pg_temp.ev_hosted_default(a.attrelid,a.attname,pg_get_expr(d.adbin,d.adrelid),'051'),''),coalesce(co.collname,''),a.attacl)
        from rel r join pg_attribute a on a.attrelid=r.oid left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
        left join pg_collation co on co.oid=a.attcollation where a.attnum>0 and not a.attisdropped
        and r.relname||'.'||a.attname in('access_checkout_idempotency_keys.id','access_checkout_idempotency_keys.provider','access_checkout_idempotency_keys.provider_operation','access_checkout_idempotency_keys.idempotency_key','access_checkout_idempotency_keys.request_hash','access_checkout_idempotency_keys.status','access_checkout_idempotency_keys.order_id','access_checkout_idempotency_keys.payment_attempt_id','access_checkout_idempotency_keys.response_payload','access_checkout_idempotency_keys.error_payload','access_checkout_idempotency_keys.last_error','access_checkout_idempotency_keys.locked_until','access_checkout_idempotency_keys.expires_at','access_checkout_idempotency_keys.completed_at','access_checkout_idempotency_keys.failed_at','access_checkout_idempotency_keys.created_at','access_checkout_idempotency_keys.updated_at','access_email_delivery_attempts.id','access_email_delivery_attempts.order_id','access_email_delivery_attempts.generation','access_email_delivery_attempts.trigger_type','access_email_delivery_attempts.status','access_email_delivery_attempts.idempotency_key','access_email_delivery_attempts.idempotency_expires_at','access_email_delivery_attempts.provider','access_email_delivery_attempts.entry_ids','access_email_delivery_attempts.entry_count','access_email_delivery_attempts.entry_snapshot_hash','access_email_delivery_attempts.request_payload_hash','access_email_delivery_attempts.template_version','access_email_delivery_attempts.provider_message_id','access_email_delivery_attempts.error_code','access_email_delivery_attempts.requested_by_auth_user_id','access_email_delivery_attempts.provider_call_count','access_email_delivery_attempts.last_provider_call_at','access_email_delivery_attempts.started_at','access_email_delivery_attempts.finished_at','access_email_delivery_attempts.created_at','access_entries.id','access_entries.order_id','access_entries.order_item_id','access_entries.access_ticket_type_id','access_entries.unit_index','access_entries.status','access_entries.access_date','access_entries.email_status','access_entries.email_sent_at','access_entries.source_type','access_entries.local_id','access_entries.event_id','access_order_fulfillments.order_id','access_order_fulfillments.approved_payment_attempt_id','access_order_fulfillments.expected_entries','access_order_fulfillments.issued_entries','access_order_fulfillments.issuance_status','access_order_fulfillments.issuance_attempt_count','access_order_fulfillments.issuance_last_attempt_at','access_order_fulfillments.issuance_next_attempt_at','access_order_fulfillments.issuance_last_error_code','access_order_fulfillments.issuance_last_error_at','access_order_fulfillments.issuance_review_status','access_order_fulfillments.issuance_review_error_code','access_order_fulfillments.issuance_review_error_at','access_order_fulfillments.email_status','access_order_fulfillments.email_generation','access_order_fulfillments.email_next_attempt_at','access_order_fulfillments.email_sent_at','access_order_fulfillments.email_last_error_code','access_order_fulfillments.email_last_error_at','access_order_fulfillments.email_provider_message_id','access_order_fulfillments.reconcile_lease_token','access_order_fulfillments.reconcile_lease_expires_at','access_order_fulfillments.reconcile_lease_epoch','access_order_fulfillments.created_at','access_order_fulfillments.updated_at','access_order_fulfillments.email_preclaim_terminal_request_hash','access_order_items.id','access_order_items.order_id','access_order_items.access_ticket_type_id','access_order_items.name_snapshot','access_order_items.payment_kind','access_order_items.unit_price_gs','access_order_items.currency','access_order_items.quantity','access_order_items.entries_per_unit','access_order_items.subtotal_gs','access_order_items.created_at','access_order_items.source_type','access_order_items.local_id','access_order_items.event_id','access_order_items.event_product_code_snapshot','access_order_items.commercial_batch_code_snapshot','access_order_items.stock_units','access_orders.id','access_orders.public_ref','access_orders.source_type','access_orders.local_id','access_orders.event_id','access_orders.access_date','access_orders.amount_gs','access_orders.currency','access_orders.payment_required','access_orders.status','access_orders.expires_at','access_orders.paid_at','access_orders.cancelled_at','access_orders.expired_at','access_orders.manual_review_reason','access_orders.created_at','access_orders.updated_at','access_stock_limits.access_ticket_type_id','access_stock_limits.source_type','access_stock_limits.local_id','access_stock_limits.event_id','access_stock_limits.access_date','access_stock_limits.stock_mode','access_stock_limits.capacity','access_stock_reservations.id','access_stock_reservations.order_id','access_stock_reservations.order_item_id','access_stock_reservations.access_ticket_type_id','access_stock_reservations.source_type','access_stock_reservations.local_id','access_stock_reservations.event_id','access_stock_reservations.access_date','access_stock_reservations.quantity','access_stock_reservations.status','access_stock_reservations.expires_at','access_stock_reservations.released_at','access_ticket_types.id','access_ticket_types.source_type','access_ticket_types.local_id','access_ticket_types.event_id','access_ticket_types.name','access_ticket_types.price_gs','access_ticket_types.currency','access_ticket_types.payment_kind','access_ticket_types.entries_per_unit','access_ticket_types.active','access_ticket_types.event_product_code','access_ticket_types.commercial_batch_code','access_ticket_types.display_name','event_panel_users.event_id','event_panel_users.auth_user_id','event_panel_users.role','events.id','locals.id','payment_attempts.id','payment_attempts.order_id','payment_attempts.source_type','payment_attempts.local_id','payment_attempts.event_id','payment_attempts.access_date','payment_attempts.attempt_number','payment_attempts.provider','payment_attempts.provider_operation','payment_attempts.provider_attempt_ref','payment_attempts.provider_transaction_id','payment_attempts.provider_status','payment_attempts.provider_response_code','payment_attempts.amount_gs','payment_attempts.currency','payment_attempts.provider_amount_text','payment_attempts.status','payment_attempts.request_payload','payment_attempts.response_payload','payment_attempts.callback_payload','payment_attempts.last_error','payment_attempts.manual_review_reason','payment_attempts.initiated_at','payment_attempts.provider_ready_at','payment_attempts.confirmed_at','payment_attempts.rejected_at','payment_attempts.cancelled_at','payment_attempts.expired_at','payment_attempts.expires_at','payment_attempts.created_at','payment_attempts.updated_at')
      union all select 'constraint',c.conrelid::regclass::text||'.'||c.conname,jsonb_build_array(c.conrelid::regclass::text,c.conname,c.contype,
        c.convalidated,c.condeferrable,c.condeferred,c.connoinherit,c.conislocal,c.coninhcount,pg_get_constraintdef(c.oid,true)) from constraints c
      union all select 'index',c.relname,jsonb_build_array(c.relname,i.indrelid::regclass::text,i.indisunique,i.indisprimary,i.indisvalid,
        i.indisready,i.indislive,i.indimmediate,pg_get_indexdef(i.indexrelid)) from idx i join pg_class c on c.oid=i.indexrelid
      union all select 'trigger',t.tgrelid::regclass::text||'.'||t.tgname,jsonb_build_array(t.tgrelid::regclass::text,t.tgname,t.tgfoid::regprocedure::text,
        t.tgtype,t.tgenabled,t.tgisinternal,t.tgdeferrable,t.tginitdeferred,encode(t.tgargs,'hex'),pg_get_triggerdef(t.oid,true))
        from pg_trigger t where t.tgrelid in(select oid from rel) and not t.tgisinternal and t.tgname in(
          'access_order_items_freeze_after_approval','access_order_items_derive_scope_snapshots',
          'access_entries_freeze_after_fulfillment','access_entries_derive_scope','access_ticket_types_event_contract_guard',
          'access_email_delivery_attempts_append_only')
      union all select 'ri',c.conrelid::regclass::text||'.'||c.conname||'.'||t.tgrelid::regclass::text||'.'||p.proname,
        jsonb_build_array(c.conrelid::regclass::text,c.conname,t.tgrelid::regclass::text,n.nspname,p.proname,t.tgtype,t.tgenabled,
          t.tgisinternal,t.tgdeferrable,t.tginitdeferred,t.tgconstrrelid::regclass::text)
        from fk c join pg_trigger t on t.tgconstraint=c.oid join pg_proc p on p.oid=t.tgfoid join pg_namespace n on n.oid=p.pronamespace
      union all select 'function',p.oid::regprocedure::text,jsonb_build_array(p.oid::regprocedure::text,pg_get_userbyid(p.proowner),p.prosecdef,
        p.provolatile,p.proconfig,p.prorettype::regtype::text,p.proretset,pg_get_function_arguments(p.oid),p.prosrc,
        (select jsonb_agg(jsonb_build_array(case a.grantee when 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,
          pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable) order by a.grantee,a.privilege_type)
          from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a))
        from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in('guard_access_order_items_frozen','reconcile_access_order_fulfillment','claim_access_fulfillment_batch','derive_access_order_item_scope_snapshots','derive_access_entry_scope','guard_access_entries_fulfilled','confirm_bancard_access_payment','create_access_paid_checkout','guard_access_ticket_types_event_contract','issue_access_entries_for_paid_order','claim_access_email_delivery','record_access_email_preclaim_terminal_failure','record_access_email_delivery_outcome','release_access_fulfillment_lease','access_core_entry_snapshot','guard_access_email_delivery_attempts','next_bancard_shop_process_id')
      union all select 'sequence',r.relname::text,jsonb_build_array(r.relname,s.seqtypid::regtype::text,
        s.seqstart,s.seqincrement,s.seqmax,s.seqmin,s.seqcache,s.seqcycle)
        from rel r join pg_sequence s on s.seqrelid=r.oid where r.relname='bancard_shop_process_id_seq'
    ), grouped as(
 select kind,count(*) as count,case when count(*)=count(distinct ident) then pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.jsonb_agg(val order by ident collate "C")::text,'UTF8')),'hex') else null end as hash
 from objects group by kind)
select pg_catalog.jsonb_object_agg(kind,pg_catalog.jsonb_build_array(count,hash)) from grouped$catalogue$;
begin
 if session_user<>'postgres' or current_user<>'postgres' or not pg_catalog.has_function_privilege(current_user,'pg_catalog.pg_advisory_xact_lock(integer,integer)','EXECUTE') then
  raise exception using errcode='42501',message='Migration 051 requires a qualified postgres executor';
 end if;
 if pg_catalog.current_setting('server_encoding')<>'UTF8' then raise exception using errcode='55000',message='Migration 051 requires UTF8 encoding';end if;
 if pg_catalog.current_setting('server_version_num')<>'170011' then
  raise exception using errcode='55000',message='Migration 051 requires qualified PostgreSQL 17.11';
 end if;
 if pg_catalog.to_regprocedure('pg_catalog.gen_random_uuid()') is null or not exists(
  select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace join pg_catalog.pg_language l on l.oid=p.prolang
  where n.nspname='pg_catalog' and p.proname='gen_random_uuid' and p.pronargs=0 and p.prorettype='uuid'::regtype
  and p.proowner='supabase_admin'::regrole and l.lanname='internal'
  and not exists(select 1 from pg_catalog.pg_depend d where d.classid='pg_catalog.pg_proc'::regclass and d.objid=p.oid and d.deptype='e')
 ) then raise exception using errcode='55000',message='Migration 051 built-in UUID dependency is unavailable';end if;
 v_count:=0;
 -- Resolve the seventeen complete signatures from the unchanged frozen map.
 for v_proc in
  select p.oid
  from pg_catalog.jsonb_each_text(v_definition_hashes) s
  join pg_catalog.pg_proc p on p.oid=pg_catalog.to_regprocedure(s.key)
  where p.pronamespace='public'::regnamespace and p.prokind='f'
  order by p.oid
 loop
  if v_proc.oid=any(v_resolved_function_oids) then
   raise exception using errcode='55000',message='Migration 051 predecessor signature OID duplicated';
  end if;
  v_resolved_function_oids:=pg_catalog.array_append(v_resolved_function_oids,v_proc.oid);
  v_count:=v_count+1;
 end loop;
 if v_count<>17 or (select count(*) from pg_catalog.jsonb_object_keys(v_definition_hashes))<>17
  or (select count(*) from pg_catalog.pg_proc p where p.pronamespace='public'::regnamespace
      and p.proname in(select q.proname from pg_catalog.pg_proc q where q.oid=any(v_resolved_function_oids)))<>17
 then raise exception using errcode='55000',message='Migration 051 predecessor function set drifted';end if;
 foreach v_rel in array array['access_checkout_idempotency_keys','access_email_delivery_attempts','access_entries','access_order_fulfillments','access_order_items','access_orders','access_stock_limits','access_stock_reservations','access_ticket_types','event_panel_users','events','locals','payment_attempts']::text[] loop
  execute pg_catalog.format('lock table public.%I in access exclusive mode',v_rel);
 end loop;
 -- Re-resolve the same OIDs after table waits; fingerprints and catalog checks follow.
 if v_resolved_function_oids is distinct from (
  select pg_catalog.array_agg(p.oid order by p.oid)
  from pg_catalog.jsonb_each_text(v_definition_hashes) s
  join pg_catalog.pg_proc p on p.oid=pg_catalog.to_regprocedure(s.key)
  where p.pronamespace='public'::regnamespace and p.prokind='f')
  or (select count(*) from pg_catalog.pg_proc p where p.pronamespace='public'::regnamespace
      and p.proname in(select q.proname from pg_catalog.pg_proc q where q.oid=any(v_resolved_function_oids)))<>17
 then raise exception using errcode='55000',message='Migration 051 predecessor identities changed after application-lock wait';end if;
 execute v_catalog_query into v_catalog;
 if v_catalog is distinct from v_expected then raise exception using errcode='55000',message='Migration 051 material predecessor fingerprint mismatch';end if;

 -- Two independent exact 001-050 PG17.11 builds contain no rewrite rules on
 -- these thirteen ordinary material tables. Establish that accepted absence
 -- before capturing preservation evidence or issuing the first migration DDL.
 -- The relation locks above remain held through the final rule recheck. Neither
 -- rule names (including _RETURN), event kinds nor enable modes are exceptions.
 if exists(select 1 from pg_catalog.pg_rewrite r join pg_catalog.pg_class c on c.oid=r.ev_class
  where c.relnamespace='public'::regnamespace and c.relname=any(array[
   'access_checkout_idempotency_keys','access_email_delivery_attempts','access_entries',
   'access_order_fulfillments','access_order_items','access_orders','access_stock_limits',
   'access_stock_reservations','access_ticket_types','event_panel_users','events','locals','payment_attempts']::text[]))
 then raise exception using errcode='55000',message='Migration 051 material predecessor rule baseline mismatch';end if;

 for v_proc in select key,value from pg_catalog.jsonb_each_text(v_definition_hashes) loop
  if pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.pg_get_functiondef(pg_catalog.to_regprocedure(v_proc.key)),'UTF8')),'hex') is distinct from v_proc.value then
   raise exception using errcode='55000',message='Migration 051 predecessor definition mismatch';
  end if;
 end loop;
 if exists(select 1 from pg_catalog.pg_trigger t join pg_catalog.pg_constraint c on c.oid=t.tgconstraint
  where c.contype='f' and(c.conrelid in(select c2.oid from pg_catalog.pg_class c2 join pg_catalog.pg_namespace n2 on n2.oid=c2.relnamespace where n2.nspname='public' and c2.relname=any(array['access_checkout_idempotency_keys','access_email_delivery_attempts','access_entries','access_order_fulfillments','access_order_items','access_orders','access_stock_limits','access_stock_reservations','access_ticket_types','event_panel_users','events','locals','payment_attempts']::text[]))
   or c.confrelid in('public.access_orders'::regclass,'public.access_order_items'::regclass,'public.payment_attempts'::regclass,'public.access_order_fulfillments'::regclass))
  and not(c.conrelid='public.events'::regclass and c.conname='events_local_id_fkey')
  and(t.tgnargs<>0 or pg_catalog.octet_length(t.tgargs)<>0 or t.tgqual is not null or t.tgattr::text<>'' or t.tgparentid<>0
   or t.tgoldtable is not null or t.tgnewtable is not null or t.tgconstrindid<>c.conindid))
 then raise exception using errcode='55000',message='Migration 051 RI trigger enforcement attributes drifted';end if;
 if exists(select 1 from pg_catalog.pg_trigger t join pg_catalog.pg_class c on c.oid=t.tgrelid join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  where not t.tgisinternal and n.nspname='public' and c.relname=any(array['access_checkout_idempotency_keys','access_email_delivery_attempts','access_entries','access_order_fulfillments','access_order_items','access_orders','access_stock_limits','access_stock_reservations','access_ticket_types','event_panel_users','events','locals','payment_attempts']::text[])
  and t.tgname not in('access_order_items_freeze_after_approval','access_order_items_derive_scope_snapshots','access_entries_freeze_after_fulfillment','access_entries_derive_scope','access_ticket_types_event_contract_guard','access_ticket_types_00_explicit_display_assignment_guard','access_email_delivery_attempts_append_only'))
 then raise exception using errcode='55000',message='Migration 051 unexpected predecessor trigger';end if;
 if exists(select 1 from pg_catalog.pg_constraint where connamespace='public'::regnamespace and conname=any(array['access_auth_pkey','access_auth_order_unique','access_auth_id_order_revision_unique','access_auth_id_order_entries_unique','access_auth_scope_chk','access_auth_kind_chk','access_auth_revision_chk','access_auth_serialization_chk','access_auth_summary_chk','access_auth_actor_chk','access_auth_reference_chk','access_auth_authorized_at_chk','access_auth_kind_fields_chk','access_auth_parent_pins_fk','access_auth_order_local_fk','access_auth_order_event_fk','access_auth_order_money_fk','access_auth_payment_local_fk','access_auth_payment_event_fk','access_orders_auth_pointer_unique','access_orders_revision_nonnegative_chk','access_orders_authorization_pins_chk','access_orders_order_source_chk','access_orders_origin_provenance_chk','access_orders_origin_key_chk','access_orders_auth_revision_fk','payment_attempts_id_order_local_unique','payment_attempts_id_order_event_unique','access_fulfillments_authorized_entries_fk','access_fulfillments_unbound_shape_chk','access_orders_courtesy_authorization_required','access_auth_approved_payment_evidence_chk','access_orders_payment_evidence_revision_nonnegative_chk','access_email_delivery_attempts_pre051_call_count_chk','access_email_delivery_attempts_id_order_unique','access_email_delivery_admissions_pkey','access_email_delivery_admissions_attempt_ordinal_unique','access_email_delivery_admissions_attempt_order_fk','access_email_delivery_admissions_authorization_revision_fk','access_email_delivery_admissions_values_chk','access_email_delivery_admissions_decision_chk','access_email_delivery_admissions_outcome_chk']::text[]))
  or exists(select 1 from pg_catalog.pg_class where relnamespace='public'::regnamespace and relname=any(array['access_auth_pkey','access_auth_order_unique','access_auth_id_order_revision_unique','access_auth_id_order_entries_unique','access_orders_auth_pointer_unique','payment_attempts_id_order_local_unique','payment_attempts_id_order_event_unique','idx_access_auth_event_kind_authorized_at','idx_access_auth_payment_order','idx_access_orders_authorization_pointer','idx_access_fulfillments_authorization','idx_access_orders_origin_idempotency_unique','access_email_delivery_attempts_id_order_unique','access_email_delivery_admissions_pkey','access_email_delivery_admissions_attempt_ordinal_unique']::text[]))
  or exists(select 1 from pg_catalog.pg_trigger t join pg_catalog.pg_class c on c.oid=t.tgrelid where c.relnamespace='public'::regnamespace and t.tgname=any(array['access_orders_authorization_state_guard','access_authorizations_immutable','access_order_fulfillments_authorization_guard','access_orders_courtesy_authorization_required','payment_attempts_evidence_serialization','access_email_delivery_admissions_immutable']::text[]))
 then raise exception using errcode='55000',message='Migration 051 partial constraint, index, or trigger identity';end if;

 -- R1C2 checks all payment columns, including regression-only payload columns.
 if exists(select 1 from pg_catalog.pg_attribute where attrelid='public.payment_attempts'::regclass and attnum>0 and not attisdropped and attacl is not null)
  or exists(select 1 from (values('SELECT'),('INSERT'),('UPDATE'),('DELETE'))x(privilege)
   where not pg_catalog.has_table_privilege('service_role','public.payment_attempts',x.privilege))
  or exists(select 1 from (values('TRUNCATE'),('REFERENCES'),('TRIGGER'),('MAINTAIN'))x(privilege)
   where pg_catalog.has_table_privilege('service_role','public.payment_attempts',x.privilege))
  or exists(select 1 from (values('anon'),('authenticated'))r(role_name)
   cross join(values('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER'),('MAINTAIN'))x(privilege)
   where pg_catalog.has_table_privilege(r.role_name,'public.payment_attempts',x.privilege))
 then raise exception using errcode='55000',message='Migration 051 payment-attempt ACL drift';end if;
 if pg_catalog.to_regclass('public.access_order_fulfillment_authorizations') is not null
  or pg_catalog.to_regclass('public.access_email_delivery_admissions') is not null
  or exists(select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['insert_access_order_item','update_access_order_item_quantity','delete_access_order_item','authorize_access_order_approved_payment','authorize_access_order_manual_transfer','authorize_access_order_courtesy','access_order_authorization_snapshot','guard_access_order_authorization_state','guard_access_fulfillment_authorization_immutable','guard_access_order_fulfillment_authorization','assert_access_order_courtesy_authorization']::text[]))
  or exists(select 1 from pg_catalog.pg_attribute where attrelid='public.access_orders'::regclass and not attisdropped and attname in('item_set_revision','authorized_item_set_revision','fulfillment_authorization_id','order_source','origin_idempotency_key','created_by_auth_user_id','payment_evidence_revision'))
  or exists(select 1 from pg_catalog.pg_attribute where attrelid='public.access_order_fulfillments'::regclass and not attisdropped and attname='authorization_id')
  or exists(select 1 from pg_catalog.pg_constraint where connamespace='public'::regnamespace and(conname like 'access_auth_%' or conname in('payment_attempts_id_order_local_unique','payment_attempts_id_order_event_unique','access_orders_auth_pointer_unique','access_orders_auth_revision_fk','access_fulfillments_authorized_entries_fk','access_orders_courtesy_authorization_required')))
 then raise exception using errcode='55000',message='Migration 051 partial objects or reapply are forbidden';end if;
 if exists(select 1 from public.access_orders where source_type='event')
  or exists(select 1 from public.access_order_items where source_type='event')
  or exists(select 1 from public.access_entries where source_type='event')
  or exists(select 1 from public.payment_attempts where source_type='event')
  or exists(select 1 from public.access_stock_reservations where source_type='event')
 then raise exception using errcode='55000',message='Migration 051 does not adopt Event transactions';end if;
 -- F02: record verified predecessor preservation before the first candidate DDL.
 -- The existing 562-object preflight remains the only static predecessor gate.
 -- Reuse its typed projection, excluding only the three replaced functions and
 -- the exact ACL/nullability properties explicitly owned by this migration.
 v_preservation_query:=pg_catalog.split_part(v_catalog_query,'), grouped as(',1)||$m051_preserve$
)
select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(kind,ident,
 case
  when kind='relation' and ident in('access_orders','access_order_items','access_entries')
   then pg_catalog.jsonb_set(val,'{6}','null'::jsonb)
  when kind='column' and ident='access_order_fulfillments.approved_payment_attempt_id'
   then pg_catalog.jsonb_set(val,'{4}','null'::jsonb)
  when kind='column' and val->>0 in('access_orders','access_order_items','access_entries')
   then pg_catalog.jsonb_set(val,'{9}','null'::jsonb)
  when kind='ri' then val||pg_catalog.jsonb_build_array((
   select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(t.tgnargs,pg_catalog.encode(t.tgargs,'hex'),t.tgattr::text,
    t.tgqual::text,t.tgparentid,t.tgoldtable,t.tgnewtable,t.tgconstrindid=c.conindid))
   from pg_catalog.pg_constraint c join pg_catalog.pg_trigger t on t.tgconstraint=c.oid
   join pg_catalog.pg_proc p on p.oid=t.tgfoid
   where c.conrelid=pg_catalog.to_regclass(val->>0) and c.conname=val->>1
    and t.tgrelid=pg_catalog.to_regclass(val->>2) and p.proname=val->>4))
  else val end) order by kind collate "C",ident collate "C"),'[]'::jsonb)
from objects
where kind<>'function' or ident not in('public.guard_access_order_items_frozen()','public.reconcile_access_order_fulfillment(uuid,uuid,uuid,bigint)','public.claim_access_fulfillment_batch(uuid,integer,integer)','public.create_access_paid_checkout(text,uuid,uuid,date,jsonb,jsonb,text,text,integer)','public.claim_access_email_delivery(uuid,uuid,bigint,uuid[],text,text,text)','public.guard_access_email_delivery_attempts()','public.record_access_email_delivery_outcome(uuid,uuid,uuid,bigint,text,text,text,integer)','public.release_access_fulfillment_lease(uuid,uuid,bigint,integer,text)','public.record_access_email_preclaim_terminal_failure(uuid,uuid,bigint,integer,text)')$m051_preserve$;
 execute v_preservation_query into v_before_material;
 execute v_inventory_query into v_before_inventory;
 execute v_rules_query into v_before_rules;
 execute v_privileges_query into v_before_privileges;
 -- All material preflight and executor checks above precede the first 051 DDL.
 execute $schema$
alter table public.access_orders
 add column item_set_revision bigint not null default 0,
 add column payment_evidence_revision bigint not null default 0,
 add constraint access_orders_payment_evidence_revision_nonnegative_chk check(payment_evidence_revision>=0),
 add column authorized_item_set_revision bigint,
 add column fulfillment_authorization_id uuid,
 add column order_source text collate "C",
 add column origin_idempotency_key text collate "C",
 add column created_by_auth_user_id uuid,
 add constraint access_orders_auth_pointer_unique unique(id,fulfillment_authorization_id,authorized_item_set_revision),
 add constraint access_orders_revision_nonnegative_chk check(item_set_revision>=0),
 add constraint access_orders_authorization_pins_chk check(
 (authorized_item_set_revision is null and fulfillment_authorization_id is null)
 or(authorized_item_set_revision is not null and fulfillment_authorization_id is not null and authorized_item_set_revision=item_set_revision)),
 add constraint access_orders_order_source_chk check(order_source is null or order_source in('electronic_checkout','manual_transfer','courtesy','organizer_allocation','support_replacement')),
 add constraint access_orders_origin_provenance_chk check(coalesce(
 (order_source is null and source_type='local' and fulfillment_authorization_id is null and authorized_item_set_revision is null and origin_idempotency_key is null and created_by_auth_user_id is null)
 or(order_source='electronic_checkout' and origin_idempotency_key is null and created_by_auth_user_id is null)
 or(order_source in('manual_transfer','courtesy','organizer_allocation','support_replacement') and source_type='event' and origin_idempotency_key is not null and created_by_auth_user_id is not null),false)),
 add constraint access_orders_origin_key_chk check(origin_idempotency_key is null or(
 pg_catalog.octet_length(origin_idempotency_key) between 8 and 128
 and origin_idempotency_key=pg_catalog.btrim(origin_idempotency_key)
 and origin_idempotency_key !~ '[[:cntrl:]]'));
alter table public.payment_attempts
 add constraint payment_attempts_id_order_local_unique unique(id,order_id,local_id),
 add constraint payment_attempts_id_order_event_unique unique(id,order_id,event_id);
create table public.access_order_fulfillment_authorizations(
 authorization_id uuid not null default pg_catalog.gen_random_uuid(),
 order_id uuid not null,
 source_type text collate "C" not null,
 local_id uuid,
 event_id uuid,
 fulfillment_authorization_kind text collate "C" not null,
 fulfillment_authorized_at timestamptz not null,
 actor_kind text collate "C" not null,
 fulfillment_authorized_by uuid,
 fulfillment_authorization_reference text collate "C" not null,
 payment_attempt_id uuid,
 manual_confirmed_amount_minor bigint,
 manual_currency text collate "C",
 manual_confirmed_at timestamptz,
 manual_reconciliation_evidence_reference text collate "C",
 courtesy_reason_code text collate "C",
 courtesy_reason_text text collate "C",
 authorized_item_set_revision bigint not null,
 item_set_serialization_version smallint not null default 1,
 authorized_item_count integer not null,
 authorized_commercial_unit_count bigint not null,
 authorized_stock_unit_count bigint not null,
 authorized_expected_entry_count integer not null,
 authorized_total_amount_minor bigint not null,
 authorized_currency text collate "C" not null,
 authorized_item_set_hash bytea not null,
 approved_payment_provider text collate "C",
 approved_payment_provider_operation text collate "C",
 approved_payment_response_code text collate "C",
 approved_payment_confirmed_at timestamptz,
 approved_payment_provider_attempt_ref text collate "C",
 approved_payment_provider_transaction_id text collate "C",
 approved_payment_provider_amount_text text collate "C",
 constraint access_auth_approved_payment_evidence_chk check(coalesce(case
  when fulfillment_authorization_kind='APPROVED_PAYMENT' then
   approved_payment_provider='bancard'
   and approved_payment_provider_operation='single_buy'
   and approved_payment_response_code='00'
   and approved_payment_confirmed_at is not null and pg_catalog.isfinite(approved_payment_confirmed_at)
   and approved_payment_provider_attempt_ref is not null
   and pg_catalog.char_length(pg_catalog.btrim(approved_payment_provider_attempt_ref))>0
   and (approved_payment_provider_transaction_id is null
    or pg_catalog.char_length(pg_catalog.btrim(approved_payment_provider_transaction_id))>0)
   and approved_payment_provider_amount_text=authorized_total_amount_minor::text||'.00'
  when fulfillment_authorization_kind in('MANUAL_TRANSFER_CONFIRMED','COURTESY_AUTHORIZED') then
   pg_catalog.num_nonnulls(approved_payment_provider,approved_payment_provider_operation,
    approved_payment_response_code,approved_payment_confirmed_at,approved_payment_provider_attempt_ref,
    approved_payment_provider_transaction_id,approved_payment_provider_amount_text)=0
  else false end,false)),
 constraint access_auth_pkey primary key(authorization_id),
 constraint access_auth_order_unique unique(order_id),
 constraint access_auth_id_order_revision_unique unique(authorization_id,order_id,authorized_item_set_revision),
 constraint access_auth_id_order_entries_unique unique(authorization_id,order_id,authorized_expected_entry_count),
 constraint access_auth_scope_chk check((source_type='local' and local_id is not null and event_id is null)or(source_type='event' and event_id is not null and local_id is null)),
 constraint access_auth_kind_chk check(fulfillment_authorization_kind in('APPROVED_PAYMENT','MANUAL_TRANSFER_CONFIRMED','COURTESY_AUTHORIZED')),
 constraint access_auth_revision_chk check(authorized_item_set_revision>=0),
 constraint access_auth_serialization_chk check(item_set_serialization_version=1 and pg_catalog.octet_length(authorized_item_set_hash)=32),
 constraint access_auth_summary_chk check(authorized_item_count>0 and authorized_commercial_unit_count>=authorized_item_count and authorized_stock_unit_count=authorized_commercial_unit_count and authorized_expected_entry_count>=authorized_commercial_unit_count and authorized_total_amount_minor>=0 and authorized_currency='PYG'),
 constraint access_auth_actor_chk check(
 (fulfillment_authorization_kind='APPROVED_PAYMENT' and actor_kind='SYSTEM_PAYMENT' and fulfillment_authorized_by is null)
 or(fulfillment_authorization_kind in('MANUAL_TRANSFER_CONFIRMED','COURTESY_AUTHORIZED') and actor_kind='EVENT_OWNER' and fulfillment_authorized_by is not null and source_type='event')),
 constraint access_auth_reference_chk check(pg_catalog.octet_length(fulfillment_authorization_reference) between 1 and 256 and fulfillment_authorization_reference=pg_catalog.btrim(fulfillment_authorization_reference) and fulfillment_authorization_reference !~ '[[:cntrl:]]'),
 constraint access_auth_authorized_at_chk check(pg_catalog.isfinite(fulfillment_authorized_at)),
 constraint access_auth_kind_fields_chk check(coalesce(
 (fulfillment_authorization_kind='APPROVED_PAYMENT' and payment_attempt_id is not null and authorized_total_amount_minor>0
 and fulfillment_authorization_reference='payment_attempt:'||payment_attempt_id::text
 and manual_confirmed_amount_minor is null and manual_currency is null and manual_confirmed_at is null and manual_reconciliation_evidence_reference is null and courtesy_reason_code is null and courtesy_reason_text is null)
 or(fulfillment_authorization_kind='MANUAL_TRANSFER_CONFIRMED' and payment_attempt_id is null
 and manual_confirmed_amount_minor is not null and manual_confirmed_amount_minor>0 and manual_confirmed_amount_minor=authorized_total_amount_minor
 and manual_currency is not null and manual_currency=authorized_currency
 and manual_confirmed_at is not null and pg_catalog.isfinite(manual_confirmed_at) and manual_confirmed_at<=fulfillment_authorized_at
 and manual_reconciliation_evidence_reference is not null and pg_catalog.octet_length(manual_reconciliation_evidence_reference) between 1 and 256
 and manual_reconciliation_evidence_reference=pg_catalog.btrim(manual_reconciliation_evidence_reference) and manual_reconciliation_evidence_reference !~ '[[:cntrl:]]'
 and courtesy_reason_code is null and courtesy_reason_text is null)
 or(fulfillment_authorization_kind='COURTESY_AUTHORIZED' and payment_attempt_id is null
 and manual_confirmed_amount_minor is null and manual_currency is null and manual_confirmed_at is null and manual_reconciliation_evidence_reference is null
 and courtesy_reason_code is not null and courtesy_reason_code in('ORGANIZER_ALLOCATION','SPONSOR_ALLOCATION','STAFF_GUEST','CUSTOMER_SUPPORT_REPLACEMENT','PROMOTIONAL_COMP','OTHER')
 and courtesy_reason_text is not null and pg_catalog.octet_length(courtesy_reason_text) between 1 and 1024
 and pg_catalog.btrim(courtesy_reason_text)<>'' and courtesy_reason_text !~ '[[:cntrl:]]'),false)),
 constraint access_auth_parent_pins_fk foreign key(order_id,authorization_id,authorized_item_set_revision)
 references public.access_orders(id,fulfillment_authorization_id,authorized_item_set_revision) match simple on update no action on delete restrict deferrable initially deferred,
 constraint access_auth_order_local_fk foreign key(order_id,local_id) references public.access_orders(id,local_id) match simple on update no action on delete restrict,
 constraint access_auth_order_event_fk foreign key(order_id,event_id) references public.access_orders(id,event_id) match simple on update no action on delete restrict,
 constraint access_auth_order_money_fk foreign key(order_id,authorized_total_amount_minor,authorized_currency) references public.access_orders(id,amount_gs,currency) match simple on update no action on delete restrict,
 constraint access_auth_payment_local_fk foreign key(payment_attempt_id,order_id,local_id) references public.payment_attempts(id,order_id,local_id) match simple on update no action on delete restrict,
 constraint access_auth_payment_event_fk foreign key(payment_attempt_id,order_id,event_id) references public.payment_attempts(id,order_id,event_id) match simple on update no action on delete restrict
);
alter table public.access_order_fulfillment_authorizations owner to postgres;
alter table public.access_orders add constraint access_orders_auth_revision_fk
 foreign key(fulfillment_authorization_id,id,authorized_item_set_revision)
 references public.access_order_fulfillment_authorizations(authorization_id,order_id,authorized_item_set_revision)
 match simple on update no action on delete restrict;
alter table public.access_order_fulfillments
 add column authorization_id uuid,
 alter column approved_payment_attempt_id drop not null,
 add constraint access_fulfillments_authorized_entries_fk foreign key(authorization_id,order_id,expected_entries)
 references public.access_order_fulfillment_authorizations(authorization_id,order_id,authorized_expected_entry_count)
 match simple on update no action on delete restrict;
create index idx_access_auth_event_kind_authorized_at on public.access_order_fulfillment_authorizations(event_id,fulfillment_authorization_kind,fulfillment_authorized_at desc) where event_id is not null;
create index idx_access_auth_payment_order on public.access_order_fulfillment_authorizations(payment_attempt_id,order_id) where payment_attempt_id is not null;
create index idx_access_orders_authorization_pointer on public.access_orders(fulfillment_authorization_id,id,authorized_item_set_revision) where fulfillment_authorization_id is not null;
create index idx_access_fulfillments_authorization on public.access_order_fulfillments(authorization_id,order_id) where authorization_id is not null;
create unique index idx_access_orders_origin_idempotency_unique on public.access_orders(event_id,order_source,origin_idempotency_key) where origin_idempotency_key is not null;
-- Historical rows deliberately keep NULL. A future claim starts with baseline 0.
alter table public.access_email_delivery_attempts
 add column pre051_provider_call_count integer,
 add constraint access_email_delivery_attempts_pre051_call_count_chk check(
  pre051_provider_call_count is null or(pre051_provider_call_count>=0 and pre051_provider_call_count<=provider_call_count)),
 add constraint access_email_delivery_attempts_id_order_unique unique(id,order_id);
alter table public.access_email_delivery_attempts alter column pre051_provider_call_count set default 0;
create table public.access_email_delivery_admissions(
 admission_id uuid not null,
 delivery_attempt_id uuid not null,
 provider_call_ordinal integer not null,
 order_id uuid not null,
 authorization_id uuid not null,
 authorized_item_set_revision bigint not null,
 payment_evidence_revision bigint not null,
 generation integer not null,
 reconcile_lease_token uuid not null,
 reconcile_lease_epoch bigint not null,
 request_payload_hash text collate "C" not null,
 idempotency_key text collate "C" not null,
 decision text collate "C" not null,
 decision_code text collate "C",
 decided_at timestamptz not null,
 observed_outcome text collate "C",
 observed_provider_message_id text collate "C",
 observed_error_code text collate "C",
 observed_retry_after_seconds integer,
 outcome_observed_at timestamptz,
 constraint access_email_delivery_admissions_pkey primary key(admission_id),
 constraint access_email_delivery_admissions_attempt_ordinal_unique unique(delivery_attempt_id,provider_call_ordinal),
 constraint access_email_delivery_admissions_attempt_order_fk foreign key(delivery_attempt_id,order_id)
  references public.access_email_delivery_attempts(id,order_id) on update no action on delete restrict not deferrable,
 constraint access_email_delivery_admissions_authorization_revision_fk foreign key(authorization_id,order_id,authorized_item_set_revision)
  references public.access_order_fulfillment_authorizations(authorization_id,order_id,authorized_item_set_revision)
  on update no action on delete restrict not deferrable,
 constraint access_email_delivery_admissions_values_chk check(
  provider_call_ordinal>0 and generation>0 and reconcile_lease_epoch>0
  and authorized_item_set_revision>=0 and payment_evidence_revision>=0 and pg_catalog.isfinite(decided_at)
  and request_payload_hash~'^[0-9a-f]{64}$'
  and idempotency_key='access-email-delivery/'||delivery_attempt_id::text),
 constraint access_email_delivery_admissions_decision_chk check(coalesce(
  (decision='ADMITTED' and decision_code is null)
  or(decision='DENIED_NO_SEND' and decision_code in('payment_ineligible','issuance_ineligible','payload_drift','idempotency_window_expired','lease_expired')),false)),
 constraint access_email_delivery_admissions_outcome_chk check(coalesce(
  pg_catalog.num_nonnulls(observed_outcome,observed_provider_message_id,observed_error_code,observed_retry_after_seconds,outcome_observed_at)=0
  or(decision='ADMITTED' and outcome_observed_at is not null and pg_catalog.isfinite(outcome_observed_at)
   and((observed_outcome='accepted' and observed_provider_message_id is not null
     and pg_catalog.char_length(pg_catalog.btrim(observed_provider_message_id))>0
     and observed_error_code is null and observed_retry_after_seconds is null)
    or(observed_outcome in('failed','ambiguous') and observed_provider_message_id is null
     and observed_error_code is not null and observed_error_code~'^[a-z][a-z0-9_]{0,63}$'
     and(observed_retry_after_seconds is null or observed_retry_after_seconds between 0 and 604800)))),false))
);
alter table public.access_email_delivery_admissions owner to postgres;
alter table public.access_email_delivery_admissions enable row level security;
revoke all privileges on table public.access_email_delivery_admissions from public,anon,authenticated,service_role;
grant select on table public.access_email_delivery_admissions to service_role;
$schema$;
 execute $f01_guards$
create function public.serialize_access_payment_evidence() returns trigger
language plpgsql volatile security definer set search_path='' as $body$
declare v_order_id uuid;
begin
 if tg_op='UPDATE' and old.order_id is distinct from new.order_id then
  raise exception using errcode='55000',message='Payment attempt reparenting is forbidden';
 end if;
 v_order_id:=case when tg_op='DELETE' then old.order_id else new.order_id end;
 -- Trusted writers already hold O. Direct P CRUD must never wait P -> O.
 perform 1 from public.access_orders where id=v_order_id for update nowait;
 if not found then raise exception using errcode='23503',message='Payment parent is unavailable';end if;
 update public.access_orders set payment_evidence_revision=payment_evidence_revision+1 where id=v_order_id;
 if tg_op='DELETE' then return old;end if;
 return new;
end;$body$;
create function public.guard_access_email_delivery_admissions() returns trigger
language plpgsql volatile security definer set search_path='' as $body$
begin
 if tg_op='DELETE' then raise exception using errcode='55000',message='Delivery admission is immutable';end if;
 if (pg_catalog.to_jsonb(new)-array['observed_outcome','observed_provider_message_id','observed_error_code','observed_retry_after_seconds','outcome_observed_at'])
  is distinct from (pg_catalog.to_jsonb(old)-array['observed_outcome','observed_provider_message_id','observed_error_code','observed_retry_after_seconds','outcome_observed_at'])
  or pg_catalog.num_nonnulls(old.observed_outcome,old.observed_provider_message_id,old.observed_error_code,old.observed_retry_after_seconds,old.outcome_observed_at)<>0
  or old.decision<>'ADMITTED' or new.observed_outcome is null or new.outcome_observed_at is null then
  raise exception using errcode='55000',message='Delivery admission receipt is write-once';
 end if;
 return new;
end;$body$;
$f01_guards$;
 execute $function_0$
create function public.access_order_authorization_snapshot(p_order_id uuid)
returns table(item_set_serialization_version smallint,authorized_item_count integer,authorized_commercial_unit_count bigint,authorized_stock_unit_count bigint,authorized_expected_entry_count integer,authorized_total_amount_minor bigint,authorized_currency text,authorized_item_set_hash bytea)
language plpgsql volatile security definer set search_path='' as $body$
declare
 v_order public.access_orders%rowtype;
 v_item record;
 v_count bigint;
 v_units numeric:=0;
 v_stock numeric:=0;
 v_entries numeric:=0;
 v_amount numeric:=0;
 v_entry_count numeric;
 v_bytes bytea;
 v_value text;
 v_values text[];
 v_tags text[]:=array['U','U','T','U','U','T','T','T','T','I','T','I','I','I','I','I'];
 v_n integer;
 v_field_bytes integer;
begin
 if p_order_id is null then raise exception using errcode='22023',message='Invalid authorization snapshot request'; end if;
 select * into v_order from public.access_orders where id=p_order_id;
 if not found then raise exception using errcode='P0002',message='Access order not found'; end if;
 select count(*) into v_count from public.access_order_items where order_id=p_order_id;
 if v_count=0 then raise exception using errcode='22023',message='Access item set is empty'; end if;
 if v_count>2147483647 then raise exception using errcode='22003',message='Access item count overflow'; end if;
 if exists(select id from public.access_order_items where order_id=p_order_id group by id having count(*)<>1) then
  raise exception using errcode='22023',message='Duplicate access item identity';
 end if;
 v_bytes:=pg_catalog.convert_to(E'TAIRET:ITEMSET:1\nC'||v_count::text||E'\n','UTF8');
 for v_item in select i.*,t.source_type as ticket_source,t.local_id as ticket_local,t.event_id as ticket_event,
  t.event_product_code as ticket_product,t.commercial_batch_code as ticket_batch
  from public.access_order_items i left join public.access_ticket_types t on t.id=i.access_ticket_type_id
  where i.order_id=p_order_id order by i.id
 loop
  if v_item.id is null or v_item.access_ticket_type_id is null
   or v_item.source_type is distinct from v_order.source_type or v_item.local_id is distinct from v_order.local_id or v_item.event_id is distinct from v_order.event_id
   or v_item.ticket_source is distinct from v_item.source_type or v_item.ticket_local is distinct from v_item.local_id or v_item.ticket_event is distinct from v_item.event_id
   or v_item.event_product_code_snapshot is distinct from v_item.ticket_product or v_item.commercial_batch_code_snapshot is distinct from v_item.ticket_batch
   or v_item.source_type not in('local','event')
   or not((v_item.source_type='local' and v_item.local_id is not null and v_item.event_id is null and v_item.event_product_code_snapshot is null and v_item.commercial_batch_code_snapshot is null)
    or(v_item.source_type='event' and v_item.event_id is not null and v_item.local_id is null and v_item.event_product_code_snapshot is not null and v_item.commercial_batch_code_snapshot is not null))
   or v_item.name_snapshot is null or pg_catalog.btrim(v_item.name_snapshot)=''
   or v_item.quantity is null or v_item.quantity<1 or v_item.stock_units is distinct from v_item.quantity
   or v_item.entries_per_unit is null or v_item.entries_per_unit<1
   or v_item.currency is distinct from 'PYG' or v_item.currency is distinct from v_order.currency
   or v_item.unit_price_gs is null or v_item.unit_price_gs<0 or v_item.subtotal_gs is null
   or not coalesce((v_item.payment_kind='paid' and v_item.unit_price_gs>0)or(v_item.payment_kind='free_pass' and v_item.unit_price_gs=0),false)
  then raise exception using errcode='22023',message='Invalid access commercial item snapshot'; end if;
  v_entry_count:=v_item.quantity::numeric*v_item.entries_per_unit::numeric;
  if v_entry_count>2147483647 or v_item.unit_price_gs::numeric*v_item.quantity::numeric>9223372036854775807 then
   raise exception using errcode='22003',message='Access item arithmetic overflow';
  end if;
  if v_item.subtotal_gs::numeric<>v_item.unit_price_gs::numeric*v_item.quantity::numeric then
   raise exception using errcode='22023',message='Access item subtotal mismatch';
  end if;
  v_units:=v_units+v_item.quantity;v_stock:=v_stock+v_item.stock_units;v_entries:=v_entries+v_entry_count;v_amount:=v_amount+v_item.subtotal_gs;
  if v_units>9223372036854775807 or v_stock>9223372036854775807 or v_amount>9223372036854775807 or v_entries>2147483647 then
   raise exception using errcode='22003',message='Access item aggregate overflow';
  end if;
  v_values:=array[v_item.id::text,v_item.access_ticket_type_id::text,v_item.source_type,v_item.local_id::text,v_item.event_id::text,
   v_item.event_product_code_snapshot,v_item.commercial_batch_code_snapshot,v_item.name_snapshot,v_item.payment_kind,v_item.unit_price_gs::text,
   v_item.currency,v_item.quantity::text,v_item.stock_units::text,v_item.entries_per_unit::text,v_entry_count::bigint::text,v_item.subtotal_gs::text];
  if pg_catalog.octet_length(v_bytes)+6>1048576 then raise exception using errcode='22023',message='Access item serialization exceeds maximum size';end if;
  v_bytes:=v_bytes||pg_catalog.convert_to(E'R16\n','UTF8');
  for v_n in 1..16 loop
   v_value:=v_values[v_n];
   if v_value is null then
    if pg_catalog.octet_length(v_bytes)+4>1048576 then raise exception using errcode='22023',message='Access item serialization exceeds maximum size';end if;
    v_bytes:=v_bytes||pg_catalog.convert_to(E'N\n','UTF8');
   else
    v_field_bytes:=pg_catalog.octet_length(v_value);
    if pg_catalog.octet_length(v_bytes)::bigint+v_field_bytes+pg_catalog.length(v_field_bytes::text)+5>1048576 then
     raise exception using errcode='22023',message='Access item serialization exceeds maximum size';
    end if;
    v_bytes:=v_bytes||pg_catalog.convert_to(v_tags[v_n]||v_field_bytes::text||':'||v_value||E'\n','UTF8');
   end if;
  end loop;
 end loop;
 v_bytes:=v_bytes||pg_catalog.convert_to(E'E\n','UTF8');
 return query select 1::smallint,v_count::integer,v_units::bigint,v_stock::bigint,v_entries::integer,v_amount::bigint,'PYG'::text,pg_catalog.sha256(v_bytes);
end;
$body$;
$function_0$;
 select coalesce(v_final_functions,'{}'::jsonb)||coalesce(pg_catalog.jsonb_object_agg(p.oid::regprocedure::text,pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.pg_get_functiondef(p.oid),'UTF8')),'hex')),'{}'::jsonb)
 into v_final_functions from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['access_order_authorization_snapshot']::text[]);
 execute $f01_eligibility$
create function public.access_order_current_eligibility(p_order_id uuid,p_phase text) returns jsonb
language plpgsql volatile security definer set search_path='' as $body$
declare
 v_o public.access_orders%rowtype;v_p public.payment_attempts%rowtype;
 v_a public.access_order_fulfillment_authorizations%rowtype;v_f public.access_order_fulfillments%rowtype;
 v_snapshot record;v_entries record;v_count bigint;v_has_auth boolean;v_result jsonb;
begin
 if p_order_id is null or p_phase is null or p_phase not in('AUTHORIZE_APPROVED','REPLAY','ISSUE','REPAIR','CLAIM_EMAIL','ADMIT_EMAIL') then
  raise exception using errcode='22023',message='Invalid current eligibility phase';
 end if;
 -- The consuming RPC owns the parent-first mutex and its phase-specific locks.
 -- This helper performs fresh reads only; it never adds a late lock edge.
 select * into v_o from public.access_orders where id=p_order_id;
 if not found then raise exception using errcode='P0002',message='Access order not found';end if;
 select * into v_a from public.access_order_fulfillment_authorizations where order_id=p_order_id;
 v_has_auth:=found;
 v_result:=pg_catalog.jsonb_build_object('eligible',false,'code','authorization_mismatch',
  'kind',case when v_has_auth then v_a.fulfillment_authorization_kind else null end,
  'authorization_id',v_a.authorization_id,'payment_attempt_id',v_a.payment_attempt_id,
  'item_set_revision',v_o.item_set_revision::text,'payment_evidence_revision',v_o.payment_evidence_revision::text,
  'expected_entries',0);
 if v_o.order_source is distinct from 'electronic_checkout' or v_o.payment_required is not true
  or v_o.amount_gs<=0 or v_o.currency<>'PYG'
  or(p_phase in('AUTHORIZE_APPROVED','REPLAY') and v_o.status not in('pending_payment','paid'))
  or(p_phase not in('AUTHORIZE_APPROVED','REPLAY') and v_o.status<>'paid') then
  return v_result||pg_catalog.jsonb_build_object('code','payment_ineligible');
 end if;
 if p_phase='AUTHORIZE_APPROVED' then
  if v_has_auth or v_o.fulfillment_authorization_id is not null or v_o.authorized_item_set_revision is not null then return v_result;end if;
 else
  if not v_has_auth or v_a.fulfillment_authorization_kind<>'APPROVED_PAYMENT'
   or v_o.fulfillment_authorization_id is distinct from v_a.authorization_id
   or v_o.authorized_item_set_revision is distinct from v_a.authorized_item_set_revision
   or v_o.item_set_revision is distinct from v_a.authorized_item_set_revision
   or row(v_a.source_type,v_a.local_id,v_a.event_id,v_a.authorized_total_amount_minor,v_a.authorized_currency)
    is distinct from row(v_o.source_type,v_o.local_id,v_o.event_id,v_o.amount_gs,v_o.currency) then return v_result;end if;
 end if;
 select * into v_snapshot from public.access_order_authorization_snapshot(p_order_id);
 v_result:=v_result||pg_catalog.jsonb_build_object('expected_entries',v_snapshot.authorized_expected_entry_count);
 if v_snapshot.authorized_total_amount_minor<>v_o.amount_gs or v_snapshot.authorized_currency<>v_o.currency then return v_result;end if;
 if v_has_auth and row(v_a.item_set_serialization_version,v_a.authorized_item_count,v_a.authorized_commercial_unit_count,
   v_a.authorized_stock_unit_count,v_a.authorized_expected_entry_count,v_a.authorized_total_amount_minor,v_a.authorized_currency,v_a.authorized_item_set_hash)
  is distinct from row(v_snapshot.item_set_serialization_version,v_snapshot.authorized_item_count,v_snapshot.authorized_commercial_unit_count,
   v_snapshot.authorized_stock_unit_count,v_snapshot.authorized_expected_entry_count,v_snapshot.authorized_total_amount_minor,v_snapshot.authorized_currency,v_snapshot.authorized_item_set_hash) then return v_result;end if;
 select count(*) into v_count from public.payment_attempts where order_id=p_order_id and status='approved';
 if v_count<>1 then return v_result||pg_catalog.jsonb_build_object('code','payment_ineligible');end if;
 select * into v_p from public.payment_attempts where order_id=p_order_id and status='approved';
 if v_p.provider<>'bancard' or v_p.provider_operation<>'single_buy' or v_p.provider_response_code is distinct from '00'
  or v_p.confirmed_at is null or not pg_catalog.isfinite(v_p.confirmed_at)
  or v_p.provider_attempt_ref is null or pg_catalog.char_length(pg_catalog.btrim(v_p.provider_attempt_ref))=0
  or(v_p.provider_transaction_id is not null and pg_catalog.char_length(pg_catalog.btrim(v_p.provider_transaction_id))=0)
  or v_p.provider_amount_text is distinct from v_o.amount_gs::text||'.00'
  or v_p.last_error is not null or v_p.manual_review_reason is not null
  or row(v_p.source_type,v_p.local_id,v_p.event_id,v_p.access_date,v_p.amount_gs,v_p.currency)
   is distinct from row(v_o.source_type,v_o.local_id,v_o.event_id,v_o.access_date,v_o.amount_gs,v_o.currency) then
  return v_result||pg_catalog.jsonb_build_object('code','payment_ineligible');
 end if;
 if v_has_auth and(v_a.payment_attempt_id is distinct from v_p.id
  or v_a.fulfillment_authorization_reference is distinct from 'payment_attempt:'||v_p.id::text
  or v_a.actor_kind<>'SYSTEM_PAYMENT' or v_a.fulfillment_authorized_by is not null
  or row(v_a.approved_payment_provider,v_a.approved_payment_provider_operation,v_a.approved_payment_response_code,
    v_a.approved_payment_confirmed_at,v_a.approved_payment_provider_attempt_ref,v_a.approved_payment_provider_transaction_id,v_a.approved_payment_provider_amount_text)
   is distinct from row(v_p.provider collate "C",v_p.provider_operation collate "C",v_p.provider_response_code collate "C",
    v_p.confirmed_at,v_p.provider_attempt_ref collate "C",v_p.provider_transaction_id collate "C",v_p.provider_amount_text collate "C")) then
  return v_result||pg_catalog.jsonb_build_object('code','payment_ineligible');
 end if;
 if exists(select 1 from public.access_order_items i left join public.access_stock_limits s
  on s.access_ticket_type_id=i.access_ticket_type_id and s.access_date=v_o.access_date
  where i.order_id=p_order_id and(s.access_ticket_type_id is null
   or row(s.source_type,s.local_id,s.event_id) is distinct from row(v_o.source_type,v_o.local_id,v_o.event_id)
   or s.stock_mode not in('limited','unlimited')
   or(s.stock_mode='limited' and not exists(select 1 from public.access_stock_reservations r where r.order_id=p_order_id and r.order_item_id=i.id))))
  or exists(select 1 from public.access_stock_reservations r left join public.access_order_items i on i.id=r.order_item_id and i.order_id=p_order_id
   where r.order_id=p_order_id and(i.id is null or r.status<>'consumed' or r.quantity is distinct from i.stock_units
    or r.access_ticket_type_id is distinct from i.access_ticket_type_id
    or row(r.source_type,r.local_id,r.event_id,r.access_date) is distinct from row(v_o.source_type,v_o.local_id,v_o.event_id,v_o.access_date))) then
  return v_result||pg_catalog.jsonb_build_object('code','issuance_ineligible');
 end if;
 if p_phase in('CLAIM_EMAIL','ADMIT_EMAIL') then
  select * into v_f from public.access_order_fulfillments where order_id=p_order_id;
  if not found or v_f.authorization_id is distinct from v_a.authorization_id
   or v_f.approved_payment_attempt_id is distinct from v_p.id
   or v_f.issuance_status<>'complete' or v_f.issuance_review_status<>'none'
   or v_f.expected_entries<>v_snapshot.authorized_expected_entry_count or v_f.issued_entries<>v_f.expected_entries then
   return v_result||pg_catalog.jsonb_build_object('code','issuance_ineligible');
  end if;
  select * into v_entries from public.access_core_entry_snapshot(p_order_id);
  if v_entries.entry_count<>v_f.expected_entries then return v_result||pg_catalog.jsonb_build_object('code','issuance_ineligible');end if;
  if exists(select 1 from public.access_entries where order_id=p_order_id and email_status='failed')
   and not exists(select 1 from public.access_email_delivery_attempts d where d.order_id=p_order_id and d.generation=v_f.email_generation
    and d.entry_ids is not distinct from v_entries.entry_ids and d.entry_count=v_entries.entry_count and d.entry_snapshot_hash=v_entries.entry_snapshot_hash) then
   return v_result||pg_catalog.jsonb_build_object('code','legacy_delivery_ambiguous');
  end if;
  if exists(select 1 from public.access_email_delivery_attempts d
   where d.order_id=p_order_id and d.status='accepted'
    and exists(select 1 from public.access_entries e where e.order_id=p_order_id
     and e.id=any(d.entry_ids) and e.email_status='failed')) then
   return v_result||pg_catalog.jsonb_build_object('code','delivery_receipt_pending');
  end if;
  if exists(select 1 from public.access_email_delivery_admissions ad join public.access_email_delivery_attempts d on d.id=ad.delivery_attempt_id
   where ad.order_id=p_order_id and(
    ad.order_id<>d.order_id or ad.generation<>d.generation or ad.provider_call_ordinal>d.provider_call_count
    or(ad.observed_outcome='accepted' and(d.status<>'accepted' or d.provider_message_id is distinct from ad.observed_provider_message_id))
    or(ad.observed_outcome is not null and ad.provider_call_ordinal=d.provider_call_count
     and(d.status is distinct from ad.observed_outcome or d.provider_message_id is distinct from ad.observed_provider_message_id
      or d.error_code is distinct from ad.observed_error_code)))) then
   return v_result||pg_catalog.jsonb_build_object('code','delivery_receipt_pending');
  end if;
 end if;
 return v_result||pg_catalog.jsonb_build_object('eligible',true,'code',null,'kind','APPROVED_PAYMENT','payment_attempt_id',v_p.id);
end;$body$;
$f01_eligibility$;
 execute $function_1$
create function public.guard_access_order_authorization_state() returns trigger language plpgsql volatile security definer set search_path='' as $body$
declare v_auth public.access_order_fulfillment_authorizations%rowtype; v_snapshot record;
begin
 if tg_op='INSERT' then
  if new.payment_evidence_revision is distinct from 0::bigint then
   raise exception using errcode='55000',message='Payment evidence revision must start at zero';
  end if;
  return new;
 end if;
 if new.payment_evidence_revision is distinct from old.payment_evidence_revision then
  if new.payment_evidence_revision is null
   or new.payment_evidence_revision::numeric<>old.payment_evidence_revision::numeric+1
   or (pg_catalog.to_jsonb(new)-'payment_evidence_revision')
    is distinct from (pg_catalog.to_jsonb(old)-'payment_evidence_revision') then
   raise exception using errcode='55000',message='Payment evidence revision transition is forbidden';
  end if;
 end if;
 if row(new.id,new.source_type,new.local_id,new.event_id,new.access_date,new.order_source,new.origin_idempotency_key,new.created_by_auth_user_id)
 is distinct from row(old.id,old.source_type,old.local_id,old.event_id,old.access_date,old.order_source,old.origin_idempotency_key,old.created_by_auth_user_id) then
  raise exception using errcode='55000',message='Access order identity and provenance are immutable';
 end if;
 if new.item_set_revision is distinct from old.item_set_revision then
  if old.status<>'pending_payment' or new.status<>'pending_payment'
   or old.fulfillment_authorization_id is not null or old.authorized_item_set_revision is not null
   or new.fulfillment_authorization_id is not null or new.authorized_item_set_revision is not null
   or exists(select 1 from public.access_order_fulfillment_authorizations where order_id=old.id)
   or new.item_set_revision is null or new.item_set_revision::numeric<>old.item_set_revision::numeric+1 then
   raise exception using errcode='55000',message='Access order revision transition is forbidden';
  end if;
 end if;
 if old.fulfillment_authorization_id is not null or old.authorized_item_set_revision is not null then
  if new.fulfillment_authorization_id is distinct from old.fulfillment_authorization_id
   or new.authorized_item_set_revision is distinct from old.authorized_item_set_revision then
   raise exception using errcode='55000',message='Access authorization pins are immutable';
  end if;
 end if;
 if exists(select 1 from public.access_order_fulfillment_authorizations where order_id=old.id)
  and row(new.amount_gs,new.currency,new.payment_required) is distinct from row(old.amount_gs,old.currency,old.payment_required) then
  raise exception using errcode='55000',message='Authorized access order money is immutable';
 end if;
 if new.fulfillment_authorization_id is not null or new.authorized_item_set_revision is not null then
  select * into v_auth from public.access_order_fulfillment_authorizations
   where authorization_id=new.fulfillment_authorization_id and order_id=new.id;
  if not found or new.authorized_item_set_revision is distinct from new.item_set_revision
   or v_auth.authorized_item_set_revision is distinct from new.item_set_revision
   or row(v_auth.source_type,v_auth.local_id,v_auth.event_id,v_auth.authorized_total_amount_minor,v_auth.authorized_currency)
    is distinct from row(new.source_type,new.local_id,new.event_id,new.amount_gs,new.currency) then
   raise exception using errcode='55000',message='Access authorization pins do not match';
  end if;
  if old.fulfillment_authorization_id is null then
   select * into v_snapshot from public.access_order_authorization_snapshot(new.id);
   if row(v_snapshot.item_set_serialization_version,v_snapshot.authorized_item_count,v_snapshot.authorized_commercial_unit_count,v_snapshot.authorized_stock_unit_count,v_snapshot.authorized_expected_entry_count,v_snapshot.authorized_total_amount_minor,v_snapshot.authorized_currency,v_snapshot.authorized_item_set_hash)
    is distinct from row(v_auth.item_set_serialization_version,v_auth.authorized_item_count,v_auth.authorized_commercial_unit_count,v_auth.authorized_stock_unit_count,v_auth.authorized_expected_entry_count,v_auth.authorized_total_amount_minor,v_auth.authorized_currency,v_auth.authorized_item_set_hash) then
    raise exception using errcode='55000',message='Access authorization snapshot mismatch';
   end if;
  end if;
 end if;
 return new;
end;$body$;
create function public.guard_access_fulfillment_authorization_immutable() returns trigger language plpgsql volatile security definer set search_path='' as $body$
begin
 raise exception using errcode='55000',message='Access fulfillment authorization is immutable';
end;$body$;
create function public.assert_access_order_courtesy_authorization() returns trigger language plpgsql volatile security definer set search_path='' as $body$
declare v_order public.access_orders%rowtype;
begin
 select * into v_order from public.access_orders where id=new.id;
 if found and v_order.order_source in('courtesy','organizer_allocation','support_replacement') and not exists(
  select 1 from public.access_order_fulfillment_authorizations a where a.order_id=v_order.id
   and a.authorization_id=v_order.fulfillment_authorization_id and a.authorized_item_set_revision=v_order.authorized_item_set_revision
   and a.authorized_item_set_revision=v_order.item_set_revision and a.fulfillment_authorization_kind='COURTESY_AUTHORIZED'
 ) then raise exception using errcode='55000',message='Courtesy order requires committed authorization'; end if;
 return null;
end;$body$;
create or replace function public.guard_access_order_items_frozen() returns trigger language plpgsql volatile security definer set search_path='' as $body$
declare v_order_id uuid;v_revision bigint;
begin
 if tg_op='UPDATE' and row(new.id,new.order_id,new.access_ticket_type_id,new.name_snapshot,new.payment_kind,new.unit_price_gs,new.currency,new.entries_per_unit,new.created_at,new.source_type,new.local_id,new.event_id,new.event_product_code_snapshot,new.commercial_batch_code_snapshot)
  is distinct from row(old.id,old.order_id,old.access_ticket_type_id,old.name_snapshot,old.payment_kind,old.unit_price_gs,old.currency,old.entries_per_unit,old.created_at,old.source_type,old.local_id,old.event_id,old.event_product_code_snapshot,old.commercial_batch_code_snapshot) then
  raise exception using errcode='55000',message='Access item identity and commercial snapshots are immutable';
 end if;
 if tg_op<>'DELETE' and (new.stock_units is distinct from new.quantity or new.subtotal_gs::numeric is distinct from new.unit_price_gs::numeric*new.quantity::numeric) then
  raise exception using errcode='55000',message='Access item derived values do not match';
 end if;
 if tg_op='DELETE' then v_order_id:=old.order_id;else v_order_id:=new.order_id;end if;
 update public.access_orders o set item_set_revision=o.item_set_revision+1
 where o.id=v_order_id and o.status='pending_payment' and o.fulfillment_authorization_id is null and o.authorized_item_set_revision is null
 and not exists(select 1 from public.access_order_fulfillment_authorizations a where a.order_id=o.id)
 returning o.item_set_revision into v_revision;
 if not found then raise exception using errcode='55000',message='Access item set is frozen or parent is unavailable';end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end;$body$;
create function public.guard_access_order_fulfillment_authorization() returns trigger language plpgsql volatile security definer set search_path='' as $body$
declare v_order public.access_orders%rowtype;v_auth public.access_order_fulfillment_authorizations%rowtype;v_p public.payment_attempts%rowtype;v_snapshot record;v_count integer;
begin
 -- Never acquire an order row lock from a fulfillment-trigger path.
 select * into v_order from public.access_orders where id=new.order_id;
 if not found then raise exception using errcode='55000',message='Fulfillment parent is unavailable';end if;
 if tg_op='UPDATE' and (new.order_id is distinct from old.order_id
  or(old.authorization_id is not null and new.authorization_id is distinct from old.authorization_id)
  or new.approved_payment_attempt_id is distinct from old.approved_payment_attempt_id) then
  raise exception using errcode='55000',message='Fulfillment authorization identity is immutable';
 end if;
 if new.authorization_id is null then
  if v_order.source_type<>'local' or v_order.local_id is null or v_order.event_id is not null or v_order.status<>'paid' or v_order.order_source is distinct from 'electronic_checkout'
   or v_order.fulfillment_authorization_id is not null or v_order.authorized_item_set_revision is not null
   or exists(select 1 from public.access_order_fulfillment_authorizations where order_id=new.order_id)
   or exists(select 1 from public.access_entries where order_id=new.order_id)
   or exists(select 1 from public.access_email_delivery_attempts where order_id=new.order_id)
   or new.approved_payment_attempt_id is null then
   raise exception using errcode='55000',message='Unbound fulfillment is forbidden';
  end if;
  select count(*) into v_count from public.payment_attempts where order_id=new.order_id and status='approved';
  select * into v_p from public.payment_attempts where order_id=new.order_id and id=new.approved_payment_attempt_id and status='approved';
  if not found or v_count<>1 or v_p.provider<>'bancard' or v_p.provider_operation<>'single_buy' or v_p.provider_response_code is distinct from '00'
   or row(v_p.source_type,v_p.local_id,v_p.event_id,v_p.access_date,v_p.amount_gs,v_p.currency) is distinct from row(v_order.source_type,v_order.local_id,v_order.event_id,v_order.access_date,v_order.amount_gs,v_order.currency)
   or v_p.provider_amount_text is distinct from v_order.amount_gs::text||'.00'
   or v_p.confirmed_at is null or not pg_catalog.isfinite(v_p.confirmed_at)
   or v_p.provider_attempt_ref is null or pg_catalog.char_length(pg_catalog.btrim(v_p.provider_attempt_ref))=0
   or v_p.last_error is not null or v_p.manual_review_reason is not null then
   raise exception using errcode='55000',message='Unbound fulfillment payment is ineligible';
  end if;
 else
  select * into v_auth from public.access_order_fulfillment_authorizations where authorization_id=new.authorization_id and order_id=new.order_id;
  if not found or v_order.fulfillment_authorization_id is distinct from v_auth.authorization_id
   or v_order.authorized_item_set_revision is distinct from v_auth.authorized_item_set_revision
   or v_order.item_set_revision is distinct from v_auth.authorized_item_set_revision
   or new.expected_entries is distinct from v_auth.authorized_expected_entry_count
   or new.approved_payment_attempt_id is distinct from v_auth.payment_attempt_id then
   raise exception using errcode='55000',message='Fulfillment authorization mismatch';
  end if;
  select * into v_snapshot from public.access_order_authorization_snapshot(new.order_id);
  if row(v_snapshot.item_set_serialization_version,v_snapshot.authorized_item_count,v_snapshot.authorized_commercial_unit_count,v_snapshot.authorized_stock_unit_count,v_snapshot.authorized_expected_entry_count,v_snapshot.authorized_total_amount_minor,v_snapshot.authorized_currency,v_snapshot.authorized_item_set_hash)
   is distinct from row(v_auth.item_set_serialization_version,v_auth.authorized_item_count,v_auth.authorized_commercial_unit_count,v_auth.authorized_stock_unit_count,v_auth.authorized_expected_entry_count,v_auth.authorized_total_amount_minor,v_auth.authorized_currency,v_auth.authorized_item_set_hash) then
   raise exception using errcode='55000',message='Fulfillment item snapshot mismatch';
  end if;
 end if;
 return new;
end;$body$;
$function_1$;
 select coalesce(v_final_functions,'{}'::jsonb)||coalesce(pg_catalog.jsonb_object_agg(p.oid::regprocedure::text,pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.pg_get_functiondef(p.oid),'UTF8')),'hex')),'{}'::jsonb)
 into v_final_functions from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['guard_access_order_authorization_state','guard_access_fulfillment_authorization_immutable','assert_access_order_courtesy_authorization','guard_access_order_items_frozen','guard_access_order_fulfillment_authorization']::text[]);
 execute $function_2$
create function public.insert_access_order_item(p_order_id uuid,p_expected_item_set_revision bigint,p_access_ticket_type_id uuid,p_quantity integer)
returns table(order_id uuid,order_item_id uuid,item_set_revision bigint)
language plpgsql volatile security definer set search_path='' as $body$
declare v_order public.access_orders%rowtype;v_item public.access_order_items%rowtype;v_ticket public.access_ticket_types%rowtype;v_id uuid;v_revision bigint;
begin
 if p_order_id is null or p_expected_item_set_revision is null or p_expected_item_set_revision<0 or p_access_ticket_type_id is null or p_quantity is null or p_quantity<1 then
  raise exception using errcode='22023',message='Invalid access item mutation request';
 end if;
 select * into v_order from public.access_orders where id=p_order_id for update;
 if not found then raise exception using errcode='P0002',message='Access order not found';end if;
 if v_order.status<>'pending_payment' or v_order.fulfillment_authorization_id is not null or v_order.authorized_item_set_revision is not null
  or exists(select 1 from public.access_order_fulfillment_authorizations where access_order_fulfillment_authorizations.order_id=p_order_id) then
  raise exception using errcode='55000',message='Access item set is frozen';
 end if;
 if v_order.item_set_revision<>p_expected_item_set_revision then raise exception using errcode='55000',message='Access item set revision mismatch';end if;

 select * into v_ticket from public.access_ticket_types where id=p_access_ticket_type_id for share;
 if not found then raise exception using errcode='23503',message='Access ticket type not found';end if;
 if row(v_ticket.source_type,v_ticket.local_id,v_ticket.event_id) is distinct from row(v_order.source_type,v_order.local_id,v_order.event_id) then
  raise exception using errcode='23514',message='Access item scope mismatch';
 end if;
 insert into public.access_order_items(order_id,access_ticket_type_id,payment_kind,unit_price_gs,currency,quantity,entries_per_unit,subtotal_gs)
 values(p_order_id,p_access_ticket_type_id,v_ticket.payment_kind,v_ticket.price_gs,v_ticket.currency,p_quantity,v_ticket.entries_per_unit,v_ticket.price_gs*p_quantity)
 returning id into v_id;
 if v_id is null then raise exception using errcode='P0002',message='Access order item not found';end if;
 select o.item_set_revision into v_revision from public.access_orders o where o.id=p_order_id;
 return query select p_order_id,v_id,v_revision;
end;$body$;
$function_2$;
 select coalesce(v_final_functions,'{}'::jsonb)||coalesce(pg_catalog.jsonb_object_agg(p.oid::regprocedure::text,pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.pg_get_functiondef(p.oid),'UTF8')),'hex')),'{}'::jsonb)
 into v_final_functions from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['insert_access_order_item']::text[]);
 execute $function_3$
create function public.update_access_order_item_quantity(p_order_id uuid,p_expected_item_set_revision bigint,p_order_item_id uuid,p_quantity integer)
returns table(order_id uuid,order_item_id uuid,item_set_revision bigint)
language plpgsql volatile security definer set search_path='' as $body$
declare v_order public.access_orders%rowtype;v_item public.access_order_items%rowtype;v_ticket public.access_ticket_types%rowtype;v_id uuid;v_revision bigint;
begin
 if p_order_id is null or p_expected_item_set_revision is null or p_expected_item_set_revision<0 or p_order_item_id is null or p_quantity is null or p_quantity<1 then
  raise exception using errcode='22023',message='Invalid access item mutation request';
 end if;
 select * into v_order from public.access_orders where id=p_order_id for update;
 if not found then raise exception using errcode='P0002',message='Access order not found';end if;
 if v_order.status<>'pending_payment' or v_order.fulfillment_authorization_id is not null or v_order.authorized_item_set_revision is not null
  or exists(select 1 from public.access_order_fulfillment_authorizations where access_order_fulfillment_authorizations.order_id=p_order_id) then
  raise exception using errcode='55000',message='Access item set is frozen';
 end if;
 if v_order.item_set_revision<>p_expected_item_set_revision then raise exception using errcode='55000',message='Access item set revision mismatch';end if;

 select * into v_item from public.access_order_items i where i.order_id=p_order_id and i.id=p_order_item_id for update;
 if not found then raise exception using errcode='P0002',message='Access order item not found';end if;
 update public.access_order_items i set quantity=p_quantity,stock_units=p_quantity,subtotal_gs=i.unit_price_gs*p_quantity
 where i.order_id=p_order_id and i.id=p_order_item_id returning i.id into v_id;

 if v_id is null then raise exception using errcode='P0002',message='Access order item not found';end if;
 select o.item_set_revision into v_revision from public.access_orders o where o.id=p_order_id;
 return query select p_order_id,v_id,v_revision;
end;$body$;
$function_3$;
 select coalesce(v_final_functions,'{}'::jsonb)||coalesce(pg_catalog.jsonb_object_agg(p.oid::regprocedure::text,pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.pg_get_functiondef(p.oid),'UTF8')),'hex')),'{}'::jsonb)
 into v_final_functions from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['update_access_order_item_quantity']::text[]);
 execute $function_4$
create function public.delete_access_order_item(p_order_id uuid,p_expected_item_set_revision bigint,p_order_item_id uuid)
returns table(order_id uuid,order_item_id uuid,item_set_revision bigint)
language plpgsql volatile security definer set search_path='' as $body$
declare v_order public.access_orders%rowtype;v_item public.access_order_items%rowtype;v_ticket public.access_ticket_types%rowtype;v_id uuid;v_revision bigint;
begin
 if p_order_id is null or p_expected_item_set_revision is null or p_expected_item_set_revision<0 or p_order_item_id is null then
  raise exception using errcode='22023',message='Invalid access item mutation request';
 end if;
 select * into v_order from public.access_orders where id=p_order_id for update;
 if not found then raise exception using errcode='P0002',message='Access order not found';end if;
 if v_order.status<>'pending_payment' or v_order.fulfillment_authorization_id is not null or v_order.authorized_item_set_revision is not null
  or exists(select 1 from public.access_order_fulfillment_authorizations where access_order_fulfillment_authorizations.order_id=p_order_id) then
  raise exception using errcode='55000',message='Access item set is frozen';
 end if;
 if v_order.item_set_revision<>p_expected_item_set_revision then raise exception using errcode='55000',message='Access item set revision mismatch';end if;

 select * into v_item from public.access_order_items i where i.order_id=p_order_id and i.id=p_order_item_id for update;
 if not found then raise exception using errcode='P0002',message='Access order item not found';end if;
 delete from public.access_order_items i where i.order_id=p_order_id and i.id=p_order_item_id returning i.id into v_id;

 if v_id is null then raise exception using errcode='P0002',message='Access order item not found';end if;
 select o.item_set_revision into v_revision from public.access_orders o where o.id=p_order_id;
 return query select p_order_id,v_id,v_revision;
end;$body$;
$function_4$;
 select coalesce(v_final_functions,'{}'::jsonb)||coalesce(pg_catalog.jsonb_object_agg(p.oid::regprocedure::text,pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.pg_get_functiondef(p.oid),'UTF8')),'hex')),'{}'::jsonb)
 into v_final_functions from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['delete_access_order_item']::text[]);
 execute $function_5$
create function public.authorize_access_order_approved_payment(p_order_id uuid,p_expected_item_set_revision bigint) returns jsonb
language plpgsql volatile security definer set search_path='' as $body$
declare
 v_order public.access_orders%rowtype;v_p public.payment_attempts%rowtype;v_auth public.access_order_fulfillment_authorizations%rowtype;
 v_snapshot record;v_count integer;v_now timestamptz;v_id uuid;v_reference text;v_existing boolean;
begin
 if p_order_id is null or p_expected_item_set_revision is null or p_expected_item_set_revision<0 then
  raise exception using errcode='22023',message='Invalid access authorization request';end if;

 select * into v_order from public.access_orders where id=p_order_id for update;
 if not found then raise exception using errcode='P0002',message='Access order not found';end if;
 if v_order.item_set_revision<>p_expected_item_set_revision or v_order.status not in('pending_payment','paid') or v_order.order_source is distinct from 'electronic_checkout' or v_order.payment_required is not true then
  raise exception using errcode='55000',message='Access order is ineligible for this authorization';
 end if;
 perform 1 from public.payment_attempts where order_id=v_order.id order by id for update;
 select count(*) into v_count from public.payment_attempts where order_id=v_order.id and status='approved';
 if v_count<>1 then raise exception using errcode='55000',message='Access order requires exactly one approved payment';end if;
 select * into v_p from public.payment_attempts where order_id=v_order.id and status='approved';
 if v_p.provider<>'bancard' or v_p.provider_operation<>'single_buy' or v_p.provider_response_code is distinct from '00'
  or row(v_p.source_type,v_p.local_id,v_p.event_id,v_p.access_date,v_p.amount_gs,v_p.currency)
   is distinct from row(v_order.source_type,v_order.local_id,v_order.event_id,v_order.access_date,v_order.amount_gs,v_order.currency)
  or v_order.amount_gs<=0 or v_p.provider_amount_text is distinct from v_order.amount_gs::text||'.00'
  or v_p.confirmed_at is null or not pg_catalog.isfinite(v_p.confirmed_at)
  or v_p.provider_attempt_ref is null or pg_catalog.char_length(pg_catalog.btrim(v_p.provider_attempt_ref))=0
  or v_p.last_error is not null or v_p.manual_review_reason is not null
 then raise exception using errcode='55000',message='Approved payment predecessor is ineligible';end if;
 perform 1 from public.access_ticket_types t where exists(select 1 from public.access_order_items i where i.order_id=v_order.id and i.access_ticket_type_id=t.id) order by t.id for share;
 perform 1 from public.access_stock_limits s where s.access_date=v_order.access_date and exists(select 1 from public.access_order_items i where i.order_id=v_order.id and i.access_ticket_type_id=s.access_ticket_type_id) order by s.access_ticket_type_id,s.access_date for share;
 select * into v_auth from public.access_order_fulfillment_authorizations where order_id=v_order.id for update;
 v_existing:=found;
 perform 1 from public.access_order_items where order_id=v_order.id order by id for update;
 perform 1 from public.access_stock_reservations where order_id=v_order.id order by access_ticket_type_id,access_date,id for update;
 select * into v_snapshot from public.access_order_authorization_snapshot(v_order.id);
 if v_snapshot.authorized_total_amount_minor<>v_order.amount_gs or v_snapshot.authorized_currency<>v_order.currency then
  raise exception using errcode='55000',message='Access order commercial total mismatch';end if;
 if exists(select 1 from public.access_order_items i left join public.access_stock_limits s on s.access_ticket_type_id=i.access_ticket_type_id and s.access_date=v_order.access_date
  where i.order_id=v_order.id and(s.access_ticket_type_id is null or row(s.source_type,s.local_id,s.event_id) is distinct from row(v_order.source_type,v_order.local_id,v_order.event_id)
   or s.stock_mode not in('limited','unlimited') or(s.stock_mode='limited' and not exists(
    select 1 from public.access_stock_reservations r where r.order_id=v_order.id and r.order_item_id=i.id))))
 then raise exception using errcode='55000',message='Access authorization requires explicit aligned stock';end if;
 v_now:=pg_catalog.clock_timestamp();
 if exists(select 1 from public.access_stock_reservations r left join public.access_order_items i on i.id=r.order_item_id and i.order_id=v_order.id
  where r.order_id=v_order.id and(i.id is null or r.access_ticket_type_id is distinct from i.access_ticket_type_id or r.quantity is distinct from i.stock_units
   or row(r.source_type,r.local_id,r.event_id,r.access_date) is distinct from row(v_order.source_type,v_order.local_id,v_order.event_id,v_order.access_date)
   or r.status<>'consumed'))
 then raise exception using errcode='55000',message='Access authorization stock predecessor mismatch';end if;

 if(public.access_order_current_eligibility(v_order.id,case when v_existing then 'REPLAY' else 'AUTHORIZE_APPROVED' end)->>'eligible')::boolean is not true then
  raise exception using errcode='55000',message='Current approved payment evidence is ineligible';
 end if;
 v_reference:='payment_attempt:'||v_p.id::text;
 if v_existing then
  if v_order.fulfillment_authorization_id is distinct from v_auth.authorization_id or v_order.authorized_item_set_revision is distinct from v_auth.authorized_item_set_revision
   or v_auth.authorized_item_set_revision<>v_order.item_set_revision or v_auth.fulfillment_authorization_kind<>'APPROVED_PAYMENT'
   or v_auth.fulfillment_authorization_reference is distinct from v_reference
   or v_auth.actor_kind<>'SYSTEM_PAYMENT' or v_auth.fulfillment_authorized_by is distinct from null::uuid
   or v_auth.payment_attempt_id is distinct from v_p.id

   or row(v_auth.item_set_serialization_version,v_auth.authorized_item_count,v_auth.authorized_commercial_unit_count,v_auth.authorized_stock_unit_count,v_auth.authorized_expected_entry_count,v_auth.authorized_total_amount_minor,v_auth.authorized_currency,v_auth.authorized_item_set_hash)
    is distinct from row(v_snapshot.item_set_serialization_version,v_snapshot.authorized_item_count,v_snapshot.authorized_commercial_unit_count,v_snapshot.authorized_stock_unit_count,v_snapshot.authorized_expected_entry_count,v_snapshot.authorized_total_amount_minor,v_snapshot.authorized_currency,v_snapshot.authorized_item_set_hash)
  then raise exception using errcode='55000',message='Access authorization replay mismatch';end if;
  return pg_catalog.jsonb_build_object('authorization_id',v_auth.authorization_id,'kind',v_auth.fulfillment_authorization_kind,'item_set_revision',v_auth.authorized_item_set_revision::text,'item_set_serialization_version',v_auth.item_set_serialization_version,'expected_entries',v_auth.authorized_expected_entry_count,'idempotent',true);
 end if;
 if v_order.fulfillment_authorization_id is not null or v_order.authorized_item_set_revision is not null
  or exists(select 1 from public.access_order_fulfillments where order_id=v_order.id and authorization_id is not null)
  or exists(select 1 from public.access_entries where order_id=v_order.id)
  or exists(select 1 from public.access_email_delivery_attempts where order_id=v_order.id) then
  raise exception using errcode='55000',message='Access authorization predecessor is inconsistent';end if;
 insert into public.access_order_fulfillment_authorizations(order_id,source_type,local_id,event_id,fulfillment_authorization_kind,fulfillment_authorized_at,
 actor_kind,fulfillment_authorized_by,fulfillment_authorization_reference,payment_attempt_id,
 manual_confirmed_amount_minor,manual_currency,manual_confirmed_at,manual_reconciliation_evidence_reference,courtesy_reason_code,courtesy_reason_text,
 authorized_item_set_revision,item_set_serialization_version,authorized_item_count,authorized_commercial_unit_count,authorized_stock_unit_count,authorized_expected_entry_count,authorized_total_amount_minor,authorized_currency,authorized_item_set_hash,
 approved_payment_provider,approved_payment_provider_operation,approved_payment_response_code,approved_payment_confirmed_at,
 approved_payment_provider_attempt_ref,approved_payment_provider_transaction_id,approved_payment_provider_amount_text)
 values(v_order.id,v_order.source_type,v_order.local_id,v_order.event_id,'APPROVED_PAYMENT',v_now,'SYSTEM_PAYMENT',null,v_reference,v_p.id,
 null,null,null,null,null,null,
 v_order.item_set_revision,v_snapshot.item_set_serialization_version,v_snapshot.authorized_item_count,v_snapshot.authorized_commercial_unit_count,v_snapshot.authorized_stock_unit_count,v_snapshot.authorized_expected_entry_count,v_snapshot.authorized_total_amount_minor,v_snapshot.authorized_currency,v_snapshot.authorized_item_set_hash,
 v_p.provider,v_p.provider_operation,v_p.provider_response_code,v_p.confirmed_at,v_p.provider_attempt_ref,v_p.provider_transaction_id,v_p.provider_amount_text)
 returning authorization_id into v_id;
 -- The authorization row and the two parent pin fields are one transaction.
 update public.access_orders set fulfillment_authorization_id=v_id,authorized_item_set_revision=item_set_revision where id=v_order.id;
 return pg_catalog.jsonb_build_object('authorization_id',v_id,'kind','APPROVED_PAYMENT','item_set_revision',v_order.item_set_revision::text,'item_set_serialization_version',v_snapshot.item_set_serialization_version,'expected_entries',v_snapshot.authorized_expected_entry_count,'idempotent',false);
end;$body$;
$function_5$;
 select coalesce(v_final_functions,'{}'::jsonb)||coalesce(pg_catalog.jsonb_object_agg(p.oid::regprocedure::text,pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.pg_get_functiondef(p.oid),'UTF8')),'hex')),'{}'::jsonb)
 into v_final_functions from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['authorize_access_order_approved_payment']::text[]);
 execute $function_6$
create function public.authorize_access_order_manual_transfer(p_order_id uuid,p_event_id uuid,p_authenticated_principal uuid,p_expected_item_set_revision bigint,p_authorization_reference text,p_confirmed_amount_minor bigint,p_currency text,p_confirmed_at timestamptz,p_evidence_reference text) returns jsonb
language plpgsql volatile security definer set search_path='' as $body$
declare
 v_order public.access_orders%rowtype;v_p public.payment_attempts%rowtype;v_auth public.access_order_fulfillment_authorizations%rowtype;
 v_snapshot record;v_count integer;v_now timestamptz;v_id uuid;v_reference text;v_existing boolean;
begin
 if p_order_id is null or p_expected_item_set_revision is null or p_expected_item_set_revision<0 or p_event_id is null or p_authenticated_principal is null then
  raise exception using errcode='22023',message='Invalid access authorization request';end if;
 if p_authorization_reference is null or pg_catalog.octet_length(p_authorization_reference) not between 1 and 256 or p_authorization_reference<>pg_catalog.btrim(p_authorization_reference) or p_authorization_reference ~ '[[:cntrl:]]'
  or p_evidence_reference is null or pg_catalog.octet_length(p_evidence_reference) not between 1 and 256 or p_evidence_reference<>pg_catalog.btrim(p_evidence_reference) or p_evidence_reference ~ '[[:cntrl:]]'
  or p_confirmed_amount_minor is null or p_confirmed_amount_minor<=0 or p_currency is distinct from 'PYG' or p_confirmed_at is null or not pg_catalog.isfinite(p_confirmed_at)
 then raise exception using errcode='22023',message='Invalid manual transfer evidence';end if;
 select * into v_order from public.access_orders where id=p_order_id for update;
 if not found then raise exception using errcode='P0002',message='Access order not found';end if;
 if v_order.item_set_revision<>p_expected_item_set_revision or v_order.status not in('pending_payment','paid') or v_order.source_type<>'event' or v_order.event_id is distinct from p_event_id or v_order.order_source is distinct from 'manual_transfer' then
  raise exception using errcode='55000',message='Access order is ineligible for this authorization';
 end if;
 perform 1 from public.payment_attempts where order_id=v_order.id order by id for update;
 if exists(select 1 from public.payment_attempts where order_id=v_order.id) then raise exception using errcode='55000',message='Human authorization conflicts with payment evidence';end if;
 perform 1 from public.event_panel_users where event_id=v_order.event_id and auth_user_id=p_authenticated_principal and role='owner' for share;
 if not found then raise exception using errcode='42501',message='Event owner authorization required';end if;
 perform 1 from public.access_ticket_types t where exists(select 1 from public.access_order_items i where i.order_id=v_order.id and i.access_ticket_type_id=t.id) order by t.id for share;
 perform 1 from public.access_stock_limits s where s.access_date=v_order.access_date and exists(select 1 from public.access_order_items i where i.order_id=v_order.id and i.access_ticket_type_id=s.access_ticket_type_id) order by s.access_ticket_type_id,s.access_date for share;
 select * into v_auth from public.access_order_fulfillment_authorizations where order_id=v_order.id for update;
 v_existing:=found;
 perform 1 from public.access_order_items where order_id=v_order.id order by id for update;
 perform 1 from public.access_stock_reservations where order_id=v_order.id order by access_ticket_type_id,access_date,id for update;
 select * into v_snapshot from public.access_order_authorization_snapshot(v_order.id);
 if v_snapshot.authorized_total_amount_minor<>v_order.amount_gs or v_snapshot.authorized_currency<>v_order.currency then
  raise exception using errcode='55000',message='Access order commercial total mismatch';end if;
 if exists(select 1 from public.access_order_items i left join public.access_stock_limits s on s.access_ticket_type_id=i.access_ticket_type_id and s.access_date=v_order.access_date
  where i.order_id=v_order.id and(s.access_ticket_type_id is null or row(s.source_type,s.local_id,s.event_id) is distinct from row(v_order.source_type,v_order.local_id,v_order.event_id)
   or s.stock_mode not in('limited','unlimited') or(s.stock_mode='limited' and not exists(
    select 1 from public.access_stock_reservations r where r.order_id=v_order.id and r.order_item_id=i.id))))
 then raise exception using errcode='55000',message='Access authorization requires explicit aligned stock';end if;
 v_now:=pg_catalog.clock_timestamp();
 if exists(select 1 from public.access_stock_reservations r left join public.access_order_items i on i.id=r.order_item_id and i.order_id=v_order.id
  where r.order_id=v_order.id and(i.id is null or r.access_ticket_type_id is distinct from i.access_ticket_type_id or r.quantity is distinct from i.stock_units
   or row(r.source_type,r.local_id,r.event_id,r.access_date) is distinct from row(v_order.source_type,v_order.local_id,v_order.event_id,v_order.access_date)
   or not(r.status='consumed' or(r.status='reserved' and r.expires_at>v_now))))
 then raise exception using errcode='55000',message='Access authorization stock predecessor mismatch';end if;
 if p_confirmed_amount_minor<>v_snapshot.authorized_total_amount_minor or p_currency<>v_snapshot.authorized_currency or p_confirmed_at>v_now then
 raise exception using errcode='55000',message='Manual transfer money or timestamp mismatch';end if;
 v_reference:=p_authorization_reference;
 if v_existing then
  if v_order.fulfillment_authorization_id is distinct from v_auth.authorization_id or v_order.authorized_item_set_revision is distinct from v_auth.authorized_item_set_revision
   or v_auth.authorized_item_set_revision<>v_order.item_set_revision or v_auth.fulfillment_authorization_kind<>'MANUAL_TRANSFER_CONFIRMED'
   or v_auth.fulfillment_authorization_reference is distinct from v_reference
   or v_auth.actor_kind<>'EVENT_OWNER' or v_auth.fulfillment_authorized_by is distinct from p_authenticated_principal
   or v_auth.payment_attempt_id is distinct from null::uuid
   or row(v_auth.manual_confirmed_amount_minor,v_auth.manual_currency,v_auth.manual_confirmed_at,v_auth.manual_reconciliation_evidence_reference) is distinct from row(p_confirmed_amount_minor,p_currency,p_confirmed_at,p_evidence_reference)
   or row(v_auth.item_set_serialization_version,v_auth.authorized_item_count,v_auth.authorized_commercial_unit_count,v_auth.authorized_stock_unit_count,v_auth.authorized_expected_entry_count,v_auth.authorized_total_amount_minor,v_auth.authorized_currency,v_auth.authorized_item_set_hash)
    is distinct from row(v_snapshot.item_set_serialization_version,v_snapshot.authorized_item_count,v_snapshot.authorized_commercial_unit_count,v_snapshot.authorized_stock_unit_count,v_snapshot.authorized_expected_entry_count,v_snapshot.authorized_total_amount_minor,v_snapshot.authorized_currency,v_snapshot.authorized_item_set_hash)
  then raise exception using errcode='55000',message='Access authorization replay mismatch';end if;
  return pg_catalog.jsonb_build_object('authorization_id',v_auth.authorization_id,'kind',v_auth.fulfillment_authorization_kind,'item_set_revision',v_auth.authorized_item_set_revision::text,'item_set_serialization_version',v_auth.item_set_serialization_version,'expected_entries',v_auth.authorized_expected_entry_count,'idempotent',true);
 end if;
 if v_order.fulfillment_authorization_id is not null or v_order.authorized_item_set_revision is not null
  or exists(select 1 from public.access_order_fulfillments where order_id=v_order.id and authorization_id is not null)
  or exists(select 1 from public.access_entries where order_id=v_order.id)
  or exists(select 1 from public.access_email_delivery_attempts where order_id=v_order.id) then
  raise exception using errcode='55000',message='Access authorization predecessor is inconsistent';end if;
 insert into public.access_order_fulfillment_authorizations(order_id,source_type,local_id,event_id,fulfillment_authorization_kind,fulfillment_authorized_at,
 actor_kind,fulfillment_authorized_by,fulfillment_authorization_reference,payment_attempt_id,
 manual_confirmed_amount_minor,manual_currency,manual_confirmed_at,manual_reconciliation_evidence_reference,courtesy_reason_code,courtesy_reason_text,
 authorized_item_set_revision,item_set_serialization_version,authorized_item_count,authorized_commercial_unit_count,authorized_stock_unit_count,authorized_expected_entry_count,authorized_total_amount_minor,authorized_currency,authorized_item_set_hash)
 values(v_order.id,v_order.source_type,v_order.local_id,v_order.event_id,'MANUAL_TRANSFER_CONFIRMED',v_now,'EVENT_OWNER',p_authenticated_principal,v_reference,null,
 p_confirmed_amount_minor,p_currency,p_confirmed_at,p_evidence_reference,null,null,
 v_order.item_set_revision,v_snapshot.item_set_serialization_version,v_snapshot.authorized_item_count,v_snapshot.authorized_commercial_unit_count,v_snapshot.authorized_stock_unit_count,v_snapshot.authorized_expected_entry_count,v_snapshot.authorized_total_amount_minor,v_snapshot.authorized_currency,v_snapshot.authorized_item_set_hash)
 returning authorization_id into v_id;
 -- The authorization row and the two parent pin fields are one transaction.
 update public.access_orders set fulfillment_authorization_id=v_id,authorized_item_set_revision=item_set_revision where id=v_order.id;
 return pg_catalog.jsonb_build_object('authorization_id',v_id,'kind','MANUAL_TRANSFER_CONFIRMED','item_set_revision',v_order.item_set_revision::text,'item_set_serialization_version',v_snapshot.item_set_serialization_version,'expected_entries',v_snapshot.authorized_expected_entry_count,'idempotent',false);
end;$body$;
$function_6$;
 select coalesce(v_final_functions,'{}'::jsonb)||coalesce(pg_catalog.jsonb_object_agg(p.oid::regprocedure::text,pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.pg_get_functiondef(p.oid),'UTF8')),'hex')),'{}'::jsonb)
 into v_final_functions from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['authorize_access_order_manual_transfer']::text[]);
 execute $function_7$
create function public.authorize_access_order_courtesy(p_order_id uuid,p_event_id uuid,p_authenticated_principal uuid,p_expected_item_set_revision bigint,p_courtesy_reason_code text,p_courtesy_reason_text text) returns jsonb
language plpgsql volatile security definer set search_path='' as $body$
declare
 v_order public.access_orders%rowtype;v_p public.payment_attempts%rowtype;v_auth public.access_order_fulfillment_authorizations%rowtype;
 v_snapshot record;v_count integer;v_now timestamptz;v_id uuid;v_reference text;v_existing boolean;
begin
 if p_order_id is null or p_expected_item_set_revision is null or p_expected_item_set_revision<0 or p_event_id is null or p_authenticated_principal is null then
  raise exception using errcode='22023',message='Invalid access authorization request';end if;
 if p_courtesy_reason_code is null or p_courtesy_reason_code not in('ORGANIZER_ALLOCATION','SPONSOR_ALLOCATION','STAFF_GUEST','CUSTOMER_SUPPORT_REPLACEMENT','PROMOTIONAL_COMP','OTHER')
  or p_courtesy_reason_text is null or pg_catalog.octet_length(p_courtesy_reason_text) not between 1 and 1024 or pg_catalog.btrim(p_courtesy_reason_text)='' or p_courtesy_reason_text ~ '[[:cntrl:]]'
 then raise exception using errcode='22023',message='Invalid courtesy reason';end if;
 select * into v_order from public.access_orders where id=p_order_id for update;
 if not found then raise exception using errcode='P0002',message='Access order not found';end if;
 if v_order.item_set_revision<>p_expected_item_set_revision or v_order.status not in('pending_payment','paid') or v_order.source_type<>'event' or v_order.event_id is distinct from p_event_id or v_order.order_source not in('courtesy','organizer_allocation','support_replacement') then
  raise exception using errcode='55000',message='Access order is ineligible for this authorization';
 end if;
 perform 1 from public.payment_attempts where order_id=v_order.id order by id for update;
 if exists(select 1 from public.payment_attempts where order_id=v_order.id) then raise exception using errcode='55000',message='Human authorization conflicts with payment evidence';end if;
 perform 1 from public.event_panel_users where event_id=v_order.event_id and auth_user_id=p_authenticated_principal and role='owner' for share;
 if not found then raise exception using errcode='42501',message='Event owner authorization required';end if;
 perform 1 from public.access_ticket_types t where exists(select 1 from public.access_order_items i where i.order_id=v_order.id and i.access_ticket_type_id=t.id) order by t.id for share;
 perform 1 from public.access_stock_limits s where s.access_date=v_order.access_date and exists(select 1 from public.access_order_items i where i.order_id=v_order.id and i.access_ticket_type_id=s.access_ticket_type_id) order by s.access_ticket_type_id,s.access_date for share;
 select * into v_auth from public.access_order_fulfillment_authorizations where order_id=v_order.id for update;
 v_existing:=found;
 perform 1 from public.access_order_items where order_id=v_order.id order by id for update;
 perform 1 from public.access_stock_reservations where order_id=v_order.id order by access_ticket_type_id,access_date,id for update;
 select * into v_snapshot from public.access_order_authorization_snapshot(v_order.id);
 if v_snapshot.authorized_total_amount_minor<>v_order.amount_gs or v_snapshot.authorized_currency<>v_order.currency then
  raise exception using errcode='55000',message='Access order commercial total mismatch';end if;
 if exists(select 1 from public.access_order_items i left join public.access_stock_limits s on s.access_ticket_type_id=i.access_ticket_type_id and s.access_date=v_order.access_date
  where i.order_id=v_order.id and(s.access_ticket_type_id is null or row(s.source_type,s.local_id,s.event_id) is distinct from row(v_order.source_type,v_order.local_id,v_order.event_id)
   or s.stock_mode not in('limited','unlimited') or(s.stock_mode='limited' and not exists(
    select 1 from public.access_stock_reservations r where r.order_id=v_order.id and r.order_item_id=i.id))))
 then raise exception using errcode='55000',message='Access authorization requires explicit aligned stock';end if;
 v_now:=pg_catalog.clock_timestamp();
 if exists(select 1 from public.access_stock_reservations r left join public.access_order_items i on i.id=r.order_item_id and i.order_id=v_order.id
  where r.order_id=v_order.id and(i.id is null or r.access_ticket_type_id is distinct from i.access_ticket_type_id or r.quantity is distinct from i.stock_units
   or row(r.source_type,r.local_id,r.event_id,r.access_date) is distinct from row(v_order.source_type,v_order.local_id,v_order.event_id,v_order.access_date)
   or not(r.status='consumed' or(r.status='reserved' and r.expires_at>v_now))))
 then raise exception using errcode='55000',message='Access authorization stock predecessor mismatch';end if;

 v_reference:='origin:'||v_order.order_source||':'||v_order.origin_idempotency_key;
 if v_existing then
  if v_order.fulfillment_authorization_id is distinct from v_auth.authorization_id or v_order.authorized_item_set_revision is distinct from v_auth.authorized_item_set_revision
   or v_auth.authorized_item_set_revision<>v_order.item_set_revision or v_auth.fulfillment_authorization_kind<>'COURTESY_AUTHORIZED'
   or v_auth.fulfillment_authorization_reference is distinct from v_reference
   or v_auth.actor_kind<>'EVENT_OWNER' or v_auth.fulfillment_authorized_by is distinct from p_authenticated_principal
   or v_auth.payment_attempt_id is distinct from null::uuid
   or row(v_auth.courtesy_reason_code,v_auth.courtesy_reason_text) is distinct from row(p_courtesy_reason_code,p_courtesy_reason_text)
   or row(v_auth.item_set_serialization_version,v_auth.authorized_item_count,v_auth.authorized_commercial_unit_count,v_auth.authorized_stock_unit_count,v_auth.authorized_expected_entry_count,v_auth.authorized_total_amount_minor,v_auth.authorized_currency,v_auth.authorized_item_set_hash)
    is distinct from row(v_snapshot.item_set_serialization_version,v_snapshot.authorized_item_count,v_snapshot.authorized_commercial_unit_count,v_snapshot.authorized_stock_unit_count,v_snapshot.authorized_expected_entry_count,v_snapshot.authorized_total_amount_minor,v_snapshot.authorized_currency,v_snapshot.authorized_item_set_hash)
  then raise exception using errcode='55000',message='Access authorization replay mismatch';end if;
  return pg_catalog.jsonb_build_object('authorization_id',v_auth.authorization_id,'kind',v_auth.fulfillment_authorization_kind,'item_set_revision',v_auth.authorized_item_set_revision::text,'item_set_serialization_version',v_auth.item_set_serialization_version,'expected_entries',v_auth.authorized_expected_entry_count,'idempotent',true);
 end if;
 if v_order.fulfillment_authorization_id is not null or v_order.authorized_item_set_revision is not null
  or exists(select 1 from public.access_order_fulfillments where order_id=v_order.id and authorization_id is not null)
  or exists(select 1 from public.access_entries where order_id=v_order.id)
  or exists(select 1 from public.access_email_delivery_attempts where order_id=v_order.id) then
  raise exception using errcode='55000',message='Access authorization predecessor is inconsistent';end if;
 insert into public.access_order_fulfillment_authorizations(order_id,source_type,local_id,event_id,fulfillment_authorization_kind,fulfillment_authorized_at,
 actor_kind,fulfillment_authorized_by,fulfillment_authorization_reference,payment_attempt_id,
 manual_confirmed_amount_minor,manual_currency,manual_confirmed_at,manual_reconciliation_evidence_reference,courtesy_reason_code,courtesy_reason_text,
 authorized_item_set_revision,item_set_serialization_version,authorized_item_count,authorized_commercial_unit_count,authorized_stock_unit_count,authorized_expected_entry_count,authorized_total_amount_minor,authorized_currency,authorized_item_set_hash)
 values(v_order.id,v_order.source_type,v_order.local_id,v_order.event_id,'COURTESY_AUTHORIZED',v_now,'EVENT_OWNER',p_authenticated_principal,v_reference,null,
 null,null,null,null,p_courtesy_reason_code,p_courtesy_reason_text,
 v_order.item_set_revision,v_snapshot.item_set_serialization_version,v_snapshot.authorized_item_count,v_snapshot.authorized_commercial_unit_count,v_snapshot.authorized_stock_unit_count,v_snapshot.authorized_expected_entry_count,v_snapshot.authorized_total_amount_minor,v_snapshot.authorized_currency,v_snapshot.authorized_item_set_hash)
 returning authorization_id into v_id;
 -- The authorization row and the two parent pin fields are one transaction.
 update public.access_orders set fulfillment_authorization_id=v_id,authorized_item_set_revision=item_set_revision where id=v_order.id;
 return pg_catalog.jsonb_build_object('authorization_id',v_id,'kind','COURTESY_AUTHORIZED','item_set_revision',v_order.item_set_revision::text,'item_set_serialization_version',v_snapshot.item_set_serialization_version,'expected_entries',v_snapshot.authorized_expected_entry_count,'idempotent',false);
end;$body$;
$function_7$;
 select coalesce(v_final_functions,'{}'::jsonb)||coalesce(pg_catalog.jsonb_object_agg(p.oid::regprocedure::text,pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.pg_get_functiondef(p.oid),'UTF8')),'hex')),'{}'::jsonb)
 into v_final_functions from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['authorize_access_order_courtesy']::text[]);
 execute $function_8$create or replace function public.reconcile_access_order_fulfillment(
  p_order_id uuid,
  p_payment_attempt_id uuid,
  p_reconcile_lease_token uuid default null,
  p_reconcile_lease_epoch bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.access_orders%rowtype;
  v_authorization public.access_order_fulfillment_authorizations%rowtype;
  v_gate_fulfillment_found boolean;
  v_gate_authorization_found boolean;
  v_gate_error text;
  v_gate_snapshot record;
  v_attempt public.payment_attempts%rowtype;
  v_fulfillment public.access_order_fulfillments%rowtype;
  v_now timestamptz;
  v_approved_count integer := 0;
  v_approved_attempt_id uuid;
  v_approved_provider text;
  v_approved_provider_operation text;
  v_item_count integer := 0;
  v_expected_entries_bigint bigint := 0;
  v_expected_entries integer := 0;
  v_reservation_count integer := 0;
  v_consumed_reservation_count integer := 0;
  v_existing_entries_before integer := 0;
  v_inserted_entries integer := 0;
  v_total_entries integer := 0;
  v_missing_expected_entries integer := 0;
  v_unexpected_entries integer := 0;
  v_sent_count integer := 0;
  v_valid_sent_count integer := 0;
  v_not_sent_count integer := 0;
  v_failed_count integer := 0;
  v_email_status_count integer := 0;
  v_max_email_sent_at timestamptz;
  v_was_initialized boolean := false;
  v_should_increment_attempt boolean := false;
  v_insert_failed boolean := false;
  v_was_complete boolean := false;
  v_release_owned_lease boolean := false;
  v_processing_delivery_found boolean := false;
  v_post_complete_review_error_code text;
  v_result_status text;
  v_result_error_code text;
begin
  if p_order_id is null
    or p_payment_attempt_id is null
    or ((p_reconcile_lease_token is null)
      <> (p_reconcile_lease_epoch is null))
    or (p_reconcile_lease_epoch is not null
      and p_reconcile_lease_epoch < 1) then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'error', pg_catalog.jsonb_build_object('code', 'invalid_request', 'message', 'Invalid request')
    );
  end if;

  select *
  into v_order
  from public.access_orders
  where access_orders.id = p_order_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'error', pg_catalog.jsonb_build_object('code', 'order_not_found', 'message', 'Order not found')
    );
  end if;

  -- 051 authority gate: all business failures precede durable writes. The
  -- parent mutex stabilizes read-only lease inspection until the binding.
  if v_order.status <> 'paid' then
    return pg_catalog.jsonb_build_object('ok',false,'order_id',v_order.id,'public_ref',v_order.public_ref,
      'error',pg_catalog.jsonb_build_object('code','order_not_paid','message','Order is not paid'));
  end if;
  perform 1 from public.payment_attempts where order_id=v_order.id order by id for update;
  select * into v_attempt from public.payment_attempts where order_id=v_order.id and id=p_payment_attempt_id;
  if not found then
    return pg_catalog.jsonb_build_object('ok',false,'order_id',v_order.id,'public_ref',v_order.public_ref,
      'error',pg_catalog.jsonb_build_object('code','payment_attempt_not_found','message','Payment attempt not found'));
  end if;
  perform 1 from public.access_ticket_types t where exists(select 1 from public.access_order_items i where i.order_id=v_order.id and i.access_ticket_type_id=t.id) order by t.id for share;
  perform 1 from public.access_stock_limits s where s.access_date=v_order.access_date and exists(select 1 from public.access_order_items i where i.order_id=v_order.id and i.access_ticket_type_id=s.access_ticket_type_id) order by s.access_ticket_type_id,s.access_date for share;
  select * into v_authorization from public.access_order_fulfillment_authorizations where order_id=v_order.id for update;
  v_gate_authorization_found:=found;
  select * into v_fulfillment from public.access_order_fulfillments where order_id=v_order.id for update;
  v_gate_fulfillment_found:=found;
  perform 1 from public.access_order_items where order_id=v_order.id order by id for update;
  perform 1 from public.access_stock_reservations where order_id=v_order.id order by access_ticket_type_id,access_date,id for update;
  if p_reconcile_lease_token is not null and(not v_gate_fulfillment_found
    or v_fulfillment.reconcile_lease_token is distinct from p_reconcile_lease_token
    or v_fulfillment.reconcile_lease_epoch is distinct from p_reconcile_lease_epoch
    or v_fulfillment.reconcile_lease_expires_at is null
    or v_fulfillment.reconcile_lease_expires_at<=pg_catalog.clock_timestamp()) then
    return pg_catalog.jsonb_build_object('ok',false,'order_id',v_order.id,'payment_attempt_id',p_payment_attempt_id,'public_ref',v_order.public_ref,
      'error',pg_catalog.jsonb_build_object('code','stale_lease','message','Stale lease'));
  end if;
  begin
    if(v_gate_authorization_found and(
      v_order.fulfillment_authorization_id is distinct from v_authorization.authorization_id
      or v_order.authorized_item_set_revision is distinct from v_authorization.authorized_item_set_revision
      or v_order.item_set_revision is distinct from v_authorization.authorized_item_set_revision
      or(v_gate_fulfillment_found and v_fulfillment.authorization_id is not null and v_fulfillment.authorization_id<>v_authorization.authorization_id)))
      or(not v_gate_authorization_found and(v_order.fulfillment_authorization_id is not null or v_order.authorized_item_set_revision is not null
        or(v_gate_fulfillment_found and v_fulfillment.authorization_id is not null))) then
      return pg_catalog.jsonb_build_object('ok',false,'order_id',v_order.id,'public_ref',v_order.public_ref,
        'error',pg_catalog.jsonb_build_object('code','authorization_revision_mismatch','message','Access authorization revision mismatch'));
    end if;
    if v_gate_authorization_found then
      select * into v_gate_snapshot from public.access_order_authorization_snapshot(v_order.id);
      if row(v_authorization.item_set_serialization_version,v_authorization.authorized_item_count,v_authorization.authorized_commercial_unit_count,v_authorization.authorized_stock_unit_count,v_authorization.authorized_expected_entry_count,v_authorization.authorized_total_amount_minor,v_authorization.authorized_currency,v_authorization.authorized_item_set_hash)
        is distinct from row(v_gate_snapshot.item_set_serialization_version,v_gate_snapshot.authorized_item_count,v_gate_snapshot.authorized_commercial_unit_count,v_gate_snapshot.authorized_stock_unit_count,v_gate_snapshot.authorized_expected_entry_count,v_gate_snapshot.authorized_total_amount_minor,v_gate_snapshot.authorized_currency,v_gate_snapshot.authorized_item_set_hash) then
        return pg_catalog.jsonb_build_object('ok',false,'order_id',v_order.id,'public_ref',v_order.public_ref,
          'error',pg_catalog.jsonb_build_object('code','authorization_hash_mismatch','message','Access authorization item hash mismatch'));
      end if;
    end if;
    if not exists(select 1 from public.access_order_fulfillment_authorizations where order_id=v_order.id)
      and(v_order.source_type<>'local' or v_order.order_source is distinct from 'electronic_checkout'
       or v_order.fulfillment_authorization_id is not null or v_order.authorized_item_set_revision is not null
       or(v_gate_fulfillment_found and v_fulfillment.authorization_id is not null)) then
      raise exception using errcode='55000',message='Local authorization bridge is ineligible';
    end if;
    if v_attempt.status<>'approved' then raise exception using errcode='55000',message='Approved payment attempt mismatch';end if;
    perform public.authorize_access_order_approved_payment(v_order.id,v_order.item_set_revision);
    if(public.access_order_current_eligibility(v_order.id,case when v_gate_fulfillment_found and v_fulfillment.issued_entries>0 then 'REPAIR' else 'ISSUE' end)->>'eligible')::boolean is not true then
      raise exception using errcode='55000',message='Current issuance authorization is ineligible';
    end if;
    select * into v_authorization from public.access_order_fulfillment_authorizations where order_id=v_order.id;
    if p_reconcile_lease_token is not null and v_fulfillment.reconcile_lease_expires_at<=pg_catalog.clock_timestamp() then
      raise exception using errcode='P0001',message='M051_STALE_LEASE';
    end if;
    if not found or v_authorization.payment_attempt_id is distinct from p_payment_attempt_id
      or(v_gate_fulfillment_found and(v_fulfillment.expected_entries is distinct from v_authorization.authorized_expected_entry_count
       or v_fulfillment.approved_payment_attempt_id is distinct from v_authorization.payment_attempt_id
       or(v_fulfillment.authorization_id is not null and v_fulfillment.authorization_id<>v_authorization.authorization_id))) then
      raise exception using errcode='55000',message='Fulfillment authorization mismatch';
    end if;
    if v_gate_fulfillment_found and v_fulfillment.authorization_id is null then
      update public.access_order_fulfillments set authorization_id=v_authorization.authorization_id where order_id=v_order.id;
    end if;
    select * into v_order from public.access_orders where id=p_order_id;
  exception
    when lock_not_available or serialization_failure or deadlock_detected then raise;
    when others then
      get stacked diagnostics v_gate_error=message_text;
      if sqlstate='P0001' and v_gate_error='M051_STALE_LEASE' then
        return pg_catalog.jsonb_build_object('ok',false,'order_id',v_order.id,'payment_attempt_id',p_payment_attempt_id,'public_ref',v_order.public_ref,
          'error',pg_catalog.jsonb_build_object('code','stale_lease','message','Stale lease'));
      end if;
      return pg_catalog.jsonb_build_object('ok',false,'order_id',v_order.id,'payment_attempt_id',p_payment_attempt_id,'public_ref',v_order.public_ref,
        'error',pg_catalog.jsonb_build_object('code','authorization_mismatch','message','Access authorization is invalid'));
  end;

  if p_reconcile_lease_token is not null then
    select *
    into v_fulfillment
    from public.access_order_fulfillments
    where access_order_fulfillments.order_id = v_order.id
    for update;

    v_now := pg_catalog.clock_timestamp();
    if not found
      or v_fulfillment.reconcile_lease_token
        is distinct from p_reconcile_lease_token
      or v_fulfillment.reconcile_lease_epoch
        is distinct from p_reconcile_lease_epoch
      or v_fulfillment.reconcile_lease_expires_at is null
      or v_fulfillment.reconcile_lease_expires_at <= v_now then
      return pg_catalog.jsonb_build_object(
        'ok', false,
        'order_id', v_order.id,
        'payment_attempt_id', p_payment_attempt_id,
        'public_ref', v_order.public_ref,
        'error', pg_catalog.jsonb_build_object('code', 'stale_lease', 'message', 'Stale lease')
      );
    end if;
  end if;


  if v_order.status <> 'paid' then
    if p_reconcile_lease_token is not null then
      update public.access_order_fulfillments
      set
        reconcile_lease_token = null,
        reconcile_lease_expires_at = null,
        updated_at = v_now
      where order_id = v_order.id;
    end if;

    return pg_catalog.jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'public_ref', v_order.public_ref,
      'error', pg_catalog.jsonb_build_object('code', 'order_not_paid', 'message', 'Order is not paid')
    );
  end if;
  perform 1
  from public.payment_attempts
  where payment_attempts.order_id = v_order.id
  order by payment_attempts.id
  for update;

  select count(*)::integer
  into v_approved_count
  from public.payment_attempts
  where payment_attempts.order_id = v_order.id
    and payment_attempts.status = 'approved';

  if v_approved_count = 1 then
    select
      payment_attempts.id,
      payment_attempts.provider,
      payment_attempts.provider_operation
    into
      v_approved_attempt_id,
      v_approved_provider,
      v_approved_provider_operation
    from public.payment_attempts
    where payment_attempts.order_id = v_order.id
      and payment_attempts.status = 'approved';
  end if;

  v_now := pg_catalog.clock_timestamp();


  select *
  into v_attempt
  from public.payment_attempts
  where payment_attempts.id = p_payment_attempt_id
    and payment_attempts.order_id = v_order.id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'public_ref', v_order.public_ref,
      'error', pg_catalog.jsonb_build_object(
        'code', 'payment_attempt_not_found',
        'message', 'Payment attempt not found'
      )
    );
  end if;

  if v_attempt.order_id is distinct from v_order.id then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'payment_attempt_id', v_attempt.id,
      'public_ref', v_order.public_ref,
      'error', pg_catalog.jsonb_build_object(
        'code', 'payment_attempt_order_mismatch',
        'message', 'Payment attempt does not belong to order'
      )
    );
  end if;
  select *
  into v_fulfillment
  from public.access_order_fulfillments
  where access_order_fulfillments.order_id = v_order.id
  for update;

  if not found then
    if p_reconcile_lease_token is not null then
      return pg_catalog.jsonb_build_object(
        'ok', false,
        'order_id', v_order.id,
        'payment_attempt_id', v_attempt.id,
        'public_ref', v_order.public_ref,
        'error', pg_catalog.jsonb_build_object('code', 'stale_lease', 'message', 'Stale lease')
      );
    end if;
    if v_approved_count = 0
      or (
        v_approved_count = 1
        and v_approved_attempt_id is distinct from v_attempt.id
      )
      or (
        v_approved_count > 1
        and v_attempt.status <> 'approved'
      ) then
      return pg_catalog.jsonb_build_object(
        'ok', false,
        'order_id', v_order.id,
        'payment_attempt_id', v_attempt.id,
        'public_ref', v_order.public_ref,
        'error', pg_catalog.jsonb_build_object(
          'code', case
            when v_approved_count <> 1
              then 'multiple_approved_payment_attempts'
            else 'fulfillment_attempt_mismatch'
          end,
          'message', 'Approved payment attempt set is invalid'
        )
      );
    end if;


    select
      count(*)::integer,
      coalesce(sum(
        access_order_items.quantity::bigint
        * access_order_items.entries_per_unit::bigint
      ), 0)
    into v_item_count, v_expected_entries_bigint
    from public.access_order_items
    where access_order_items.order_id = v_order.id;

    if v_expected_entries_bigint > 2147483647 then
      return pg_catalog.jsonb_build_object(
        'ok', false,
        'order_id', v_order.id,
        'payment_attempt_id', v_attempt.id,
        'public_ref', v_order.public_ref,
        'error', pg_catalog.jsonb_build_object(
          'code', 'entries_count_overflow',
          'message', 'Entries count overflow'
        )
      );
    end if;

    v_expected_entries := v_expected_entries_bigint::integer;

    select count(*)::integer
    into v_total_entries
    from public.access_entries
    where access_entries.order_id = v_order.id;

    insert into public.access_order_fulfillments (
      order_id,
      authorization_id,
      approved_payment_attempt_id,
      expected_entries,
      issued_entries,
      issuance_status,
      issuance_attempt_count,
      issuance_last_attempt_at,
      issuance_next_attempt_at,
      issuance_last_error_code,
      issuance_last_error_at,
      issuance_review_status,
      issuance_review_error_code,
      issuance_review_error_at,
      email_status,
      email_generation,
      email_next_attempt_at,
      email_sent_at,
      email_last_error_code,
      email_last_error_at,
      email_provider_message_id,
      created_at,
      updated_at
    )
    values (
      v_order.id,
      v_authorization.authorization_id,
      v_attempt.id,
      v_expected_entries,
      v_total_entries,
      case
        when v_item_count = 0 then 'manual_review'
        when v_total_entries > v_expected_entries then 'manual_review'
        when v_total_entries = v_expected_entries and v_expected_entries > 0 then 'complete'
        when v_total_entries = 0 then 'pending'
        else 'partial'
      end,
      1,
      v_now,
      case
        when v_item_count > 0 and v_total_entries < v_expected_entries then v_now
        else null
      end,
      case
        when v_item_count = 0 then 'items_not_found'
        when v_total_entries > v_expected_entries then 'entries_count_mismatch'
        else null
      end,
      case
        when v_item_count = 0 or v_total_entries > v_expected_entries then v_now
        else null
      end,
      'none',
      null,
      null,
      'pending',
      1,
      case
        when v_item_count > 0
          and v_total_entries = v_expected_entries
          and v_expected_entries > 0 then v_now
        else null
      end,
      null,
      null,
      null,
      null,
      v_now,
      v_now
    )
    on conflict (order_id) do nothing
    returning * into v_fulfillment;

    if found then
      v_was_initialized := true;
    else
      select *
      into v_fulfillment
      from public.access_order_fulfillments
      where access_order_fulfillments.order_id = v_order.id
      for update;

      if not found then
        return pg_catalog.jsonb_build_object(
          'ok', false,
          'order_id', v_order.id,
          'payment_attempt_id', v_attempt.id,
          'public_ref', v_order.public_ref,
          'retryable', true,
          'error', pg_catalog.jsonb_build_object(
            'code', 'concurrency_conflict',
            'message', 'Concurrency conflict'
          )
        );
      end if;
    end if;
  end if;
  v_now := pg_catalog.clock_timestamp();

  if p_reconcile_lease_token is not null then
    if v_fulfillment.reconcile_lease_token
        is distinct from p_reconcile_lease_token
      or v_fulfillment.reconcile_lease_epoch
        is distinct from p_reconcile_lease_epoch
      or v_fulfillment.reconcile_lease_expires_at is null
      or v_fulfillment.reconcile_lease_expires_at <= v_now then
      return pg_catalog.jsonb_build_object(
        'ok', false,
        'order_id', v_order.id,
        'payment_attempt_id', v_attempt.id,
        'public_ref', v_order.public_ref,
        'error', pg_catalog.jsonb_build_object('code', 'stale_lease', 'message', 'Stale lease')
      );
    end if;
    v_release_owned_lease := true;
  end if;

  v_was_complete := v_fulfillment.issuance_status = 'complete'
    and not v_was_initialized;

  if v_was_complete then
    perform 1
    from public.access_email_delivery_attempts
    where access_email_delivery_attempts.order_id = v_order.id
      and access_email_delivery_attempts.generation = v_fulfillment.email_generation
      and access_email_delivery_attempts.status = 'processing'
    order by access_email_delivery_attempts.created_at, access_email_delivery_attempts.id
    limit 1
    for update;
    v_processing_delivery_found := found;
  end if;

  if v_approved_count <> 1 then
    if v_was_complete then
      v_post_complete_review_error_code := 'multiple_approved_payment_attempts';
    else
    update public.access_order_fulfillments
    set
      issuance_status = 'manual_review',
      issuance_next_attempt_at = null,
      issuance_last_error_code = 'multiple_approved_payment_attempts',
      issuance_last_error_at = v_now,
      email_status = 'pending',
      email_next_attempt_at = null,
      email_sent_at = null,
      email_last_error_code = null,
      email_last_error_at = null,
      email_provider_message_id = null,
      reconcile_lease_token = case
        when v_release_owned_lease then null
        else reconcile_lease_token
      end,
      reconcile_lease_expires_at = case
        when v_release_owned_lease then null
        else reconcile_lease_expires_at
      end,
      updated_at = v_now
    where order_id = v_order.id;

    return pg_catalog.jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'payment_attempt_id', v_attempt.id,
      'public_ref', v_order.public_ref,
      'error', pg_catalog.jsonb_build_object(
        'code', 'multiple_approved_payment_attempts',
        'message', 'Order does not have exactly one approved payment attempt'
      )
    );
    end if;
  end if;

  if v_approved_attempt_id is distinct from v_attempt.id
    or v_fulfillment.approved_payment_attempt_id
      is distinct from v_approved_attempt_id then
    if v_was_complete then
      if v_post_complete_review_error_code is null then
        v_post_complete_review_error_code := 'fulfillment_attempt_mismatch';
      end if;
    else
    update public.access_order_fulfillments
    set
      issuance_status = 'manual_review',
      issuance_next_attempt_at = null,
      issuance_last_error_code = 'fulfillment_attempt_mismatch',
      issuance_last_error_at = v_now,
      email_status = 'pending',
      email_next_attempt_at = null,
      email_sent_at = null,
      email_last_error_code = null,
      email_last_error_at = null,
      email_provider_message_id = null,
      reconcile_lease_token = case
        when v_release_owned_lease then null
        else reconcile_lease_token
      end,
      reconcile_lease_expires_at = case
        when v_release_owned_lease then null
        else reconcile_lease_expires_at
      end,
      updated_at = v_now
    where order_id = v_order.id;

    return pg_catalog.jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'payment_attempt_id', v_attempt.id,
      'public_ref', v_order.public_ref,
      'error', pg_catalog.jsonb_build_object(
        'code', 'fulfillment_attempt_mismatch',
        'message', 'Fulfillment payment attempt mismatch'
      )
    );
    end if;
  end if;

  if v_approved_provider <> 'bancard'
    or v_approved_provider_operation <> 'single_buy' then
    if v_was_complete then
      if v_post_complete_review_error_code is null then
        v_post_complete_review_error_code := 'unsupported_approved_provider';
      end if;
    else
    update public.access_order_fulfillments
    set
      issuance_status = 'manual_review',
      issuance_next_attempt_at = null,
      issuance_last_error_code = 'unsupported_approved_provider',
      issuance_last_error_at = v_now,
      email_status = 'pending',
      email_next_attempt_at = null,
      email_sent_at = null,
      email_last_error_code = null,
      email_last_error_at = null,
      email_provider_message_id = null,
      reconcile_lease_token = case
        when v_release_owned_lease then null
        else reconcile_lease_token
      end,
      reconcile_lease_expires_at = case
        when v_release_owned_lease then null
        else reconcile_lease_expires_at
      end,
      updated_at = v_now
    where order_id = v_order.id;

    return pg_catalog.jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'payment_attempt_id', v_attempt.id,
      'public_ref', v_order.public_ref,
      'error', pg_catalog.jsonb_build_object(
        'code', 'unsupported_approved_provider',
        'message', 'Approved payment provider is unsupported'
      )
    );
    end if;
  end if;

  if v_fulfillment.issuance_status = 'manual_review' and not v_was_initialized then
    if v_release_owned_lease then
      update public.access_order_fulfillments
      set
        reconcile_lease_token = null,
        reconcile_lease_expires_at = null,
        updated_at = v_now
      where order_id = v_order.id;
    end if;

    return pg_catalog.jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'payment_attempt_id', v_attempt.id,
      'public_ref', v_order.public_ref,
      'expected_entries', v_fulfillment.expected_entries,
      'existing_entries_before', v_fulfillment.issued_entries,
      'inserted_entries', 0,
      'total_entries', v_fulfillment.issued_entries,
      'idempotent', true,
      'error', pg_catalog.jsonb_build_object(
        'code', v_fulfillment.issuance_last_error_code,
        'message', 'Fulfillment requires manual review'
      )
    );
  end if;

  v_should_increment_attempt := not v_was_initialized
    and v_fulfillment.issuance_status in ('pending', 'partial');

  perform 1
  from public.access_order_items
  where access_order_items.order_id = v_order.id
  order by access_order_items.id
  for update;

  select
    count(*)::integer,
    coalesce(sum(
      access_order_items.quantity::bigint
      * access_order_items.entries_per_unit::bigint
    ), 0)
  into v_item_count, v_expected_entries_bigint
  from public.access_order_items
  where access_order_items.order_id = v_order.id;

  if v_expected_entries_bigint > 2147483647 then
    if v_was_complete then
      if v_post_complete_review_error_code is null then
        v_post_complete_review_error_code := 'entries_count_overflow';
      end if;
      v_expected_entries := v_fulfillment.expected_entries;
    else
    v_now := pg_catalog.clock_timestamp();
    update public.access_order_fulfillments
    set
      issuance_status = 'manual_review',
      issuance_next_attempt_at = null,
      issuance_last_error_code = 'entries_count_overflow',
      issuance_last_error_at = v_now,
      email_status = 'pending',
      email_next_attempt_at = null,
      email_sent_at = null,
      email_last_error_code = null,
      email_last_error_at = null,
      email_provider_message_id = null,
      reconcile_lease_token = case
        when v_release_owned_lease then null
        else reconcile_lease_token
      end,
      reconcile_lease_expires_at = case
        when v_release_owned_lease then null
        else reconcile_lease_expires_at
      end,
      updated_at = v_now
    where order_id = v_order.id;

    return pg_catalog.jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'payment_attempt_id', v_attempt.id,
      'public_ref', v_order.public_ref,
      'error', pg_catalog.jsonb_build_object(
        'code', 'entries_count_overflow',
        'message', 'Entries count overflow'
      )
    );
    end if;
  else
    v_expected_entries := v_expected_entries_bigint::integer;
  end if;

  perform 1
  from public.access_stock_reservations
  where access_stock_reservations.order_id = v_order.id
  order by
    access_stock_reservations.access_ticket_type_id,
    access_stock_reservations.access_date,
    access_stock_reservations.id
  for update;

  select
    count(*)::integer,
    count(*) filter (where access_stock_reservations.status = 'consumed')::integer
  into v_reservation_count, v_consumed_reservation_count
  from public.access_stock_reservations
  where access_stock_reservations.order_id = v_order.id;

  perform 1
  from public.access_entries
  where access_entries.order_id = v_order.id
  order by access_entries.order_item_id, access_entries.unit_index, access_entries.id
  for update;
  v_now := pg_catalog.clock_timestamp();

  if v_release_owned_lease and (
    v_fulfillment.reconcile_lease_token
      is distinct from p_reconcile_lease_token
    or v_fulfillment.reconcile_lease_epoch
      is distinct from p_reconcile_lease_epoch
    or v_fulfillment.reconcile_lease_expires_at is null
    or v_fulfillment.reconcile_lease_expires_at <= v_now
  ) then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'payment_attempt_id', v_attempt.id,
      'public_ref', v_order.public_ref,
      'error', pg_catalog.jsonb_build_object('code', 'stale_lease', 'message', 'Stale lease')
    );
  end if;


  select count(*)::integer
  into v_existing_entries_before
  from public.access_entries
  where access_entries.order_id = v_order.id;

  if v_expected_entries_bigint <= 2147483647 then
    select count(*)::integer
    into v_missing_expected_entries
    from public.access_order_items as order_items
    cross join lateral pg_catalog.generate_series(
      1,
      order_items.quantity * order_items.entries_per_unit
    ) as generated_unit(unit_index)
    where order_items.order_id = v_order.id
      and not exists (
        select 1
        from public.access_entries
        where access_entries.order_item_id = order_items.id
          and access_entries.unit_index = generated_unit.unit_index
      );

  else
    v_missing_expected_entries := 0;
  end if;

  select count(*)::integer
  into v_unexpected_entries
  from public.access_entries as existing_entry
  where existing_entry.order_id = v_order.id
    and not exists (
      select 1
      from public.access_order_items as order_items
      where order_items.order_id = v_order.id
        and order_items.id = existing_entry.order_item_id
        and existing_entry.unit_index::bigint between 1
          and order_items.quantity::bigint * order_items.entries_per_unit::bigint
    );

  if v_fulfillment.issuance_review_status = 'manual_review' then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'payment_attempt_id', v_attempt.id,
      'public_ref', v_order.public_ref,
      'expected_entries', v_fulfillment.expected_entries,
      'existing_entries_before', v_existing_entries_before,
      'inserted_entries', 0,
      'total_entries', v_existing_entries_before,
      'idempotent', true,
      'error', pg_catalog.jsonb_build_object(
        'code', v_fulfillment.issuance_review_error_code,
        'message', 'Completed issuance requires manual review'
      )
    );
  end if;

  if v_was_complete then
    if v_post_complete_review_error_code is null then
      v_post_complete_review_error_code := case
        when v_item_count = 0 then 'items_not_found'
        when v_reservation_count > 0
          and v_consumed_reservation_count <> v_reservation_count
          then 'stock_not_consumed'
        when v_expected_entries <= 0
          or v_existing_entries_before <> v_expected_entries
          or v_missing_expected_entries <> 0
          or v_unexpected_entries <> 0
          or v_fulfillment.expected_entries <> v_expected_entries
          or v_fulfillment.issued_entries <> v_existing_entries_before
          then 'entries_count_mismatch'
        else null
      end;
    end if;

    if v_post_complete_review_error_code is not null then
      update public.access_order_fulfillments
      set
        expected_entries = case
          when v_item_count > 0 and v_expected_entries > 0 then v_expected_entries
          else expected_entries
        end,
        issued_entries = v_existing_entries_before,
        issuance_status = 'complete',
        issuance_next_attempt_at = null,
        issuance_last_error_code = null,
        issuance_last_error_at = null,
        issuance_review_status = 'manual_review',
        issuance_review_error_code = v_post_complete_review_error_code,
        issuance_review_error_at = v_now,
        reconcile_lease_token = case
          when v_release_owned_lease
            and not v_processing_delivery_found
            and v_fulfillment.email_status <> 'processing' then null
          else reconcile_lease_token
        end,
        reconcile_lease_expires_at = case
          when v_release_owned_lease
            and not v_processing_delivery_found
            and v_fulfillment.email_status <> 'processing' then null
          else reconcile_lease_expires_at
        end,
        updated_at = v_now
      where order_id = v_order.id;

      return pg_catalog.jsonb_build_object(
        'ok', false,
        'order_id', v_order.id,
        'payment_attempt_id', v_attempt.id,
        'public_ref', v_order.public_ref,
        'expected_entries', case
          when v_item_count > 0 and v_expected_entries > 0 then v_expected_entries
          else v_fulfillment.expected_entries
        end,
        'existing_entries_before', v_existing_entries_before,
        'inserted_entries', 0,
        'total_entries', v_existing_entries_before,
        'idempotent', true,
        'error', pg_catalog.jsonb_build_object(
          'code', v_post_complete_review_error_code,
          'message', 'Completed issuance requires manual review'
        )
      );
    end if;

    return pg_catalog.jsonb_build_object(
      'ok', true,
      'status', 'issued',
      'delivery_authority', 'durable',
      'authorization_id', v_authorization.authorization_id,
      'order_id', v_order.id,
      'payment_attempt_id', v_attempt.id,
      'public_ref', v_order.public_ref,
      'expected_entries', v_expected_entries,
      'existing_entries_before', v_existing_entries_before,
      'inserted_entries', 0,
      'total_entries', v_existing_entries_before,
      'idempotent', true
    );
  end if;

  if v_item_count = 0 then
    update public.access_order_fulfillments
    set
      expected_entries = 0,
      issued_entries = v_existing_entries_before,
      issuance_status = 'manual_review',
      issuance_attempt_count = issuance_attempt_count
        + case when v_should_increment_attempt then 1 else 0 end,
      issuance_last_attempt_at = case
        when v_should_increment_attempt then v_now else issuance_last_attempt_at
      end,
      issuance_next_attempt_at = null,
      issuance_last_error_code = 'items_not_found',
      issuance_last_error_at = v_now,
      email_status = 'pending',
      email_next_attempt_at = null,
      email_sent_at = null,
      email_last_error_code = null,
      email_last_error_at = null,
      email_provider_message_id = null,
      reconcile_lease_token = case
        when v_release_owned_lease then null else reconcile_lease_token
      end,
      reconcile_lease_expires_at = case
        when v_release_owned_lease then null else reconcile_lease_expires_at
      end,
      updated_at = v_now
    where order_id = v_order.id;

    return pg_catalog.jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'payment_attempt_id', v_attempt.id,
      'public_ref', v_order.public_ref,
      'expected_entries', 0,
      'existing_entries_before', v_existing_entries_before,
      'inserted_entries', 0,
      'total_entries', v_existing_entries_before,
      'idempotent', true,
      'error', pg_catalog.jsonb_build_object('code', 'items_not_found', 'message', 'Order items not found')
    );
  end if;

  if v_reservation_count > 0
    and v_consumed_reservation_count <> v_reservation_count then
    update public.access_order_fulfillments
    set
      expected_entries = v_expected_entries,
      issued_entries = v_existing_entries_before,
      issuance_status = 'manual_review',
      issuance_attempt_count = issuance_attempt_count
        + case when v_should_increment_attempt then 1 else 0 end,
      issuance_last_attempt_at = case
        when v_should_increment_attempt then v_now else issuance_last_attempt_at
      end,
      issuance_next_attempt_at = null,
      issuance_last_error_code = 'stock_not_consumed',
      issuance_last_error_at = v_now,
      email_status = 'pending',
      email_next_attempt_at = null,
      email_sent_at = null,
      email_last_error_code = null,
      email_last_error_at = null,
      email_provider_message_id = null,
      reconcile_lease_token = case
        when v_release_owned_lease then null else reconcile_lease_token
      end,
      reconcile_lease_expires_at = case
        when v_release_owned_lease then null else reconcile_lease_expires_at
      end,
      updated_at = v_now
    where order_id = v_order.id;

    return pg_catalog.jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'payment_attempt_id', v_attempt.id,
      'public_ref', v_order.public_ref,
      'expected_entries', v_expected_entries,
      'existing_entries_before', v_existing_entries_before,
      'inserted_entries', 0,
      'total_entries', v_existing_entries_before,
      'idempotent', true,
      'error', pg_catalog.jsonb_build_object('code', 'stock_not_consumed', 'message', 'Stock is not consumed')
    );
  end if;

  if v_existing_entries_before > v_expected_entries
    or v_unexpected_entries > 0 then
    update public.access_order_fulfillments
    set
      expected_entries = v_expected_entries,
      issued_entries = v_existing_entries_before,
      issuance_status = 'manual_review',
      issuance_attempt_count = issuance_attempt_count
        + case when v_should_increment_attempt then 1 else 0 end,
      issuance_last_attempt_at = case
        when v_should_increment_attempt then v_now else issuance_last_attempt_at
      end,
      issuance_next_attempt_at = null,
      issuance_last_error_code = 'entries_count_mismatch',
      issuance_last_error_at = v_now,
      email_status = 'pending',
      email_next_attempt_at = null,
      email_sent_at = null,
      email_last_error_code = null,
      email_last_error_at = null,
      email_provider_message_id = null,
      reconcile_lease_token = case
        when v_release_owned_lease then null else reconcile_lease_token
      end,
      reconcile_lease_expires_at = case
        when v_release_owned_lease then null else reconcile_lease_expires_at
      end,
      updated_at = v_now
    where order_id = v_order.id;

    return pg_catalog.jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'payment_attempt_id', v_attempt.id,
      'public_ref', v_order.public_ref,
      'expected_entries', v_expected_entries,
      'existing_entries_before', v_existing_entries_before,
      'inserted_entries', 0,
      'total_entries', v_existing_entries_before,
      'idempotent', true,
      'error', pg_catalog.jsonb_build_object(
        'code', 'entries_count_mismatch',
        'message', 'Entries count mismatch'
      )
    );
  end if;

  begin
    insert into public.access_entries (
      order_id,
      order_item_id,
      access_ticket_type_id,
      unit_index,
      attendee_name,
      attendee_last_name,
      attendee_email,
      attendee_phone,
      attendee_document,
      access_date
    )
    select
      v_order.id,
      order_items.id,
      order_items.access_ticket_type_id,
      generated_unit.unit_index,
      v_order.buyer_name,
      v_order.buyer_last_name,
      v_order.buyer_email,
      v_order.buyer_phone,
      v_order.buyer_document,
      v_order.access_date
    from public.access_order_items as order_items
    cross join lateral pg_catalog.generate_series(
      1,
      order_items.quantity * order_items.entries_per_unit
    ) as generated_unit(unit_index)
    where order_items.order_id = v_order.id
      and not exists (
        select 1
        from public.access_entries as existing_entry
        where existing_entry.order_item_id = order_items.id
          and existing_entry.unit_index = generated_unit.unit_index
      )
    on conflict (order_item_id, unit_index) do nothing;

    get diagnostics v_inserted_entries = row_count;
  exception
    when deadlock_detected or serialization_failure then
      raise;
    when others then
      v_insert_failed := true;
      v_inserted_entries := 0;
  end;

  select count(*)::integer
  into v_total_entries
  from public.access_entries
  where access_entries.order_id = v_order.id;

  select count(*)::integer
  into v_missing_expected_entries
  from public.access_order_items as order_items
  cross join lateral pg_catalog.generate_series(
    1,
    order_items.quantity * order_items.entries_per_unit
  ) as generated_unit(unit_index)
  where order_items.order_id = v_order.id
    and not exists (
      select 1
      from public.access_entries
      where access_entries.order_item_id = order_items.id
        and access_entries.unit_index = generated_unit.unit_index
    );

  select count(*)::integer
  into v_unexpected_entries
  from public.access_entries as existing_entry
  where existing_entry.order_id = v_order.id
    and not exists (
      select 1
      from public.access_order_items as order_items
      where order_items.order_id = v_order.id
        and order_items.id = existing_entry.order_item_id
        and existing_entry.unit_index::bigint between 1
          and order_items.quantity::bigint * order_items.entries_per_unit::bigint
    );

  if v_missing_expected_entries > 0 or v_unexpected_entries > 0 then
    v_result_status := 'manual_review';
    v_result_error_code := 'entries_count_mismatch';
  elsif v_total_entries = v_expected_entries then
    v_result_status := 'complete';
    v_result_error_code := null;
  elsif v_total_entries = 0 then
    v_result_status := 'pending';
    v_result_error_code := case
      when v_insert_failed then 'entry_insert_failed' else 'entries_count_mismatch'
    end;
  elsif v_total_entries < v_expected_entries then
    v_result_status := 'partial';
    v_result_error_code := case
      when v_insert_failed then 'entry_insert_failed' else 'entries_count_mismatch'
    end;
  else
    v_result_status := 'manual_review';
    v_result_error_code := 'entries_count_mismatch';
  end if;

  if v_result_status = 'complete' and not v_was_complete then
    select
      count(*) filter (where access_entries.email_status = 'sent')::integer,
      count(*) filter (
        where access_entries.email_status = 'sent'
          and access_entries.email_sent_at is not null
      )::integer,
      count(*) filter (where access_entries.email_status = 'not_sent')::integer,
      count(*) filter (where access_entries.email_status = 'failed')::integer,
      count(distinct access_entries.email_status)::integer,
      max(access_entries.email_sent_at)
    into
      v_sent_count,
      v_valid_sent_count,
      v_not_sent_count,
      v_failed_count,
      v_email_status_count,
      v_max_email_sent_at
    from public.access_entries
    where access_entries.order_id = v_order.id;
  end if;

  update public.access_order_fulfillments
  set
    expected_entries = v_expected_entries,
    issued_entries = v_total_entries,
    issuance_status = v_result_status,
    issuance_attempt_count = issuance_attempt_count
      + case when v_should_increment_attempt then 1 else 0 end,
    issuance_last_attempt_at = case
      when v_should_increment_attempt then v_now else issuance_last_attempt_at
    end,
    issuance_next_attempt_at = case
      when v_result_status in ('pending', 'partial') then v_now
      else null
    end,
    issuance_last_error_code = case
      when v_result_status = 'complete' then null
      else v_result_error_code
    end,
    issuance_last_error_at = case
      when v_result_status = 'complete' then null
      else v_now
    end,
    email_status = case
      when v_result_status <> 'complete' then 'pending'
      when v_was_complete then email_status
      when p_reconcile_lease_token is null and not v_was_initialized then 'pending'
      when v_sent_count > 0 and v_valid_sent_count <> v_sent_count then 'manual_review'
      when v_email_status_count > 1 then 'manual_review'
      when v_sent_count = v_total_entries and v_total_entries > 0 then 'sent'
      when v_not_sent_count = v_total_entries and v_total_entries > 0 then 'pending'
      when v_failed_count > 0 then 'manual_review'
      else 'manual_review'
    end,
    email_next_attempt_at = case
      when v_result_status <> 'complete' then null
      when v_was_complete then email_next_attempt_at
      when p_reconcile_lease_token is null and not v_was_initialized then v_now
      when v_not_sent_count = v_total_entries and v_total_entries > 0 then v_now
      else null
    end,
    email_sent_at = case
      when v_result_status <> 'complete' then null
      when v_was_complete then email_sent_at
      when p_reconcile_lease_token is null and not v_was_initialized then null
      when v_sent_count = v_total_entries
        and v_valid_sent_count = v_sent_count
        and v_total_entries > 0 then v_max_email_sent_at
      else null
    end,
    email_last_error_code = case
      when v_result_status <> 'complete' then null
      when v_was_complete then email_last_error_code
      when p_reconcile_lease_token is null and not v_was_initialized then null
      when v_sent_count > 0 and v_valid_sent_count <> v_sent_count
        then 'legacy_sent_without_timestamp'
      when v_email_status_count > 1 then 'legacy_email_mixed_state'
      when v_failed_count > 0 then 'legacy_email_failed_ambiguous'
      when v_sent_count = v_total_entries or v_not_sent_count = v_total_entries then null
      else 'legacy_email_mixed_state'
    end,
    email_last_error_at = case
      when v_result_status <> 'complete' then null
      when v_was_complete then email_last_error_at
      when p_reconcile_lease_token is null and not v_was_initialized then null
      when (
        (v_sent_count > 0 and v_valid_sent_count <> v_sent_count)
        or v_email_status_count > 1
        or v_failed_count > 0
        or not (v_sent_count = v_total_entries or v_not_sent_count = v_total_entries)
      ) then v_now
      else null
    end,
    email_provider_message_id = case
      when v_result_status <> 'complete' then null
      when v_was_complete then email_provider_message_id
      when p_reconcile_lease_token is null and not v_was_initialized then null
      else null
    end,
    reconcile_lease_token = case
      when v_release_owned_lease then null else reconcile_lease_token
    end,
    reconcile_lease_expires_at = case
      when v_release_owned_lease then null else reconcile_lease_expires_at
    end,
    updated_at = v_now
  where order_id = v_order.id;

  if v_insert_failed then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'payment_attempt_id', v_attempt.id,
      'public_ref', v_order.public_ref,
      'expected_entries', v_expected_entries,
      'existing_entries_before', v_existing_entries_before,
      'inserted_entries', 0,
      'total_entries', v_total_entries,
      'idempotent', v_existing_entries_before = v_total_entries,
      'error', pg_catalog.jsonb_build_object(
        'code', 'entry_insert_failed',
        'message', 'Access entry insert failed'
      )
    );
  end if;

  if v_result_status <> 'complete' then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'payment_attempt_id', v_attempt.id,
      'public_ref', v_order.public_ref,
      'expected_entries', v_expected_entries,
      'existing_entries_before', v_existing_entries_before,
      'inserted_entries', v_inserted_entries,
      'total_entries', v_total_entries,
      'idempotent', v_inserted_entries = 0,
      'error', pg_catalog.jsonb_build_object(
        'code', 'entries_count_mismatch',
        'message', 'Entries count mismatch'
      )
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'status', 'issued',
    'delivery_authority', 'durable',
    'authorization_id', v_authorization.authorization_id,
    'order_id', v_order.id,
    'payment_attempt_id', v_attempt.id,
    'public_ref', v_order.public_ref,
    'expected_entries', v_expected_entries,
    'existing_entries_before', v_existing_entries_before,
    'inserted_entries', v_inserted_entries,
    'total_entries', v_total_entries,
    'idempotent', v_inserted_entries = 0
  );
exception
  when lock_not_available or deadlock_detected or serialization_failure then
    raise;
  when others then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'error', pg_catalog.jsonb_build_object('code', 'internal_error', 'message', 'Internal error')
    );
end;
$$;$function_8$;
 select coalesce(v_final_functions,'{}'::jsonb)||coalesce(pg_catalog.jsonb_object_agg(p.oid::regprocedure::text,pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.pg_get_functiondef(p.oid),'UTF8')),'hex')),'{}'::jsonb)
 into v_final_functions from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['reconcile_access_order_fulfillment']::text[]);
 execute $function_9$create or replace function public.claim_access_fulfillment_batch(
  p_reconcile_lease_token uuid,
  p_limit integer default 25,
  p_lease_seconds integer default 300
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz;
  v_parent_ids uuid[]:=array[]::uuid[];
  v_unbound_ids uuid[]:=array[]::uuid[];
  v_parent public.access_orders%rowtype;
  v_parent_candidate record;
  v_payment public.payment_attempts%rowtype;
  v_snapshot record;
  v_approved_count integer;
  v_claim_clock timestamptz;
  v_claim_epoch bigint;
  v_claim_ids uuid[] := array[]::uuid[];
  v_stale record;
  v_processing public.access_email_delivery_attempts%rowtype;
  v_claim record;
  v_items jsonb := '[]'::jsonb;
  v_claimed_count integer := 0;
begin
  if p_reconcile_lease_token is null
    or p_limit is null or p_limit < 1 or p_limit > 100
    or p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 900 then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'error', pg_catalog.jsonb_build_object('code', 'invalid_request', 'message', 'Invalid request')
    );
  end if;
  -- Serialize first claims and lost-response replays for the same token.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'access-fulfillment-batch:' || p_reconcile_lease_token::text,
      0
    )
  );


  -- Acquire every admitted parent before any child lock. All later branches
  -- are restricted to these parent IDs; SKIP LOCKED is only discovery.
  for v_parent_candidate in
   select o.id,exists(select 1 from public.access_order_fulfillments f
    where f.order_id=o.id and f.reconcile_lease_token=p_reconcile_lease_token) as must_wait
   from public.access_orders o
   where o.source_type='local' and o.local_id is not null and o.event_id is null and o.order_source='electronic_checkout'
    and(o.status='paid' or exists(select 1 from public.access_order_fulfillments f where f.order_id=o.id and f.approved_payment_attempt_id is not null))
   order by o.id
  loop
   -- Replay parents cannot be skipped: the exact still-live token set must
   -- survive another trusted writer temporarily holding its order mutex.
   -- Both mandatory and new parents are acquired in this one UUID order.
   if v_parent_candidate.must_wait then
    select * into v_parent from public.access_orders where id=v_parent_candidate.id for update;
   else
    select * into v_parent from public.access_orders where id=v_parent_candidate.id for update skip locked;
   end if;
   if found and v_parent.source_type='local' and v_parent.local_id is not null
    and v_parent.event_id is null and v_parent.order_source='electronic_checkout' then
    v_parent_ids:=pg_catalog.array_append(v_parent_ids,v_parent.id);
   end if;
  end loop;
  perform 1 from public.payment_attempts where order_id=any(v_parent_ids) order by order_id,id for update;
  perform 1 from public.access_ticket_types t where exists(select 1 from public.access_order_items i where i.order_id=any(v_parent_ids) and i.access_ticket_type_id=t.id) order by t.id for share;
  perform 1 from public.access_stock_limits s where exists(select 1 from public.access_order_items i join public.access_orders o on o.id=i.order_id where i.order_id=any(v_parent_ids) and i.access_ticket_type_id=s.access_ticket_type_id and o.access_date=s.access_date) order by s.access_ticket_type_id,s.access_date for share;
  perform 1 from public.access_order_fulfillment_authorizations where order_id=any(v_parent_ids) order by order_id for share;
  perform 1 from public.access_order_fulfillments where order_id=any(v_parent_ids) order by order_id for update;
  perform 1 from public.access_order_items where order_id=any(v_parent_ids) order by order_id,id for update;
  perform 1 from public.access_stock_reservations where order_id=any(v_parent_ids) order by order_id,access_ticket_type_id,access_date,id for update;
  perform 1 from public.access_entries where order_id=any(v_parent_ids) order by order_id,order_item_id,unit_index,id for update;
  for v_parent in select * from public.access_orders where id=any(v_parent_ids) order by id loop
   if v_parent.source_type<>'local' or v_parent.status<>'paid' or v_parent.order_source is distinct from 'electronic_checkout'
    or v_parent.fulfillment_authorization_id is not null or v_parent.authorized_item_set_revision is not null
    or exists(select 1 from public.access_order_fulfillment_authorizations where order_id=v_parent.id)
    or exists(select 1 from public.access_entries where order_id=v_parent.id)
    or exists(select 1 from public.access_email_delivery_attempts where order_id=v_parent.id) then continue;end if;
   begin
    select count(*) into v_approved_count from public.payment_attempts where order_id=v_parent.id and status='approved';
    select * into v_payment from public.payment_attempts where order_id=v_parent.id and status='approved';
    if not found or v_approved_count<>1 or v_payment.provider<>'bancard' or v_payment.provider_operation<>'single_buy' or v_payment.provider_response_code is distinct from '00'
     or row(v_payment.source_type,v_payment.local_id,v_payment.event_id,v_payment.access_date,v_payment.amount_gs,v_payment.currency)
      is distinct from row(v_parent.source_type,v_parent.local_id,v_parent.event_id,v_parent.access_date,v_parent.amount_gs,v_parent.currency)
     or v_payment.provider_amount_text is distinct from v_parent.amount_gs::text||'.00' or v_payment.confirmed_at is null or not pg_catalog.isfinite(v_payment.confirmed_at)
     or v_payment.last_error is not null or v_payment.manual_review_reason is not null then continue;end if;
    select * into v_snapshot from public.access_order_authorization_snapshot(v_parent.id);
    if v_snapshot.authorized_total_amount_minor<>v_parent.amount_gs or v_snapshot.authorized_currency<>v_parent.currency then continue;end if;
    if exists(select 1 from public.access_order_items i left join public.access_stock_limits s on s.access_ticket_type_id=i.access_ticket_type_id and s.access_date=v_parent.access_date
     where i.order_id=v_parent.id and(s.access_ticket_type_id is null or row(s.source_type,s.local_id,s.event_id) is distinct from row(v_parent.source_type,v_parent.local_id,v_parent.event_id)
      or(s.stock_mode='limited' and not exists(select 1 from public.access_stock_reservations r where r.order_id=v_parent.id and r.order_item_id=i.id)))) then continue;end if;
    if exists(select 1 from public.access_stock_reservations r left join public.access_order_items i on i.id=r.order_item_id and i.order_id=v_parent.id
     where r.order_id=v_parent.id and(i.id is null or r.access_ticket_type_id is distinct from i.access_ticket_type_id or r.quantity is distinct from i.stock_units
      or row(r.source_type,r.local_id,r.event_id,r.access_date) is distinct from row(v_parent.source_type,v_parent.local_id,v_parent.event_id,v_parent.access_date) or r.status<>'consumed')) then continue;end if;
    v_unbound_ids:=pg_catalog.array_append(v_unbound_ids,v_parent.id);
   exception when lock_not_available or serialization_failure or deadlock_detected then raise;
    when others then continue;
   end;
  end loop;

  -- Recover expired leases before discovery or selection. The wall clock is
  -- captured only after each fulfillment and processing attempt are locked.
  for v_stale in
    select
      fulfillment.order_id,
      fulfillment.issuance_status,
      fulfillment.email_status,
      fulfillment.email_generation,
      fulfillment.reconcile_lease_expires_at
    from public.access_order_fulfillments as fulfillment
    where fulfillment.order_id=any(v_parent_ids)
      and(fulfillment.authorization_id is not null or fulfillment.order_id=any(v_unbound_ids))
      and fulfillment.reconcile_lease_token is not null
      and fulfillment.reconcile_lease_expires_at <= pg_catalog.clock_timestamp()
    order by fulfillment.reconcile_lease_expires_at, fulfillment.order_id
    for update
  loop
    v_now := pg_catalog.clock_timestamp();
    if v_stale.reconcile_lease_expires_at > v_now then
      continue;
    end if;

    select *
    into v_processing
    from public.access_email_delivery_attempts
    where access_email_delivery_attempts.order_id = v_stale.order_id
      and access_email_delivery_attempts.generation = v_stale.email_generation
      and access_email_delivery_attempts.status = 'processing'
    order by access_email_delivery_attempts.created_at, access_email_delivery_attempts.id
    limit 1
    for update;

    v_now := pg_catalog.clock_timestamp();
    if v_stale.reconcile_lease_expires_at > v_now then
      continue;
    end if;

    if found then
      update public.access_email_delivery_attempts
      set
        status = 'ambiguous',
        error_code = 'worker_lease_expired',
        finished_at = null
      where id = v_processing.id;

      if v_now < v_processing.idempotency_expires_at then
        update public.access_order_fulfillments
        set
          email_status = 'failed',
          email_next_attempt_at = v_now,
          email_sent_at = null,
          email_last_error_code = 'worker_lease_expired',
          email_last_error_at = v_now,
          email_provider_message_id = null,
          reconcile_lease_token = null,
          reconcile_lease_expires_at = null,
          updated_at = v_now
        where order_id = v_stale.order_id;
      else
        update public.access_order_fulfillments
        set
          email_status = 'manual_review',
          email_next_attempt_at = null,
          email_sent_at = null,
          email_last_error_code = 'ambiguous_idempotency_window_expired',
          email_last_error_at = v_now,
          email_provider_message_id = null,
          reconcile_lease_token = null,
          reconcile_lease_expires_at = null,
          updated_at = v_now
        where order_id = v_stale.order_id;
      end if;
    elsif v_stale.email_status = 'processing' then
      update public.access_order_fulfillments
      set
        email_status = 'manual_review',
        email_next_attempt_at = null,
        email_sent_at = null,
        email_last_error_code = 'processing_attempt_missing',
        email_last_error_at = v_now,
        email_provider_message_id = null,
        reconcile_lease_token = null,
        reconcile_lease_expires_at = null,
        updated_at = v_now
      where order_id = v_stale.order_id;
    else
      update public.access_order_fulfillments
      set
        reconcile_lease_token = null,
        reconcile_lease_expires_at = null,
        updated_at = v_now
      where order_id = v_stale.order_id;
    end if;
  end loop;

  v_now := pg_catalog.clock_timestamp();


  if exists (
    select 1
    from public.access_orders
    where access_orders.status = 'paid'
      and access_orders.id=any(v_parent_ids)
      and(access_orders.fulfillment_authorization_id is not null or access_orders.id=any(v_unbound_ids))
      and exists (
        select 1
        from public.payment_attempts
        where payment_attempts.order_id = access_orders.id
          and payment_attempts.status = 'approved'
      )
      and (
        select coalesce(sum(
          access_order_items.quantity::bigint
          * access_order_items.entries_per_unit::bigint
        ), 0)
        from public.access_order_items
        where access_order_items.order_id = access_orders.id
      ) > 2147483647
  ) then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'error', pg_catalog.jsonb_build_object(
        'code', 'entries_count_overflow',
        'message', 'Entries count overflow'
      )
    );
  end if;

  with
  approved_ranked as (
    select
      payment_attempts.order_id,
      payment_attempts.id as payment_attempt_id,
      payment_attempts.provider,
      payment_attempts.provider_operation,
      count(*) over (partition by payment_attempts.order_id)::integer as approved_count,
      row_number() over (
        partition by payment_attempts.order_id
        order by
          payment_attempts.confirmed_at asc nulls last,
          payment_attempts.attempt_number asc,
          payment_attempts.id asc
      ) as approved_rank
    from public.payment_attempts
    join public.access_orders
      on access_orders.id = payment_attempts.order_id
    where access_orders.status = 'paid'
      and access_orders.id=any(v_parent_ids)
      and(access_orders.fulfillment_authorization_id is not null or access_orders.id=any(v_unbound_ids))
      and payment_attempts.status = 'approved'
  ),
  approved_selected as (
    select
      order_id, payment_attempt_id, approved_count, provider, provider_operation
    from approved_ranked
    where approved_rank = 1
  ),
  item_totals as (
    select
      access_order_items.order_id,
      count(*)::integer as item_count,
      coalesce(sum(
        access_order_items.quantity::bigint
        * access_order_items.entries_per_unit::bigint
      ), 0) as expected_entries
    from public.access_order_items
    group by access_order_items.order_id
  ),
  entry_totals as (
    select
      access_entries.order_id,
      count(*)::integer as issued_entries,
      count(*) filter (where access_entries.email_status = 'sent')::integer as sent_count,
      count(*) filter (
        where access_entries.email_status = 'sent'
          and access_entries.email_sent_at is not null
      )::integer as valid_sent_count,
      count(*) filter (where access_entries.email_status = 'not_sent')::integer as not_sent_count,
      count(*) filter (where access_entries.email_status = 'failed')::integer as failed_count,
      count(distinct access_entries.email_status)::integer as email_status_count,
      count(*) filter (
        where access_entries.unit_index::bigint
          > access_order_items.quantity::bigint * access_order_items.entries_per_unit::bigint
      )::integer
        as invalid_unit_count,
      max(access_entries.email_sent_at) as max_email_sent_at
    from public.access_entries
    join public.access_order_items
      on access_order_items.id
        = access_entries.order_item_id
    group by access_entries.order_id
  ),
  classified as (
    select
      access_orders.id as order_id,
      access_orders.fulfillment_authorization_id as authorization_id,
      approved_selected.payment_attempt_id,
      approved_selected.approved_count,
      coalesce(item_totals.item_count, 0) as item_count,
      coalesce(item_totals.expected_entries, 0) as expected_entries,
      coalesce(entry_totals.issued_entries, 0) as issued_entries,
      coalesce(entry_totals.sent_count, 0) as sent_count,
      coalesce(entry_totals.valid_sent_count, 0) as valid_sent_count,
      coalesce(entry_totals.not_sent_count, 0) as not_sent_count,
      coalesce(entry_totals.failed_count, 0) as failed_count,
      coalesce(entry_totals.email_status_count, 0) as email_status_count,
      coalesce(entry_totals.invalid_unit_count, 0)
        as invalid_unit_count,
      entry_totals.max_email_sent_at,
      case
        when approved_selected.approved_count > 1 then 'manual_review'
        when approved_selected.provider <> 'bancard'
          or approved_selected.provider_operation <> 'single_buy'
          then 'manual_review'
        when coalesce(item_totals.item_count, 0) = 0 then 'manual_review'
        when coalesce(entry_totals.invalid_unit_count, 0) > 0
          then 'manual_review'
        when coalesce(entry_totals.issued_entries, 0) > coalesce(item_totals.expected_entries, 0)
          then 'manual_review'
        when coalesce(entry_totals.issued_entries, 0) = coalesce(item_totals.expected_entries, 0)
          and coalesce(item_totals.expected_entries, 0) > 0 then 'complete'
        when coalesce(entry_totals.issued_entries, 0) = 0 then 'pending'
        else 'partial'
      end as issuance_status,
      case
        when approved_selected.approved_count > 1 then 'multiple_approved_payment_attempts'
        when approved_selected.provider <> 'bancard'
          or approved_selected.provider_operation <> 'single_buy'
          then 'unsupported_approved_provider'
        when coalesce(item_totals.item_count, 0) = 0 then 'items_not_found'
        when coalesce(entry_totals.invalid_unit_count, 0) > 0
          then 'entries_count_mismatch'
        when coalesce(entry_totals.issued_entries, 0) > coalesce(item_totals.expected_entries, 0)
          then 'entries_count_mismatch'
        when coalesce(entry_totals.issued_entries, 0) > 0
          and coalesce(entry_totals.issued_entries, 0) < coalesce(item_totals.expected_entries, 0)
          then 'backfill_partial_entries'
        else null
      end as issuance_error_code
    from public.access_orders
    join approved_selected on approved_selected.order_id = access_orders.id
    left join item_totals on item_totals.order_id = access_orders.id
    left join entry_totals on entry_totals.order_id = access_orders.id
    where access_orders.status = 'paid'
      and access_orders.id=any(v_parent_ids)
      and(access_orders.fulfillment_authorization_id is not null or access_orders.id=any(v_unbound_ids))
      and not exists (
        select 1
        from public.access_order_fulfillments
        where access_order_fulfillments.order_id = access_orders.id
      )
  )
  insert into public.access_order_fulfillments (
    order_id,
    authorization_id,
    approved_payment_attempt_id,
    expected_entries,
    issued_entries,
    issuance_status,
    issuance_attempt_count,
    issuance_last_attempt_at,
    issuance_next_attempt_at,
    issuance_last_error_code,
    issuance_last_error_at,
    issuance_review_status,
    issuance_review_error_code,
    issuance_review_error_at,
    email_status,
    email_generation,
    email_next_attempt_at,
    email_sent_at,
    email_last_error_code,
    email_last_error_at,
    email_provider_message_id,
    created_at,
    updated_at
  )
  select
    classified.order_id,
    classified.authorization_id,
    classified.payment_attempt_id,
    classified.expected_entries::integer,
    classified.issued_entries,
    classified.issuance_status,
    0,
    null,
    case when classified.issuance_status in ('pending', 'partial') then v_now else null end,
    classified.issuance_error_code,
    case when classified.issuance_error_code is not null then v_now else null end,
    'none',
    null,
    null,
    case
      when classified.issuance_status <> 'complete' then 'pending'
      when classified.sent_count > 0 and classified.valid_sent_count <> classified.sent_count
        then 'manual_review'
      when classified.email_status_count > 1 then 'manual_review'
      when classified.sent_count = classified.issued_entries and classified.issued_entries > 0
        then 'sent'
      when classified.not_sent_count = classified.issued_entries and classified.issued_entries > 0
        then 'pending'
      when classified.failed_count > 0 then 'manual_review'
      else 'manual_review'
    end,
    1,
    case
      when classified.issuance_status = 'complete'
        and classified.not_sent_count = classified.issued_entries
        and classified.issued_entries > 0 then v_now
      else null
    end,
    case
      when classified.issuance_status = 'complete'
        and classified.sent_count = classified.issued_entries
        and classified.valid_sent_count = classified.sent_count
        and classified.issued_entries > 0 then classified.max_email_sent_at
      else null
    end,
    case
      when classified.issuance_status <> 'complete' then null
      when classified.sent_count > 0 and classified.valid_sent_count <> classified.sent_count
        then 'legacy_sent_without_timestamp'
      when classified.email_status_count > 1 then 'legacy_email_mixed_state'
      when classified.failed_count > 0 then 'legacy_email_failed_ambiguous'
      when classified.sent_count = classified.issued_entries
        or classified.not_sent_count = classified.issued_entries then null
      else 'legacy_email_mixed_state'
    end,
    case
      when classified.issuance_status = 'complete' and (
        (classified.sent_count > 0 and classified.valid_sent_count <> classified.sent_count)
        or classified.email_status_count > 1
        or classified.failed_count > 0
        or not (
          classified.sent_count = classified.issued_entries
          or classified.not_sent_count = classified.issued_entries
        )
      ) then v_now
      else null
    end,
    null,
    v_now,
    v_now
  from classified
  on conflict (order_id) do nothing;

  -- Synchronize only compatibility rows that have never entered the durable
  -- delivery-attempt protocol and have no active lease.
  with entry_state as (
    select
      access_entries.order_id,
      count(*)::integer as entry_count,
      count(*) filter (where access_entries.email_status = 'sent')::integer as sent_count,
      count(*) filter (
        where access_entries.email_status = 'sent'
          and access_entries.email_sent_at is not null
      )::integer as valid_sent_count,
      count(*) filter (where access_entries.email_status = 'not_sent')::integer as not_sent_count,
      count(*) filter (where access_entries.email_status = 'failed')::integer as failed_count,
      count(distinct access_entries.email_status)::integer as email_status_count,
      max(access_entries.email_sent_at) as max_email_sent_at
    from public.access_entries
    group by access_entries.order_id
  )
  update public.access_order_fulfillments as fulfillment
  set
    email_status = case
      when entry_state.sent_count > 0
        and entry_state.valid_sent_count <> entry_state.sent_count then 'manual_review'
      when entry_state.email_status_count > 1 then 'manual_review'
      when entry_state.sent_count = entry_state.entry_count then 'sent'
      when entry_state.not_sent_count = entry_state.entry_count then 'pending'
      when entry_state.failed_count > 0 then 'manual_review'
      else 'manual_review'
    end,
    email_next_attempt_at = case
      when entry_state.not_sent_count = entry_state.entry_count then v_now
      else null
    end,
    email_sent_at = case
      when entry_state.sent_count = entry_state.entry_count
        and entry_state.valid_sent_count = entry_state.sent_count
        then entry_state.max_email_sent_at
      else null
    end,
    email_last_error_code = case
      when entry_state.sent_count > 0
        and entry_state.valid_sent_count <> entry_state.sent_count
        then 'legacy_sent_without_timestamp'
      when entry_state.email_status_count > 1 then 'legacy_email_mixed_state'
      when entry_state.failed_count > 0 then 'legacy_email_failed_ambiguous'
      when entry_state.sent_count = entry_state.entry_count
        or entry_state.not_sent_count = entry_state.entry_count then null
      else 'legacy_email_mixed_state'
    end,
    email_last_error_at = case
      when entry_state.sent_count = entry_state.entry_count
        and entry_state.valid_sent_count = entry_state.sent_count then null
      when entry_state.not_sent_count = entry_state.entry_count then null
      else v_now
    end,
    email_provider_message_id = null,
    reconcile_lease_token = null,
    reconcile_lease_expires_at = null,
    updated_at = v_now
  from entry_state
  where fulfillment.order_id=any(v_parent_ids)
      and(fulfillment.authorization_id is not null or fulfillment.order_id=any(v_unbound_ids))
      and fulfillment.order_id = entry_state.order_id
    and fulfillment.issuance_status = 'complete'
    and fulfillment.issuance_review_status = 'none'
    and fulfillment.email_status <> 'sent'
    and entry_state.entry_count > 0
    and fulfillment.reconcile_lease_token is null
    and fulfillment.email_preclaim_terminal_request_hash is null
    and not exists (
      select 1
      from public.access_email_delivery_attempts
      where access_email_delivery_attempts.order_id = fulfillment.order_id
    );
  -- Re-lock every row for this token after discovery. This catches a lease
  -- that expired while discovery waited and makes the replay set deterministic.
  for v_stale in
    select
      fulfillment.order_id,
      fulfillment.issuance_status,
      fulfillment.email_status,
      fulfillment.email_generation,
      fulfillment.reconcile_lease_expires_at
    from public.access_order_fulfillments as fulfillment
    where fulfillment.order_id=any(v_parent_ids)
      and(fulfillment.authorization_id is not null or fulfillment.order_id=any(v_unbound_ids))
      and fulfillment.reconcile_lease_token = p_reconcile_lease_token
    order by fulfillment.order_id
    for update
  loop
    v_now := pg_catalog.clock_timestamp();
    if v_stale.reconcile_lease_expires_at > v_now then
      continue;
    end if;

    select *
    into v_processing
    from public.access_email_delivery_attempts
    where access_email_delivery_attempts.order_id = v_stale.order_id
      and access_email_delivery_attempts.generation = v_stale.email_generation
      and access_email_delivery_attempts.status = 'processing'
    order by access_email_delivery_attempts.created_at, access_email_delivery_attempts.id
    limit 1
    for update;

    v_now := pg_catalog.clock_timestamp();
    if v_stale.reconcile_lease_expires_at > v_now then
      continue;
    end if;

    if found then
      update public.access_email_delivery_attempts
      set
        status = 'ambiguous',
        error_code = 'worker_lease_expired',
        finished_at = null
      where id = v_processing.id;

      if v_now < v_processing.idempotency_expires_at then
        update public.access_order_fulfillments
        set
          email_status = 'failed',
          email_next_attempt_at = v_now,
          email_sent_at = null,
          email_last_error_code = 'worker_lease_expired',
          email_last_error_at = v_now,
          email_provider_message_id = null,
          reconcile_lease_token = null,
          reconcile_lease_expires_at = null,
          updated_at = v_now
        where order_id = v_stale.order_id;
      else
        update public.access_order_fulfillments
        set
          email_status = 'manual_review',
          email_next_attempt_at = null,
          email_sent_at = null,
          email_last_error_code = 'ambiguous_idempotency_window_expired',
          email_last_error_at = v_now,
          email_provider_message_id = null,
          reconcile_lease_token = null,
          reconcile_lease_expires_at = null,
          updated_at = v_now
        where order_id = v_stale.order_id;
      end if;
    elsif v_stale.email_status = 'processing' then
      update public.access_order_fulfillments
      set
        email_status = 'manual_review',
        email_next_attempt_at = null,
        email_sent_at = null,
        email_last_error_code = 'processing_attempt_missing',
        email_last_error_at = v_now,
        email_provider_message_id = null,
        reconcile_lease_token = null,
        reconcile_lease_expires_at = null,
        updated_at = v_now
      where order_id = v_stale.order_id;
    else
      update public.access_order_fulfillments
      set
        reconcile_lease_token = null,
        reconcile_lease_expires_at = null,
        updated_at = v_now
      where order_id = v_stale.order_id;
    end if;
  end loop;
  v_now := pg_catalog.clock_timestamp();

  -- A repeated, still-live token returns exactly its original rows and epochs.
  for v_claim in
    select
      fulfillment.order_id,
      fulfillment.approved_payment_attempt_id,
      fulfillment.issuance_status,
      fulfillment.email_status,
      fulfillment.expected_entries,
      fulfillment.issued_entries,
      fulfillment.email_generation,
      fulfillment.reconcile_lease_epoch,
      case
        when fulfillment.issuance_status in ('pending', 'partial') then 'issuance'
        else 'email'
      end as work_type
    from public.access_order_fulfillments as fulfillment
    where fulfillment.order_id=any(v_parent_ids)
      and(fulfillment.authorization_id is not null or fulfillment.order_id=any(v_unbound_ids))
      and fulfillment.reconcile_lease_token = p_reconcile_lease_token
      and fulfillment.reconcile_lease_expires_at > v_now
    order by
      case
        when fulfillment.issuance_status in ('pending', 'partial')
          then fulfillment.issuance_next_attempt_at
        else fulfillment.email_next_attempt_at
      end,
      fulfillment.created_at,
      fulfillment.order_id
  loop
    v_claimed_count := v_claimed_count + 1;
    v_items := v_items || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'order_id', v_claim.order_id,
      'approved_payment_attempt_id', v_claim.approved_payment_attempt_id,
      'work_type', v_claim.work_type,
      'issuance_status', v_claim.issuance_status,
      'email_status', v_claim.email_status,
      'expected_entries', v_claim.expected_entries,
      'issued_entries', v_claim.issued_entries,
      'email_generation', v_claim.email_generation,
      'reconcile_lease_epoch', v_claim.reconcile_lease_epoch
    ));
  end loop;

  if v_claimed_count > 0 then
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'claimed_count', v_claimed_count,
      'idempotent', true,
      'items', v_items
    );
  end if;

  v_items := '[]'::jsonb;
  v_claimed_count := 0;
  v_claim_clock := null;
  select coalesce(
    array_agg(
      locked.order_id
      order by locked.due_at, locked.created_at, locked.order_id
    ),
    array[]::uuid[]
  )
  into v_claim_ids
  from (
    select
      fulfillment.order_id,
      case
        when fulfillment.issuance_status in ('pending', 'partial')
          then fulfillment.issuance_next_attempt_at
        else fulfillment.email_next_attempt_at
      end as due_at,
      fulfillment.created_at
    from public.access_order_fulfillments as fulfillment
    where fulfillment.order_id=any(v_parent_ids)
      and(fulfillment.authorization_id is not null or fulfillment.order_id=any(v_unbound_ids))
      and fulfillment.reconcile_lease_token is null
      and fulfillment.issuance_review_status = 'none'
      and(public.access_order_current_eligibility(fulfillment.order_id,
        case when fulfillment.authorization_id is null then 'AUTHORIZE_APPROVED'
         when fulfillment.issuance_status='complete' then 'CLAIM_EMAIL' else 'ISSUE' end)->'eligible')='true'::jsonb
      and (
        (
          fulfillment.issuance_status in ('pending', 'partial')
          and fulfillment.issuance_next_attempt_at <= pg_catalog.clock_timestamp()
        )
        or (
          fulfillment.issuance_status = 'complete'
          and fulfillment.email_status in ('pending', 'failed')
          and fulfillment.email_next_attempt_at <= pg_catalog.clock_timestamp()
        )
      )
    order by
      case
        when fulfillment.issuance_status in ('pending', 'partial')
          then fulfillment.issuance_next_attempt_at
        else fulfillment.email_next_attempt_at
      end,
      fulfillment.created_at,
      fulfillment.order_id
    limit p_limit
    for update skip locked
  ) as locked;

  -- All candidate rows are locked before the common lease wall clock is read.
  v_claim_clock := pg_catalog.clock_timestamp();

  for v_claim in
    select
      fulfillment.order_id,
      fulfillment.approved_payment_attempt_id,
      fulfillment.issuance_status,
      fulfillment.email_status,
      fulfillment.expected_entries,
      fulfillment.issued_entries,
      fulfillment.email_generation,
      case
        when fulfillment.issuance_status in ('pending', 'partial') then 'issuance'
        else 'email'
      end as work_type
    from public.access_order_fulfillments as fulfillment
    where fulfillment.order_id=any(v_parent_ids)
      and(fulfillment.authorization_id is not null or fulfillment.order_id=any(v_unbound_ids))
      and fulfillment.order_id = any(v_claim_ids)
    order by array_position(v_claim_ids, fulfillment.order_id)
  loop
    update public.access_order_fulfillments
    set
      reconcile_lease_epoch = reconcile_lease_epoch + 1,
      reconcile_lease_token = p_reconcile_lease_token,
      reconcile_lease_expires_at = v_claim_clock
        + pg_catalog.make_interval(secs => p_lease_seconds),
      updated_at = v_claim_clock
    where order_id = v_claim.order_id
    returning reconcile_lease_epoch into v_claim_epoch;

    v_claimed_count := v_claimed_count + 1;
    v_items := v_items || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'order_id', v_claim.order_id,
      'approved_payment_attempt_id', v_claim.approved_payment_attempt_id,
      'work_type', v_claim.work_type,
      'issuance_status', v_claim.issuance_status,
      'email_status', v_claim.email_status,
      'expected_entries', v_claim.expected_entries,
      'issued_entries', v_claim.issued_entries,
      'email_generation', v_claim.email_generation,
      'reconcile_lease_epoch', v_claim_epoch
    ));
  end loop;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'claimed_count', v_claimed_count,
    'idempotent', false,
    'items', v_items
  );
exception
  when lock_not_available or deadlock_detected or serialization_failure then
    raise;
  when others then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'error', pg_catalog.jsonb_build_object('code', 'internal_error', 'message', 'Internal error')
    );
end;
$$;$function_9$;
 select coalesce(v_final_functions,'{}'::jsonb)||coalesce(pg_catalog.jsonb_object_agg(p.oid::regprocedure::text,pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.pg_get_functiondef(p.oid),'UTF8')),'hex')),'{}'::jsonb)
 into v_final_functions from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['claim_access_fulfillment_batch']::text[]);

 execute $f01_predecessor_0$
create or replace function public.create_access_paid_checkout(
  p_source_type text,
  p_local_id uuid,
  p_event_id uuid,
  p_access_date date,
  p_buyer jsonb,
  p_items jsonb,
  p_provider text,
  p_provider_operation text,
  p_reservation_ttl_seconds integer default 600
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_source_type text := lower(nullif(trim(coalesce(p_source_type, '')), ''));
  v_provider text := lower(nullif(trim(coalesce(p_provider, '')), ''));
  v_provider_operation text := lower(nullif(trim(coalesce(p_provider_operation, '')), ''));
  v_now timestamptz := now();
  v_expires_at timestamptz;
  v_buyer_name text;
  v_buyer_last_name text;
  v_buyer_email text;
  v_buyer_phone text;
  v_buyer_document text;
  v_item jsonb;
  v_item_ticket_type_id_text text;
  v_item_ticket_type_id uuid;
  v_item_quantity_text text;
  v_item_quantity integer;
  v_ticket_ids uuid[] := array[]::uuid[];
  v_expected_count integer;
  v_found_count integer := 0;
  v_ticket record;
  v_stock record;
  v_blocked_quantity bigint;
  v_available_quantity bigint;
  v_total_amount_gs bigint := 0;
  v_provider_amount_text text;
  v_order_id uuid;
  v_public_ref text;
  v_order_status text;
  v_order_item_id uuid;
  v_reservation_id uuid;
  v_payment_attempt_id uuid;
  v_items_response jsonb := '[]'::jsonb;
  v_reservations_response jsonb := '[]'::jsonb;
begin
  if v_source_type is null or v_source_type not in ('local', 'event') then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'invalid_source',
        'message', 'Invalid source'
      )
    );
  end if;

  if (v_source_type = 'local' and (p_local_id is null or p_event_id is not null))
    or (v_source_type = 'event' and (p_event_id is null or p_local_id is not null))
    or p_access_date is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'invalid_source',
        'message', 'Invalid source'
      )
    );
  end if;

  if v_provider is null or v_provider_operation is null then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'provider_invalid',
        'message', 'Invalid provider'
      )
    );
  end if;

  if p_reservation_ttl_seconds is null
    or p_reservation_ttl_seconds < 60
    or p_reservation_ttl_seconds > 1800 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'invalid_item',
        'message', 'Invalid reservation ttl'
      )
    );
  end if;

  v_expires_at := v_now + make_interval(secs => p_reservation_ttl_seconds);

  if v_source_type = 'local' then
    if not exists (
      select 1
      from public.locals
      where locals.id = p_local_id
    ) then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object(
          'code', 'invalid_source',
          'message', 'Invalid source'
        )
      );
    end if;
  end if;

  if v_source_type = 'event' then
    if not exists (
      select 1
      from public.events
      where events.id = p_event_id
    ) then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object(
          'code', 'event_not_available',
          'message', 'Event is not available'
        )
      );
    end if;
  end if;

  if p_buyer is null or jsonb_typeof(p_buyer) <> 'object' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'invalid_buyer',
        'message', 'Invalid buyer'
      )
    );
  end if;

  v_buyer_name := nullif(trim(coalesce(p_buyer ->> 'name', '')), '');
  v_buyer_last_name := nullif(trim(coalesce(p_buyer ->> 'last_name', '')), '');
  v_buyer_email := lower(nullif(trim(coalesce(p_buyer ->> 'email', '')), ''));
  v_buyer_phone := nullif(trim(coalesce(p_buyer ->> 'phone', '')), '');
  v_buyer_document := nullif(trim(coalesce(p_buyer ->> 'document', '')), '');

  if v_buyer_name is null
    or v_buyer_last_name is null
    or v_buyer_email is null
    or v_buyer_phone is null
    or v_buyer_document is null
    or position('@' in v_buyer_email) = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'invalid_buyer',
        'message', 'Invalid buyer'
      )
    );
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'invalid_item',
        'message', 'Invalid item'
      )
    );
  end if;

  for v_item in
    select value
    from jsonb_array_elements(p_items) as items(value)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object(
          'code', 'invalid_item',
          'message', 'Invalid item'
        )
      );
    end if;

    v_item_ticket_type_id_text := nullif(trim(coalesce(v_item ->> 'access_ticket_type_id', '')), '');

    if v_item_ticket_type_id_text is null or v_item_ticket_type_id_text !~* v_uuid_pattern then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object(
          'code', 'invalid_item',
          'message', 'Invalid item'
        )
      );
    end if;

    v_item_ticket_type_id := v_item_ticket_type_id_text::uuid;

    if v_item_ticket_type_id = any(v_ticket_ids) then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object(
          'code', 'duplicate_item',
          'message', 'Duplicate item'
        )
      );
    end if;

    v_item_quantity_text := nullif(trim(coalesce(v_item ->> 'quantity', '')), '');

    if v_item_quantity_text is null or v_item_quantity_text !~ '^[0-9]+$' then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object(
          'code', 'invalid_item',
          'message', 'Invalid item'
        )
      );
    end if;

    v_item_quantity := v_item_quantity_text::integer;

    if v_item_quantity <= 0 then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object(
          'code', 'invalid_item',
          'message', 'Invalid item'
        )
      );
    end if;

    v_ticket_ids := array_append(v_ticket_ids, v_item_ticket_type_id);
  end loop;

  v_expected_count := array_length(v_ticket_ids, 1);

  select count(*)::integer
  into v_found_count
  from public.access_ticket_types
  where access_ticket_types.id = any(v_ticket_ids);

  if v_found_count <> v_expected_count then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'ticket_type_not_found',
        'message', 'Ticket type not found'
      )
    );
  end if;

  for v_ticket in
    select *
    from public.access_ticket_types
    where access_ticket_types.id = any(v_ticket_ids)
    order by access_ticket_types.id
    for update
  loop
    if v_ticket.source_type <> v_source_type
      or (v_source_type = 'local' and v_ticket.local_id is distinct from p_local_id)
      or (v_source_type = 'event' and v_ticket.event_id is distinct from p_event_id) then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object(
          'code', 'invalid_item',
          'message', 'Invalid item'
        )
      );
    end if;

    if v_ticket.active is not true then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object(
          'code', 'ticket_type_inactive',
          'message', 'Ticket type is inactive'
        )
      );
    end if;

    if v_ticket.payment_kind <> 'paid' then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object(
          'code', 'ticket_type_not_paid',
          'message', 'Ticket type is not paid'
        )
      );
    end if;

    if v_ticket.price_gs <= 0 or v_ticket.currency <> 'PYG' then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object(
          'code', 'amount_mismatch',
          'message', 'Amount mismatch'
        )
      );
    end if;
  end loop;

  v_found_count := 0;

  for v_stock in
    select *
    from public.access_stock_limits
    where access_stock_limits.access_ticket_type_id = any(v_ticket_ids)
      and access_stock_limits.access_date = p_access_date
    order by access_stock_limits.access_ticket_type_id
    for update
  loop
    v_found_count := v_found_count + 1;

    if v_stock.source_type <> v_source_type
      or (v_source_type = 'local' and v_stock.local_id is distinct from p_local_id)
      or (v_source_type = 'event' and v_stock.event_id is distinct from p_event_id) then
      return jsonb_build_object(
        'ok', false,
        'error', jsonb_build_object(
          'code', 'stock_unconfigured',
          'message', 'Stock is unconfigured'
        )
      );
    end if;
  end loop;

  if v_found_count <> v_expected_count then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'stock_unconfigured',
        'message', 'Stock is unconfigured'
      )
    );
  end if;

  for v_item in
    select value
    from jsonb_array_elements(p_items) as items(value)
  loop
    v_item_ticket_type_id := (v_item ->> 'access_ticket_type_id')::uuid;
    v_item_quantity := (v_item ->> 'quantity')::integer;

    select *
    into v_ticket
    from public.access_ticket_types
    where access_ticket_types.id = v_item_ticket_type_id;

    select *
    into v_stock
    from public.access_stock_limits
    where access_stock_limits.access_ticket_type_id = v_item_ticket_type_id
      and access_stock_limits.access_date = p_access_date;

    if v_stock.stock_mode = 'limited' then
      select coalesce(sum(access_stock_reservations.quantity), 0)
      into v_blocked_quantity
      from public.access_stock_reservations
      where access_stock_reservations.access_ticket_type_id = v_item_ticket_type_id
        and access_stock_reservations.access_date = p_access_date
        and (
          access_stock_reservations.status in ('consumed', 'manual_hold')
          or (
            access_stock_reservations.status = 'reserved'
            and access_stock_reservations.expires_at > v_now
          )
        );

      v_available_quantity := v_stock.capacity::bigint - v_blocked_quantity;

      if v_available_quantity < v_item_quantity then
        return jsonb_build_object(
          'ok', false,
          'error', jsonb_build_object(
            'code', 'sold_out',
            'message', 'Sold out'
          )
        );
      end if;
    end if;

    v_total_amount_gs := v_total_amount_gs + (v_ticket.price_gs * v_item_quantity);
  end loop;

  if v_total_amount_gs <= 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'amount_mismatch',
        'message', 'Amount mismatch'
      )
    );
  end if;

  v_provider_amount_text := v_total_amount_gs::text || '.00';

  insert into public.access_orders (
    source_type,
    local_id,
    event_id,
    access_date,
    buyer_name,
    buyer_last_name,
    buyer_email,
    buyer_phone,
    buyer_document,
    amount_gs,
    currency,
    payment_required,
    status,
    expires_at
  )
  values (
    v_source_type,
    p_local_id,
    p_event_id,
    p_access_date,
    v_buyer_name,
    v_buyer_last_name,
    v_buyer_email,
    v_buyer_phone,
    v_buyer_document,
    v_total_amount_gs,
    'PYG',
    true,
    'pending_payment',
    v_expires_at
  )
  returning id, public_ref, status
  into v_order_id, v_public_ref, v_order_status;

  for v_item in
    select value
    from jsonb_array_elements(p_items) as items(value)
  loop
    v_item_ticket_type_id := (v_item ->> 'access_ticket_type_id')::uuid;
    v_item_quantity := (v_item ->> 'quantity')::integer;

    select *
    into v_ticket
    from public.access_ticket_types
    where access_ticket_types.id = v_item_ticket_type_id;

    insert into public.access_order_items (
      order_id,
      access_ticket_type_id,
      name_snapshot,
      payment_kind,
      unit_price_gs,
      currency,
      quantity,
      entries_per_unit,
      subtotal_gs
    )
    values (
      v_order_id,
      v_item_ticket_type_id,
      v_ticket.name,
      'paid',
      v_ticket.price_gs,
      'PYG',
      v_item_quantity,
      v_ticket.entries_per_unit,
      v_ticket.price_gs * v_item_quantity
    )
    returning id into v_order_item_id;

    insert into public.access_stock_reservations (
      order_id,
      order_item_id,
      access_ticket_type_id,
      source_type,
      local_id,
      event_id,
      access_date,
      quantity,
      status,
      expires_at
    )
    values (
      v_order_id,
      v_order_item_id,
      v_item_ticket_type_id,
      v_source_type,
      p_local_id,
      p_event_id,
      p_access_date,
      v_item_quantity,
      'reserved',
      v_expires_at
    )
    returning id into v_reservation_id;

    v_items_response := v_items_response || jsonb_build_array(
      jsonb_build_object(
        'order_item_id', v_order_item_id,
        'access_ticket_type_id', v_item_ticket_type_id,
        'name_snapshot', v_ticket.name,
        'quantity', v_item_quantity,
        'unit_price_gs', v_ticket.price_gs,
        'subtotal_gs', v_ticket.price_gs * v_item_quantity,
        'currency', 'PYG'
      )
    );

    v_reservations_response := v_reservations_response || jsonb_build_array(
      jsonb_build_object(
        'reservation_id', v_reservation_id,
        'order_item_id', v_order_item_id,
        'access_ticket_type_id', v_item_ticket_type_id,
        'quantity', v_item_quantity,
        'status', 'reserved',
        'expires_at', v_expires_at
      )
    );
  end loop;

  insert into public.payment_attempts (
    order_id,
    source_type,
    local_id,
    event_id,
    access_date,
    attempt_number,
    provider,
    provider_operation,
    provider_attempt_ref,
    provider_transaction_id,
    amount_gs,
    currency,
    provider_amount_text,
    status,
    expires_at
  )
  values (
    v_order_id,
    v_source_type,
    p_local_id,
    p_event_id,
    p_access_date,
    1,
    v_provider,
    v_provider_operation,
    null,
    null,
    v_total_amount_gs,
    'PYG',
    v_provider_amount_text,
    'created',
    v_expires_at
  )
  returning id into v_payment_attempt_id;

  return jsonb_build_object(
    'ok', true,
    'order_id', v_order_id,
    'public_ref', v_public_ref,
    'status', v_order_status,
    'expires_at', v_expires_at,
    'payment_attempt_id', v_payment_attempt_id,
    'provider', v_provider,
    'provider_operation', v_provider_operation,
    'amount_gs', v_total_amount_gs,
    'currency', 'PYG',
    'provider_amount_text', v_provider_amount_text,
    'items', v_items_response,
    'reservations', v_reservations_response
  );
exception
  when lock_not_available or deadlock_detected or serialization_failure then
    raise;
  when others then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'internal_error',
        'message', 'Internal error'
      )
    );
end;
$$;
$f01_predecessor_0$;

 execute $f01_predecessor_1$
create or replace function public.claim_access_email_delivery(
  p_order_id uuid,
  p_reconcile_lease_token uuid,
  p_reconcile_lease_epoch bigint,
  p_entry_ids uuid[],
  p_request_payload_hash text,
  p_template_version text,
  p_provider text default 'resend'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.access_orders%rowtype;
  v_fulfillment public.access_order_fulfillments%rowtype;
  v_attempt public.access_email_delivery_attempts%rowtype;
  v_attempt_found boolean := false;
  v_now timestamptz;
  v_provider_call_at timestamptz;
  v_attempt_id uuid;
  v_idempotency_key text;
  v_provider text;
  v_approved_count integer := 0;
  v_approved_attempt public.payment_attempts%rowtype;
  v_entry_ids uuid[];
  v_entry_count integer;
  v_entry_snapshot_hash text;
  v_response_now timestamptz;
  v_idempotency_remaining_ms bigint;
  v_f01_gate jsonb;
begin
  if p_order_id is null
    or p_reconcile_lease_token is null
    or p_reconcile_lease_epoch is null
    or p_reconcile_lease_epoch < 1
    or p_entry_ids is null
    or coalesce(array_ndims(p_entry_ids), 0) <> 1
    or cardinality(p_entry_ids) < 1
    or array_position(p_entry_ids, null) is not null
    or p_request_payload_hash is null
    or p_request_payload_hash !~ '^[0-9a-f]{64}$'
    or p_template_version is null
    or char_length(trim(p_template_version)) = 0
    or p_template_version <> trim(p_template_version)
    or p_provider is null
    or char_length(trim(p_provider)) = 0 then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'invalid_request', 'message', 'Invalid request')
    );
  end if;

  v_provider := lower(trim(p_provider));
  if v_provider <> 'resend' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'invalid_provider', 'message', 'Invalid provider')
    );
  end if;

  select *
  into v_order
  from public.access_orders
  where access_orders.id = p_order_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'order_not_found', 'message', 'Order not found')
    );
  end if;

  -- Lock every attempt, not only the rows currently approved, so a direct
  -- status flip cannot race the approved-count revalidation.
  perform 1
  from public.payment_attempts
  where payment_attempts.order_id = v_order.id
  order by payment_attempts.id
  for update;

  select count(*)::integer
  into v_approved_count
  from public.payment_attempts
  where payment_attempts.order_id = v_order.id
    and payment_attempts.status = 'approved';

  if v_approved_count = 1 then
    select *
    into v_approved_attempt
    from public.payment_attempts
    where payment_attempts.order_id = v_order.id
      and payment_attempts.status = 'approved';
  end if;

  select *
  into v_fulfillment
  from public.access_order_fulfillments
  where access_order_fulfillments.order_id = v_order.id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'fulfillment_not_found',
        'message', 'Fulfillment not found'
      )
    );
  end if;

  select *
  into v_attempt
  from public.access_email_delivery_attempts
  where access_email_delivery_attempts.order_id = v_order.id
    and access_email_delivery_attempts.generation = v_fulfillment.email_generation
    and access_email_delivery_attempts.status in ('processing', 'ambiguous')
  order by access_email_delivery_attempts.created_at, access_email_delivery_attempts.id
  limit 1
  for update;
  v_attempt_found := found;

  v_now := clock_timestamp();

  if v_fulfillment.reconcile_lease_token is distinct from p_reconcile_lease_token
    or v_fulfillment.reconcile_lease_epoch is distinct from p_reconcile_lease_epoch
    or v_fulfillment.reconcile_lease_expires_at is null
    or v_fulfillment.reconcile_lease_expires_at <= v_now then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object('code', 'stale_lease', 'message', 'Stale lease')
    );
  end if;

  if v_fulfillment.issuance_review_status = 'manual_review' then
    if not (
      (v_attempt_found and v_attempt.status = 'processing')
      or v_fulfillment.email_status = 'processing'
    ) then
      update public.access_order_fulfillments
      set
        reconcile_lease_token = null,
        reconcile_lease_expires_at = null,
        updated_at = v_now
      where order_id = v_order.id;
    end if;

    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'issuance_manual_review',
        'message', 'Completed issuance requires manual review'
      )
    );
  end if;

  if v_fulfillment.issuance_status <> 'complete' then
    update public.access_order_fulfillments
    set
      reconcile_lease_token = null,
      reconcile_lease_expires_at = null,
      updated_at = v_now
    where order_id = v_order.id;

    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'issuance_not_complete',
        'message', 'Entry issuance is not complete'
      )
    );
  end if;

  -- New work must pass the immutable evidence/current eligibility gate.
  -- Existing processing is recovery evidence, never final send admission.
  if not(v_attempt_found and v_attempt.status='processing') then
    v_f01_gate:=public.access_order_current_eligibility(v_order.id,'CLAIM_EMAIL');
    if v_f01_gate->'eligible' is distinct from 'true'::jsonb then
      if v_f01_gate->>'code'='legacy_delivery_ambiguous'
        and v_fulfillment.email_status in('pending','failed')
        and not exists(select 1 from public.access_email_delivery_admissions ad
          where ad.order_id=v_order.id and ad.decision='ADMITTED' and ad.observed_outcome is null) then
        update public.access_order_fulfillments set email_status='manual_review',
          email_last_error_code='legacy_delivery_ambiguous',email_last_error_at=clock_timestamp(),
          email_next_attempt_at=null,reconcile_lease_token=null,reconcile_lease_expires_at=null,updated_at=clock_timestamp()
          where order_id=v_order.id;
      end if;
      return jsonb_build_object('ok',false,'order_id',v_order.id,
        'error',jsonb_build_object('code',v_f01_gate->>'code','message','Current delivery eligibility is invalid'));
    end if;
  end if;

  -- Expiry is checked before every other processing/ambiguous return.
  if v_attempt_found and v_attempt.idempotency_expires_at <= v_now then
    if v_attempt.status = 'processing' then
      update public.access_email_delivery_attempts
      set
        status = 'ambiguous',
        provider_message_id = null,
        error_code = 'ambiguous_idempotency_window_expired',
        finished_at = null
      where id = v_attempt.id;
    end if;

    update public.access_order_fulfillments
    set
      email_status = 'manual_review',
      email_next_attempt_at = null,
      email_sent_at = null,
      email_last_error_code = 'ambiguous_idempotency_window_expired',
      email_last_error_at = v_now,
      email_provider_message_id = null,
      reconcile_lease_token = null,
      reconcile_lease_expires_at = null,
      updated_at = v_now
    where order_id = v_order.id;

    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'delivery_attempt_id', v_attempt.id,
      'error', jsonb_build_object(
        'code', 'ambiguous_idempotency_window_expired',
        'message', 'Idempotency window expired'
      )
    );
  end if;

  if v_approved_count <> 1 then
    update public.access_order_fulfillments
    set
      issuance_review_status = 'manual_review',
      issuance_review_error_code = 'multiple_approved_payment_attempts',
      issuance_review_error_at = v_now,
      reconcile_lease_token = case
        when (v_attempt_found and v_attempt.status = 'processing')
          or v_fulfillment.email_status = 'processing'
          then reconcile_lease_token
        else null
      end,
      reconcile_lease_expires_at = case
        when (v_attempt_found and v_attempt.status = 'processing')
          or v_fulfillment.email_status = 'processing'
          then reconcile_lease_expires_at
        else null
      end,
      updated_at = v_now
    where order_id = v_order.id;

    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'multiple_approved_payment_attempts',
        'message', 'Order does not have exactly one approved payment attempt'
      )
    );
  end if;

  if v_approved_attempt.id
      is distinct from v_fulfillment.approved_payment_attempt_id then
    update public.access_order_fulfillments
    set
      issuance_review_status = 'manual_review',
      issuance_review_error_code = 'fulfillment_attempt_mismatch',
      issuance_review_error_at = v_now,
      reconcile_lease_token = case
        when (v_attempt_found and v_attempt.status = 'processing')
          or v_fulfillment.email_status = 'processing'
          then reconcile_lease_token
        else null
      end,
      reconcile_lease_expires_at = case
        when (v_attempt_found and v_attempt.status = 'processing')
          or v_fulfillment.email_status = 'processing'
          then reconcile_lease_expires_at
        else null
      end,
      updated_at = v_now
    where order_id = v_order.id;

    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'fulfillment_attempt_mismatch',
        'message', 'Fulfillment payment attempt mismatch'
      )
    );
  end if;

  if v_approved_attempt.provider <> 'bancard'
    or v_approved_attempt.provider_operation <> 'single_buy' then
    update public.access_order_fulfillments
    set
      issuance_review_status = 'manual_review',
      issuance_review_error_code = 'unsupported_approved_provider',
      issuance_review_error_at = v_now,
      reconcile_lease_token = case
        when (v_attempt_found and v_attempt.status = 'processing')
          or v_fulfillment.email_status = 'processing'
          then reconcile_lease_token
        else null
      end,
      reconcile_lease_expires_at = case
        when (v_attempt_found and v_attempt.status = 'processing')
          or v_fulfillment.email_status = 'processing'
          then reconcile_lease_expires_at
        else null
      end,
      updated_at = v_now
    where order_id = v_order.id;

    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'unsupported_approved_provider',
        'message', 'Approved payment provider is unsupported'
      )
    );
  end if;

  if v_order.status <> 'paid' then
    update public.access_order_fulfillments
    set
      reconcile_lease_token = null,
      reconcile_lease_expires_at = null,
      updated_at = v_now
    where order_id = v_order.id;

    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object('code', 'order_not_paid', 'message', 'Order is not paid')
    );
  end if;

  perform 1
  from public.access_order_items
  where access_order_items.order_id = v_order.id
  order by access_order_items.id
  for update;

  perform 1
  from public.access_entries
  where access_entries.order_id = v_order.id
  order by
    access_entries.order_item_id,
    access_entries.unit_index,
    access_entries.id
  for update;

  select entry_ids, entry_count, entry_snapshot_hash
  into v_entry_ids, v_entry_count, v_entry_snapshot_hash
  from public.access_core_entry_snapshot(v_order.id);

  v_now := clock_timestamp();

  if v_fulfillment.reconcile_lease_token is distinct from p_reconcile_lease_token
    or v_fulfillment.reconcile_lease_epoch is distinct from p_reconcile_lease_epoch
    or v_fulfillment.reconcile_lease_expires_at is null
    or v_fulfillment.reconcile_lease_expires_at <= v_now then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object('code', 'stale_lease', 'message', 'Stale lease')
    );
  end if;

  if v_attempt_found and v_attempt.idempotency_expires_at <= v_now then
    if v_attempt.status = 'processing' then
      update public.access_email_delivery_attempts
      set
        status = 'ambiguous',
        provider_message_id = null,
        error_code = 'ambiguous_idempotency_window_expired',
        finished_at = null
      where id = v_attempt.id;
    end if;

    update public.access_order_fulfillments
    set
      email_status = 'manual_review',
      email_next_attempt_at = null,
      email_sent_at = null,
      email_last_error_code = 'ambiguous_idempotency_window_expired',
      email_last_error_at = v_now,
      email_provider_message_id = null,
      reconcile_lease_token = null,
      reconcile_lease_expires_at = null,
      updated_at = v_now
    where order_id = v_order.id;

    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'delivery_attempt_id', v_attempt.id,
      'error', jsonb_build_object(
        'code', 'ambiguous_idempotency_window_expired',
        'message', 'Idempotency window expired'
      )
    );
  end if;

  if v_entry_count < 1
    or v_entry_count is distinct from v_fulfillment.issued_entries
    or p_entry_ids is distinct from v_entry_ids
    or (
      v_attempt_found
      and (
        v_attempt.provider is distinct from v_provider
        or v_attempt.entry_ids is distinct from p_entry_ids
        or v_attempt.entry_count is distinct from v_entry_count
        or v_attempt.entry_snapshot_hash is distinct from v_entry_snapshot_hash
        or v_attempt.request_payload_hash is distinct from p_request_payload_hash
        or v_attempt.template_version is distinct from p_template_version
      )
    ) then
    if v_attempt_found and v_attempt.status = 'processing' then
      update public.access_email_delivery_attempts
      set
        status = 'ambiguous',
        provider_message_id = null,
        error_code = 'delivery_payload_drift',
        finished_at = null
      where id = v_attempt.id;
    end if;

    update public.access_order_fulfillments
    set
      email_status = 'manual_review',
      email_next_attempt_at = null,
      email_sent_at = null,
      email_last_error_code = 'delivery_payload_drift',
      email_last_error_at = v_now,
      email_provider_message_id = null,
      reconcile_lease_token = null,
      reconcile_lease_expires_at = null,
      updated_at = v_now
    where order_id = v_order.id;

    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'delivery_attempt_id', case
        when v_attempt_found then v_attempt.id
        else null
      end,
      'error', jsonb_build_object(
        'code', 'delivery_payload_drift',
        'message', 'Delivery payload no longer matches the entry snapshot'
      )
    );
  end if;

  if v_attempt_found then
    if v_attempt.status = 'processing' then
      v_response_now := clock_timestamp();
      v_idempotency_remaining_ms := greatest(
        0::bigint,
        floor(
          extract(
            epoch from (
              v_attempt.idempotency_expires_at - v_response_now
            )
          ) * 1000
        )::bigint
      );

      return jsonb_build_object(
        'ok', true,
        'status', 'processing',
        'order_id', v_order.id,
        'delivery_attempt_id', v_attempt.id,
        'provider_call_ordinal', v_attempt.provider_call_count,
        'generation', v_attempt.generation,
        'provider', v_attempt.provider,
        'idempotency_key', v_attempt.idempotency_key,
        'entry_ids', to_jsonb(v_attempt.entry_ids),
        'entry_count', v_attempt.entry_count,
        'entry_snapshot_hash', v_attempt.entry_snapshot_hash,
        'request_payload_hash', v_attempt.request_payload_hash,
        'template_version', v_attempt.template_version,
        'idempotency_remaining_ms', v_idempotency_remaining_ms,
        'epoch', v_fulfillment.reconcile_lease_epoch,
        'idempotent', true
      );
    end if;

    v_provider_call_at := greatest(
      clock_timestamp(),
      v_attempt.last_provider_call_at + interval '1 microsecond'
    );

    if v_provider_call_at >= v_attempt.idempotency_expires_at then
      v_now := clock_timestamp();
      update public.access_order_fulfillments
      set
        email_status = 'manual_review',
        email_next_attempt_at = null,
        email_sent_at = null,
        email_last_error_code = 'ambiguous_idempotency_window_expired',
        email_last_error_at = v_now,
        email_provider_message_id = null,
        reconcile_lease_token = null,
        reconcile_lease_expires_at = null,
        updated_at = v_now
      where order_id = v_order.id;

      return jsonb_build_object(
        'ok', false,
        'order_id', v_order.id,
        'delivery_attempt_id', v_attempt.id,
        'error', jsonb_build_object(
          'code', 'ambiguous_idempotency_window_expired',
          'message', 'Idempotency window expired'
        )
      );
    end if;

    update public.access_email_delivery_attempts
    set
      status = 'processing',
      error_code = null,
      pre051_provider_call_count = coalesce(pre051_provider_call_count,provider_call_count),
      provider_call_count = provider_call_count + 1,
      last_provider_call_at = v_provider_call_at,
      provider_message_id = null,
      finished_at = null
    where id = v_attempt.id
    returning * into v_attempt;

    update public.access_order_fulfillments
    set
      email_status = 'processing',
      email_next_attempt_at = null,
      email_sent_at = null,
      email_last_error_code = null,
      email_last_error_at = null,
      email_provider_message_id = null,
      updated_at = v_provider_call_at
    where order_id = v_order.id;

    v_response_now := clock_timestamp();
    v_idempotency_remaining_ms := greatest(
      0::bigint,
      floor(
        extract(
          epoch from (
            v_attempt.idempotency_expires_at - v_response_now
          )
        ) * 1000
      )::bigint
    );

    return jsonb_build_object(
      'ok', true,
      'status', 'processing',
      'order_id', v_order.id,
      'delivery_attempt_id', v_attempt.id,
      'provider_call_ordinal', v_attempt.provider_call_count,
      'generation', v_attempt.generation,
      'provider', v_attempt.provider,
      'idempotency_key', v_attempt.idempotency_key,
      'entry_ids', to_jsonb(v_attempt.entry_ids),
      'entry_count', v_attempt.entry_count,
      'entry_snapshot_hash', v_attempt.entry_snapshot_hash,
      'request_payload_hash', v_attempt.request_payload_hash,
      'template_version', v_attempt.template_version,
      'idempotency_remaining_ms', v_idempotency_remaining_ms,
      'epoch', v_fulfillment.reconcile_lease_epoch,
      'idempotent', false
    );
  end if;

  if v_fulfillment.email_status = 'sent' then
    return jsonb_build_object(
      'ok', true,
      'status', 'skipped_sent',
      'order_id', v_order.id,
      'generation', v_fulfillment.email_generation,
      'epoch', v_fulfillment.reconcile_lease_epoch,
      'idempotent', true
    );
  end if;

  if v_fulfillment.email_status = 'manual_review' then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'email_manual_review',
        'message', 'Email delivery requires manual review'
      )
    );
  end if;

  perform 1
  from public.access_email_delivery_attempts
  where access_email_delivery_attempts.order_id = v_order.id
    and access_email_delivery_attempts.generation = v_fulfillment.email_generation
    and access_email_delivery_attempts.status = 'accepted'
  for update;

  if found then
    update public.access_order_fulfillments
    set
      email_status = 'manual_review',
      email_next_attempt_at = null,
      email_sent_at = null,
      email_last_error_code = 'delivery_state_conflict',
      email_last_error_at = v_now,
      email_provider_message_id = null,
      reconcile_lease_token = null,
      reconcile_lease_expires_at = null,
      updated_at = v_now
    where order_id = v_order.id;

    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'delivery_state_conflict',
        'message', 'Delivery state conflict'
      )
    );
  end if;

  v_now := clock_timestamp();
  v_attempt_id := gen_random_uuid();
  v_idempotency_key := 'access-email-delivery/' || v_attempt_id::text;

  insert into public.access_email_delivery_attempts (
    id,
    order_id,
    generation,
    trigger_type,
    status,
    idempotency_key,
    idempotency_expires_at,
    provider,
    entry_ids,
    entry_count,
    entry_snapshot_hash,
    request_payload_hash,
    template_version,
    provider_message_id,
    error_code,
    requested_by_auth_user_id,
    provider_call_count,
    pre051_provider_call_count,
    last_provider_call_at,
    started_at,
    finished_at,
    created_at
  )
  values (
    v_attempt_id,
    v_order.id,
    v_fulfillment.email_generation,
    'automatic',
    'processing',
    v_idempotency_key,
    v_now + interval '24 hours',
    v_provider,
    v_entry_ids,
    v_entry_count,
    v_entry_snapshot_hash,
    p_request_payload_hash,
    p_template_version,
    null,
    null,
    null,
    1,
    0,
    v_now,
    v_now,
    null,
    v_now
  )
  returning * into v_attempt;

  update public.access_order_fulfillments
  set
    email_status = 'processing',
    email_next_attempt_at = null,
    email_sent_at = null,
    email_last_error_code = null,
    email_last_error_at = null,
    email_provider_message_id = null,
    updated_at = v_now
  where order_id = v_order.id;

  v_response_now := clock_timestamp();
  v_idempotency_remaining_ms := greatest(
    0::bigint,
    floor(
      extract(
        epoch from (
          v_attempt.idempotency_expires_at - v_response_now
        )
      ) * 1000
    )::bigint
  );

  return jsonb_build_object(
    'ok', true,
    'status', 'processing',
    'order_id', v_order.id,
    'delivery_attempt_id', v_attempt.id,
    'provider_call_ordinal', v_attempt.provider_call_count,
    'generation', v_attempt.generation,
    'provider', v_attempt.provider,
    'idempotency_key', v_attempt.idempotency_key,
    'entry_ids', to_jsonb(v_attempt.entry_ids),
    'entry_count', v_attempt.entry_count,
    'entry_snapshot_hash', v_attempt.entry_snapshot_hash,
    'request_payload_hash', v_attempt.request_payload_hash,
    'template_version', v_attempt.template_version,
    'idempotency_remaining_ms', v_idempotency_remaining_ms,
    'epoch', v_fulfillment.reconcile_lease_epoch,
    'idempotent', false
  );
exception
  when unique_violation then
    return jsonb_build_object(
      'ok', false,
      'retryable', true,
      'error', jsonb_build_object(
        'code', 'concurrency_conflict',
        'message', 'Concurrency conflict'
      )
    );
  when lock_not_available or deadlock_detected or serialization_failure then
    return jsonb_build_object(
      'ok', false,
      'retryable', true,
      'error', jsonb_build_object(
        'code', 'concurrency_conflict',
        'message', 'Concurrency conflict'
      )
    );
  when others then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'internal_error', 'message', 'Internal error')
    );
end;
$$;
$f01_predecessor_1$;

 execute $f01_predecessor_2$
create or replace function public.guard_access_email_delivery_attempts()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := clock_timestamp();
begin
  if tg_op = 'DELETE' then
    if session_user = 'postgres'
      and current_setting('app.access_core_allow_fulfillment_cleanup', true) = 'on' then
      return old;
    end if;

    raise exception using
      errcode = '55000',
      message = 'Access email delivery attempts are append-only';
  end if;

  if new.pre051_provider_call_count is distinct from old.pre051_provider_call_count
    and not(old.pre051_provider_call_count is null and old.status='ambiguous'
      and new.status='processing' and new.pre051_provider_call_count=old.provider_call_count) then
    raise exception using errcode='55000',message='Historical delivery baseline is immutable';
  end if;

  if new.id is distinct from old.id
    or new.order_id is distinct from old.order_id
    or new.generation is distinct from old.generation
    or new.trigger_type is distinct from old.trigger_type
    or new.idempotency_key is distinct from old.idempotency_key
    or new.idempotency_expires_at is distinct from old.idempotency_expires_at
    or new.provider is distinct from old.provider
    or new.entry_ids is distinct from old.entry_ids
    or new.entry_count is distinct from old.entry_count
    or new.entry_snapshot_hash is distinct from old.entry_snapshot_hash
    or new.request_payload_hash is distinct from old.request_payload_hash
    or new.template_version is distinct from old.template_version
    or new.requested_by_auth_user_id is distinct from old.requested_by_auth_user_id
    or new.started_at is distinct from old.started_at
    or new.created_at is distinct from old.created_at then
    raise exception using
      errcode = '55000',
      message = 'Immutable access email delivery attempt fields cannot change';
  end if;

  if old.status in ('accepted', 'failed') then
    raise exception using
      errcode = '55000',
      message = 'Terminal access email delivery attempts cannot change';
  end if;

  if old.status = 'processing' and new.status in ('accepted', 'failed', 'ambiguous') then
    if new.provider_call_count is distinct from old.provider_call_count
      or new.last_provider_call_at is distinct from old.last_provider_call_at then
      raise exception using
        errcode = '55000',
        message = 'Provider call counters cannot change while recording an outcome';
    end if;
    return new;
  end if;

  if old.status = 'ambiguous' and new.status = 'processing' then
    if v_now >= old.idempotency_expires_at then
      raise exception using
        errcode = '55000',
        message = 'Expired idempotency window cannot be retried';
    end if;

    if new.provider_call_count <> old.provider_call_count + 1
      or new.last_provider_call_at <= old.last_provider_call_at
      or new.last_provider_call_at > v_now + interval '1 second'
      or new.last_provider_call_at >= old.idempotency_expires_at
      or new.error_code is not null
      or new.provider_message_id is not null
      or new.finished_at is not null then
      raise exception using
        errcode = '55000',
        message = 'Invalid ambiguous delivery retry transition';
    end if;
    return new;
  end if;

  raise exception using
    errcode = '55000',
    message = 'Invalid access email delivery attempt transition';
end;
$$;
$f01_predecessor_2$;

 execute $f01_predecessor_3$
create or replace function public.record_access_email_delivery_outcome(
  p_order_id uuid,
  p_delivery_attempt_id uuid,
  p_reconcile_lease_token uuid,
  p_reconcile_lease_epoch bigint,
  p_outcome text,
  p_provider_message_id text default null,
  p_error_code text default null,
  p_retry_after_seconds integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.access_orders%rowtype;
  v_fulfillment public.access_order_fulfillments%rowtype;
  v_attempt public.access_email_delivery_attempts%rowtype;
  v_now timestamptz;
  v_outcome text;
  v_provider_message_id text;
  v_error_code text;
  v_entry_ids uuid[];
  v_entry_count integer;
  v_entry_snapshot_hash text;
  v_snapshot_drift boolean := false;
  v_projection_failed boolean := false;
  v_projected_count integer := 0;
begin
  if p_order_id is null
    or p_delivery_attempt_id is null
    or p_reconcile_lease_token is null
    or p_reconcile_lease_epoch is null
    or p_reconcile_lease_epoch < 1
    or p_outcome is null
    or lower(trim(p_outcome)) not in ('accepted', 'failed', 'ambiguous')
    or (
      p_retry_after_seconds is not null
      and (p_retry_after_seconds < 0 or p_retry_after_seconds > 604800)
    ) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'invalid_request', 'message', 'Invalid request')
    );
  end if;

  v_outcome := lower(trim(p_outcome));
  v_provider_message_id := nullif(trim(p_provider_message_id), '');
  v_error_code := nullif(trim(p_error_code), '');

  if v_outcome = 'accepted' and (
    v_provider_message_id is null or v_error_code is not null
  ) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'invalid_request', 'message', 'Invalid request')
    );
  end if;

  if v_outcome in ('failed', 'ambiguous') and (
    v_error_code is null or v_provider_message_id is not null
  ) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'invalid_request', 'message', 'Invalid request')
    );
  end if;

  select *
  into v_order
  from public.access_orders
  where access_orders.id = p_order_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'order_not_found', 'message', 'Order not found')
    );
  end if;

  select *
  into v_fulfillment
  from public.access_order_fulfillments
  where access_order_fulfillments.order_id = v_order.id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'fulfillment_not_found',
        'message', 'Fulfillment not found'
      )
    );
  end if;

  select *
  into v_attempt
  from public.access_email_delivery_attempts
  where access_email_delivery_attempts.id = p_delivery_attempt_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'delivery_attempt_not_found',
        'message', 'Delivery attempt not found'
      )
    );
  end if;

  if v_attempt.order_id is distinct from v_order.id then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'delivery_attempt_id', v_attempt.id,
      'error', jsonb_build_object(
        'code', 'delivery_attempt_mismatch',
        'message', 'Delivery attempt mismatch'
      )
    );
  end if;

  if v_attempt.pre051_provider_call_count is not null
    and v_attempt.provider_call_count>v_attempt.pre051_provider_call_count
  then
    -- New-protocol receipts bind the provider identifier byte-for-byte.
    -- Keep the predecessor's trim behavior only for historical ordinals.
    v_provider_message_id := p_provider_message_id;
  end if;

  if v_attempt.pre051_provider_call_count is not null
    and v_attempt.provider_call_count>v_attempt.pre051_provider_call_count
    and not exists(select 1 from public.access_email_delivery_admissions ad
      where ad.order_id=v_order.id and ad.delivery_attempt_id=v_attempt.id
        and ad.provider_call_ordinal=v_attempt.provider_call_count and ad.generation=v_attempt.generation
        and ad.reconcile_lease_token=p_reconcile_lease_token and ad.reconcile_lease_epoch=p_reconcile_lease_epoch
        and ad.decision='ADMITTED' and ad.observed_outcome=v_outcome
        and ad.observed_provider_message_id is not distinct from v_provider_message_id
        and ad.observed_error_code is not distinct from v_error_code
        and ad.observed_retry_after_seconds is not distinct from p_retry_after_seconds) then
    return jsonb_build_object('ok',false,'order_id',v_order.id,'delivery_attempt_id',v_attempt.id,
      'error',jsonb_build_object('code','admission_required','message','Matching admitted outcome receipt is required'));
  end if;

  -- Identical terminal replays are recognized before checking the active lease.
  if v_attempt.status = 'accepted' then
    if v_outcome = 'accepted'
      and v_attempt.provider_message_id is not distinct from v_provider_message_id then
      return jsonb_build_object(
        'ok', true,
        'status', 'accepted',
        'accepted', true,
        'manual_review',
          v_fulfillment.email_status = 'manual_review'
          and v_fulfillment.email_last_error_code
            = 'delivery_entry_snapshot_drift',
        'order_id', v_order.id,
        'delivery_attempt_id', v_attempt.id,
        'idempotent', true
      );
    end if;

    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'delivery_attempt_id', v_attempt.id,
      'error', jsonb_build_object(
        'code', 'outcome_conflict',
        'message', 'Delivery outcome conflict'
      )
    );
  end if;

  if v_attempt.status = 'failed' then
    if v_outcome = 'failed'
      and v_attempt.error_code is not distinct from v_error_code then
      return jsonb_build_object(
        'ok', true,
        'status', 'failed',
        'order_id', v_order.id,
        'delivery_attempt_id', v_attempt.id,
        'idempotent', true
      );
    end if;

    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'delivery_attempt_id', v_attempt.id,
      'error', jsonb_build_object(
        'code', 'outcome_conflict',
        'message', 'Delivery outcome conflict'
      )
    );
  end if;

  if v_attempt.status = 'ambiguous' then
    if v_outcome = 'ambiguous'
      and v_attempt.error_code is not distinct from v_error_code then
      return jsonb_build_object(
        'ok', true,
        'status', 'ambiguous',
        'order_id', v_order.id,
        'delivery_attempt_id', v_attempt.id,
        'idempotent', true
      );
    end if;

    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'delivery_attempt_id', v_attempt.id,
      'error', jsonb_build_object(
        'code', 'outcome_conflict',
        'message', 'Delivery outcome conflict'
      )
    );
  end if;

  if v_attempt.status <> 'processing'
    or v_attempt.generation is distinct from v_fulfillment.email_generation then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'delivery_attempt_id', v_attempt.id,
      'error', jsonb_build_object(
        'code', 'outcome_conflict',
        'message', 'Delivery outcome conflict'
      )
    );
  end if;

  v_now := clock_timestamp();

  if v_fulfillment.reconcile_lease_token is distinct from p_reconcile_lease_token
    or v_fulfillment.reconcile_lease_epoch is distinct from p_reconcile_lease_epoch
    or v_fulfillment.reconcile_lease_expires_at is null
    or v_fulfillment.reconcile_lease_expires_at <= v_now then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'delivery_attempt_id', v_attempt.id,
      'error', jsonb_build_object('code', 'stale_lease', 'message', 'Stale lease')
    );
  end if;

  perform 1
  from public.access_order_items
  where access_order_items.order_id = v_order.id
  order by access_order_items.id
  for update;

  perform 1
  from public.access_entries
  where access_entries.order_id = v_order.id
  order by
    access_entries.order_item_id,
    access_entries.unit_index,
    access_entries.id
  for update;

  select entry_ids, entry_count, entry_snapshot_hash
  into v_entry_ids, v_entry_count, v_entry_snapshot_hash
  from public.access_core_entry_snapshot(v_order.id);

  v_now := clock_timestamp();

  if v_fulfillment.reconcile_lease_token is distinct from p_reconcile_lease_token
    or v_fulfillment.reconcile_lease_epoch is distinct from p_reconcile_lease_epoch
    or v_fulfillment.reconcile_lease_expires_at is null
    or v_fulfillment.reconcile_lease_expires_at <= v_now then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'delivery_attempt_id', v_attempt.id,
      'error', jsonb_build_object('code', 'stale_lease', 'message', 'Stale lease')
    );
  end if;

  v_snapshot_drift :=
    v_entry_ids is distinct from v_attempt.entry_ids
    or v_entry_count is distinct from v_attempt.entry_count
    or v_entry_snapshot_hash is distinct from v_attempt.entry_snapshot_hash;

  if v_outcome = 'accepted' then
    if exists (
      select 1
      from public.access_email_delivery_attempts
      where access_email_delivery_attempts.provider = v_attempt.provider
        and access_email_delivery_attempts.provider_message_id = v_provider_message_id
        and access_email_delivery_attempts.id <> v_attempt.id
    ) then
      return jsonb_build_object(
        'ok', false,
        'order_id', v_order.id,
        'delivery_attempt_id', v_attempt.id,
        'error', jsonb_build_object(
          'code', 'provider_message_conflict',
          'message', 'Provider message conflict'
        )
      );
    end if;

    if not v_snapshot_drift then
      begin
        update public.access_entries
        set
          email_status = 'sent',
          email_sent_at = case
            when access_entries.email_status = 'sent'
              and access_entries.email_sent_at is not null
              then access_entries.email_sent_at
            else v_now
          end
        where access_entries.order_id = v_order.id
          and access_entries.id = any(v_attempt.entry_ids);

        get diagnostics v_projected_count = row_count;
        if v_projected_count <> v_attempt.entry_count then
          raise exception using
            errcode = 'P0001',
            message = 'Delivery projection row count mismatch';
        end if;
      exception
        when sqlstate 'P0001' then
          v_projection_failed := true;
      end;
    end if;

    v_snapshot_drift := v_snapshot_drift or v_projection_failed;

    update public.access_email_delivery_attempts
    set
      status = 'accepted',
      provider_message_id = v_provider_message_id,
      error_code = null,
      finished_at = v_now
    where id = v_attempt.id;

    if v_snapshot_drift then
      update public.access_order_fulfillments
      set
        email_status = 'manual_review',
        email_next_attempt_at = null,
        email_sent_at = null,
        email_last_error_code = 'delivery_entry_snapshot_drift',
        email_last_error_at = v_now,
        email_provider_message_id = null,
        reconcile_lease_token = null,
        reconcile_lease_expires_at = null,
        updated_at = v_now
      where order_id = v_order.id;
    else
      update public.access_order_fulfillments
      set
        email_status = 'sent',
        email_next_attempt_at = null,
        email_sent_at = v_now,
        email_last_error_code = null,
        email_last_error_at = null,
        email_provider_message_id = v_provider_message_id,
        reconcile_lease_token = null,
        reconcile_lease_expires_at = null,
        updated_at = v_now
      where order_id = v_order.id;
    end if;

    return jsonb_build_object(
      'ok', true,
      'status', 'accepted',
      'accepted', true,
      'manual_review', v_snapshot_drift,
      'order_id', v_order.id,
      'delivery_attempt_id', v_attempt.id,
      'idempotent', false
    );
  end if;

  if v_outcome = 'failed' then
    update public.access_email_delivery_attempts
    set
      status = 'failed',
      provider_message_id = null,
      error_code = v_error_code,
      finished_at = v_now
    where id = v_attempt.id;

    if v_snapshot_drift then
      update public.access_order_fulfillments
      set
        email_status = 'manual_review',
        email_next_attempt_at = null,
        email_sent_at = null,
        email_last_error_code = 'delivery_entry_snapshot_drift',
        email_last_error_at = v_now,
        email_provider_message_id = null,
        reconcile_lease_token = null,
        reconcile_lease_expires_at = null,
        updated_at = v_now
      where order_id = v_order.id;
    else
      update public.access_order_fulfillments
      set
        email_status = case
          when p_retry_after_seconds is null then 'manual_review'
          else 'failed'
        end,
        email_next_attempt_at = case
          when p_retry_after_seconds is null then null
          else v_now + make_interval(secs => p_retry_after_seconds)
        end,
        email_sent_at = null,
        email_last_error_code = v_error_code,
        email_last_error_at = v_now,
        email_provider_message_id = null,
        reconcile_lease_token = null,
        reconcile_lease_expires_at = null,
        updated_at = v_now
      where order_id = v_order.id;
    end if;

    return jsonb_build_object(
      'ok', true,
      'status', case
        when v_snapshot_drift or p_retry_after_seconds is null
          then 'manual_review'
        else 'failed'
      end,
      'manual_review', v_snapshot_drift or p_retry_after_seconds is null,
      'order_id', v_order.id,
      'delivery_attempt_id', v_attempt.id,
      'retryable', not v_snapshot_drift and p_retry_after_seconds is not null,
      'idempotent', false
    );
  end if;

  update public.access_email_delivery_attempts
  set
    status = 'ambiguous',
    provider_message_id = null,
    error_code = v_error_code,
    finished_at = null
  where id = v_attempt.id;

  if v_snapshot_drift then
    update public.access_order_fulfillments
    set
      email_status = 'manual_review',
      email_next_attempt_at = null,
      email_sent_at = null,
      email_last_error_code = 'delivery_entry_snapshot_drift',
      email_last_error_at = v_now,
      email_provider_message_id = null,
      reconcile_lease_token = null,
      reconcile_lease_expires_at = null,
      updated_at = v_now
    where order_id = v_order.id;
  else
    update public.access_order_fulfillments
    set
      email_status = case
        when v_now >= v_attempt.idempotency_expires_at then 'manual_review'
        else 'failed'
      end,
      email_next_attempt_at = case
        when v_now >= v_attempt.idempotency_expires_at then null
        when p_retry_after_seconds is null then v_now
        else v_now + make_interval(secs => p_retry_after_seconds)
      end,
      email_sent_at = null,
      email_last_error_code = case
        when v_now >= v_attempt.idempotency_expires_at
          then 'ambiguous_idempotency_window_expired'
        else v_error_code
      end,
      email_last_error_at = v_now,
      email_provider_message_id = null,
      reconcile_lease_token = null,
      reconcile_lease_expires_at = null,
      updated_at = v_now
    where order_id = v_order.id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'status', case
      when v_snapshot_drift or v_now >= v_attempt.idempotency_expires_at
        then 'manual_review'
      else 'ambiguous'
    end,
    'manual_review', v_snapshot_drift or v_now >= v_attempt.idempotency_expires_at,
    'order_id', v_order.id,
    'delivery_attempt_id', v_attempt.id,
    'retryable',
      not v_snapshot_drift and v_now < v_attempt.idempotency_expires_at,
    'idempotent', false
  );
exception
  when unique_violation then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'provider_message_conflict',
        'message', 'Provider message conflict'
      )
    );
  when lock_not_available or deadlock_detected or serialization_failure then
    return jsonb_build_object(
      'ok', false,
      'retryable', true,
      'error', jsonb_build_object(
        'code', 'concurrency_conflict',
        'message', 'Concurrency conflict'
      )
    );
  when others then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'internal_error', 'message', 'Internal error')
    );
end;
$$;
$f01_predecessor_3$;

 execute $f01_predecessor_4$
create or replace function public.release_access_fulfillment_lease(
  p_order_id uuid,
  p_reconcile_lease_token uuid,
  p_reconcile_lease_epoch bigint,
  p_retry_after_seconds integer default null,
  p_error_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.access_orders%rowtype;
  v_fulfillment public.access_order_fulfillments%rowtype;
  v_now timestamptz;
  v_error_code text := nullif(trim(p_error_code), '');
  v_processing_found boolean := false;
begin
  if p_order_id is null
    or p_reconcile_lease_token is null
    or p_reconcile_lease_epoch is null
    or p_reconcile_lease_epoch < 1
    or (
      p_retry_after_seconds is not null
      and (p_retry_after_seconds < 0 or p_retry_after_seconds > 604800)
    ) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'invalid_request', 'message', 'Invalid request')
    );
  end if;

  select *
  into v_order
  from public.access_orders
  where access_orders.id = p_order_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'order_not_found', 'message', 'Order not found')
    );
  end if;

  select *
  into v_fulfillment
  from public.access_order_fulfillments
  where access_order_fulfillments.order_id = v_order.id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'fulfillment_not_found',
        'message', 'Fulfillment not found'
      )
    );
  end if;

  perform 1
  from public.access_email_delivery_attempts
  where access_email_delivery_attempts.order_id = v_order.id
    and access_email_delivery_attempts.generation = v_fulfillment.email_generation
    and access_email_delivery_attempts.status = 'processing'
  order by access_email_delivery_attempts.created_at, access_email_delivery_attempts.id
  limit 1
  for update;
  v_processing_found := found;

  v_now := clock_timestamp();

  if v_fulfillment.reconcile_lease_token is distinct from p_reconcile_lease_token
    or v_fulfillment.reconcile_lease_epoch is distinct from p_reconcile_lease_epoch
    or v_fulfillment.reconcile_lease_expires_at is null
    or v_fulfillment.reconcile_lease_expires_at <= v_now then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object('code', 'stale_lease', 'message', 'Stale lease')
    );
  end if;

  if v_processing_found or v_fulfillment.email_status = 'processing' then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'provider_outcome_required',
        'message', 'Provider outcome is required'
      )
    );
  end if;

  if v_fulfillment.issuance_status = 'manual_review'
    or v_fulfillment.issuance_review_status = 'manual_review'
    or v_fulfillment.email_status in ('sent', 'manual_review') then
    update public.access_order_fulfillments
    set
      reconcile_lease_token = null,
      reconcile_lease_expires_at = null,
      updated_at = v_now
    where order_id = v_order.id;

    return jsonb_build_object(
      'ok', true,
      'status', 'released',
      'terminal', true,
      'order_id', v_order.id,
      'epoch', v_fulfillment.reconcile_lease_epoch,
      'retryable', false
    );
  end if;

  if v_fulfillment.issuance_status in ('pending', 'partial') then
    update public.access_order_fulfillments
    set
      issuance_next_attempt_at = v_now + make_interval(
        secs => coalesce(p_retry_after_seconds, 0)
      ),
      issuance_last_error_code = case
        when v_error_code is not null then v_error_code
        else issuance_last_error_code
      end,
      issuance_last_error_at = case
        when v_error_code is not null then v_now
        else issuance_last_error_at
      end,
      reconcile_lease_token = null,
      reconcile_lease_expires_at = null,
      updated_at = v_now
    where order_id = v_order.id;
  else
    update public.access_order_fulfillments
    set
      email_status = case
        when v_error_code is not null then 'failed'
        else email_status
      end,
      email_next_attempt_at = v_now + make_interval(
        secs => coalesce(p_retry_after_seconds, 0)
      ),
      email_last_error_code = case
        when v_error_code is not null then v_error_code
        else email_last_error_code
      end,
      email_last_error_at = case
        when v_error_code is not null then v_now
        else email_last_error_at
      end,
      reconcile_lease_token = null,
      reconcile_lease_expires_at = null,
      updated_at = v_now
    where order_id = v_order.id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'status', 'released',
    'order_id', v_order.id,
    'epoch', v_fulfillment.reconcile_lease_epoch,
    'retryable', true
  );
exception
  when lock_not_available or deadlock_detected or serialization_failure then
    return jsonb_build_object(
      'ok', false,
      'retryable', true,
      'error', jsonb_build_object(
        'code', 'concurrency_conflict',
        'message', 'Concurrency conflict'
      )
    );
  when others then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object('code', 'internal_error', 'message', 'Internal error')
    );
end;
$$;
$f01_predecessor_4$;

 execute $f01_predecessor_5$
create or replace function public.record_access_email_preclaim_terminal_failure(
  p_order_id uuid,
  p_reconcile_lease_token uuid,
  p_reconcile_lease_epoch bigint,
  p_email_generation integer,
  p_error_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.access_orders%rowtype;
  v_fulfillment public.access_order_fulfillments%rowtype;
  v_request_hash text;
  v_now timestamptz;
  v_processing_count integer := 0;
  v_ambiguous_count integer := 0;
  v_accepted_count integer := 0;
begin
  if p_order_id is null
    or p_reconcile_lease_token is null
    or p_reconcile_lease_epoch is null
    or p_reconcile_lease_epoch < 1
    or p_email_generation is null
    or p_email_generation < 1
    or p_error_code is null
    or char_length(p_error_code) = 0
    or p_error_code ~ '[[:space:]]' then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'invalid_request',
        'message', 'Invalid request'
      )
    );
  end if;

  if p_error_code not in (
    'order_invalid',
    'order_items_invalid',
    'entries_not_found',
    'entries_invalid',
    'entry_count_mismatch',
    'entry_not_deliverable',
    'source_invalid',
    'invalid_recipient'
  ) then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'invalid_error_code',
        'message', 'Invalid error code'
      )
    );
  end if;

  v_request_hash := pg_catalog.encode(
    pg_catalog.sha256(
      pg_catalog.convert_to(
        pg_catalog.jsonb_build_array(
          'access-email-preclaim-terminal-v1',
          p_order_id,
          p_reconcile_lease_token,
          p_reconcile_lease_epoch,
          p_email_generation,
          p_error_code
        )::text,
        'UTF8'
      )
    ),
    'hex'
  );

  select *
  into v_order
  from public.access_orders
  where access_orders.id = p_order_id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'order_not_found',
        'message', 'Order not found'
      )
    );
  end if;

  select *
  into v_fulfillment
  from public.access_order_fulfillments
  where access_order_fulfillments.order_id = v_order.id
  for update;

  if not found then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'fulfillment_not_found',
        'message', 'Fulfillment not found'
      )
    );
  end if;

  -- Lock every current-generation attempt in deterministic order before
  -- reading attempt state or the wall clock.
  perform 1
  from public.access_email_delivery_attempts
  where access_email_delivery_attempts.order_id = v_order.id
    and access_email_delivery_attempts.generation = v_fulfillment.email_generation
  order by
    access_email_delivery_attempts.created_at,
    access_email_delivery_attempts.id
  for update;

  select
    count(*) filter (where status = 'processing')::integer,
    count(*) filter (where status = 'ambiguous')::integer,
    count(*) filter (where status = 'accepted')::integer
  into
    v_processing_count,
    v_ambiguous_count,
    v_accepted_count
  from public.access_email_delivery_attempts
  where access_email_delivery_attempts.order_id = v_order.id
    and access_email_delivery_attempts.generation = v_fulfillment.email_generation;

  v_now := clock_timestamp();

  if v_fulfillment.email_generation is distinct from p_email_generation then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'generation_mismatch',
        'message', 'Email generation mismatch'
      )
    );
  end if;

  -- Lost-response replay is intentionally evaluated before the active-lease
  -- fence. The canonical request hash proves the cleared lease token, while
  -- the locked attempt snapshot preserves any prior ambiguous evidence.
  if v_order.status = 'paid'
    and v_fulfillment.reconcile_lease_epoch = p_reconcile_lease_epoch
    and v_fulfillment.email_status = 'manual_review'
    and v_fulfillment.email_preclaim_terminal_request_hash is not null
    and v_fulfillment.email_preclaim_terminal_request_hash = v_request_hash
    and v_fulfillment.email_last_error_code = p_error_code
    and v_fulfillment.email_last_error_at is not null
    and v_fulfillment.email_next_attempt_at is null
    and v_fulfillment.email_sent_at is null
    and v_fulfillment.email_provider_message_id is null
    and v_fulfillment.reconcile_lease_token is null
    and v_fulfillment.reconcile_lease_expires_at is null
    and v_fulfillment.issuance_status = 'complete'
    and v_fulfillment.issuance_review_status = 'none'
    and v_fulfillment.updated_at = v_fulfillment.email_last_error_at
    and v_processing_count = 0
    and v_accepted_count = 0
    and v_ambiguous_count in (0, 1) then
    return jsonb_build_object(
      'ok', true,
      'status', 'manual_review',
      'terminal', true,
      'order_id', v_order.id,
      'generation', v_fulfillment.email_generation,
      'epoch', v_fulfillment.reconcile_lease_epoch,
      'error_code', v_fulfillment.email_last_error_code,
      'idempotent', true
    );
  end if;

  if v_processing_count > 0 then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'provider_outcome_required',
        'message', 'Provider outcome is required'
      )
    );
  end if;

  if v_fulfillment.email_preclaim_terminal_request_hash is not null then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'delivery_state_conflict',
        'message', 'Delivery state conflict'
      )
    );
  end if;

  if v_accepted_count > 0 then
    if v_fulfillment.email_status = 'sent' then
      return jsonb_build_object(
        'ok', false,
        'order_id', v_order.id,
        'error', jsonb_build_object(
          'code', 'email_already_sent',
          'message', 'Email already sent'
        )
      );
    end if;

    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'delivery_state_conflict',
        'message', 'Delivery state conflict'
      )
    );
  end if;

  if v_fulfillment.email_status = 'sent' then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'email_already_sent',
        'message', 'Email already sent'
      )
    );
  end if;

  if v_fulfillment.email_status = 'manual_review'
    or v_order.status <> 'paid' then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'delivery_state_conflict',
        'message', 'Delivery state conflict'
      )
    );
  end if;

  if v_fulfillment.reconcile_lease_token is distinct from p_reconcile_lease_token
    or v_fulfillment.reconcile_lease_epoch is distinct from p_reconcile_lease_epoch
    or v_fulfillment.reconcile_lease_expires_at is null
    or v_fulfillment.reconcile_lease_expires_at <= v_now then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'stale_lease',
        'message', 'Stale lease'
      )
    );
  end if;

  if v_fulfillment.issuance_status <> 'complete'
    or v_fulfillment.issuance_review_status <> 'none'
    or v_fulfillment.email_status not in ('pending', 'failed') then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'delivery_state_conflict',
        'message', 'Delivery state conflict'
      )
    );
  end if;

  if v_ambiguous_count > 1
    or (
      v_ambiguous_count = 1
      and v_fulfillment.email_status <> 'failed'
    ) then
    return jsonb_build_object(
      'ok', false,
      'order_id', v_order.id,
      'error', jsonb_build_object(
        'code', 'delivery_state_conflict',
        'message', 'Delivery state conflict'
      )
    );
  end if;

  update public.access_order_fulfillments
  set
    email_status = 'manual_review',
    email_next_attempt_at = null,
    email_sent_at = null,
    email_last_error_code = p_error_code,
    email_last_error_at = v_now,
    email_provider_message_id = null,
    reconcile_lease_token = null,
    reconcile_lease_expires_at = null,
    email_preclaim_terminal_request_hash = v_request_hash,
    updated_at = v_now
  where order_id = v_order.id;

  return jsonb_build_object(
    'ok', true,
    'status', 'manual_review',
    'terminal', true,
    'order_id', v_order.id,
    'generation', p_email_generation,
    'epoch', p_reconcile_lease_epoch,
    'error_code', p_error_code,
    'idempotent', false
  );
exception
  when lock_not_available or deadlock_detected or serialization_failure then
    return jsonb_build_object(
      'ok', false,
      'retryable', true,
      'error', jsonb_build_object(
        'code', 'concurrency_conflict',
        'message', 'Concurrency conflict'
      )
    );
  when others then
    return jsonb_build_object(
      'ok', false,
      'error', jsonb_build_object(
        'code', 'internal_error',
        'message', 'Internal error'
      )
    );
end;
$$;
$f01_predecessor_5$;
 execute $f01_payment_rpcs$
create function public.read_access_bancard_operation(p_key text,p_request_hash text,p_dispatch_id uuid) returns jsonb
language plpgsql volatile security definer set search_path='' as $body$
declare v_c public.access_checkout_idempotency_keys%rowtype;v_o public.access_orders%rowtype;
 v_p public.payment_attempts%rowtype;v_op jsonb;v_result jsonb;v_phase text;
 v_checkout_id uuid;v_order_id uuid;v_payment_attempt_id uuid;
 v_checkout jsonb;v_public jsonb;v_body jsonb;v_http integer;v_legacy boolean:=false;v_admitted boolean;
begin
 if p_key is null or pg_catalog.char_length(p_key) not between 8 and 128 or p_key<>pg_catalog.btrim(p_key)
  or p_request_hash is null or p_request_hash!~'^[0-9a-f]{64}$' then
  raise exception using errcode='22023',message='Invalid payment operation identity';end if;
 perform pg_catalog.set_config('lock_timeout','500ms',true);
 v_result:=pg_catalog.jsonb_build_object('ok',true,'status','ABSENT','idempotent',true,
  'checkout_id',null,'order_id',null,'payment_attempt_id',null,'dispatch_id',null,
  'provider_attempt_ref',null,'checkout',null,'public_result',null,'error',null);
 select * into v_c from public.access_checkout_idempotency_keys where provider='bancard' and provider_operation='single_buy' and idempotency_key collate "C"=p_key collate "C";
 if not found then return v_result;end if;
 -- Discover the parent without owning C, then acquire O -> P -> C.
 v_checkout_id:=v_c.id;v_order_id:=v_c.order_id;v_payment_attempt_id:=v_c.payment_attempt_id;
 if v_order_id is not null then
  select * into v_o from public.access_orders where id=v_order_id for update;
  if not found then raise exception using errcode='55000',message='Payment operation parent mismatch';end if;
  select * into v_p from public.payment_attempts where id=v_payment_attempt_id and order_id=v_order_id for update;
  if not found then raise exception using errcode='55000',message='Payment operation attempt mismatch';end if;
 end if;
 select * into v_c from public.access_checkout_idempotency_keys where id=v_checkout_id for update;
 if not found then raise exception using errcode='40001',message='Payment operation changed during readback';end if;
 if row(v_c.order_id,v_c.payment_attempt_id) is distinct from row(v_order_id,v_payment_attempt_id) then
  raise exception using errcode='40001',message='Payment operation binding changed during readback';end if;
 if v_c.provider collate "C" is distinct from 'bancard' collate "C"
  or v_c.provider_operation collate "C" is distinct from 'single_buy' collate "C"
  or v_c.idempotency_key collate "C" is distinct from p_key collate "C"
  or v_c.request_hash collate "C" is distinct from p_request_hash collate "C"
  or row(v_c.order_id,v_c.payment_attempt_id) is distinct from row(v_o.id,v_p.id)
  or(v_order_id is not null and(v_p.order_id is distinct from v_o.id or v_p.provider<>'bancard' or v_p.provider_operation<>'single_buy')) then
  return v_result||pg_catalog.jsonb_build_object('ok',false,'status','IDENTITY_CONFLICT',
   'error',pg_catalog.jsonb_build_object('code','identity_conflict','message','Payment operation identity conflict'));end if;
 v_op:=v_c.error_payload->'m051_payment_operation';
 if v_op is null then
  -- A closed legacy cached result can be replayed, but an unbound in-flight row
  -- is never reclaimed as a new external operation.
  v_legacy:=true;
  if v_c.status='succeeded' then
   v_public:=pg_catalog.jsonb_build_object('status',200,'body',v_c.response_payload);
  elsif v_c.status='failed' then
   v_http:=case v_c.error_payload#>>'{error,code}'
    when 'invalid_request' then 400 when 'quantity_limit_exceeded' then 400 when 'checkout_failed' then 400
    when 'idempotency_conflict' then 409 when 'checkout_in_progress' then 409 when 'stock_unconfigured' then 409 when 'sold_out' then 409
    when 'bancard_timeout' then 202 when 'bancard_ambiguous' then 202 when 'bancard_http_error' then 502 else 500 end;
   v_public:=pg_catalog.jsonb_build_object('status',v_http,'body',v_c.error_payload);
  else
   return v_result||pg_catalog.jsonb_build_object('ok',false,'status','IDENTITY_CONFLICT','checkout_id',v_c.id,
   'error',pg_catalog.jsonb_build_object('code','legacy_unbound_requires_reconciliation','message','Legacy operation requires reconciliation'));
  end if;
 else
 if pg_catalog.jsonb_typeof(v_c.error_payload) is distinct from 'object'
  or not(v_c.error_payload ? 'm051_payment_operation')
  or(v_c.error_payload-array['m051_payment_operation','public_error'])<>'{}'::jsonb
  or pg_catalog.jsonb_typeof(v_op) is distinct from 'object'
  or not(v_op ?& array['version','phase','dispatch_id','provider_attempt_ref','admitted_at','outcome','reconciliation_required_if_unsettled'])
  or(v_op-array['version','phase','dispatch_id','provider_attempt_ref','admitted_at','outcome','reconciliation_required_if_unsettled'])<>'{}'::jsonb
  or pg_catalog.jsonb_typeof(v_c.response_payload) is distinct from 'object'
  or not(v_c.response_payload ?& array['version','checkout','public_result'])
  or(v_c.response_payload-array['version','checkout','public_result'])<>'{}'::jsonb
  or v_op->'version' is distinct from '1'::jsonb
  or v_c.response_payload->'version' is distinct from '1'::jsonb
  or v_op->>'phase' not in('CHECKOUT_COMMITTED','MAY_HAVE_STARTED','SETTLED')
  or pg_catalog.jsonb_typeof(v_op->'phase') is distinct from 'string'
  or pg_catalog.jsonb_typeof(v_op->'outcome') is distinct from 'string'
  or v_op->>'outcome' not in('NOT_STARTED','UNKNOWN','KNOWN_SUCCESS','KNOWN_FAILURE')
  or pg_catalog.jsonb_typeof(v_op->'reconciliation_required_if_unsettled') is distinct from 'boolean' then
  raise exception using errcode='55000',message='Malformed payment operation envelope';end if;
 v_phase:=v_op->>'phase';v_checkout:=v_c.response_payload->'checkout';v_public:=v_c.response_payload->'public_result';
 v_admitted:=v_phase='MAY_HAVE_STARTED' or(v_phase='SETTLED' and v_order_id is not null);
 if v_admitted then
  if pg_catalog.jsonb_typeof(v_op->'dispatch_id') is distinct from 'string'
   or(v_op->>'dispatch_id')!~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   or pg_catalog.jsonb_typeof(v_op->'provider_attempt_ref') is distinct from 'string'
   or pg_catalog.char_length(pg_catalog.btrim(v_op->>'provider_attempt_ref'))=0
   or pg_catalog.jsonb_typeof(v_op->'admitted_at') is distinct from 'string'
   or not pg_catalog.pg_input_is_valid(v_op->>'admitted_at','timestamp with time zone')
   or(v_op->>'provider_attempt_ref') collate "C" is distinct from v_p.provider_attempt_ref collate "C" then
   raise exception using errcode='55000',message='Malformed payment admission identity';end if;
  if not pg_catalog.isfinite((v_op->>'admitted_at')::timestamptz) then
   raise exception using errcode='55000',message='Malformed payment admission time';end if;
 elsif v_op->'dispatch_id' is distinct from 'null'::jsonb
  or v_op->'provider_attempt_ref' is distinct from 'null'::jsonb
  or v_op->'admitted_at' is distinct from 'null'::jsonb then
  raise exception using errcode='55000',message='Unexpected payment admission identity';end if;
 if v_order_id is null then
  if v_phase<>'SETTLED' or v_c.status<>'failed' or v_checkout is distinct from 'null'::jsonb
   or v_op->'outcome' is distinct from '"NOT_STARTED"'::jsonb
   or v_op->'reconciliation_required_if_unsettled' is distinct from 'false'::jsonb then
   raise exception using errcode='55000',message='Malformed unbound payment result';end if;
 else
  if pg_catalog.jsonb_typeof(v_checkout) is distinct from 'object'
   or not(v_checkout ?& array['ok','order_id','public_ref','status','expires_at','payment_attempt_id','provider','provider_operation','amount_gs','currency','provider_amount_text'])
   or(v_checkout-array['ok','order_id','public_ref','status','expires_at','payment_attempt_id','provider','provider_operation','amount_gs','currency','provider_amount_text'])<>'{}'::jsonb
   or v_checkout->'ok' is distinct from 'true'::jsonb
   or v_checkout->'order_id' is distinct from pg_catalog.to_jsonb(v_order_id)
   or v_checkout->'payment_attempt_id' is distinct from pg_catalog.to_jsonb(v_payment_attempt_id)
   or v_checkout->'public_ref' is distinct from pg_catalog.to_jsonb(v_o.public_ref)
   or v_checkout->'status' is distinct from '"pending_payment"'::jsonb
   or v_checkout->'provider' is distinct from '"bancard"'::jsonb
   or v_checkout->'provider_operation' is distinct from '"single_buy"'::jsonb
   or v_checkout->'currency' is distinct from '"PYG"'::jsonb
   or pg_catalog.jsonb_typeof(v_checkout->'amount_gs') is distinct from 'number'
   or(v_checkout->>'amount_gs')!~'^[1-9][0-9]*$'
   or v_checkout->'provider_amount_text' is distinct from pg_catalog.to_jsonb((v_checkout->>'amount_gs')||'.00')
   or pg_catalog.jsonb_typeof(v_checkout->'expires_at') is distinct from 'string'
   or not pg_catalog.pg_input_is_valid(v_checkout->>'expires_at','timestamp with time zone') then
   raise exception using errcode='55000',message='Malformed frozen checkout projection';end if;
  if not pg_catalog.isfinite((v_checkout->>'expires_at')::timestamptz) then
   raise exception using errcode='55000',message='Malformed frozen checkout expiry';end if;
 end if;
 if v_phase='CHECKOUT_COMMITTED' then
  if v_c.status<>'processing' or v_order_id is null or v_public is distinct from 'null'::jsonb
   or v_op->'outcome' is distinct from '"NOT_STARTED"'::jsonb
   or v_op->'reconciliation_required_if_unsettled' is distinct from 'false'::jsonb then
   raise exception using errcode='55000',message='Malformed pre-dispatch payment state';end if;
 elsif v_phase='MAY_HAVE_STARTED' then
  if v_c.status<>'processing' or v_order_id is null or v_public is distinct from 'null'::jsonb
   or v_op->'outcome' is distinct from '"UNKNOWN"'::jsonb
   or v_op->'reconciliation_required_if_unsettled' is distinct from 'true'::jsonb then
   raise exception using errcode='55000',message='Malformed admitted payment state';end if;
 elsif v_order_id is not null then
  if not coalesce(
   (v_c.status='succeeded' and v_op->>'outcome'='KNOWN_SUCCESS' and v_op->'reconciliation_required_if_unsettled'='false'::jsonb)
   or(v_c.status='failed' and v_op->>'outcome'='KNOWN_FAILURE' and v_op->'reconciliation_required_if_unsettled'='false'::jsonb)
   or(v_c.status='manual_review' and v_op->>'outcome' in('KNOWN_SUCCESS','KNOWN_FAILURE','UNKNOWN') and v_op->'reconciliation_required_if_unsettled'='true'::jsonb),false) then
   raise exception using errcode='55000',message='Malformed settled payment state';end if;
 end if;
 if v_phase<>'SETTLED' then
  if coalesce(v_c.error_payload->'public_error','null'::jsonb) is distinct from 'null'::jsonb then
   raise exception using errcode='55000',message='Unexpected pre-result public error';end if;
 elsif v_public is null or v_public='null'::jsonb then
  raise exception using errcode='55000',message='Missing settled public result';end if;
 end if;
 if v_legacy or v_phase='SETTLED' then
 if pg_catalog.jsonb_typeof(v_public) is distinct from 'object'
  or not(v_public ?& array['status','body']) or(v_public-array['status','body'])<>'{}'::jsonb
  or pg_catalog.jsonb_typeof(v_public->'status') is distinct from 'number'
  or pg_catalog.jsonb_typeof(v_public->'body') is distinct from 'object' then
  raise exception using errcode='55000',message='Malformed public payment result';end if;
 v_body:=v_public->'body';
 if v_body->'ok'='true'::jsonb then
  if pg_catalog.jsonb_typeof(v_body) is distinct from 'object'
   or not(v_body ?& array['ok','public_ref','expires_at','amount_gs','currency','provider_amount_text','provider','provider_operation','shop_process_id','process_id','iframe'])
   or(v_body-array['ok','public_ref','expires_at','amount_gs','currency','provider_amount_text','provider','provider_operation','shop_process_id','process_id','iframe'])<>'{}'::jsonb
   or v_public->'status' is distinct from '200'::jsonb
   or pg_catalog.jsonb_typeof(v_body->'public_ref') is distinct from 'string'
   or pg_catalog.char_length(pg_catalog.btrim(v_body->>'public_ref'))=0
   or pg_catalog.jsonb_typeof(v_body->'expires_at') is distinct from 'string'
   or not pg_catalog.pg_input_is_valid(v_body->>'expires_at','timestamp with time zone')
   or pg_catalog.jsonb_typeof(v_body->'amount_gs') is distinct from 'number'
   or(v_body->>'amount_gs')!~'^[1-9][0-9]*$'
   or v_body->'currency' is distinct from '"PYG"'::jsonb
   or v_body->'provider' is distinct from '"bancard"'::jsonb
   or v_body->'provider_operation' is distinct from '"single_buy"'::jsonb
   or v_body->'provider_amount_text' is distinct from pg_catalog.to_jsonb((v_body->>'amount_gs')||'.00')
   or pg_catalog.jsonb_typeof(v_body->'shop_process_id') is distinct from 'string'
   or pg_catalog.char_length(pg_catalog.btrim(v_body->>'shop_process_id'))=0
   or pg_catalog.jsonb_typeof(v_body->'process_id') is distinct from 'string'
   or pg_catalog.char_length(pg_catalog.btrim(v_body->>'process_id'))=0
   or pg_catalog.jsonb_typeof(v_body->'iframe') is distinct from 'object'
   or not((v_body->'iframe') ?& array['public_key','process_id'])
   or((v_body->'iframe')-array['public_key','process_id'])<>'{}'::jsonb
   or pg_catalog.jsonb_typeof(v_body#>'{iframe,public_key}') is distinct from 'string'
   or pg_catalog.char_length(pg_catalog.btrim(v_body#>>'{iframe,public_key}'))=0
   or v_body#>'{iframe,process_id}' is distinct from v_body->'process_id' then
   raise exception using errcode='55000',message='Malformed public payment success';end if;
  if not pg_catalog.isfinite((v_body->>'expires_at')::timestamptz) then
   raise exception using errcode='55000',message='Malformed public payment expiry';end if;
 elsif v_body->'ok'='false'::jsonb then
  if not(v_body ?& array['ok','error']) or(v_body-array['ok','error'])<>'{}'::jsonb
   or pg_catalog.jsonb_typeof(v_body->'error') is distinct from 'object'
   or not((v_body->'error') ?& array['code','message'])
   or((v_body->'error')-array['code','message'])<>'{}'::jsonb
   or pg_catalog.jsonb_typeof(v_body#>'{error,code}') is distinct from 'string'
   or v_body#>>'{error,code}' not in('invalid_request','quantity_limit_exceeded','idempotency_conflict',
    'checkout_in_progress','checkout_failed','stock_unconfigured','sold_out','bancard_config_missing',
    'bancard_http_error','bancard_timeout','bancard_ambiguous','internal_error')
   or pg_catalog.jsonb_typeof(v_body#>'{error,message}') is distinct from 'string'
   or pg_catalog.char_length(pg_catalog.btrim(v_body#>>'{error,message}'))=0 then
   raise exception using errcode='55000',message='Malformed public payment error';end if;
  v_http:=case v_body#>>'{error,code}'
   when 'invalid_request' then 400 when 'quantity_limit_exceeded' then 400 when 'checkout_failed' then 400
   when 'idempotency_conflict' then 409 when 'checkout_in_progress' then 409 when 'stock_unconfigured' then 409 when 'sold_out' then 409
   when 'bancard_timeout' then 202 when 'bancard_ambiguous' then 202 when 'bancard_http_error' then 502 else 500 end;
  if v_public->'status' is distinct from pg_catalog.to_jsonb(v_http) then
   raise exception using errcode='55000',message='Public payment HTTP mapping mismatch';end if;
 else raise exception using errcode='55000',message='Malformed public payment body';end if;
  if not v_legacy then
   if(v_op->>'outcome'='KNOWN_SUCCESS' and v_body->'ok' is distinct from 'true'::jsonb)
    or(v_op->>'outcome'<>'KNOWN_SUCCESS' and v_body->'ok' is distinct from 'false'::jsonb)
    or(v_op->>'outcome'='KNOWN_FAILURE' and v_body#>>'{error,code}' is distinct from 'bancard_http_error')
    or(v_op->>'outcome'='UNKNOWN' and v_body#>>'{error,code}' not in('bancard_timeout','bancard_ambiguous'))
    or coalesce(v_c.error_payload->'public_error','null'::jsonb) is distinct from
      (case when v_body->'ok'='true'::jsonb then 'null'::jsonb else v_body end) then
    raise exception using errcode='55000',message='Payment result outcome mismatch';end if;
   if v_body->'ok'='true'::jsonb and(
    (v_body-array['ok','shop_process_id','process_id','iframe'])
      is distinct from(v_checkout-array['ok','order_id','status','payment_attempt_id'])
    or v_body->'shop_process_id' is distinct from v_op->'provider_attempt_ref') then
    raise exception using errcode='55000',message='Payment public result correlation mismatch';end if;
  elsif v_order_id is not null and v_body->'ok'='true'::jsonb
   and v_body->'public_ref' is distinct from pg_catalog.to_jsonb(v_o.public_ref) then
   raise exception using errcode='55000',message='Legacy payment result correlation mismatch';end if;
 end if;
 if p_dispatch_id is not null and(v_legacy or v_op->>'dispatch_id' is distinct from p_dispatch_id::text) then
  return v_result||pg_catalog.jsonb_build_object('ok',false,'status','IDENTITY_CONFLICT',
   'error',pg_catalog.jsonb_build_object('code','identity_conflict','message','Payment dispatch identity conflict'));end if;
 if v_c.status='manual_review' and not v_legacy then
  v_public:=pg_catalog.jsonb_build_object('status',202,'body',pg_catalog.jsonb_build_object('ok',false,
   'error',pg_catalog.jsonb_build_object('code','bancard_ambiguous','message','Payment is under manual review')));
 end if;
 return v_result||pg_catalog.jsonb_build_object('status',case when v_legacy or v_phase='SETTLED' then 'RESULT_COMMITTED'
   when v_phase='MAY_HAVE_STARTED' then 'DISPATCH_ADMITTED' else 'CHECKOUT_COMMITTED' end,
  'checkout_id',v_c.id,'order_id',v_c.order_id,'payment_attempt_id',v_c.payment_attempt_id,
  'dispatch_id',case when v_legacy then null else v_op->'dispatch_id' end,
  'provider_attempt_ref',case when v_legacy then null else v_op->'provider_attempt_ref' end,
  'checkout',case when v_legacy then null else v_checkout end,'public_result',v_public);
end;$body$;

create function public.create_access_bancard_checkout(p_key text,p_request_hash text,p_source_type text,p_local_id uuid,p_event_id uuid,
 p_access_date date,p_buyer jsonb,p_items jsonb,p_reservation_ttl_seconds integer) returns jsonb
language plpgsql volatile security definer set search_path='' as $body$
declare v_c public.access_checkout_idempotency_keys%rowtype;v_result jsonb;v_checkout jsonb;v_public jsonb;v_now timestamptz;v_created boolean;
 v_code text;v_http integer;v_message text;v_error_body jsonb;
begin
 -- This read enforces identity before any write and never owns existing C first.
 v_result:=public.read_access_bancard_operation(p_key,p_request_hash,null);
 if v_result->>'status'<>'ABSENT' then
  return v_result||pg_catalog.jsonb_build_object('status',case
   when v_result->>'status'='IDENTITY_CONFLICT' then case when v_result#>>'{error,code}'='legacy_unbound_requires_reconciliation'
    then 'LEGACY_UNBOUND_REQUIRES_RECONCILIATION' else 'IDEMPOTENCY_CONFLICT' end
   when v_result->>'status'='RESULT_COMMITTED' then 'EXISTING_RESULT' else 'EXISTING_CHECKOUT' end);
 end if;
 v_now:=pg_catalog.clock_timestamp();
 insert into public.access_checkout_idempotency_keys(provider,provider_operation,idempotency_key,request_hash,status,locked_until,expires_at,created_at,updated_at)
 values('bancard','single_buy',p_key,p_request_hash,'processing',v_now+interval '120 seconds',v_now+interval '24 hours',v_now,v_now)
 on conflict(provider,provider_operation,idempotency_key) do nothing returning * into v_c;
 v_created:=found;
 if not v_created then
  v_result:=public.read_access_bancard_operation(p_key,p_request_hash,null);
  if v_result->>'status'='ABSENT' then raise exception using errcode='40001',message='Checkout identity is outside the current snapshot';end if;
  return v_result||pg_catalog.jsonb_build_object('status',case
   when v_result->>'status'='IDENTITY_CONFLICT' then case when v_result#>>'{error,code}'='legacy_unbound_requires_reconciliation'
    then 'LEGACY_UNBOUND_REQUIRES_RECONCILIATION' else 'IDEMPOTENCY_CONFLICT' end
   when v_result->>'status'='RESULT_COMMITTED' then 'EXISTING_RESULT' else 'EXISTING_CHECKOUT' end);
 end if;
 -- New C is unpublished and binds only O/P created in this same transaction.
 v_checkout:=public.create_access_paid_checkout(p_source_type,p_local_id,p_event_id,p_access_date,p_buyer,p_items,'bancard','single_buy',p_reservation_ttl_seconds);
 if v_checkout->'ok' is distinct from 'true'::jsonb then
  v_code:=case v_checkout#>>'{error,code}' when 'stock_unconfigured' then 'stock_unconfigured'
   when 'sold_out' then 'sold_out' when 'internal_error' then 'internal_error' else 'checkout_failed' end;
  v_http:=case v_code when 'stock_unconfigured' then 409 when 'sold_out' then 409 when 'internal_error' then 500 else 400 end;
  v_message:=case when v_code='internal_error' then 'Internal error'
   else coalesce(v_checkout#>>'{error,message}',case when v_code='stock_unconfigured' then 'Stock is unconfigured'
    when v_code='sold_out' then 'Sold out' else 'Checkout failed' end) end;
  v_error_body:=pg_catalog.jsonb_build_object('ok',false,'error',pg_catalog.jsonb_build_object('code',v_code,'message',v_message));
  v_public:=pg_catalog.jsonb_build_object('status',v_http,'body',v_error_body);
  update public.access_checkout_idempotency_keys set status='failed',failed_at=pg_catalog.clock_timestamp(),updated_at=pg_catalog.clock_timestamp(),
   error_payload=pg_catalog.jsonb_build_object('public_error',v_error_body,'m051_payment_operation',pg_catalog.jsonb_build_object(
    'version',1,'phase','SETTLED','dispatch_id',null,'provider_attempt_ref',null,'admitted_at',null,
    'outcome','NOT_STARTED','reconciliation_required_if_unsettled',false)),
   response_payload=pg_catalog.jsonb_build_object('version',1,'checkout',null,'public_result',v_public)
   where id=v_c.id;
  return public.read_access_bancard_operation(p_key,p_request_hash,null)||pg_catalog.jsonb_build_object('ok',false,'status','EXISTING_RESULT','idempotent',false,'error',v_error_body->'error');
 end if;
 v_checkout:=pg_catalog.jsonb_build_object('ok',v_checkout->'ok','order_id',v_checkout->'order_id',
  'public_ref',v_checkout->'public_ref','status',v_checkout->'status','expires_at',v_checkout->'expires_at',
  'payment_attempt_id',v_checkout->'payment_attempt_id','provider',v_checkout->'provider',
  'provider_operation',v_checkout->'provider_operation','amount_gs',v_checkout->'amount_gs',
  'currency',v_checkout->'currency','provider_amount_text',v_checkout->'provider_amount_text');
 update public.access_checkout_idempotency_keys set order_id=(v_checkout->>'order_id')::uuid,payment_attempt_id=(v_checkout->>'payment_attempt_id')::uuid,
  updated_at=pg_catalog.clock_timestamp(),response_payload=pg_catalog.jsonb_build_object('version',1,'checkout',v_checkout,'public_result',null),
  error_payload=pg_catalog.jsonb_build_object('m051_payment_operation',pg_catalog.jsonb_build_object(
   'version',1,'phase','CHECKOUT_COMMITTED','dispatch_id',null,'provider_attempt_ref',null,'admitted_at',null,
   'outcome','NOT_STARTED','reconciliation_required_if_unsettled',false)) where id=v_c.id;
 return public.read_access_bancard_operation(p_key,p_request_hash,null)||pg_catalog.jsonb_build_object('status','CREATED','idempotent',false);
end;$body$;
create function public.prepare_access_bancard_single_buy(p_order_id uuid,p_payment_attempt_id uuid,p_checkout_id uuid,p_dispatch_id uuid,
 p_provider_attempt_ref text,p_sanitized_request jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $body$
declare v_o public.access_orders%rowtype;v_p public.payment_attempts%rowtype;v_c public.access_checkout_idempotency_keys%rowtype;
 v_op jsonb;v_result jsonb;v_now timestamptz;
begin
 if pg_catalog.num_nonnulls(p_order_id,p_payment_attempt_id,p_checkout_id,p_dispatch_id,p_provider_attempt_ref,p_sanitized_request)<>6
  or pg_catalog.char_length(pg_catalog.btrim(p_provider_attempt_ref))=0
  or pg_catalog.jsonb_typeof(p_sanitized_request)<>'object' then
  raise exception using errcode='22023',message='Invalid SingleBuy preparation';end if;
 perform pg_catalog.set_config('lock_timeout','500ms',true);
 select * into v_o from public.access_orders where id=p_order_id for update;
 if not found then raise exception using errcode='P0002',message='Access order not found';end if;
 select * into v_p from public.payment_attempts where id=p_payment_attempt_id and order_id=p_order_id for update;
 if not found then raise exception using errcode='55000',message='Payment operation attempt mismatch';end if;
 select * into v_c from public.access_checkout_idempotency_keys where id=p_checkout_id for update;
 if not found or v_c.order_id is distinct from p_order_id or v_c.payment_attempt_id is distinct from p_payment_attempt_id
  or v_c.provider<>'bancard' or v_c.provider_operation<>'single_buy' then
  raise exception using errcode='55000',message='Checkout binding mismatch';end if;
 v_result:=public.read_access_bancard_operation(v_c.idempotency_key,v_c.request_hash,null);
 v_op:=v_c.error_payload->'m051_payment_operation';
 if v_op->>'phase' in('MAY_HAVE_STARTED','SETTLED') then
  if v_op->>'dispatch_id' is distinct from p_dispatch_id::text then
   return v_result||pg_catalog.jsonb_build_object('ok',false,'status','OTHER_DISPATCH_ALREADY_ADMITTED');end if;
  if v_op->>'provider_attempt_ref' is distinct from p_provider_attempt_ref or v_p.request_payload is distinct from p_sanitized_request then
   return v_result||pg_catalog.jsonb_build_object('ok',false,'status','REFERENCE_CONFLICT');end if;
  return v_result||pg_catalog.jsonb_build_object('status','SAME_DISPATCH_ADMITTED');
 end if;
 if v_op->>'phase' is distinct from 'CHECKOUT_COMMITTED' or v_c.status<>'processing' or v_p.status<>'created'
  or v_o.status<>'pending_payment' or v_p.last_error is not null or v_p.manual_review_reason is not null
  or v_p.provider<>'bancard' or v_p.provider_operation<>'single_buy'
  or row(v_p.source_type,v_p.local_id,v_p.event_id,v_p.access_date,v_p.amount_gs,v_p.currency)
   is distinct from row(v_o.source_type,v_o.local_id,v_o.event_id,v_o.access_date,v_o.amount_gs,v_o.currency)
  or v_p.provider_amount_text is distinct from v_o.amount_gs::text||'.00'
  or v_c.response_payload#>>'{checkout,order_id}' is distinct from p_order_id::text
  or v_c.response_payload#>>'{checkout,payment_attempt_id}' is distinct from p_payment_attempt_id::text then
  return v_result||pg_catalog.jsonb_build_object('ok',false,'status','STATE_CONFLICT');end if;
 if v_p.provider_attempt_ref is not null and v_p.provider_attempt_ref collate "C" is distinct from p_provider_attempt_ref collate "C" then
  return v_result||pg_catalog.jsonb_build_object('ok',false,'status','REFERENCE_CONFLICT');end if;
 if p_sanitized_request->>'provider' is distinct from 'bancard' or p_sanitized_request->>'provider_operation' is distinct from 'single_buy'
  or p_sanitized_request#>>'{payload,operation,shop_process_id}' is distinct from p_provider_attempt_ref
  or p_sanitized_request#>>'{payload,operation,amount}' is distinct from v_p.provider_amount_text
  or p_sanitized_request#>>'{payload,operation,currency}' is distinct from v_p.currency then
  raise exception using errcode='22023',message='SingleBuy request correlation mismatch';end if;
 if exists(with recursive nodes(value) as(
  select p_sanitized_request union all select child.value from nodes n cross join lateral(
   select value from pg_catalog.jsonb_each(case when pg_catalog.jsonb_typeof(n.value)='object' then n.value else '{}'::jsonb end)
   union all select value from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(n.value)='array' then n.value else '[]'::jsonb end))child)
  select 1 from nodes n cross join lateral pg_catalog.jsonb_each(case when pg_catalog.jsonb_typeof(n.value)='object' then n.value else '{}'::jsonb end)kv
  where kv.key~*'(token|private|secret|authorization|cookie|password|card|cvv|pan)') then
  raise exception using errcode='22023',message='SingleBuy request is not sanitized';end if;
 v_now:=pg_catalog.clock_timestamp();
 update public.payment_attempts set provider_attempt_ref=p_provider_attempt_ref,request_payload=p_sanitized_request,updated_at=v_now where id=p_payment_attempt_id;
 v_op:=pg_catalog.jsonb_build_object('version',1,'phase','MAY_HAVE_STARTED','dispatch_id',p_dispatch_id,
  'provider_attempt_ref',p_provider_attempt_ref,'admitted_at',v_now,'outcome','UNKNOWN','reconciliation_required_if_unsettled',true);
 update public.access_checkout_idempotency_keys set error_payload=pg_catalog.jsonb_build_object('m051_payment_operation',v_op),updated_at=v_now where id=p_checkout_id;
 return public.read_access_bancard_operation(v_c.idempotency_key,v_c.request_hash,p_dispatch_id)
  ||pg_catalog.jsonb_build_object('status','ADMITTED','idempotent',false);
end;$body$;

create function public.record_access_bancard_single_buy_result(p_order_id uuid,p_payment_attempt_id uuid,p_checkout_id uuid,p_dispatch_id uuid,
 p_provider_attempt_ref text,p_disposition text,p_http_status integer,p_sanitized_response jsonb,p_public_result jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $body$
declare v_o public.access_orders%rowtype;v_p public.payment_attempts%rowtype;v_c public.access_checkout_idempotency_keys%rowtype;
 v_op jsonb;v_observation jsonb;v_result jsonb;v_now timestamptz;v_reservation_keys jsonb;v_conflict boolean;
 v_body jsonb;v_http integer;
begin
 if pg_catalog.num_nonnulls(p_order_id,p_payment_attempt_id,p_checkout_id,p_dispatch_id,p_provider_attempt_ref,p_disposition,p_public_result)<>7
  or pg_catalog.char_length(pg_catalog.btrim(p_provider_attempt_ref))=0
  or p_disposition not in('KNOWN_SUCCESS','KNOWN_FAILURE','UNKNOWN')
  or(p_http_status is not null and p_http_status not between 100 and 599)
  or(p_disposition<>'UNKNOWN' and p_http_status is null)
  or pg_catalog.jsonb_typeof(p_public_result)<>'object'
  or p_public_result->>'status'!~'^[1-5][0-9]{2}$'
  or p_public_result->>'status' is null or pg_catalog.jsonb_typeof(p_public_result->'body') is distinct from 'object'
  or(p_disposition='KNOWN_SUCCESS' and p_public_result#>'{body,ok}' is distinct from 'true'::jsonb)
  or(p_disposition<>'KNOWN_SUCCESS' and p_public_result#>'{body,ok}' is distinct from 'false'::jsonb) then
  raise exception using errcode='22023',message='Invalid SingleBuy result';end if;
 if pg_catalog.jsonb_typeof(p_public_result) is distinct from 'object'
  or not(p_public_result ?& array['status','body']) or(p_public_result-array['status','body'])<>'{}'::jsonb
  or pg_catalog.jsonb_typeof(p_public_result->'status') is distinct from 'number'
  or pg_catalog.jsonb_typeof(p_public_result->'body') is distinct from 'object' then
  raise exception using errcode='22023',message='Malformed public payment result';end if;
 v_body:=p_public_result->'body';
 if v_body->'ok'='true'::jsonb then
  if pg_catalog.jsonb_typeof(v_body) is distinct from 'object'
   or not(v_body ?& array['ok','public_ref','expires_at','amount_gs','currency','provider_amount_text','provider','provider_operation','shop_process_id','process_id','iframe'])
   or(v_body-array['ok','public_ref','expires_at','amount_gs','currency','provider_amount_text','provider','provider_operation','shop_process_id','process_id','iframe'])<>'{}'::jsonb
   or p_public_result->'status' is distinct from '200'::jsonb
   or pg_catalog.jsonb_typeof(v_body->'public_ref') is distinct from 'string'
   or pg_catalog.char_length(pg_catalog.btrim(v_body->>'public_ref'))=0
   or pg_catalog.jsonb_typeof(v_body->'expires_at') is distinct from 'string'
   or not pg_catalog.pg_input_is_valid(v_body->>'expires_at','timestamp with time zone')
   or pg_catalog.jsonb_typeof(v_body->'amount_gs') is distinct from 'number'
   or(v_body->>'amount_gs')!~'^[1-9][0-9]*$'
   or v_body->'currency' is distinct from '"PYG"'::jsonb
   or v_body->'provider' is distinct from '"bancard"'::jsonb
   or v_body->'provider_operation' is distinct from '"single_buy"'::jsonb
   or v_body->'provider_amount_text' is distinct from pg_catalog.to_jsonb((v_body->>'amount_gs')||'.00')
   or pg_catalog.jsonb_typeof(v_body->'shop_process_id') is distinct from 'string'
   or pg_catalog.char_length(pg_catalog.btrim(v_body->>'shop_process_id'))=0
   or pg_catalog.jsonb_typeof(v_body->'process_id') is distinct from 'string'
   or pg_catalog.char_length(pg_catalog.btrim(v_body->>'process_id'))=0
   or pg_catalog.jsonb_typeof(v_body->'iframe') is distinct from 'object'
   or not((v_body->'iframe') ?& array['public_key','process_id'])
   or((v_body->'iframe')-array['public_key','process_id'])<>'{}'::jsonb
   or pg_catalog.jsonb_typeof(v_body#>'{iframe,public_key}') is distinct from 'string'
   or pg_catalog.char_length(pg_catalog.btrim(v_body#>>'{iframe,public_key}'))=0
   or v_body#>'{iframe,process_id}' is distinct from v_body->'process_id' then
   raise exception using errcode='22023',message='Malformed public payment success';end if;
  if not pg_catalog.isfinite((v_body->>'expires_at')::timestamptz) then
   raise exception using errcode='22023',message='Malformed public payment expiry';end if;
 elsif v_body->'ok'='false'::jsonb then
  if not(v_body ?& array['ok','error']) or(v_body-array['ok','error'])<>'{}'::jsonb
   or pg_catalog.jsonb_typeof(v_body->'error') is distinct from 'object'
   or not((v_body->'error') ?& array['code','message'])
   or((v_body->'error')-array['code','message'])<>'{}'::jsonb
   or pg_catalog.jsonb_typeof(v_body#>'{error,code}') is distinct from 'string'
   or v_body#>>'{error,code}' not in('invalid_request','quantity_limit_exceeded','idempotency_conflict',
    'checkout_in_progress','checkout_failed','stock_unconfigured','sold_out','bancard_config_missing',
    'bancard_http_error','bancard_timeout','bancard_ambiguous','internal_error')
   or pg_catalog.jsonb_typeof(v_body#>'{error,message}') is distinct from 'string'
   or pg_catalog.char_length(pg_catalog.btrim(v_body#>>'{error,message}'))=0 then
   raise exception using errcode='22023',message='Malformed public payment error';end if;
  v_http:=case v_body#>>'{error,code}'
   when 'invalid_request' then 400 when 'quantity_limit_exceeded' then 400 when 'checkout_failed' then 400
   when 'idempotency_conflict' then 409 when 'checkout_in_progress' then 409 when 'stock_unconfigured' then 409 when 'sold_out' then 409
   when 'bancard_timeout' then 202 when 'bancard_ambiguous' then 202 when 'bancard_http_error' then 502 else 500 end;
  if p_public_result->'status' is distinct from pg_catalog.to_jsonb(v_http) then
   raise exception using errcode='22023',message='Public payment HTTP mapping mismatch';end if;
 else raise exception using errcode='22023',message='Malformed public payment body';end if;
 if(p_disposition='KNOWN_SUCCESS' and v_body->'ok' is distinct from 'true'::jsonb)
  or(p_disposition<>'KNOWN_SUCCESS' and v_body->'ok' is distinct from 'false'::jsonb)
  or(p_disposition='KNOWN_FAILURE' and v_body#>>'{error,code}' is distinct from 'bancard_http_error')
  or(p_disposition='UNKNOWN' and v_body#>>'{error,code}' not in('bancard_timeout','bancard_ambiguous')) then
  raise exception using errcode='22023',message='SingleBuy outcome/public result mismatch';end if;
 if exists(with recursive nodes(value) as(
  select coalesce(p_sanitized_response,'null'::jsonb) union all select child.value from nodes n cross join lateral(
   select value from pg_catalog.jsonb_each(case when pg_catalog.jsonb_typeof(n.value)='object' then n.value else '{}'::jsonb end)
   union all select value from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(n.value)='array' then n.value else '[]'::jsonb end))child)
  select 1 from nodes n cross join lateral pg_catalog.jsonb_each(case when pg_catalog.jsonb_typeof(n.value)='object' then n.value else '{}'::jsonb end)kv
  where kv.key~*'(token|private|secret|authorization|cookie|password|card|cvv|pan)' and kv.value is distinct from '"[redacted]"'::jsonb) then
  raise exception using errcode='22023',message='SingleBuy response is not sanitized';end if;
 perform pg_catalog.set_config('lock_timeout','500ms',true);
 select * into v_o from public.access_orders where id=p_order_id for update;
 if not found then raise exception using errcode='P0002',message='Access order not found';end if;
 select * into v_p from public.payment_attempts where id=p_payment_attempt_id and order_id=p_order_id for update;
 if not found then raise exception using errcode='55000',message='Payment operation attempt mismatch';end if;
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(id,access_ticket_type_id,access_date) order by id),'[]'::jsonb)
  into v_reservation_keys from public.access_stock_reservations where order_id=p_order_id;
 perform 1 from public.access_stock_limits s where exists(select 1 from public.access_stock_reservations r
  where r.order_id=p_order_id and r.access_ticket_type_id=s.access_ticket_type_id and r.access_date=s.access_date)
  order by s.access_ticket_type_id,s.access_date for update;
 perform 1 from public.access_stock_reservations where order_id=p_order_id order by access_ticket_type_id,access_date,id for update;
 if v_reservation_keys is distinct from(select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(id,access_ticket_type_id,access_date) order by id),'[]'::jsonb)
  from public.access_stock_reservations where order_id=p_order_id) then
  raise exception using errcode='40001',message='Reservation identity changed during payment result';end if;
 select * into v_c from public.access_checkout_idempotency_keys where id=p_checkout_id for update;
 if not found or v_c.order_id is distinct from p_order_id or v_c.payment_attempt_id is distinct from p_payment_attempt_id
  or v_c.provider<>'bancard' or v_c.provider_operation<>'single_buy' or v_p.provider<>'bancard' or v_p.provider_operation<>'single_buy' then
  raise exception using errcode='55000',message='Checkout binding mismatch';end if;
 if p_disposition='KNOWN_SUCCESS' and(
  ((p_public_result->'body')-array['ok','shop_process_id','process_id','iframe'])
   is distinct from((v_c.response_payload->'checkout')-array['ok','order_id','status','payment_attempt_id'])
  or(p_public_result#>>'{body,shop_process_id}') collate "C" is distinct from p_provider_attempt_ref collate "C") then
  raise exception using errcode='22023',message='SingleBuy public result correlation mismatch';end if;
 v_result:=public.read_access_bancard_operation(v_c.idempotency_key,v_c.request_hash,p_dispatch_id);
 v_op:=v_c.error_payload->'m051_payment_operation';
 if v_result->'ok' is distinct from 'true'::jsonb or v_op->>'provider_attempt_ref' is distinct from p_provider_attempt_ref
  or v_p.provider_attempt_ref collate "C" is distinct from p_provider_attempt_ref collate "C"
  or v_op->>'phase' not in('MAY_HAVE_STARTED','SETTLED') then
  return v_result||pg_catalog.jsonb_build_object('ok',false,'status','RESULT_CONFLICT');end if;
 v_observation:=pg_catalog.jsonb_build_object('http_status',p_http_status,'body',p_sanitized_response);
 if v_op->>'phase'='SETTLED' then
  if v_op->>'outcome' is distinct from p_disposition or v_p.response_payload is distinct from v_observation
   or v_c.response_payload->'public_result' is distinct from p_public_result then
   return v_result||pg_catalog.jsonb_build_object('ok',false,'status','RESULT_CONFLICT');end if;
  return v_result||pg_catalog.jsonb_build_object('status','EXACT_REPLAY');
 end if;
 v_now:=pg_catalog.clock_timestamp();v_conflict:=v_p.status<>'created' or v_p.last_error is not null or v_p.manual_review_reason is not null;
 if not v_conflict then
  update public.payment_attempts set response_payload=v_observation,updated_at=v_now,
   status=case p_disposition when 'KNOWN_SUCCESS' then 'provider_ready' when 'KNOWN_FAILURE' then 'technical_error' else 'manual_review' end,
   provider_ready_at=case when p_disposition='KNOWN_SUCCESS' then v_now else provider_ready_at end,
   last_error=case when p_disposition='KNOWN_FAILURE' then 'bancard_http_error' else last_error end,
   manual_review_reason=case when p_disposition='UNKNOWN' then 'bancard_ambiguous' else manual_review_reason end
   where id=p_payment_attempt_id;
 else
  -- Callback financial evidence and diagnostics are never overwritten by a late
  -- SingleBuy response. Only its separate sanitized observation is retained.
  update public.payment_attempts set response_payload=v_observation,updated_at=v_now where id=p_payment_attempt_id;
 end if;
 if p_disposition='UNKNOWN' or v_conflict then
  update public.access_stock_reservations set status='manual_hold'
   where order_id=p_order_id and status='reserved' and expires_at>v_now;
 end if;
 v_op:=v_op||pg_catalog.jsonb_build_object('phase','SETTLED','outcome',p_disposition,
  'reconciliation_required_if_unsettled',p_disposition='UNKNOWN' or v_conflict);
 update public.access_checkout_idempotency_keys set
  status=case when v_conflict or p_disposition='UNKNOWN' then 'manual_review' when p_disposition='KNOWN_SUCCESS' then 'succeeded' else 'failed' end,
  response_payload=pg_catalog.jsonb_set(response_payload,'{public_result}',p_public_result),
  error_payload=pg_catalog.jsonb_build_object('m051_payment_operation',v_op,'public_error',case when p_disposition='KNOWN_SUCCESS' then null else p_public_result->'body' end),
  completed_at=case when not v_conflict and p_disposition='KNOWN_SUCCESS' then v_now else completed_at end,
  failed_at=case when not v_conflict and p_disposition='KNOWN_FAILURE' then v_now else failed_at end,updated_at=v_now where id=p_checkout_id;
 return public.read_access_bancard_operation(v_c.idempotency_key,v_c.request_hash,p_dispatch_id)
  ||pg_catalog.jsonb_build_object('status',case when v_conflict then 'CURRENT_PAYMENT_STATE_REQUIRES_RECONCILIATION' else 'RECORDED' end,'idempotent',false);
end;$body$;
create function public.read_access_bancard_callback_state(p_provider_attempt_ref text,p_frozen_callback jsonb) returns jsonb
language plpgsql volatile security definer set search_path='' as $body$
declare v_p public.payment_attempts%rowtype;v_o public.access_orders%rowtype;v_result jsonb;v_ticket text;v_code text;
begin
 if p_provider_attempt_ref is null or pg_catalog.char_length(pg_catalog.btrim(p_provider_attempt_ref))=0
  or pg_catalog.jsonb_typeof(p_frozen_callback) is distinct from 'object'
  or p_frozen_callback->>'shop_process_id' is distinct from p_provider_attempt_ref then
  raise exception using errcode='22023',message='Invalid callback readback identity';end if;
 perform pg_catalog.set_config('lock_timeout','500ms',true);
 v_result:=pg_catalog.jsonb_build_object('ok',true,'status','NOT_FOUND','idempotent',true,
  'checkout_id',null,'order_id',null,'payment_attempt_id',null,'dispatch_id',null,
  'provider_attempt_ref',p_provider_attempt_ref,'checkout',null,'public_result',null,'error',null);
 select * into v_p from public.payment_attempts where provider='bancard' and provider_operation='single_buy' and provider_attempt_ref=p_provider_attempt_ref;
 if not found then return v_result;end if;
 select * into v_o from public.access_orders where id=v_p.order_id for update;
 if not found then raise exception using errcode='55000',message='Callback parent mismatch';end if;
 select * into v_p from public.payment_attempts where id=v_p.id and order_id=v_o.id for update;
 if not found or v_p.provider_attempt_ref is distinct from p_provider_attempt_ref then
  raise exception using errcode='40001',message='Callback identity changed during readback';end if;
 v_result:=v_result||pg_catalog.jsonb_build_object('status','UNPROVEN','order_id',v_o.id,'payment_attempt_id',v_p.id);
 if v_p.callback_payload is not distinct from p_frozen_callback then
  return v_result||pg_catalog.jsonb_build_object('status','MATCHING_PERSISTED_OBSERVATION');end if;
 v_code:=pg_catalog.btrim(p_frozen_callback->>'response_code');v_ticket:=nullif(pg_catalog.btrim(p_frozen_callback->>'ticket_number'),'');
 if p_frozen_callback->>'amount' is null or p_frozen_callback->>'amount'!~'^[0-9]+([.][0-9]{1,2})?$'
  or pg_catalog.btrim(p_frozen_callback->>'currency') is distinct from v_p.currency
  or v_p.provider_response_code is distinct from v_code
  or(v_ticket is not null and v_p.provider_transaction_id is distinct from v_ticket)
  or v_p.last_error is not null or v_p.manual_review_reason is not null
  or row(v_p.source_type,v_p.local_id,v_p.event_id,v_p.access_date,v_p.amount_gs,v_p.currency)
   is distinct from row(v_o.source_type,v_o.local_id,v_o.event_id,v_o.access_date,v_o.amount_gs,v_o.currency) then return v_result;end if;
 if (p_frozen_callback->>'amount')::numeric<>v_p.amount_gs::numeric then return v_result;end if;
 if(v_p.status='approved' and v_code='00' and v_o.status='paid' and v_p.confirmed_at is not null
   and pg_catalog.isfinite(v_p.confirmed_at) and exists(select 1 from public.access_stock_reservations where order_id=v_o.id)
   and not exists(select 1 from public.access_stock_reservations where order_id=v_o.id and status<>'consumed'))
  or(v_p.status='rejected' and v_code<>'00' and v_o.status='cancelled'
   and exists(select 1 from public.access_stock_reservations where order_id=v_o.id)
   and not exists(select 1 from public.access_stock_reservations where order_id=v_o.id and status not in('released','expired'))) then
  return v_result||pg_catalog.jsonb_build_object('status','MATCHING_CURRENT_TERMINAL_STATE');end if;
 return v_result;
end;$body$;
$f01_payment_rpcs$;

 execute $f01_delivery_rpcs$
create function public.admit_access_email_delivery(p_admission_id uuid,p_order_id uuid,p_delivery_attempt_id uuid,
 p_provider_call_ordinal integer,p_generation integer,p_reconcile_lease_token uuid,p_reconcile_lease_epoch bigint,
 p_request_payload_hash text,p_idempotency_key text) returns jsonb
language plpgsql volatile security definer set search_path='' as $body$
declare v_o public.access_orders%rowtype;v_f public.access_order_fulfillments%rowtype;v_d public.access_email_delivery_attempts%rowtype;
 v_ad public.access_email_delivery_admissions%rowtype;v_now timestamptz;v_gate jsonb;v_code text;v_replay boolean:=false;
 v_idempotency_ms bigint;v_lease_ms bigint;v_entries record;
begin
 if pg_catalog.num_nonnulls(p_admission_id,p_order_id,p_delivery_attempt_id,p_provider_call_ordinal,p_generation,p_reconcile_lease_token,
  p_reconcile_lease_epoch,p_request_payload_hash,p_idempotency_key)<>9
  or p_provider_call_ordinal<1 or p_generation<1 or p_reconcile_lease_epoch<1 or p_request_payload_hash!~'^[0-9a-f]{64}$'
  or p_idempotency_key is distinct from 'access-email-delivery/'||p_delivery_attempt_id::text then
  raise exception using errcode='22023',message='Invalid delivery admission request';end if;
 perform pg_catalog.set_config('lock_timeout','500ms',true);
 select * into v_o from public.access_orders where id=p_order_id for update;
 if not found then raise exception using errcode='P0002',message='Access order not found';end if;
 perform 1 from public.payment_attempts where order_id=p_order_id order by id for update;
 perform 1 from public.access_ticket_types t where exists(select 1 from public.access_order_items i where i.order_id=p_order_id and i.access_ticket_type_id=t.id) order by t.id for share;
 perform 1 from public.access_stock_limits s where exists(select 1 from public.access_order_items i where i.order_id=p_order_id and i.access_ticket_type_id=s.access_ticket_type_id)
  and s.access_date=v_o.access_date order by s.access_ticket_type_id,s.access_date for share;
 select * into v_f from public.access_order_fulfillments where order_id=p_order_id for update;
 if not found then raise exception using errcode='55000',message='Delivery fulfillment is unavailable';end if;
 select * into v_d from public.access_email_delivery_attempts where id=p_delivery_attempt_id and order_id=p_order_id for update;
 if not found then raise exception using errcode='55000',message='Delivery attempt is unavailable';end if;
 select * into v_ad from public.access_email_delivery_admissions where admission_id=p_admission_id for update;
 if found then
  if row(v_ad.order_id,v_ad.delivery_attempt_id,v_ad.provider_call_ordinal,v_ad.generation,v_ad.reconcile_lease_token,v_ad.reconcile_lease_epoch,v_ad.request_payload_hash,v_ad.idempotency_key)
   is distinct from row(p_order_id,p_delivery_attempt_id,p_provider_call_ordinal,p_generation,p_reconcile_lease_token,p_reconcile_lease_epoch,p_request_payload_hash,p_idempotency_key) then
   return pg_catalog.jsonb_build_object('ok',false,'retryable',false,'error',pg_catalog.jsonb_build_object('code','admission_identity_conflict','message','Admission identity conflict'));end if;
  v_replay:=true;
 elsif exists(select 1 from public.access_email_delivery_admissions where delivery_attempt_id=p_delivery_attempt_id and provider_call_ordinal=p_provider_call_ordinal) then
  return pg_catalog.jsonb_build_object('ok',false,'retryable',false,'error',pg_catalog.jsonb_build_object('code','admission_identity_conflict','message','Admission identity conflict'));
 else
  if v_f.reconcile_lease_token is distinct from p_reconcile_lease_token or v_f.reconcile_lease_epoch is distinct from p_reconcile_lease_epoch then
   return pg_catalog.jsonb_build_object('ok',false,'retryable',false,'error',pg_catalog.jsonb_build_object('code','stale_lease','message','Stale lease'));end if;
  if v_d.generation<>p_generation or v_f.email_generation<>p_generation or v_d.provider_call_count<>p_provider_call_ordinal
   or v_d.pre051_provider_call_count is null or p_provider_call_ordinal<=v_d.pre051_provider_call_count
   or v_d.status<>'processing' or v_f.email_status<>'processing' or v_f.authorization_id is null
   or v_o.fulfillment_authorization_id is distinct from v_f.authorization_id then
   return pg_catalog.jsonb_build_object('ok',false,'retryable',false,'error',pg_catalog.jsonb_build_object('code','admission_identity_conflict','message','Delivery admission correlation mismatch'));end if;
  v_now:=pg_catalog.clock_timestamp();
  select * into v_entries from public.access_core_entry_snapshot(p_order_id);
  if v_f.reconcile_lease_expires_at is null or v_f.reconcile_lease_expires_at<=v_now then v_code:='lease_expired';
  elsif v_d.idempotency_expires_at<=v_now then v_code:='idempotency_window_expired';
  elsif v_d.request_payload_hash is distinct from p_request_payload_hash or v_d.idempotency_key is distinct from p_idempotency_key
   or row(v_entries.entry_ids,v_entries.entry_count,v_entries.entry_snapshot_hash)
    is distinct from row(v_d.entry_ids,v_d.entry_count,v_d.entry_snapshot_hash) then v_code:='payload_drift';
  else
   v_gate:=public.access_order_current_eligibility(p_order_id,'ADMIT_EMAIL');
   if v_gate->'eligible' is distinct from 'true'::jsonb then
    v_code:=case when v_gate->>'code' in('payment_ineligible','authorization_mismatch') then 'payment_ineligible' else 'issuance_ineligible' end;
   end if;
  end if;
  -- Eligibility reads cannot extend the live fence or idempotency window.
  v_now:=pg_catalog.clock_timestamp();
  if v_code is null then
   if v_f.reconcile_lease_expires_at is null or v_f.reconcile_lease_expires_at<=v_now then v_code:='lease_expired';
   elsif v_d.idempotency_expires_at<=v_now then v_code:='idempotency_window_expired';end if;
  end if;
  insert into public.access_email_delivery_admissions(admission_id,delivery_attempt_id,provider_call_ordinal,order_id,authorization_id,
   authorized_item_set_revision,payment_evidence_revision,generation,reconcile_lease_token,reconcile_lease_epoch,request_payload_hash,idempotency_key,decision,decision_code,decided_at)
  values(p_admission_id,p_delivery_attempt_id,p_provider_call_ordinal,p_order_id,v_f.authorization_id,v_o.authorized_item_set_revision,
   v_o.payment_evidence_revision,p_generation,p_reconcile_lease_token,p_reconcile_lease_epoch,p_request_payload_hash,p_idempotency_key,
   case when v_code is null then 'ADMITTED' else 'DENIED_NO_SEND' end,v_code,v_now) returning * into v_ad;
 end if;
 v_now:=pg_catalog.clock_timestamp();
 v_idempotency_ms:=greatest(0,least(2147483647,floor(extract(epoch from(v_d.idempotency_expires_at-v_now))*1000)))::bigint;
 v_lease_ms:=case when v_f.reconcile_lease_token is not distinct from v_ad.reconcile_lease_token and v_f.reconcile_lease_epoch=v_ad.reconcile_lease_epoch
  and v_f.reconcile_lease_expires_at is not null
  then greatest(0,least(2147483647,floor(extract(epoch from(v_f.reconcile_lease_expires_at-v_now))*1000)))::bigint else 0 end;
 return pg_catalog.jsonb_build_object('ok',true,'status',v_ad.decision,'admission_id',v_ad.admission_id,'order_id',v_ad.order_id,
  'delivery_attempt_id',v_ad.delivery_attempt_id,'provider_call_ordinal',v_ad.provider_call_ordinal,'generation',v_ad.generation,
  'authorization_id',v_ad.authorization_id,'authorized_item_set_revision',v_ad.authorized_item_set_revision::text,
  'payment_evidence_revision',v_ad.payment_evidence_revision::text,'epoch',v_ad.reconcile_lease_epoch::text,
  'request_payload_hash',v_ad.request_payload_hash,'idempotency_key',v_ad.idempotency_key,'decision_code',v_ad.decision_code,
  'idempotency_remaining_ms',v_idempotency_ms,'lease_remaining_ms',coalesce(v_lease_ms,0),'idempotent',v_replay);
end;$body$;

create function public.record_access_email_admitted_outcome(p_admission_id uuid,p_order_id uuid,p_delivery_attempt_id uuid,
 p_reconcile_lease_token uuid,p_reconcile_lease_epoch bigint,p_outcome text,p_provider_message_id text default null,
 p_error_code text default null,p_retry_after_seconds integer default null) returns jsonb
language plpgsql volatile security definer set search_path='' as $body$
declare v_f public.access_order_fulfillments%rowtype;v_d public.access_email_delivery_attempts%rowtype;
 v_ad public.access_email_delivery_admissions%rowtype;v_now timestamptz;v_replay boolean;v_settlement jsonb;v_projected boolean:=false;
begin
 if pg_catalog.num_nonnulls(p_admission_id,p_order_id,p_delivery_attempt_id,p_reconcile_lease_token,p_reconcile_lease_epoch,p_outcome)<>6
  or p_reconcile_lease_epoch<1 or p_outcome not in('accepted','failed','ambiguous')
  or(p_outcome='accepted' and(p_provider_message_id is null or pg_catalog.char_length(pg_catalog.btrim(p_provider_message_id))=0 or p_error_code is not null or p_retry_after_seconds is not null))
  or(p_outcome<>'accepted' and(p_provider_message_id is not null or p_error_code is null or p_error_code!~'^[a-z][a-z0-9_]{0,63}$'
   or(p_retry_after_seconds is not null and p_retry_after_seconds not between 0 and 604800))) then
  raise exception using errcode='22023',message='Invalid admitted delivery outcome';end if;
 perform pg_catalog.set_config('lock_timeout','500ms',true);
 perform 1 from public.access_orders where id=p_order_id for update;
 if not found then raise exception using errcode='P0002',message='Access order not found';end if;
 select * into v_f from public.access_order_fulfillments where order_id=p_order_id for update;
 if not found then raise exception using errcode='55000',message='Delivery fulfillment is unavailable';end if;
 select * into v_d from public.access_email_delivery_attempts where id=p_delivery_attempt_id and order_id=p_order_id for update;
 if not found then raise exception using errcode='55000',message='Delivery attempt is unavailable';end if;
 select * into v_ad from public.access_email_delivery_admissions where admission_id=p_admission_id for update;
 if not found or v_ad.decision<>'ADMITTED'
  or row(v_ad.order_id,v_ad.delivery_attempt_id,v_ad.reconcile_lease_token,v_ad.reconcile_lease_epoch)
   is distinct from row(p_order_id,p_delivery_attempt_id,p_reconcile_lease_token,p_reconcile_lease_epoch) then
  return pg_catalog.jsonb_build_object('ok',false,'retryable',false,'error',pg_catalog.jsonb_build_object('code','admission_identity_conflict','message','Admission identity conflict'));end if;
 v_replay:=v_ad.observed_outcome is not null;
 if v_replay then
  if row(v_ad.observed_outcome,v_ad.observed_provider_message_id,v_ad.observed_error_code,v_ad.observed_retry_after_seconds)
   is distinct from row(p_outcome,p_provider_message_id,p_error_code,p_retry_after_seconds) then
   return pg_catalog.jsonb_build_object('ok',false,'retryable',false,'error',pg_catalog.jsonb_build_object('code','outcome_conflict','message','Admitted outcome conflict'));end if;
 else
  update public.access_email_delivery_admissions set observed_outcome=p_outcome,observed_provider_message_id=p_provider_message_id,
   observed_error_code=p_error_code,observed_retry_after_seconds=p_retry_after_seconds,outcome_observed_at=pg_catalog.clock_timestamp()
   where admission_id=p_admission_id returning * into v_ad;
 end if;
 v_now:=pg_catalog.clock_timestamp();
 if v_f.reconcile_lease_token is not distinct from p_reconcile_lease_token and v_f.reconcile_lease_epoch=p_reconcile_lease_epoch
  and v_f.reconcile_lease_expires_at>v_now and v_f.email_generation=v_ad.generation
  and v_d.generation=v_ad.generation and v_d.provider_call_count=v_ad.provider_call_ordinal then
  v_settlement:=public.record_access_email_delivery_outcome(p_order_id,p_delivery_attempt_id,p_reconcile_lease_token,p_reconcile_lease_epoch,
   p_outcome,p_provider_message_id,p_error_code,p_retry_after_seconds);
  if v_settlement->'ok' is distinct from 'true'::jsonb then
   if v_settlement->'retryable'='true'::jsonb then
    raise exception using errcode='40001',message='Admitted outcome projection must retry';
   elsif v_settlement#>>'{error,code}' is distinct from 'stale_lease' then
    raise exception using errcode='55000',message='Admitted outcome projection failed';
   end if;
  end if;
  select * into v_d from public.access_email_delivery_attempts where id=p_delivery_attempt_id;
  if v_settlement->'ok'='true'::jsonb and not(
    v_d.provider_call_count=v_ad.provider_call_ordinal and v_d.generation=v_ad.generation
    and v_d.status=p_outcome and v_d.provider_message_id is not distinct from p_provider_message_id
    and v_d.error_code is not distinct from p_error_code) then
   raise exception using errcode='55000',message='Admitted outcome projection mismatch';
  end if;
 end if;
 -- Do not infer canonical settlement merely from an RPC success response.
 v_projected:=v_d.provider_call_count=v_ad.provider_call_ordinal and v_d.generation=v_ad.generation
  and v_d.status=p_outcome and v_d.provider_message_id is not distinct from p_provider_message_id and v_d.error_code is not distinct from p_error_code;
 return pg_catalog.jsonb_build_object('ok',true,'status',case when v_projected then 'SETTLED' else 'RECEIPT_RECORDED_PENDING_RECONCILIATION' end,
  'admission_id',p_admission_id,'order_id',p_order_id,'delivery_attempt_id',p_delivery_attempt_id,'outcome',p_outcome,'idempotent',v_replay,
  'settlement',case when v_projected then v_settlement else null end);
end;$body$;
$f01_delivery_rpcs$;
 -- Deterministic historical origin classification: absence of payment evidence
 -- remains unknown; it never manufactures an electronic-payment origin.
 if exists(select 1 from public.payment_attempts p join public.access_orders o on o.id=p.order_id
  where p.provider<>'bancard' or p.provider_operation<>'single_buy'
   or row(p.source_type,p.local_id,p.event_id,p.access_date,p.amount_gs,p.currency)
    is distinct from row(o.source_type,o.local_id,o.event_id,o.access_date,o.amount_gs,o.currency)
   or p.provider_amount_text is distinct from o.amount_gs::text||'.00') then
  raise exception using errcode='55000',message='Migration 051 ambiguous payment provenance';
 end if;
 update public.access_orders o set order_source='electronic_checkout'
 where exists(select 1 from public.payment_attempts p where p.order_id=o.id);
 alter table public.access_orders alter column order_source set default 'electronic_checkout';
 alter table public.access_order_fulfillments add constraint access_fulfillments_unbound_shape_chk check(
  authorization_id is not null or(issued_entries=0 and issuance_status in('pending','manual_review') and email_status='pending' and email_generation=1
   and email_next_attempt_at is null and email_sent_at is null and email_last_error_code is null and email_last_error_at is null
   and email_provider_message_id is null and email_preclaim_terminal_request_hash is null)) not valid;
 create trigger access_orders_authorization_state_guard before insert or update on public.access_orders for each row execute function public.guard_access_order_authorization_state();
 create trigger payment_attempts_evidence_serialization before insert or update or delete on public.payment_attempts for each row execute function public.serialize_access_payment_evidence();
 create trigger access_email_delivery_admissions_immutable before update or delete on public.access_email_delivery_admissions for each row execute function public.guard_access_email_delivery_admissions();
 create trigger access_authorizations_immutable before update or delete on public.access_order_fulfillment_authorizations for each row execute function public.guard_access_fulfillment_authorization_immutable();
 create trigger access_order_fulfillments_authorization_guard before insert or update on public.access_order_fulfillments for each row execute function public.guard_access_order_fulfillment_authorization();
 create constraint trigger access_orders_courtesy_authorization_required after insert or update on public.access_orders deferrable initially deferred for each row execute function public.assert_access_order_courtesy_authorization();
 alter table public.access_order_fulfillment_authorizations enable row level security;
 revoke all privileges on table public.access_order_fulfillment_authorizations from public,anon,authenticated,service_role;
 grant select on table public.access_order_fulfillment_authorizations to service_role;
 -- F01: payment_attempts CRUD ACL is preserved; the parent serializer is now material.
 foreach v_rel in array array['access_orders','access_order_items','access_entries'] loop
  select pg_catalog.string_agg(pg_catalog.quote_ident(a.attname),',' order by a.attnum) into v_columns
   from pg_catalog.pg_attribute a where a.attrelid=pg_catalog.to_regclass('public.'||v_rel) and a.attnum>0 and not a.attisdropped;
  execute pg_catalog.format('revoke all privileges on table public.%I from public,anon,authenticated,service_role',v_rel);
  execute pg_catalog.format('revoke select(%s),insert(%s),update(%s),references(%s) on table public.%I from public,anon,authenticated,service_role',v_columns,v_columns,v_columns,v_columns,v_rel);
  execute pg_catalog.format('grant select on table public.%I to service_role',v_rel);
 end loop;
 grant update(email_status,email_sent_at) on public.access_entries to service_role;

 for v_proc in select p.oid::regprocedure::text as signature from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['serialize_access_payment_evidence','guard_access_email_delivery_admissions','access_order_authorization_snapshot','access_order_current_eligibility','guard_access_order_authorization_state','guard_access_fulfillment_authorization_immutable','assert_access_order_courtesy_authorization','guard_access_order_items_frozen','guard_access_order_fulfillment_authorization','insert_access_order_item','update_access_order_item_quantity','delete_access_order_item','authorize_access_order_approved_payment','authorize_access_order_manual_transfer','authorize_access_order_courtesy','reconcile_access_order_fulfillment','claim_access_fulfillment_batch','create_access_paid_checkout','claim_access_email_delivery','guard_access_email_delivery_attempts','record_access_email_delivery_outcome','release_access_fulfillment_lease','record_access_email_preclaim_terminal_failure','read_access_bancard_operation','create_access_bancard_checkout','prepare_access_bancard_single_buy','record_access_bancard_single_buy_result','read_access_bancard_callback_state','admit_access_email_delivery','record_access_email_admitted_outcome']::text[]) loop
  execute pg_catalog.format('alter function %s owner to postgres',v_proc.signature);
  execute pg_catalog.format('revoke all on function %s from public,anon,authenticated,service_role',v_proc.signature);
 end loop;
 grant execute on function public.reconcile_access_order_fulfillment(uuid,uuid,uuid,bigint) to service_role;
 grant execute on function public.claim_access_fulfillment_batch(uuid,integer,integer) to service_role;
 grant execute on function public.create_access_paid_checkout(text,uuid,uuid,date,jsonb,jsonb,text,text,integer) to service_role;
 grant execute on function public.claim_access_email_delivery(uuid,uuid,bigint,uuid[],text,text,text) to service_role;
 grant execute on function public.record_access_email_delivery_outcome(uuid,uuid,uuid,bigint,text,text,text,integer) to service_role;
 grant execute on function public.release_access_fulfillment_lease(uuid,uuid,bigint,integer,text) to service_role;
 grant execute on function public.record_access_email_preclaim_terminal_failure(uuid,uuid,bigint,integer,text) to service_role;
 grant execute on function public.read_access_bancard_operation(text,text,uuid) to service_role;
 grant execute on function public.create_access_bancard_checkout(text,text,text,uuid,uuid,date,jsonb,jsonb,integer) to service_role;
 grant execute on function public.prepare_access_bancard_single_buy(uuid,uuid,uuid,uuid,text,jsonb) to service_role;
 grant execute on function public.record_access_bancard_single_buy_result(uuid,uuid,uuid,uuid,text,text,integer,jsonb,jsonb) to service_role;
 grant execute on function public.read_access_bancard_callback_state(text,jsonb) to service_role;
 grant execute on function public.admit_access_email_delivery(uuid,uuid,uuid,integer,integer,uuid,bigint,text,text) to service_role;
 grant execute on function public.record_access_email_admitted_outcome(uuid,uuid,uuid,uuid,bigint,text,text,text,integer) to service_role;
 select pg_catalog.jsonb_object_agg(p.oid::regprocedure::text,pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.pg_get_functiondef(p.oid),'UTF8')),'hex'))
 into v_final_functions from pg_catalog.pg_proc p where p.pronamespace='public'::regnamespace
 and p.proname=any(array['serialize_access_payment_evidence','guard_access_email_delivery_admissions','access_order_authorization_snapshot','access_order_current_eligibility','guard_access_order_authorization_state','guard_access_fulfillment_authorization_immutable','assert_access_order_courtesy_authorization','guard_access_order_items_frozen','guard_access_order_fulfillment_authorization','insert_access_order_item','update_access_order_item_quantity','delete_access_order_item','authorize_access_order_approved_payment','authorize_access_order_manual_transfer','authorize_access_order_courtesy','reconcile_access_order_fulfillment','claim_access_fulfillment_batch','create_access_paid_checkout','claim_access_email_delivery','guard_access_email_delivery_attempts','record_access_email_delivery_outcome','release_access_fulfillment_lease','record_access_email_preclaim_terminal_failure','read_access_bancard_operation','create_access_bancard_checkout','prepare_access_bancard_single_buy','record_access_bancard_single_buy_result','read_access_bancard_callback_state','admit_access_email_delivery','record_access_email_admitted_outcome']::text[]);
 execute v_catalog_query into v_final_material;
 -- Immutable candidate function identities were captured immediately after
 -- each owned CREATE statement, before later phases could change their rows.
 if exists(select 1 from public.access_orders o where o.status<>'paid' and(
  exists(select 1 from public.access_entries e where e.order_id=o.id)
  or exists(select 1 from public.access_order_fulfillments f where f.order_id=o.id))) then
  raise exception using errcode='55000',message='Migration 051 unsupported historical fulfillment lifecycle';
 end if;
 -- Validate all commercial items without requiring a preauthorization total
 -- to equal order money; pending orders are deliberately not authorized here.
 for v_order in select o.* from public.access_orders o where exists(select 1 from public.access_order_items i where i.order_id=o.id) order by o.id loop
  select * into v_snapshot from public.access_order_authorization_snapshot(v_order.id);
 end loop;
 if exists(select 1 from public.access_stock_reservations r join public.access_orders o on o.id=r.order_id
  join public.access_order_items i on i.id=r.order_item_id
  where row(r.source_type,r.local_id,r.event_id,r.access_date) is distinct from row(o.source_type,o.local_id,o.event_id,o.access_date)
   or r.order_id is distinct from i.order_id or r.access_ticket_type_id is distinct from i.access_ticket_type_id or r.quantity is distinct from i.stock_units) then
  raise exception using errcode='55000',message='Migration 051 historical reservation mismatch';
 end if;
 if exists(select 1 from public.access_entries e join public.access_orders o on o.id=e.order_id join public.access_order_items i on i.id=e.order_item_id
  where row(e.source_type,e.local_id,e.event_id,e.access_date) is distinct from row(o.source_type,o.local_id,o.event_id,o.access_date)
   or e.order_id is distinct from i.order_id or e.access_ticket_type_id is distinct from i.access_ticket_type_id
   or e.unit_index::bigint not between 1 and i.quantity::bigint*i.entries_per_unit::bigint) then
  raise exception using errcode='55000',message='Migration 051 historical entry mismatch';
 end if;
 for v_order in select * from public.access_orders where status='paid' order by id loop
  select count(*) into v_count from public.payment_attempts where order_id=v_order.id and status='approved';
  if v_count<>1 then raise exception using errcode='55000',message='Migration 051 paid order requires one approved predecessor';end if;
  select * into v_attempt from public.payment_attempts where order_id=v_order.id and status='approved';
  if v_order.source_type<>'local' or v_order.order_source is distinct from 'electronic_checkout' or v_order.payment_required is not true
   or v_attempt.provider<>'bancard' or v_attempt.provider_operation<>'single_buy' or v_attempt.provider_response_code is distinct from '00'
   or v_attempt.amount_gs<=0 or v_attempt.confirmed_at is null or not pg_catalog.isfinite(v_attempt.confirmed_at)
   or v_attempt.provider_attempt_ref is null or pg_catalog.char_length(pg_catalog.btrim(v_attempt.provider_attempt_ref))=0
   or v_attempt.last_error is not null or v_attempt.manual_review_reason is not null then
   raise exception using errcode='55000',message='Migration 051 historical approved predecessor is ineligible';end if;
  select * into v_snapshot from public.access_order_authorization_snapshot(v_order.id);
  if v_snapshot.authorized_total_amount_minor<>v_order.amount_gs or v_snapshot.authorized_currency<>v_order.currency then
   raise exception using errcode='55000',message='Migration 051 historical order total mismatch';end if;
  if exists(select 1 from public.access_order_items i left join public.access_stock_limits s on s.access_ticket_type_id=i.access_ticket_type_id and s.access_date=v_order.access_date
   where i.order_id=v_order.id and(s.access_ticket_type_id is null
    or row(s.source_type,s.local_id,s.event_id) is distinct from row(v_order.source_type,v_order.local_id,v_order.event_id)
    or(s.stock_mode='limited' and not exists(select 1 from public.access_stock_reservations r where r.order_id=v_order.id and r.order_item_id=i.id))))
   or exists(select 1 from public.access_stock_reservations where order_id=v_order.id and status<>'consumed') then
   raise exception using errcode='55000',message='Migration 051 historical stock is ineligible';end if;
  select count(*) into v_count from public.access_entries where order_id=v_order.id;
  if v_count>v_snapshot.authorized_expected_entry_count or exists(
   select 1 from public.access_order_fulfillments f where f.order_id=v_order.id and(
    f.approved_payment_attempt_id is distinct from v_attempt.id or f.expected_entries<>v_snapshot.authorized_expected_entry_count
    or f.issued_entries<>v_count or(f.issuance_status='complete' and v_count<>v_snapshot.authorized_expected_entry_count)
    or(f.issuance_status='pending' and v_count<>0)
    or(f.issuance_status='partial' and(v_count=0 or v_count>=v_snapshot.authorized_expected_entry_count)))) then
   raise exception using errcode='55000',message='Migration 051 historical fulfillment counts mismatch';end if;
  insert into public.access_order_fulfillment_authorizations(authorization_id,order_id,source_type,local_id,event_id,fulfillment_authorization_kind,fulfillment_authorized_at,
   actor_kind,fulfillment_authorized_by,fulfillment_authorization_reference,payment_attempt_id,authorized_item_set_revision,item_set_serialization_version,
   authorized_item_count,authorized_commercial_unit_count,authorized_stock_unit_count,authorized_expected_entry_count,authorized_total_amount_minor,authorized_currency,authorized_item_set_hash,
   approved_payment_provider,approved_payment_provider_operation,approved_payment_response_code,approved_payment_confirmed_at,
   approved_payment_provider_attempt_ref,approved_payment_provider_transaction_id,approved_payment_provider_amount_text)
  values(v_order.id,v_order.id,v_order.source_type,v_order.local_id,v_order.event_id,'APPROVED_PAYMENT',v_attempt.confirmed_at,
   'SYSTEM_PAYMENT',null,'payment_attempt:'||v_attempt.id::text,v_attempt.id,0,v_snapshot.item_set_serialization_version,
   v_snapshot.authorized_item_count,v_snapshot.authorized_commercial_unit_count,v_snapshot.authorized_stock_unit_count,v_snapshot.authorized_expected_entry_count,v_snapshot.authorized_total_amount_minor,v_snapshot.authorized_currency,v_snapshot.authorized_item_set_hash,
   v_attempt.provider,v_attempt.provider_operation,v_attempt.provider_response_code,v_attempt.confirmed_at,v_attempt.provider_attempt_ref,v_attempt.provider_transaction_id,v_attempt.provider_amount_text);
  update public.access_orders set fulfillment_authorization_id=v_order.id,authorized_item_set_revision=0 where id=v_order.id;
  update public.access_order_fulfillments set authorization_id=v_order.id where order_id=v_order.id;
 end loop;
 if exists(select 1 from public.access_email_delivery_attempts d join public.access_order_fulfillments f on f.order_id=d.order_id
  where f.authorization_id is null or d.generation>f.email_generation or d.entry_count<>f.expected_entries
   or pg_catalog.cardinality(d.entry_ids)<>d.entry_count
   or exists(select 1 from pg_catalog.unnest(d.entry_ids) u(id) where not exists(select 1 from public.access_entries e where e.order_id=d.order_id and e.id=u.id))
   or(d.status='processing' and(d.generation<>f.email_generation or f.email_status<>'processing' or f.reconcile_lease_token is null))) then
  raise exception using errcode='55000',message='Migration 051 historical delivery evidence mismatch';end if;
 if exists(select 1 from public.access_order_fulfillments f where f.email_status='processing' and not exists(
  select 1 from public.access_email_delivery_attempts d where d.order_id=f.order_id and d.generation=f.email_generation and d.status='processing'))
  or exists(select 1 from public.access_order_fulfillments f where f.email_status='sent' and
   case when exists(select 1 from public.access_email_delivery_attempts d where d.order_id=f.order_id)
    then not exists(select 1 from public.access_email_delivery_attempts d where d.order_id=f.order_id and d.generation=f.email_generation and d.status='accepted' and d.provider_message_id=f.email_provider_message_id)
    else exists(select 1 from public.access_entries e where e.order_id=f.order_id and(e.email_status<>'sent' or e.email_sent_at is null)) end) then
  raise exception using errcode='55000',message='Migration 051 historical delivery completion mismatch';end if;

 alter table public.access_order_fulfillments validate constraint access_fulfillments_unbound_shape_chk;
 set constraints all immediate;
 -- M051_FINAL_RECHECK: no candidate writes follow successful verification.
 -- F02 independent final structural verification. Expectations below are
 -- R1C1/D03/D05/D06 plus R1C2, never snapshots of the final catalogue.
 -- Function body hashes are SHA-256 of the unchanged starting SQL literals.
 -- CHECK expressions were separately authored from R1C1 and parsed on PG17.11.
 declare
  v_columns_manifest constant jsonb := $m051_columns$[
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "authorization_id",
  "type": "uuid",
  "notnull": true,
  "default": "gen_random_uuid()"
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "order_id",
  "type": "uuid",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "source_type",
  "type": "text",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "local_id",
  "type": "uuid",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "event_id",
  "type": "uuid",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "fulfillment_authorization_kind",
  "type": "text",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "fulfillment_authorized_at",
  "type": "timestamptz",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "actor_kind",
  "type": "text",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "fulfillment_authorized_by",
  "type": "uuid",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "fulfillment_authorization_reference",
  "type": "text",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "payment_attempt_id",
  "type": "uuid",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "manual_confirmed_amount_minor",
  "type": "bigint",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "manual_currency",
  "type": "text",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "manual_confirmed_at",
  "type": "timestamptz",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "manual_reconciliation_evidence_reference",
  "type": "text",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "courtesy_reason_code",
  "type": "text",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "courtesy_reason_text",
  "type": "text",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "authorized_item_set_revision",
  "type": "bigint",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "item_set_serialization_version",
  "type": "smallint",
  "notnull": true,
  "default": "1"
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "authorized_item_count",
  "type": "integer",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "authorized_commercial_unit_count",
  "type": "bigint",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "authorized_stock_unit_count",
  "type": "bigint",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "authorized_expected_entry_count",
  "type": "integer",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "authorized_total_amount_minor",
  "type": "bigint",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "authorized_currency",
  "type": "text",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "authorized_item_set_hash",
  "type": "bytea",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_orders",
  "name": "item_set_revision",
  "type": "bigint",
  "notnull": true,
  "default": "0"
 },
 {
  "table": "access_orders",
  "name": "authorized_item_set_revision",
  "type": "bigint",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_orders",
  "name": "fulfillment_authorization_id",
  "type": "uuid",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_orders",
  "name": "order_source",
  "type": "text",
  "notnull": false,
  "default": "'electronic_checkout'::text"
 },
 {
  "table": "access_orders",
  "name": "origin_idempotency_key",
  "type": "text",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_orders",
  "name": "created_by_auth_user_id",
  "type": "uuid",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillments",
  "name": "authorization_id",
  "type": "uuid",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillments",
  "name": "approved_payment_attempt_id",
  "type": "uuid",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "approved_payment_provider",
  "type": "text",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "approved_payment_provider_operation",
  "type": "text",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "approved_payment_response_code",
  "type": "text",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "approved_payment_confirmed_at",
  "type": "timestamptz",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "approved_payment_provider_attempt_ref",
  "type": "text",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "approved_payment_provider_transaction_id",
  "type": "text",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "approved_payment_provider_amount_text",
  "type": "text",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_orders",
  "name": "payment_evidence_revision",
  "type": "bigint",
  "notnull": true,
  "default": "0"
 },
 {
  "table": "access_email_delivery_attempts",
  "name": "pre051_provider_call_count",
  "type": "integer",
  "notnull": false,
  "default": "0"
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "admission_id",
  "type": "uuid",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "delivery_attempt_id",
  "type": "uuid",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "provider_call_ordinal",
  "type": "integer",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "order_id",
  "type": "uuid",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "authorization_id",
  "type": "uuid",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "authorized_item_set_revision",
  "type": "bigint",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "payment_evidence_revision",
  "type": "bigint",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "generation",
  "type": "integer",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "reconcile_lease_token",
  "type": "uuid",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "reconcile_lease_epoch",
  "type": "bigint",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "request_payload_hash",
  "type": "text",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "idempotency_key",
  "type": "text",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "decision",
  "type": "text",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "decision_code",
  "type": "text",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "decided_at",
  "type": "timestamptz",
  "notnull": true,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "observed_outcome",
  "type": "text",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "observed_provider_message_id",
  "type": "text",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "observed_error_code",
  "type": "text",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "observed_retry_after_seconds",
  "type": "integer",
  "notnull": false,
  "default": null
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "outcome_observed_at",
  "type": "timestamptz",
  "notnull": false,
  "default": null
 }
]$m051_columns$::jsonb;
  v_keys_manifest constant jsonb := $m051_keys$[
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_pkey",
  "kind": "p",
  "columns": [
   "authorization_id"
  ]
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_order_unique",
  "kind": "u",
  "columns": [
   "order_id"
  ]
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_id_order_revision_unique",
  "kind": "u",
  "columns": [
   "authorization_id",
   "order_id",
   "authorized_item_set_revision"
  ]
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_id_order_entries_unique",
  "kind": "u",
  "columns": [
   "authorization_id",
   "order_id",
   "authorized_expected_entry_count"
  ]
 },
 {
  "table": "access_orders",
  "name": "access_orders_auth_pointer_unique",
  "kind": "u",
  "columns": [
   "id",
   "fulfillment_authorization_id",
   "authorized_item_set_revision"
  ]
 },
 {
  "table": "payment_attempts",
  "name": "payment_attempts_id_order_local_unique",
  "kind": "u",
  "columns": [
   "id",
   "order_id",
   "local_id"
  ]
 },
 {
  "table": "payment_attempts",
  "name": "payment_attempts_id_order_event_unique",
  "kind": "u",
  "columns": [
   "id",
   "order_id",
   "event_id"
  ]
 },
 {
  "table": "access_email_delivery_attempts",
  "name": "access_email_delivery_attempts_id_order_unique",
  "kind": "u",
  "columns": [
   "id",
   "order_id"
  ]
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "access_email_delivery_admissions_pkey",
  "kind": "p",
  "columns": [
   "admission_id"
  ]
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "access_email_delivery_admissions_attempt_ordinal_unique",
  "kind": "u",
  "columns": [
   "delivery_attempt_id",
   "provider_call_ordinal"
  ]
 }
]$m051_keys$::jsonb;
  v_fks_manifest constant jsonb := $m051_fks$[
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_parent_pins_fk",
  "columns": [
   "order_id",
   "authorization_id",
   "authorized_item_set_revision"
  ],
  "parent": "access_orders",
  "parentColumns": [
   "id",
   "fulfillment_authorization_id",
   "authorized_item_set_revision"
  ],
  "index": "access_orders_auth_pointer_unique",
  "deferred": true,
  "operators": [
   "=(uuid,uuid)",
   "=(uuid,uuid)",
   "=(bigint,bigint)"
  ]
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_order_local_fk",
  "columns": [
   "order_id",
   "local_id"
  ],
  "parent": "access_orders",
  "parentColumns": [
   "id",
   "local_id"
  ],
  "index": "access_orders_id_local_id_unique",
  "deferred": false,
  "operators": [
   "=(uuid,uuid)",
   "=(uuid,uuid)"
  ]
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_order_event_fk",
  "columns": [
   "order_id",
   "event_id"
  ],
  "parent": "access_orders",
  "parentColumns": [
   "id",
   "event_id"
  ],
  "index": "access_orders_id_event_id_unique",
  "deferred": false,
  "operators": [
   "=(uuid,uuid)",
   "=(uuid,uuid)"
  ]
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_order_money_fk",
  "columns": [
   "order_id",
   "authorized_total_amount_minor",
   "authorized_currency"
  ],
  "parent": "access_orders",
  "parentColumns": [
   "id",
   "amount_gs",
   "currency"
  ],
  "index": "access_orders_id_amount_currency_unique",
  "deferred": false,
  "operators": [
   "=(uuid,uuid)",
   "=(bigint,bigint)",
   "=(text,text)"
  ]
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_payment_local_fk",
  "columns": [
   "payment_attempt_id",
   "order_id",
   "local_id"
  ],
  "parent": "payment_attempts",
  "parentColumns": [
   "id",
   "order_id",
   "local_id"
  ],
  "index": "payment_attempts_id_order_local_unique",
  "deferred": false,
  "operators": [
   "=(uuid,uuid)",
   "=(uuid,uuid)",
   "=(uuid,uuid)"
  ]
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_payment_event_fk",
  "columns": [
   "payment_attempt_id",
   "order_id",
   "event_id"
  ],
  "parent": "payment_attempts",
  "parentColumns": [
   "id",
   "order_id",
   "event_id"
  ],
  "index": "payment_attempts_id_order_event_unique",
  "deferred": false,
  "operators": [
   "=(uuid,uuid)",
   "=(uuid,uuid)",
   "=(uuid,uuid)"
  ]
 },
 {
  "table": "access_orders",
  "name": "access_orders_auth_revision_fk",
  "columns": [
   "fulfillment_authorization_id",
   "id",
   "authorized_item_set_revision"
  ],
  "parent": "access_order_fulfillment_authorizations",
  "parentColumns": [
   "authorization_id",
   "order_id",
   "authorized_item_set_revision"
  ],
  "index": "access_auth_id_order_revision_unique",
  "deferred": false,
  "operators": [
   "=(uuid,uuid)",
   "=(uuid,uuid)",
   "=(bigint,bigint)"
  ]
 },
 {
  "table": "access_order_fulfillments",
  "name": "access_fulfillments_authorized_entries_fk",
  "columns": [
   "authorization_id",
   "order_id",
   "expected_entries"
  ],
  "parent": "access_order_fulfillment_authorizations",
  "parentColumns": [
   "authorization_id",
   "order_id",
   "authorized_expected_entry_count"
  ],
  "index": "access_auth_id_order_entries_unique",
  "deferred": false,
  "operators": [
   "=(uuid,uuid)",
   "=(uuid,uuid)",
   "=(integer,integer)"
  ]
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "access_email_delivery_admissions_attempt_order_fk",
  "columns": [
   "delivery_attempt_id",
   "order_id"
  ],
  "parent": "access_email_delivery_attempts",
  "parentColumns": [
   "id",
   "order_id"
  ],
  "index": "access_email_delivery_attempts_id_order_unique",
  "deferred": false,
  "operators": [
   "=(uuid,uuid)",
   "=(uuid,uuid)"
  ]
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "access_email_delivery_admissions_authorization_revision_fk",
  "columns": [
   "authorization_id",
   "order_id",
   "authorized_item_set_revision"
  ],
  "parent": "access_order_fulfillment_authorizations",
  "parentColumns": [
   "authorization_id",
   "order_id",
   "authorized_item_set_revision"
  ],
  "index": "access_auth_id_order_revision_unique",
  "deferred": false,
  "operators": [
   "=(uuid,uuid)",
   "=(uuid,uuid)",
   "=(bigint,bigint)"
  ]
 }
]$m051_fks$::jsonb;
  v_indexes_manifest constant jsonb := $m051_indexes$[
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_pkey",
  "columns": [
   "authorization_id"
  ],
  "unique": true,
  "primary": true,
  "predicate": null,
  "options": [
   0
  ],
  "opclasses": [
   "pg_catalog.uuid_ops"
  ],
  "collations": [
   ""
  ]
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_order_unique",
  "columns": [
   "order_id"
  ],
  "unique": true,
  "primary": false,
  "predicate": null,
  "options": [
   0
  ],
  "opclasses": [
   "pg_catalog.uuid_ops"
  ],
  "collations": [
   ""
  ]
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_id_order_revision_unique",
  "columns": [
   "authorization_id",
   "order_id",
   "authorized_item_set_revision"
  ],
  "unique": true,
  "primary": false,
  "predicate": null,
  "options": [
   0,
   0,
   0
  ],
  "opclasses": [
   "pg_catalog.uuid_ops",
   "pg_catalog.uuid_ops",
   "pg_catalog.int8_ops"
  ],
  "collations": [
   "",
   "",
   ""
  ]
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_id_order_entries_unique",
  "columns": [
   "authorization_id",
   "order_id",
   "authorized_expected_entry_count"
  ],
  "unique": true,
  "primary": false,
  "predicate": null,
  "options": [
   0,
   0,
   0
  ],
  "opclasses": [
   "pg_catalog.uuid_ops",
   "pg_catalog.uuid_ops",
   "pg_catalog.int4_ops"
  ],
  "collations": [
   "",
   "",
   ""
  ]
 },
 {
  "table": "access_orders",
  "name": "access_orders_auth_pointer_unique",
  "columns": [
   "id",
   "fulfillment_authorization_id",
   "authorized_item_set_revision"
  ],
  "unique": true,
  "primary": false,
  "predicate": null,
  "options": [
   0,
   0,
   0
  ],
  "opclasses": [
   "pg_catalog.uuid_ops",
   "pg_catalog.uuid_ops",
   "pg_catalog.int8_ops"
  ],
  "collations": [
   "",
   "",
   ""
  ]
 },
 {
  "table": "payment_attempts",
  "name": "payment_attempts_id_order_local_unique",
  "columns": [
   "id",
   "order_id",
   "local_id"
  ],
  "unique": true,
  "primary": false,
  "predicate": null,
  "options": [
   0,
   0,
   0
  ],
  "opclasses": [
   "pg_catalog.uuid_ops",
   "pg_catalog.uuid_ops",
   "pg_catalog.uuid_ops"
  ],
  "collations": [
   "",
   "",
   ""
  ]
 },
 {
  "table": "payment_attempts",
  "name": "payment_attempts_id_order_event_unique",
  "columns": [
   "id",
   "order_id",
   "event_id"
  ],
  "unique": true,
  "primary": false,
  "predicate": null,
  "options": [
   0,
   0,
   0
  ],
  "opclasses": [
   "pg_catalog.uuid_ops",
   "pg_catalog.uuid_ops",
   "pg_catalog.uuid_ops"
  ],
  "collations": [
   "",
   "",
   ""
  ]
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "idx_access_auth_event_kind_authorized_at",
  "columns": [
   "event_id",
   "fulfillment_authorization_kind",
   "fulfillment_authorized_at"
  ],
  "unique": false,
  "primary": false,
  "predicate": "(event_id IS NOT NULL)",
  "options": [
   0,
   0,
   3
  ],
  "opclasses": [
   "pg_catalog.uuid_ops",
   "pg_catalog.text_ops",
   "pg_catalog.timestamptz_ops"
  ],
  "collations": [
   "",
   "pg_catalog.C",
   ""
  ]
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "idx_access_auth_payment_order",
  "columns": [
   "payment_attempt_id",
   "order_id"
  ],
  "unique": false,
  "primary": false,
  "predicate": "(payment_attempt_id IS NOT NULL)",
  "options": [
   0,
   0
  ],
  "opclasses": [
   "pg_catalog.uuid_ops",
   "pg_catalog.uuid_ops"
  ],
  "collations": [
   "",
   ""
  ]
 },
 {
  "table": "access_orders",
  "name": "idx_access_orders_authorization_pointer",
  "columns": [
   "fulfillment_authorization_id",
   "id",
   "authorized_item_set_revision"
  ],
  "unique": false,
  "primary": false,
  "predicate": "(fulfillment_authorization_id IS NOT NULL)",
  "options": [
   0,
   0,
   0
  ],
  "opclasses": [
   "pg_catalog.uuid_ops",
   "pg_catalog.uuid_ops",
   "pg_catalog.int8_ops"
  ],
  "collations": [
   "",
   "",
   ""
  ]
 },
 {
  "table": "access_order_fulfillments",
  "name": "idx_access_fulfillments_authorization",
  "columns": [
   "authorization_id",
   "order_id"
  ],
  "unique": false,
  "primary": false,
  "predicate": "(authorization_id IS NOT NULL)",
  "options": [
   0,
   0
  ],
  "opclasses": [
   "pg_catalog.uuid_ops",
   "pg_catalog.uuid_ops"
  ],
  "collations": [
   "",
   ""
  ]
 },
 {
  "table": "access_orders",
  "name": "idx_access_orders_origin_idempotency_unique",
  "columns": [
   "event_id",
   "order_source",
   "origin_idempotency_key"
  ],
  "unique": true,
  "primary": false,
  "predicate": "(origin_idempotency_key IS NOT NULL)",
  "options": [
   0,
   0,
   0
  ],
  "opclasses": [
   "pg_catalog.uuid_ops",
   "pg_catalog.text_ops",
   "pg_catalog.text_ops"
  ],
  "collations": [
   "",
   "pg_catalog.C",
   "pg_catalog.C"
  ]
 },
 {
  "table": "access_email_delivery_attempts",
  "name": "access_email_delivery_attempts_id_order_unique",
  "columns": [
   "id",
   "order_id"
  ],
  "unique": true,
  "primary": false,
  "predicate": null,
  "options": [
   0,
   0
  ],
  "opclasses": [
   "pg_catalog.uuid_ops",
   "pg_catalog.uuid_ops"
  ],
  "collations": [
   "",
   ""
  ]
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "access_email_delivery_admissions_pkey",
  "columns": [
   "admission_id"
  ],
  "unique": true,
  "primary": true,
  "predicate": null,
  "options": [
   0
  ],
  "opclasses": [
   "pg_catalog.uuid_ops"
  ],
  "collations": [
   ""
  ]
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "access_email_delivery_admissions_attempt_ordinal_unique",
  "columns": [
   "delivery_attempt_id",
   "provider_call_ordinal"
  ],
  "unique": true,
  "primary": false,
  "predicate": null,
  "options": [
   0,
   0
  ],
  "opclasses": [
   "pg_catalog.uuid_ops",
   "pg_catalog.int4_ops"
  ],
  "collations": [
   "",
   ""
  ]
 }
]$m051_indexes$::jsonb;
  v_triggers_manifest constant jsonb := $m051_triggers$[
 {
  "table": "access_orders",
  "name": "access_orders_authorization_state_guard",
  "fn": "guard_access_order_authorization_state",
  "type": 23,
  "deferred": false
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_authorizations_immutable",
  "fn": "guard_access_fulfillment_authorization_immutable",
  "type": 27,
  "deferred": false
 },
 {
  "table": "access_order_fulfillments",
  "name": "access_order_fulfillments_authorization_guard",
  "fn": "guard_access_order_fulfillment_authorization",
  "type": 23,
  "deferred": false
 },
 {
  "table": "access_orders",
  "name": "access_orders_courtesy_authorization_required",
  "fn": "assert_access_order_courtesy_authorization",
  "type": 21,
  "deferred": true
 },
 {
  "table": "payment_attempts",
  "name": "payment_attempts_evidence_serialization",
  "fn": "serialize_access_payment_evidence",
  "type": 31,
  "deferred": false
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "access_email_delivery_admissions_immutable",
  "fn": "guard_access_email_delivery_admissions",
  "type": 27,
  "deferred": false
 }
]$m051_triggers$::jsonb;
  v_functions_manifest constant jsonb := $m051_functions$[
 {
  "name": "serialize_access_payment_evidence",
  "signature": "public.serialize_access_payment_evidence()",
  "inputs": [],
  "alltypes": [],
  "argnames": [],
  "argmodes": [],
  "result": "trigger",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "config": [
   "search_path=\"\""
  ],
  "service": false,
  "body": "546464a435f4aa26f589161dcbfc067967fcedd8c7fde8fd3566f9bd5bc31b9f"
 },
 {
  "name": "guard_access_email_delivery_admissions",
  "signature": "public.guard_access_email_delivery_admissions()",
  "inputs": [],
  "alltypes": [],
  "argnames": [],
  "argmodes": [],
  "result": "trigger",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "config": [
   "search_path=\"\""
  ],
  "service": false,
  "body": "7e8dbb7627ffa5119f375d731898632deeb3ad1b88313bbbd35f23562089fccc"
 },
 {
  "name": "access_order_authorization_snapshot",
  "signature": "public.access_order_authorization_snapshot(uuid)",
  "inputs": [
   "uuid"
  ],
  "alltypes": [
   "uuid",
   "smallint",
   "integer",
   "bigint",
   "bigint",
   "integer",
   "bigint",
   "text",
   "bytea"
  ],
  "argnames": [
   "p_order_id",
   "item_set_serialization_version",
   "authorized_item_count",
   "authorized_commercial_unit_count",
   "authorized_stock_unit_count",
   "authorized_expected_entry_count",
   "authorized_total_amount_minor",
   "authorized_currency",
   "authorized_item_set_hash"
  ],
  "argmodes": [
   "i",
   "t",
   "t",
   "t",
   "t",
   "t",
   "t",
   "t",
   "t"
  ],
  "result": "record",
  "set": true,
  "defaults": null,
  "defaultcount": 0,
  "service": false,
  "body": "a9826c76f61b729ab118c6e38b33e3171f85157b9147fe8913c434dc8b67ed1b",
  "config": [
   "search_path=\"\""
  ]
 },
 {
  "name": "access_order_current_eligibility",
  "signature": "public.access_order_current_eligibility(uuid,text)",
  "inputs": [
   "uuid",
   "text"
  ],
  "alltypes": [
   "uuid",
   "text"
  ],
  "argnames": [
   "p_order_id",
   "p_phase"
  ],
  "argmodes": [
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "config": [
   "search_path=\"\""
  ],
  "service": false,
  "body": "e49d18aa688c92e00731a0ab4dc579e5595f378d1b4b0e82157ea81e9d12b165"
 },
 {
  "name": "guard_access_order_authorization_state",
  "signature": "public.guard_access_order_authorization_state()",
  "inputs": [],
  "alltypes": [],
  "argnames": [],
  "argmodes": [],
  "result": "trigger",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "service": false,
  "body": "c47928ed843ae81c23618641459a28e91109d69a57ebb1880e29704c984bc837",
  "config": [
   "search_path=\"\""
  ]
 },
 {
  "name": "guard_access_fulfillment_authorization_immutable",
  "signature": "public.guard_access_fulfillment_authorization_immutable()",
  "inputs": [],
  "alltypes": [],
  "argnames": [],
  "argmodes": [],
  "result": "trigger",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "service": false,
  "body": "d56d6f961d5b7a4838cd86f5f79d4518aba7909f7096b8da225d45eaabc8493e",
  "config": [
   "search_path=\"\""
  ]
 },
 {
  "name": "assert_access_order_courtesy_authorization",
  "signature": "public.assert_access_order_courtesy_authorization()",
  "inputs": [],
  "alltypes": [],
  "argnames": [],
  "argmodes": [],
  "result": "trigger",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "service": false,
  "body": "beec34b984410506880902922853dce79843f479d4ebb552ed93e9f465e9f8e9",
  "config": [
   "search_path=\"\""
  ]
 },
 {
  "name": "guard_access_order_items_frozen",
  "signature": "public.guard_access_order_items_frozen()",
  "inputs": [],
  "alltypes": [],
  "argnames": [],
  "argmodes": [],
  "result": "trigger",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "service": false,
  "body": "de664995bcdc69fc0c4eee02eb31339ae476732a007e9b45abcea4d8c78738ef",
  "config": [
   "search_path=\"\""
  ]
 },
 {
  "name": "guard_access_order_fulfillment_authorization",
  "signature": "public.guard_access_order_fulfillment_authorization()",
  "inputs": [],
  "alltypes": [],
  "argnames": [],
  "argmodes": [],
  "result": "trigger",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "service": false,
  "body": "15893135bf4a86bbd964731ad902e07e9351da6d623ed5cabb6fa9f130f407e9",
  "config": [
   "search_path=\"\""
  ]
 },
 {
  "name": "insert_access_order_item",
  "signature": "public.insert_access_order_item(uuid,bigint,uuid,integer)",
  "inputs": [
   "uuid",
   "bigint",
   "uuid",
   "integer"
  ],
  "alltypes": [
   "uuid",
   "bigint",
   "uuid",
   "integer",
   "uuid",
   "uuid",
   "bigint"
  ],
  "argnames": [
   "p_order_id",
   "p_expected_item_set_revision",
   "p_access_ticket_type_id",
   "p_quantity",
   "order_id",
   "order_item_id",
   "item_set_revision"
  ],
  "argmodes": [
   "i",
   "i",
   "i",
   "i",
   "t",
   "t",
   "t"
  ],
  "result": "record",
  "set": true,
  "defaults": null,
  "defaultcount": 0,
  "service": false,
  "body": "d95c31ebf788142bbcf424121f18440caab5c2c01cf0d661428e3f159f5397de",
  "config": [
   "search_path=\"\""
  ]
 },
 {
  "name": "update_access_order_item_quantity",
  "signature": "public.update_access_order_item_quantity(uuid,bigint,uuid,integer)",
  "inputs": [
   "uuid",
   "bigint",
   "uuid",
   "integer"
  ],
  "alltypes": [
   "uuid",
   "bigint",
   "uuid",
   "integer",
   "uuid",
   "uuid",
   "bigint"
  ],
  "argnames": [
   "p_order_id",
   "p_expected_item_set_revision",
   "p_order_item_id",
   "p_quantity",
   "order_id",
   "order_item_id",
   "item_set_revision"
  ],
  "argmodes": [
   "i",
   "i",
   "i",
   "i",
   "t",
   "t",
   "t"
  ],
  "result": "record",
  "set": true,
  "defaults": null,
  "defaultcount": 0,
  "service": false,
  "body": "919742a73cd95cac12752fe25207d97e9b20fd57a1b38db5fde3bd16ac8a5feb",
  "config": [
   "search_path=\"\""
  ]
 },
 {
  "name": "delete_access_order_item",
  "signature": "public.delete_access_order_item(uuid,bigint,uuid)",
  "inputs": [
   "uuid",
   "bigint",
   "uuid"
  ],
  "alltypes": [
   "uuid",
   "bigint",
   "uuid",
   "uuid",
   "uuid",
   "bigint"
  ],
  "argnames": [
   "p_order_id",
   "p_expected_item_set_revision",
   "p_order_item_id",
   "order_id",
   "order_item_id",
   "item_set_revision"
  ],
  "argmodes": [
   "i",
   "i",
   "i",
   "t",
   "t",
   "t"
  ],
  "result": "record",
  "set": true,
  "defaults": null,
  "defaultcount": 0,
  "service": false,
  "body": "491b82a09b3bccc56c967ae4346b488470e697ef9b1e140d82c04522b2c0a5e6",
  "config": [
   "search_path=\"\""
  ]
 },
 {
  "name": "authorize_access_order_approved_payment",
  "signature": "public.authorize_access_order_approved_payment(uuid,bigint)",
  "inputs": [
   "uuid",
   "bigint"
  ],
  "alltypes": [
   "uuid",
   "bigint"
  ],
  "argnames": [
   "p_order_id",
   "p_expected_item_set_revision"
  ],
  "argmodes": [
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "service": false,
  "body": "b33bb07600698bcdbf4e005c19fd90abd8a6a503606ab30b39f1bd98f9854488",
  "config": [
   "search_path=\"\""
  ]
 },
 {
  "name": "authorize_access_order_manual_transfer",
  "signature": "public.authorize_access_order_manual_transfer(uuid,uuid,uuid,bigint,text,bigint,text,timestamp with time zone,text)",
  "inputs": [
   "uuid",
   "uuid",
   "uuid",
   "bigint",
   "text",
   "bigint",
   "text",
   "timestamp with time zone",
   "text"
  ],
  "alltypes": [
   "uuid",
   "uuid",
   "uuid",
   "bigint",
   "text",
   "bigint",
   "text",
   "timestamp with time zone",
   "text"
  ],
  "argnames": [
   "p_order_id",
   "p_event_id",
   "p_authenticated_principal",
   "p_expected_item_set_revision",
   "p_authorization_reference",
   "p_confirmed_amount_minor",
   "p_currency",
   "p_confirmed_at",
   "p_evidence_reference"
  ],
  "argmodes": [
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "service": false,
  "body": "7b07ce90dcc39d5211c1080fed16ba89e3a6bda63f1369a556cdc44d01b0c3e0",
  "config": [
   "search_path=\"\""
  ]
 },
 {
  "name": "authorize_access_order_courtesy",
  "signature": "public.authorize_access_order_courtesy(uuid,uuid,uuid,bigint,text,text)",
  "inputs": [
   "uuid",
   "uuid",
   "uuid",
   "bigint",
   "text",
   "text"
  ],
  "alltypes": [
   "uuid",
   "uuid",
   "uuid",
   "bigint",
   "text",
   "text"
  ],
  "argnames": [
   "p_order_id",
   "p_event_id",
   "p_authenticated_principal",
   "p_expected_item_set_revision",
   "p_courtesy_reason_code",
   "p_courtesy_reason_text"
  ],
  "argmodes": [
   "i",
   "i",
   "i",
   "i",
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "service": false,
  "body": "c48b9a6b28c3f25931ef6649bf6e47a572c8579e7ab59d3137c7740f827135d9",
  "config": [
   "search_path=\"\""
  ]
 },
 {
  "name": "reconcile_access_order_fulfillment",
  "signature": "public.reconcile_access_order_fulfillment(uuid,uuid,uuid,bigint)",
  "inputs": [
   "uuid",
   "uuid",
   "uuid",
   "bigint"
  ],
  "alltypes": [
   "uuid",
   "uuid",
   "uuid",
   "bigint"
  ],
  "argnames": [
   "p_order_id",
   "p_payment_attempt_id",
   "p_reconcile_lease_token",
   "p_reconcile_lease_epoch"
  ],
  "argmodes": [
   "i",
   "i",
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": "NULL::uuid, NULL::bigint",
  "defaultcount": 2,
  "service": true,
  "body": "499d38621400a5c567c9ceb7584a6ac2c53396fce7f3eaa0402cf757869b86f2",
  "config": [
   "search_path=\"\""
  ]
 },
 {
  "name": "claim_access_fulfillment_batch",
  "signature": "public.claim_access_fulfillment_batch(uuid,integer,integer)",
  "inputs": [
   "uuid",
   "integer",
   "integer"
  ],
  "alltypes": [
   "uuid",
   "integer",
   "integer"
  ],
  "argnames": [
   "p_reconcile_lease_token",
   "p_limit",
   "p_lease_seconds"
  ],
  "argmodes": [
   "i",
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": "25, 300",
  "defaultcount": 2,
  "service": true,
  "body": "a2092df8f609b549aa80973245226b60b83a8d289932e652926a2ef039e823ed",
  "config": [
   "search_path=\"\""
  ]
 },
 {
  "name": "create_access_paid_checkout",
  "signature": "public.create_access_paid_checkout(text,uuid,uuid,date,jsonb,jsonb,text,text,integer)",
  "inputs": [
   "text",
   "uuid",
   "uuid",
   "date",
   "jsonb",
   "jsonb",
   "text",
   "text",
   "integer"
  ],
  "alltypes": [
   "text",
   "uuid",
   "uuid",
   "date",
   "jsonb",
   "jsonb",
   "text",
   "text",
   "integer"
  ],
  "argnames": [
   "p_source_type",
   "p_local_id",
   "p_event_id",
   "p_access_date",
   "p_buyer",
   "p_items",
   "p_provider",
   "p_provider_operation",
   "p_reservation_ttl_seconds"
  ],
  "argmodes": [
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": "600",
  "defaultcount": 1,
  "config": [
   "search_path=public, pg_temp"
  ],
  "service": true,
  "body": "4b8423c854125c2fabcfb824b7797b3a1b4a31ba533a912d631b08f14ac33c38"
 },
 {
  "name": "claim_access_email_delivery",
  "signature": "public.claim_access_email_delivery(uuid,uuid,bigint,uuid[],text,text,text)",
  "inputs": [
   "uuid",
   "uuid",
   "bigint",
   "uuid[]",
   "text",
   "text",
   "text"
  ],
  "alltypes": [
   "uuid",
   "uuid",
   "bigint",
   "uuid[]",
   "text",
   "text",
   "text"
  ],
  "argnames": [
   "p_order_id",
   "p_reconcile_lease_token",
   "p_reconcile_lease_epoch",
   "p_entry_ids",
   "p_request_payload_hash",
   "p_template_version",
   "p_provider"
  ],
  "argmodes": [
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": "'resend'::text",
  "defaultcount": 1,
  "config": [
   "search_path=public, pg_temp"
  ],
  "service": true,
  "body": "7639e7cebd6cd34e51935a52f332b0121edcd5f54fd66a43b09d0f97d7270d57"
 },
 {
  "name": "guard_access_email_delivery_attempts",
  "signature": "public.guard_access_email_delivery_attempts()",
  "inputs": [],
  "alltypes": [],
  "argnames": [],
  "argmodes": [],
  "result": "trigger",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "config": [
   "search_path=public, pg_temp"
  ],
  "service": false,
  "body": "01c4d156c78e41986c6984fbde439c350d5b2b3c19ed280be29a0e5dd1396b75"
 },
 {
  "name": "record_access_email_delivery_outcome",
  "signature": "public.record_access_email_delivery_outcome(uuid,uuid,uuid,bigint,text,text,text,integer)",
  "inputs": [
   "uuid",
   "uuid",
   "uuid",
   "bigint",
   "text",
   "text",
   "text",
   "integer"
  ],
  "alltypes": [
   "uuid",
   "uuid",
   "uuid",
   "bigint",
   "text",
   "text",
   "text",
   "integer"
  ],
  "argnames": [
   "p_order_id",
   "p_delivery_attempt_id",
   "p_reconcile_lease_token",
   "p_reconcile_lease_epoch",
   "p_outcome",
   "p_provider_message_id",
   "p_error_code",
   "p_retry_after_seconds"
  ],
  "argmodes": [
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": "NULL::text, NULL::text, NULL::integer",
  "defaultcount": 3,
  "config": [
   "search_path=public, pg_temp"
  ],
  "service": true,
  "body": "01d095128d108a9c1f0fd20e83c153590669fe28d0a22fde87c68e7a7244c0e6"
 },
 {
  "name": "release_access_fulfillment_lease",
  "signature": "public.release_access_fulfillment_lease(uuid,uuid,bigint,integer,text)",
  "inputs": [
   "uuid",
   "uuid",
   "bigint",
   "integer",
   "text"
  ],
  "alltypes": [
   "uuid",
   "uuid",
   "bigint",
   "integer",
   "text"
  ],
  "argnames": [
   "p_order_id",
   "p_reconcile_lease_token",
   "p_reconcile_lease_epoch",
   "p_retry_after_seconds",
   "p_error_code"
  ],
  "argmodes": [
   "i",
   "i",
   "i",
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": "NULL::integer, NULL::text",
  "defaultcount": 2,
  "config": [
   "search_path=public, pg_temp"
  ],
  "service": true,
  "body": "9c80635fbb201e5f4fe83f4c25c73bb1e95597288d1a865ac748c085a209bfc2"
 },
 {
  "name": "record_access_email_preclaim_terminal_failure",
  "signature": "public.record_access_email_preclaim_terminal_failure(uuid,uuid,bigint,integer,text)",
  "inputs": [
   "uuid",
   "uuid",
   "bigint",
   "integer",
   "text"
  ],
  "alltypes": [
   "uuid",
   "uuid",
   "bigint",
   "integer",
   "text"
  ],
  "argnames": [
   "p_order_id",
   "p_reconcile_lease_token",
   "p_reconcile_lease_epoch",
   "p_email_generation",
   "p_error_code"
  ],
  "argmodes": [
   "i",
   "i",
   "i",
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "config": [
   "search_path=public, pg_temp"
  ],
  "service": true,
  "body": "9b7e94aabf7faff7beb5a28bad20b016140a7912e882c858a9050832c9e01759"
 },
 {
  "name": "read_access_bancard_operation",
  "signature": "public.read_access_bancard_operation(text,text,uuid)",
  "inputs": [
   "text",
   "text",
   "uuid"
  ],
  "alltypes": [
   "text",
   "text",
   "uuid"
  ],
  "argnames": [
   "p_key",
   "p_request_hash",
   "p_dispatch_id"
  ],
  "argmodes": [
   "i",
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "config": [
   "search_path=\"\""
  ],
  "service": true,
  "body": "a51981f6559aa1d7ad662e7fabf732690fb566494b8f12304ac71319585d5776"
 },
 {
  "name": "create_access_bancard_checkout",
  "signature": "public.create_access_bancard_checkout(text,text,text,uuid,uuid,date,jsonb,jsonb,integer)",
  "inputs": [
   "text",
   "text",
   "text",
   "uuid",
   "uuid",
   "date",
   "jsonb",
   "jsonb",
   "integer"
  ],
  "alltypes": [
   "text",
   "text",
   "text",
   "uuid",
   "uuid",
   "date",
   "jsonb",
   "jsonb",
   "integer"
  ],
  "argnames": [
   "p_key",
   "p_request_hash",
   "p_source_type",
   "p_local_id",
   "p_event_id",
   "p_access_date",
   "p_buyer",
   "p_items",
   "p_reservation_ttl_seconds"
  ],
  "argmodes": [
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "config": [
   "search_path=\"\""
  ],
  "service": true,
  "body": "6c4cfb468cfc7d89e1a76f44f5d79a866efba512355e3c85c3310274e0c69444"
 },
 {
  "name": "prepare_access_bancard_single_buy",
  "signature": "public.prepare_access_bancard_single_buy(uuid,uuid,uuid,uuid,text,jsonb)",
  "inputs": [
   "uuid",
   "uuid",
   "uuid",
   "uuid",
   "text",
   "jsonb"
  ],
  "alltypes": [
   "uuid",
   "uuid",
   "uuid",
   "uuid",
   "text",
   "jsonb"
  ],
  "argnames": [
   "p_order_id",
   "p_payment_attempt_id",
   "p_checkout_id",
   "p_dispatch_id",
   "p_provider_attempt_ref",
   "p_sanitized_request"
  ],
  "argmodes": [
   "i",
   "i",
   "i",
   "i",
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "config": [
   "search_path=\"\""
  ],
  "service": true,
  "body": "189c716ac697854d1154439d42aa11892a2bc448dd157e8cf837fe42383d9d6a"
 },
 {
  "name": "record_access_bancard_single_buy_result",
  "signature": "public.record_access_bancard_single_buy_result(uuid,uuid,uuid,uuid,text,text,integer,jsonb,jsonb)",
  "inputs": [
   "uuid",
   "uuid",
   "uuid",
   "uuid",
   "text",
   "text",
   "integer",
   "jsonb",
   "jsonb"
  ],
  "alltypes": [
   "uuid",
   "uuid",
   "uuid",
   "uuid",
   "text",
   "text",
   "integer",
   "jsonb",
   "jsonb"
  ],
  "argnames": [
   "p_order_id",
   "p_payment_attempt_id",
   "p_checkout_id",
   "p_dispatch_id",
   "p_provider_attempt_ref",
   "p_disposition",
   "p_http_status",
   "p_sanitized_response",
   "p_public_result"
  ],
  "argmodes": [
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "config": [
   "search_path=\"\""
  ],
  "service": true,
  "body": "44a9b5a991dff29b8e467ec0f7ad338c2ffdc45f0d9d7eccdd72c687bd05e5fe"
 },
 {
  "name": "read_access_bancard_callback_state",
  "signature": "public.read_access_bancard_callback_state(text,jsonb)",
  "inputs": [
   "text",
   "jsonb"
  ],
  "alltypes": [
   "text",
   "jsonb"
  ],
  "argnames": [
   "p_provider_attempt_ref",
   "p_frozen_callback"
  ],
  "argmodes": [
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "config": [
   "search_path=\"\""
  ],
  "service": true,
  "body": "600fe5fe6569f6684ae5cf1ae7ce6595514e15c2f05926562d3ea8ad32b4c6c9"
 },
 {
  "name": "admit_access_email_delivery",
  "signature": "public.admit_access_email_delivery(uuid,uuid,uuid,integer,integer,uuid,bigint,text,text)",
  "inputs": [
   "uuid",
   "uuid",
   "uuid",
   "integer",
   "integer",
   "uuid",
   "bigint",
   "text",
   "text"
  ],
  "alltypes": [
   "uuid",
   "uuid",
   "uuid",
   "integer",
   "integer",
   "uuid",
   "bigint",
   "text",
   "text"
  ],
  "argnames": [
   "p_admission_id",
   "p_order_id",
   "p_delivery_attempt_id",
   "p_provider_call_ordinal",
   "p_generation",
   "p_reconcile_lease_token",
   "p_reconcile_lease_epoch",
   "p_request_payload_hash",
   "p_idempotency_key"
  ],
  "argmodes": [
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": null,
  "defaultcount": 0,
  "config": [
   "search_path=\"\""
  ],
  "service": true,
  "body": "845176bea60e51f13d9997a4fa6d30d8b7c13c9a4a76115dabee1286b4834f76"
 },
 {
  "name": "record_access_email_admitted_outcome",
  "signature": "public.record_access_email_admitted_outcome(uuid,uuid,uuid,uuid,bigint,text,text,text,integer)",
  "inputs": [
   "uuid",
   "uuid",
   "uuid",
   "uuid",
   "bigint",
   "text",
   "text",
   "text",
   "integer"
  ],
  "alltypes": [
   "uuid",
   "uuid",
   "uuid",
   "uuid",
   "bigint",
   "text",
   "text",
   "text",
   "integer"
  ],
  "argnames": [
   "p_admission_id",
   "p_order_id",
   "p_delivery_attempt_id",
   "p_reconcile_lease_token",
   "p_reconcile_lease_epoch",
   "p_outcome",
   "p_provider_message_id",
   "p_error_code",
   "p_retry_after_seconds"
  ],
  "argmodes": [
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i",
   "i"
  ],
  "result": "jsonb",
  "set": false,
  "defaults": "NULL::text, NULL::text, NULL::integer",
  "defaultcount": 3,
  "config": [
   "search_path=\"\""
  ],
  "service": true,
  "body": "112693c8f554ace980bcc328a6bc6e2894d2c71e21fe42b130033b10b2d0c854"
 }
]$m051_functions$::jsonb;
  v_checks_manifest constant jsonb := $m051_checks$[
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_kind_chk",
  "expression": "(fulfillment_authorization_kind = ANY (ARRAY['APPROVED_PAYMENT'::text, 'MANUAL_TRANSFER_CONFIRMED'::text, 'COURTESY_AUTHORIZED'::text]))"
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_actor_chk",
  "expression": "(((fulfillment_authorization_kind = 'APPROVED_PAYMENT'::text) AND (actor_kind = 'SYSTEM_PAYMENT'::text) AND (fulfillment_authorized_by IS NULL)) OR ((fulfillment_authorization_kind = ANY (ARRAY['MANUAL_TRANSFER_CONFIRMED'::text, 'COURTESY_AUTHORIZED'::text])) AND (actor_kind = 'EVENT_OWNER'::text) AND (fulfillment_authorized_by IS NOT NULL) AND (source_type = 'event'::text)))"
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_scope_chk",
  "expression": "(((source_type = 'local'::text) AND (local_id IS NOT NULL) AND (event_id IS NULL)) OR ((source_type = 'event'::text) AND (event_id IS NOT NULL) AND (local_id IS NULL)))"
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_summary_chk",
  "expression": "((authorized_item_count > 0) AND (authorized_commercial_unit_count >= authorized_item_count) AND (authorized_stock_unit_count = authorized_commercial_unit_count) AND (authorized_expected_entry_count >= authorized_commercial_unit_count) AND (authorized_total_amount_minor >= 0) AND (authorized_currency = 'PYG'::text))"
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_revision_chk",
  "expression": "(authorized_item_set_revision >= 0)"
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_reference_chk",
  "expression": "(((octet_length(fulfillment_authorization_reference) >= 1) AND (octet_length(fulfillment_authorization_reference) <= 256)) AND (fulfillment_authorization_reference = btrim(fulfillment_authorization_reference)) AND (fulfillment_authorization_reference !~ '[[:cntrl:]]'::text))"
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_authorized_at_chk",
  "expression": "isfinite(fulfillment_authorized_at)"
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_serialization_chk",
  "expression": "((item_set_serialization_version = 1) AND (octet_length(authorized_item_set_hash) = 32))"
 },
 {
  "table": "access_orders",
  "name": "access_orders_revision_nonnegative_chk",
  "expression": "(item_set_revision >= 0)"
 },
 {
  "table": "access_orders",
  "name": "access_orders_authorization_pins_chk",
  "expression": "(((authorized_item_set_revision IS NULL) AND (fulfillment_authorization_id IS NULL)) OR ((authorized_item_set_revision IS NOT NULL) AND (fulfillment_authorization_id IS NOT NULL) AND (authorized_item_set_revision = item_set_revision)))"
 },
 {
  "table": "access_orders",
  "name": "access_orders_order_source_chk",
  "expression": "((order_source IS NULL) OR (order_source = ANY (ARRAY['electronic_checkout'::text, 'manual_transfer'::text, 'courtesy'::text, 'organizer_allocation'::text, 'support_replacement'::text])))"
 },
 {
  "table": "access_orders",
  "name": "access_orders_origin_key_chk",
  "expression": "((origin_idempotency_key IS NULL) OR (((octet_length(origin_idempotency_key) >= 8) AND (octet_length(origin_idempotency_key) <= 128)) AND (origin_idempotency_key = btrim(origin_idempotency_key)) AND (origin_idempotency_key !~ '[[:cntrl:]]'::text)))"
 },
 {
  "table": "access_orders",
  "name": "access_orders_origin_provenance_chk",
  "expression": "COALESCE((((order_source IS NULL) AND (source_type = 'local'::text) AND (fulfillment_authorization_id IS NULL) AND (authorized_item_set_revision IS NULL) AND (origin_idempotency_key IS NULL) AND (created_by_auth_user_id IS NULL)) OR ((order_source = 'electronic_checkout'::text) AND (origin_idempotency_key IS NULL) AND (created_by_auth_user_id IS NULL)) OR ((order_source = ANY (ARRAY['manual_transfer'::text, 'courtesy'::text, 'organizer_allocation'::text, 'support_replacement'::text])) AND (source_type = 'event'::text) AND (origin_idempotency_key IS NOT NULL) AND (created_by_auth_user_id IS NOT NULL))), false)"
 },
 {
  "table": "access_order_fulfillments",
  "name": "access_fulfillments_unbound_shape_chk",
  "expression": "((authorization_id IS NOT NULL) OR ((issued_entries = 0) AND (issuance_status = ANY (ARRAY['pending'::text, 'manual_review'::text])) AND (email_status = 'pending'::text) AND (email_generation = 1) AND (email_next_attempt_at IS NULL) AND (email_sent_at IS NULL) AND (email_last_error_code IS NULL) AND (email_last_error_at IS NULL) AND (email_provider_message_id IS NULL) AND (email_preclaim_terminal_request_hash IS NULL)))"
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_kind_fields_chk",
  "expression": "COALESCE((((fulfillment_authorization_kind = 'APPROVED_PAYMENT'::text) AND (payment_attempt_id IS NOT NULL) AND (authorized_total_amount_minor > 0) AND (fulfillment_authorization_reference = ('payment_attempt:'::text || (payment_attempt_id)::text)) AND (manual_confirmed_amount_minor IS NULL) AND (manual_currency IS NULL) AND (manual_confirmed_at IS NULL) AND (manual_reconciliation_evidence_reference IS NULL) AND (courtesy_reason_code IS NULL) AND (courtesy_reason_text IS NULL)) OR ((fulfillment_authorization_kind = 'MANUAL_TRANSFER_CONFIRMED'::text) AND (payment_attempt_id IS NULL) AND (manual_confirmed_amount_minor IS NOT NULL) AND (manual_confirmed_amount_minor > 0) AND (manual_confirmed_amount_minor = authorized_total_amount_minor) AND (manual_currency IS NOT NULL) AND (manual_currency = authorized_currency) AND (manual_confirmed_at IS NOT NULL) AND isfinite(manual_confirmed_at) AND (manual_confirmed_at <= fulfillment_authorized_at) AND (manual_reconciliation_evidence_reference IS NOT NULL) AND ((octet_length(manual_reconciliation_evidence_reference) >= 1) AND (octet_length(manual_reconciliation_evidence_reference) <= 256)) AND (manual_reconciliation_evidence_reference = btrim(manual_reconciliation_evidence_reference)) AND (manual_reconciliation_evidence_reference !~ '[[:cntrl:]]'::text) AND (courtesy_reason_code IS NULL) AND (courtesy_reason_text IS NULL)) OR ((fulfillment_authorization_kind = 'COURTESY_AUTHORIZED'::text) AND (payment_attempt_id IS NULL) AND (manual_confirmed_amount_minor IS NULL) AND (manual_currency IS NULL) AND (manual_confirmed_at IS NULL) AND (manual_reconciliation_evidence_reference IS NULL) AND (courtesy_reason_code IS NOT NULL) AND (courtesy_reason_code = ANY (ARRAY['ORGANIZER_ALLOCATION'::text, 'SPONSOR_ALLOCATION'::text, 'STAFF_GUEST'::text, 'CUSTOMER_SUPPORT_REPLACEMENT'::text, 'PROMOTIONAL_COMP'::text, 'OTHER'::text])) AND (courtesy_reason_text IS NOT NULL) AND ((octet_length(courtesy_reason_text) >= 1) AND (octet_length(courtesy_reason_text) <= 1024)) AND (btrim(courtesy_reason_text) <> ''::text) AND (courtesy_reason_text !~ '[[:cntrl:]]'::text))), false)"
 },
 {
  "table": "access_order_fulfillment_authorizations",
  "name": "access_auth_approved_payment_evidence_chk",
  "expression": "COALESCE(\nCASE\n    WHEN (fulfillment_authorization_kind = 'APPROVED_PAYMENT'::text) THEN ((approved_payment_provider = 'bancard'::text) AND (approved_payment_provider_operation = 'single_buy'::text) AND (approved_payment_response_code = '00'::text) AND (approved_payment_confirmed_at IS NOT NULL) AND isfinite(approved_payment_confirmed_at) AND (approved_payment_provider_attempt_ref IS NOT NULL) AND (char_length(btrim(approved_payment_provider_attempt_ref)) > 0) AND ((approved_payment_provider_transaction_id IS NULL) OR (char_length(btrim(approved_payment_provider_transaction_id)) > 0)) AND (approved_payment_provider_amount_text = ((authorized_total_amount_minor)::text || '.00'::text)))\n    WHEN (fulfillment_authorization_kind = ANY (ARRAY['MANUAL_TRANSFER_CONFIRMED'::text, 'COURTESY_AUTHORIZED'::text])) THEN (num_nonnulls(approved_payment_provider, approved_payment_provider_operation, approved_payment_response_code, approved_payment_confirmed_at, approved_payment_provider_attempt_ref, approved_payment_provider_transaction_id, approved_payment_provider_amount_text) = 0)\n    ELSE false\nEND, false)"
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "access_email_delivery_admissions_decision_chk",
  "expression": "COALESCE((((decision = 'ADMITTED'::text) AND (decision_code IS NULL)) OR ((decision = 'DENIED_NO_SEND'::text) AND (decision_code = ANY (ARRAY['payment_ineligible'::text, 'issuance_ineligible'::text, 'payload_drift'::text, 'idempotency_window_expired'::text, 'lease_expired'::text])))), false)"
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "access_email_delivery_admissions_outcome_chk",
  "expression": "COALESCE(((num_nonnulls(observed_outcome, observed_provider_message_id, observed_error_code, observed_retry_after_seconds, outcome_observed_at) = 0) OR ((decision = 'ADMITTED'::text) AND (outcome_observed_at IS NOT NULL) AND isfinite(outcome_observed_at) AND (((observed_outcome = 'accepted'::text) AND (observed_provider_message_id IS NOT NULL) AND (char_length(btrim(observed_provider_message_id)) > 0) AND (observed_error_code IS NULL) AND (observed_retry_after_seconds IS NULL)) OR ((observed_outcome = ANY (ARRAY['failed'::text, 'ambiguous'::text])) AND (observed_provider_message_id IS NULL) AND (observed_error_code IS NOT NULL) AND (observed_error_code ~ '^[a-z][a-z0-9_]{0,63}$'::text) AND ((observed_retry_after_seconds IS NULL) OR ((observed_retry_after_seconds >= 0) AND (observed_retry_after_seconds <= 604800))))))), false)"
 },
 {
  "table": "access_email_delivery_admissions",
  "name": "access_email_delivery_admissions_values_chk",
  "expression": "((provider_call_ordinal > 0) AND (generation > 0) AND (reconcile_lease_epoch > 0) AND (authorized_item_set_revision >= 0) AND (payment_evidence_revision >= 0) AND isfinite(decided_at) AND (request_payload_hash ~ '^[0-9a-f]{64}$'::text) AND (idempotency_key = ('access-email-delivery/'::text || (delivery_attempt_id)::text)))"
 },
 {
  "table": "access_email_delivery_attempts",
  "name": "access_email_delivery_attempts_pre051_call_count_chk",
  "expression": "((pre051_provider_call_count IS NULL) OR ((pre051_provider_call_count >= 0) AND (pre051_provider_call_count <= provider_call_count)))"
 },
 {
  "table": "access_orders",
  "name": "access_orders_payment_evidence_revision_nonnegative_chk",
  "expression": "(payment_evidence_revision >= 0)"
 }
]$m051_checks$::jsonb;
  v_spec jsonb;
  v_obj record;
  v_ri record;
  v_oid oid;
  v_ops oid[];
  v_current jsonb;
  v_expected_inventory jsonb;
  v_delta jsonb;
  v_expected_acl jsonb;
 begin
  -- Sequence progress is intentionally not part of the contract. Its relation,
  -- semantic configuration and ACL are; no last_value snapshot is compared.
  if not exists(select 1 from pg_catalog.pg_sequence q join pg_catalog.pg_class c on c.oid=q.seqrelid
    where c.oid='public.bancard_shop_process_id_seq'::regclass and c.relkind='S'
     and c.relowner='postgres'::regrole and q.seqtypid='bigint'::regtype and q.seqstart=1
     and q.seqincrement=1 and q.seqmax=999999999 and q.seqmin=1 and q.seqcache=1 and not q.seqcycle)
   or(select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)end,
     pg_catalog.pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable)
     order by(case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)end) collate "C",a.privilege_type)
    from pg_catalog.pg_class c cross join lateral pg_catalog.aclexplode(coalesce(c.relacl,pg_catalog.acldefault('S',c.relowner)))a
    where c.oid='public.bancard_shop_process_id_seq'::regclass)
    is distinct from '[["postgres","postgres","SELECT",false],["postgres","postgres","UPDATE",false],["postgres","postgres","USAGE",false],["service_role","postgres","SELECT",false],["service_role","postgres","USAGE",false]]'::jsonb
  then raise exception using errcode='55000',message='Migration 051 final sequence definition mismatch';end if;
  if pg_catalog.jsonb_array_length(v_columns_manifest)<>63 or pg_catalog.jsonb_array_length(v_keys_manifest)<>10
   or pg_catalog.jsonb_array_length(v_checks_manifest)<>21 or pg_catalog.jsonb_array_length(v_fks_manifest)<>10
   or pg_catalog.jsonb_array_length(v_indexes_manifest)<>15 or pg_catalog.jsonb_array_length(v_triggers_manifest)<>6
   or pg_catalog.jsonb_array_length(v_functions_manifest)<>30 then
   raise exception using errcode='55000',message='Migration 051 independent final manifest cardinality mismatch';
  end if;
  for v_spec in select value from pg_catalog.jsonb_array_elements(v_columns_manifest) loop
   select a.*,pg_catalog.pg_get_expr(d.adbin,d.adrelid,false) as default_expression into v_obj
   from pg_catalog.pg_attribute a
   left join pg_catalog.pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
   where a.attrelid=pg_catalog.to_regclass('public.'||(v_spec->>'table'))
    and a.attname=v_spec->>'name' and a.attnum>0 and not a.attisdropped;
   if not found or v_obj.atttypid is distinct from pg_catalog.to_regtype(v_spec->>'type')::oid
    or v_obj.atttypmod<>-1 or v_obj.attnotnull is distinct from (v_spec->>'notnull')::boolean
    or v_obj.attidentity<>'' or v_obj.attgenerated<>'' or not v_obj.attislocal or v_obj.attinhcount<>0
    or v_obj.default_expression is distinct from v_spec->>'default'
    or v_obj.attcollation is distinct from (case when v_spec->>'type'='text'
       then 'pg_catalog."C"'::regcollation::oid else 0::oid end)
   then raise exception using errcode='55000',message='Migration 051 final column definition mismatch';end if;
   if v_obj.attacl is not null then
    raise exception using errcode='55000',message='Migration 051 final column privilege mismatch';
   end if;
  end loop;

  for v_spec in select value from pg_catalog.jsonb_array_elements(v_checks_manifest) loop
   select c.* into v_obj from pg_catalog.pg_constraint c
   where c.conrelid=pg_catalog.to_regclass('public.'||(v_spec->>'table')) and c.conname=v_spec->>'name';
   if not found or v_obj.contype<>'c' or not v_obj.convalidated or v_obj.condeferrable or v_obj.condeferred
    or v_obj.connoinherit or not v_obj.conislocal or v_obj.coninhcount<>0 or v_obj.conparentid<>0
    or v_obj.connamespace<>'public'::regnamespace or v_obj.contypid<>0 or v_obj.conindid<>0
    or v_obj.confrelid<>0 or pg_catalog.pg_get_expr(v_obj.conbin,v_obj.conrelid,false) is distinct from v_spec->>'expression'
   then raise exception using errcode='55000',message='Migration 051 final CHECK definition mismatch';end if;
  end loop;

  for v_spec in select value from pg_catalog.jsonb_array_elements(v_keys_manifest) loop
   select c.* into v_obj from pg_catalog.pg_constraint c
   where c.conrelid=pg_catalog.to_regclass('public.'||(v_spec->>'table')) and c.conname=v_spec->>'name';
   if not found or v_obj.contype::text is distinct from v_spec->>'kind' or not v_obj.convalidated
    or v_obj.condeferrable or v_obj.condeferred or not v_obj.conislocal or v_obj.coninhcount<>0
    or v_obj.conparentid<>0 or v_obj.connamespace<>'public'::regnamespace or v_obj.contypid<>0
    or v_obj.confrelid<>0 or v_obj.conbin is not null
    or v_obj.conindid is distinct from pg_catalog.to_regclass('public.'||(v_spec->>'name'))::oid
    or (select pg_catalog.jsonb_agg(a.attname order by k.ordinality)
      from pg_catalog.unnest(v_obj.conkey) with ordinality k(attnum,ordinality)
      left join pg_catalog.pg_attribute a on a.attrelid=v_obj.conrelid and a.attnum=k.attnum)
      is distinct from v_spec->'columns'
   then raise exception using errcode='55000',message='Migration 051 final key definition mismatch';end if;
  end loop;

  for v_spec in select value from pg_catalog.jsonb_array_elements(v_fks_manifest) loop
   select c.* into v_obj from pg_catalog.pg_constraint c
   where c.conrelid=pg_catalog.to_regclass('public.'||(v_spec->>'table')) and c.conname=v_spec->>'name';
   select pg_catalog.array_agg(pg_catalog.to_regoperator(x.value)::oid order by x.ordinality) into v_ops
    from pg_catalog.jsonb_array_elements_text(v_spec->'operators') with ordinality x(value,ordinality);
   if not found or v_obj.oid is null or v_obj.contype<>'f' or not v_obj.convalidated
    or v_obj.confrelid is distinct from pg_catalog.to_regclass('public.'||(v_spec->>'parent'))::oid
    or v_obj.confmatchtype<>'s' or v_obj.confupdtype<>'a' or v_obj.confdeltype<>'r'
    or v_obj.condeferrable is distinct from (v_spec->>'deferred')::boolean
    or v_obj.condeferred is distinct from (v_spec->>'deferred')::boolean
    or not v_obj.conislocal or v_obj.coninhcount<>0 or v_obj.conparentid<>0
    or v_obj.connamespace<>'public'::regnamespace or v_obj.contypid<>0 or v_obj.conbin is not null
    or v_obj.confdelsetcols is not null
    or v_obj.conindid is distinct from pg_catalog.to_regclass('public.'||(v_spec->>'index'))::oid
    or v_obj.conpfeqop is distinct from v_ops or v_obj.conppeqop is distinct from v_ops
    or v_obj.conffeqop is distinct from v_ops
    or (select pg_catalog.jsonb_agg(a.attname order by k.ordinality)
      from pg_catalog.unnest(v_obj.conkey) with ordinality k(attnum,ordinality)
      left join pg_catalog.pg_attribute a on a.attrelid=v_obj.conrelid and a.attnum=k.attnum)
      is distinct from v_spec->'columns'
    or (select pg_catalog.jsonb_agg(a.attname order by k.ordinality)
      from pg_catalog.unnest(v_obj.confkey) with ordinality k(attnum,ordinality)
      left join pg_catalog.pg_attribute a on a.attrelid=v_obj.confrelid and a.attnum=k.attnum)
      is distinct from v_spec->'parentColumns'
   then raise exception using errcode='55000',message='Migration 051 final FK definition mismatch';end if;
  end loop;

  for v_spec in select value from pg_catalog.jsonb_array_elements(v_indexes_manifest) loop
   select i.*,c.relkind,c.relowner,c.relispartition,am.amname into v_obj
   from pg_catalog.pg_index i join pg_catalog.pg_class c on c.oid=i.indexrelid
   join pg_catalog.pg_am am on am.oid=c.relam
   where i.indexrelid=pg_catalog.to_regclass('public.'||(v_spec->>'name'));
   if not found or v_obj.indrelid is distinct from pg_catalog.to_regclass('public.'||(v_spec->>'table'))::oid
    or v_obj.relkind<>'i' or v_obj.relowner<>'postgres'::regrole or v_obj.relispartition or v_obj.amname<>'btree'
    or v_obj.indisunique is distinct from (v_spec->>'unique')::boolean
    or v_obj.indisprimary is distinct from (v_spec->>'primary')::boolean
    or not v_obj.indisvalid or not v_obj.indisready or not v_obj.indislive or not v_obj.indimmediate
    or v_obj.indisexclusion or v_obj.indnullsnotdistinct
    or v_obj.indnatts<>pg_catalog.jsonb_array_length(v_spec->'columns')
    or v_obj.indnkeyatts<>pg_catalog.jsonb_array_length(v_spec->'columns')
    or v_obj.indexprs is not null
    or pg_catalog.pg_get_expr(v_obj.indpred,v_obj.indrelid,false) is distinct from v_spec->>'predicate'
    or (select pg_catalog.jsonb_agg(a.attname order by k.ordinality)
      from pg_catalog.unnest(v_obj.indkey) with ordinality k(attnum,ordinality)
      left join pg_catalog.pg_attribute a on a.attrelid=v_obj.indrelid and a.attnum=k.attnum)
      is distinct from v_spec->'columns'
    or (select pg_catalog.jsonb_agg(n.nspname||'.'||op.opcname order by k.ordinality)
      from pg_catalog.unnest(v_obj.indclass) with ordinality k(opclass,ordinality)
      left join pg_catalog.pg_opclass op on op.oid=k.opclass
      left join pg_catalog.pg_namespace n on n.oid=op.opcnamespace)
      is distinct from v_spec->'opclasses'
    or (select pg_catalog.jsonb_agg(case when k.collation_oid=0 then '' else n.nspname||'.'||c.collname end order by k.ordinality)
      from pg_catalog.unnest(v_obj.indcollation) with ordinality k(collation_oid,ordinality)
      left join pg_catalog.pg_collation c on c.oid=k.collation_oid
      left join pg_catalog.pg_namespace n on n.oid=c.collnamespace)
      is distinct from v_spec->'collations'
    or (select pg_catalog.jsonb_agg(k.option_flags order by k.ordinality)
      from pg_catalog.unnest(v_obj.indoption) with ordinality k(option_flags,ordinality))
      is distinct from v_spec->'options'
   then raise exception using errcode='55000',message='Migration 051 final index definition mismatch';end if;
  end loop;

  for v_spec in select value from pg_catalog.jsonb_array_elements(v_triggers_manifest) loop
   select t.* into v_obj from pg_catalog.pg_trigger t
    where t.tgrelid=pg_catalog.to_regclass('public.'||(v_spec->>'table')) and t.tgname=v_spec->>'name';
   if not found or v_obj.tgfoid is distinct from pg_catalog.to_regprocedure('public.'||(v_spec->>'fn')||'()')::oid
    or v_obj.tgtype is distinct from (v_spec->>'type')::smallint or v_obj.tgenabled<>'O' or v_obj.tgisinternal
    or v_obj.tgdeferrable is distinct from (v_spec->>'deferred')::boolean
    or v_obj.tginitdeferred is distinct from (v_spec->>'deferred')::boolean
    or v_obj.tgnargs<>0 or pg_catalog.octet_length(v_obj.tgargs)<>0 or v_obj.tgattr::text<>''
    or v_obj.tgqual is not null or v_obj.tgparentid<>0 or v_obj.tgconstrindid<>0 or v_obj.tgconstrrelid<>0
    or v_obj.tgoldtable is not null or v_obj.tgnewtable is not null
    or (not (v_spec->>'deferred')::boolean and v_obj.tgconstraint<>0)
   then raise exception using errcode='55000',message='Migration 051 final trigger definition mismatch';end if;
   if (v_spec->>'deferred')::boolean and not exists(
    select 1 from pg_catalog.pg_constraint c where c.oid=v_obj.tgconstraint
     and c.conname=v_spec->>'name' and c.conrelid=v_obj.tgrelid and c.contype='t'
     and c.connamespace='public'::regnamespace and c.convalidated and c.condeferrable and c.condeferred
     and c.conislocal and c.coninhcount=0 and c.conparentid=0 and c.contypid=0 and c.confrelid=0 and c.conindid=0
     and c.conkey is null and c.confkey is null and c.conbin is null)
   then raise exception using errcode='55000',message='Migration 051 final trigger definition mismatch';end if;
  end loop;

  for v_spec in select value from pg_catalog.jsonb_array_elements(v_fks_manifest) loop
   select c.* into v_obj from pg_catalog.pg_constraint c
    where c.conrelid=pg_catalog.to_regclass('public.'||(v_spec->>'table')) and c.conname=v_spec->>'name';
   if (select count(*) from pg_catalog.pg_trigger t where t.tgconstraint=v_obj.oid)<>4
   then raise exception using errcode='55000',message='Migration 051 final RI enforcement mismatch';end if;
   for v_ri in select * from(values
    ('RI_FKey_check_ins',true,5,true),
    ('RI_FKey_check_upd',true,17,true),
    ('RI_FKey_noaction_upd',false,17,true),
    ('RI_FKey_restrict_del',false,9,false)
   )x(fn,child,events,can_defer) loop
    if (select count(*) from pg_catalog.pg_trigger t
     where t.tgconstraint=v_obj.oid
      and t.tgfoid=pg_catalog.to_regprocedure('pg_catalog.'||pg_catalog.quote_ident(v_ri.fn)||'()')
      and t.tgrelid=case when v_ri.child then v_obj.conrelid else v_obj.confrelid end
      and t.tgconstrrelid=case when v_ri.child then v_obj.confrelid else v_obj.conrelid end
      and t.tgconstrindid=v_obj.conindid and t.tgtype=v_ri.events and t.tgenabled='O' and t.tgisinternal
      and t.tgdeferrable=(v_ri.can_defer and v_obj.condeferrable)
      and t.tginitdeferred=(v_ri.can_defer and v_obj.condeferred)
      and t.tgnargs=0 and pg_catalog.octet_length(t.tgargs)=0 and t.tgattr::text=''
      and t.tgqual is null and t.tgparentid=0 and t.tgoldtable is null and t.tgnewtable is null)<>1
    then raise exception using errcode='55000',message='Migration 051 final RI enforcement mismatch';end if;
   end loop;
  end loop;

  for v_spec in select value from pg_catalog.jsonb_array_elements(v_functions_manifest) loop
   select p.*,l.lanname into v_obj from pg_catalog.pg_proc p join pg_catalog.pg_language l on l.oid=p.prolang
    where p.oid=pg_catalog.to_regprocedure(v_spec->>'signature');
   if not found or v_obj.pronamespace<>'public'::regnamespace or v_obj.proname is distinct from v_spec->>'name'
    or v_obj.prokind<>'f' or v_obj.lanname<>'plpgsql' or v_obj.proowner<>'postgres'::regrole
    or not v_obj.prosecdef or v_obj.provolatile<>'v' or v_obj.proparallel<>'u'
    or v_obj.proisstrict or v_obj.proleakproof or v_obj.provariadic<>0 or v_obj.prosupport<>0
    or pg_catalog.to_jsonb(v_obj.proconfig) is distinct from v_spec->'config'
    or v_obj.prorettype is distinct from pg_catalog.to_regtype(v_spec->>'result')::oid
    or v_obj.proretset is distinct from (v_spec->>'set')::boolean
    or v_obj.pronargs<>pg_catalog.jsonb_array_length(v_spec->'inputs')
    or v_obj.pronargdefaults is distinct from (v_spec->>'defaultcount')::smallint
    or pg_catalog.pg_get_expr(v_obj.proargdefaults,0,false) is distinct from v_spec->>'defaults'
    or (select pg_catalog.array_agg(t order by ordinality)
      from pg_catalog.unnest(coalesce(v_obj.proallargtypes,v_obj.proargtypes::oid[])) with ordinality x(t,ordinality))
      is distinct from (select pg_catalog.array_agg(pg_catalog.to_regtype(t)::oid order by ordinality)
       from pg_catalog.jsonb_array_elements_text(v_spec->'alltypes') with ordinality x(t,ordinality))
    or pg_catalog.to_jsonb(coalesce(v_obj.proargnames,'{}'::text[])) is distinct from v_spec->'argnames'
    or pg_catalog.to_jsonb(coalesce(v_obj.proargmodes,pg_catalog.array_fill('i'::"char",array[v_obj.pronargs::integer]))) is distinct from v_spec->'argmodes'
    or pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.replace(v_obj.prosrc,E'\r\n',E'\n'),'UTF8')),'hex')
      is distinct from v_spec->>'body'
   then raise exception using errcode='55000',message='Migration 051 final function definition mismatch';end if;
   select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(grantee,'postgres','EXECUTE',false) order by grantee collate "C")
    into v_expected_acl from(values('postgres'),(case when(v_spec->>'service')::boolean then 'service_role' end))x(grantee) where grantee is not null;
   select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)end,
     pg_catalog.pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable)
     order by (case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)end) collate "C",a.privilege_type)
    into v_current from pg_catalog.aclexplode(coalesce(v_obj.proacl,pg_catalog.acldefault('f',v_obj.proowner)))a;
   if v_current is distinct from v_expected_acl
    or not pg_catalog.has_function_privilege('postgres',v_obj.oid,'EXECUTE')
    or pg_catalog.has_function_privilege('service_role',v_obj.oid,'EXECUTE') is distinct from(v_spec->>'service')::boolean
    or pg_catalog.has_function_privilege('anon',v_obj.oid,'EXECUTE')
    or pg_catalog.has_function_privilege('authenticated',v_obj.oid,'EXECUTE')
   then raise exception using errcode='55000',message='Migration 051 final function definition mismatch';end if;
  end loop;

  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(grantee,'postgres',privilege,false) order by grantee collate "C",privilege collate "C")
   into v_expected_acl from(
    select 'postgres'::text as grantee,privilege from(values('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER'),('MAINTAIN'))x(privilege)
    union all select 'service_role','SELECT')x;
  for v_rel in select name from(values('access_orders'),('access_order_items'),('access_entries'),('access_order_fulfillment_authorizations'),('access_email_delivery_admissions'))x(name) loop
   select c.* into v_obj from pg_catalog.pg_class c where c.oid=pg_catalog.to_regclass('public.'||v_rel);
   select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)end,
     pg_catalog.pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable)
     order by (case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)end) collate "C",a.privilege_type collate "C")
    into v_current from pg_catalog.aclexplode(coalesce(v_obj.relacl,pg_catalog.acldefault('r',v_obj.relowner)))a;
   if v_obj.oid is null or v_obj.relkind<>'r' or v_obj.relpersistence<>'p' or v_obj.relispartition or v_obj.relowner<>'postgres'::regrole
    or v_current is distinct from v_expected_acl
    or not pg_catalog.has_table_privilege('service_role',v_obj.oid,'SELECT')
    or exists(select 1 from(values('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER'),('MAINTAIN'))x(privilege)
      where pg_catalog.has_table_privilege('service_role',v_obj.oid,x.privilege))
    or exists(select 1 from(values('anon'),('authenticated'))r(role_name)
      cross join(values('SELECT'),('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER'),('MAINTAIN'))x(privilege)
      where pg_catalog.has_table_privilege(r.role_name,v_obj.oid,x.privilege))
    or (v_rel in('access_order_fulfillment_authorizations','access_email_delivery_admissions') and (not v_obj.relrowsecurity or v_obj.relforcerowsecurity
      or exists(select 1 from pg_catalog.pg_policy p where p.polrelid=v_obj.oid)))
   then raise exception using errcode='55000',message='Migration 051 final table security mismatch';end if;
   for v_obj in select a.* from pg_catalog.pg_attribute a
    where a.attrelid=pg_catalog.to_regclass('public.'||v_rel) and a.attnum>0 and not a.attisdropped loop
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)end,
      pg_catalog.pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable)
      order by (case when a.grantee=0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(a.grantee)end) collate "C",a.privilege_type),'[]'::jsonb)
     into v_current from pg_catalog.aclexplode(case when pg_catalog.cardinality(v_obj.attacl)>0 then v_obj.attacl else null::aclitem[] end)a;
    if v_current is distinct from (case when v_rel='access_entries' and v_obj.attname in('email_status','email_sent_at')
      then '[["service_role","postgres","UPDATE",false]]'::jsonb else '[]'::jsonb end)
    then raise exception using errcode='55000',message='Migration 051 final column privilege mismatch';end if;
   end loop;
  end loop;
  execute v_privileges_query into v_current;
  -- Compare only pre-existing identities here; added objects have the explicit
  -- private/select-only grants above and the exact inventory check below.
  select coalesce(pg_catalog.jsonb_object_agg(key,value),'{}'::jsonb) into v_current
   from pg_catalog.jsonb_each(v_current) where v_before_privileges?key;
  if v_current is distinct from v_before_privileges
  then raise exception using errcode='55000',message='Migration 051 final table security mismatch';end if;

  -- Rules rewrite DML before row triggers. The manifest adds no rules,
  -- including on the new immutable authorization relation.
  execute v_rules_query into v_current;
  if v_current is distinct from v_before_rules
   or exists(select 1 from pg_catalog.pg_rewrite r
    where r.ev_class='public.access_order_fulfillment_authorizations'::regclass)
  then raise exception using errcode='55000',message='Migration 051 final rule definition mismatch';end if;
  execute v_preservation_query into v_current;
  select coalesce(pg_catalog.jsonb_agg(e.value order by (e.value->>0) collate "C",(e.value->>1) collate "C"),'[]'::jsonb)
   into v_current from pg_catalog.jsonb_array_elements(v_current)e
   where exists(select 1 from pg_catalog.jsonb_array_elements(v_before_material)b
    where b.value->>0=e.value->>0 and b.value->>1=e.value->>1);
  if v_current is distinct from v_before_material
  then raise exception using errcode='55000',message='Migration 051 final preserved predecessor mismatch';end if;

  -- No name-filtered count can detect an extra object. Compare the full public
  -- identity multiset to the pre-DDL baseline plus the independent manifest.
  select pg_catalog.jsonb_agg(ident order by ident collate "C") into v_delta from(
   select 'relation:public.access_order_fulfillment_authorizations:r'::text as ident
   union all select 'relation:public.access_email_delivery_admissions:r'
   union all select 'relation:public.'||(value->>'name')||':i' from pg_catalog.jsonb_array_elements(v_indexes_manifest)
   union all select 'column:public.'||(value->>'table')||'.'||(value->>'name') from pg_catalog.jsonb_array_elements(v_columns_manifest)
    where not(value->>'table'='access_order_fulfillments' and value->>'name'='approved_payment_attempt_id')
   union all select 'constraint:public.'||(value->>'table')||'.'||(value->>'name')
    from pg_catalog.jsonb_array_elements(v_checks_manifest||v_keys_manifest||v_fks_manifest)
   union all select 'constraint:public.access_orders.access_orders_courtesy_authorization_required'
   union all select 'function:'||(value->>'signature') from pg_catalog.jsonb_array_elements(v_functions_manifest)
    where value->>'name' not in('guard_access_order_items_frozen','reconcile_access_order_fulfillment','claim_access_fulfillment_batch','create_access_paid_checkout','claim_access_email_delivery','guard_access_email_delivery_attempts','record_access_email_delivery_outcome','release_access_fulfillment_lease','record_access_email_preclaim_terminal_failure')
   union all select 'trigger:public.'||(value->>'table')||'.'||(value->>'name') from pg_catalog.jsonb_array_elements(v_triggers_manifest)
   union all select 'ri:public.'||(f.value->>'table')||'.'||(f.value->>'name')||'.public.'||
    (case when r.child then f.value->>'table' else f.value->>'parent' end)||'.'||r.fn
    from pg_catalog.jsonb_array_elements(v_fks_manifest)f
    cross join(values('RI_FKey_check_ins',true),('RI_FKey_check_upd',true),('RI_FKey_noaction_upd',false),('RI_FKey_restrict_del',false))r(fn,child)
   union all select 'type:public.access_order_fulfillment_authorizations'
   union all select 'type:public._access_order_fulfillment_authorizations'
   union all select 'type:public.access_email_delivery_admissions'
   union all select 'type:public._access_email_delivery_admissions'
  )x;
  select pg_catalog.jsonb_agg(value order by value collate "C") into v_expected_inventory
   from pg_catalog.jsonb_array_elements_text(v_before_inventory||v_delta)x(value);
  execute v_inventory_query into v_current;
  if v_current is distinct from v_expected_inventory
  then raise exception using errcode='55000',message='Migration 051 final object inventory mismatch';end if;
 end;
 execute v_catalog_query into v_catalog;
 if v_catalog is distinct from v_final_material then raise exception using errcode='55000',message='Migration 051 final material fingerprint mismatch';end if;
 select pg_catalog.jsonb_object_agg(p.oid::regprocedure::text,pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.pg_get_functiondef(p.oid),'UTF8')),'hex')) from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['serialize_access_payment_evidence','guard_access_email_delivery_admissions','access_order_authorization_snapshot','access_order_current_eligibility','guard_access_order_authorization_state','guard_access_fulfillment_authorization_immutable','assert_access_order_courtesy_authorization','guard_access_order_items_frozen','guard_access_order_fulfillment_authorization','insert_access_order_item','update_access_order_item_quantity','delete_access_order_item','authorize_access_order_approved_payment','authorize_access_order_manual_transfer','authorize_access_order_courtesy','reconcile_access_order_fulfillment','claim_access_fulfillment_batch','create_access_paid_checkout','claim_access_email_delivery','guard_access_email_delivery_attempts','record_access_email_delivery_outcome','release_access_fulfillment_lease','record_access_email_preclaim_terminal_failure','read_access_bancard_operation','create_access_bancard_checkout','prepare_access_bancard_single_buy','record_access_bancard_single_buy_result','read_access_bancard_callback_state','admit_access_email_delivery','record_access_email_admitted_outcome']::text[]) into v_current_functions;
 if v_current_functions is distinct from v_final_functions or (select count(*) from pg_catalog.jsonb_object_keys(v_current_functions))<>30 then
  raise exception using errcode='55000',message='Migration 051 final candidate function fingerprint mismatch';end if;
 for v_proc in select key,value from pg_catalog.jsonb_each_text(v_definition_hashes)
  where key not in('public.guard_access_order_items_frozen()','public.reconcile_access_order_fulfillment(uuid,uuid,uuid,bigint)','public.claim_access_fulfillment_batch(uuid,integer,integer)','public.create_access_paid_checkout(text,uuid,uuid,date,jsonb,jsonb,text,text,integer)','public.claim_access_email_delivery(uuid,uuid,bigint,uuid[],text,text,text)','public.guard_access_email_delivery_attempts()','public.record_access_email_delivery_outcome(uuid,uuid,uuid,bigint,text,text,text,integer)','public.release_access_fulfillment_lease(uuid,uuid,bigint,integer,text)','public.record_access_email_preclaim_terminal_failure(uuid,uuid,bigint,integer,text)') loop
  if pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.pg_get_functiondef(pg_catalog.to_regprocedure(v_proc.key)),'UTF8')),'hex') is distinct from v_proc.value then
   raise exception using errcode='55000',message='Migration 051 preserved predecessor function changed';end if;
 end loop;
 if(select count(*) from pg_catalog.pg_attribute where attrelid='public.access_order_fulfillment_authorizations'::regclass and attnum>0 and not attisdropped)<>33
  or(select count(*) from pg_catalog.pg_attribute where attrelid='public.access_orders'::regclass and attname in('item_set_revision','authorized_item_set_revision','fulfillment_authorization_id','order_source','origin_idempotency_key','created_by_auth_user_id','payment_evidence_revision') and not attisdropped)<>7
  or(select count(*) from pg_catalog.pg_attribute where attrelid='public.access_order_fulfillments'::regclass and attname='authorization_id' and not attisdropped)<>1
  or exists(select 1 from pg_catalog.pg_attribute where attrelid='public.access_order_fulfillments'::regclass and attname='approved_payment_attempt_id' and attnotnull)
 then raise exception using errcode='55000',message='Migration 051 column manifest mismatch';end if;
 if(select count(*) from pg_catalog.pg_constraint where connamespace='public'::regnamespace and conname=any(array['access_auth_pkey','access_auth_order_unique','access_auth_id_order_revision_unique','access_auth_id_order_entries_unique','access_auth_scope_chk','access_auth_kind_chk','access_auth_revision_chk','access_auth_serialization_chk','access_auth_summary_chk','access_auth_actor_chk','access_auth_reference_chk','access_auth_authorized_at_chk','access_auth_kind_fields_chk','access_auth_parent_pins_fk','access_auth_order_local_fk','access_auth_order_event_fk','access_auth_order_money_fk','access_auth_payment_local_fk','access_auth_payment_event_fk','access_orders_auth_pointer_unique','access_orders_revision_nonnegative_chk','access_orders_authorization_pins_chk','access_orders_order_source_chk','access_orders_origin_provenance_chk','access_orders_origin_key_chk','access_orders_auth_revision_fk','payment_attempts_id_order_local_unique','payment_attempts_id_order_event_unique','access_fulfillments_authorized_entries_fk','access_fulfillments_unbound_shape_chk','access_orders_courtesy_authorization_required','access_auth_approved_payment_evidence_chk','access_orders_payment_evidence_revision_nonnegative_chk','access_email_delivery_attempts_pre051_call_count_chk','access_email_delivery_attempts_id_order_unique','access_email_delivery_admissions_pkey','access_email_delivery_admissions_attempt_ordinal_unique','access_email_delivery_admissions_attempt_order_fk','access_email_delivery_admissions_authorization_revision_fk','access_email_delivery_admissions_values_chk','access_email_delivery_admissions_decision_chk','access_email_delivery_admissions_outcome_chk']::text[]))<>42
  or exists(select 1 from pg_catalog.pg_constraint where connamespace='public'::regnamespace and conname=any(array['access_auth_pkey','access_auth_order_unique','access_auth_id_order_revision_unique','access_auth_id_order_entries_unique','access_auth_scope_chk','access_auth_kind_chk','access_auth_revision_chk','access_auth_serialization_chk','access_auth_summary_chk','access_auth_actor_chk','access_auth_reference_chk','access_auth_authorized_at_chk','access_auth_kind_fields_chk','access_auth_parent_pins_fk','access_auth_order_local_fk','access_auth_order_event_fk','access_auth_order_money_fk','access_auth_payment_local_fk','access_auth_payment_event_fk','access_orders_auth_pointer_unique','access_orders_revision_nonnegative_chk','access_orders_authorization_pins_chk','access_orders_order_source_chk','access_orders_origin_provenance_chk','access_orders_origin_key_chk','access_orders_auth_revision_fk','payment_attempts_id_order_local_unique','payment_attempts_id_order_event_unique','access_fulfillments_authorized_entries_fk','access_fulfillments_unbound_shape_chk','access_orders_courtesy_authorization_required','access_auth_approved_payment_evidence_chk','access_orders_payment_evidence_revision_nonnegative_chk','access_email_delivery_attempts_pre051_call_count_chk','access_email_delivery_attempts_id_order_unique','access_email_delivery_admissions_pkey','access_email_delivery_admissions_attempt_ordinal_unique','access_email_delivery_admissions_attempt_order_fk','access_email_delivery_admissions_authorization_revision_fk','access_email_delivery_admissions_values_chk','access_email_delivery_admissions_decision_chk','access_email_delivery_admissions_outcome_chk']::text[]) and not convalidated)
  or(select count(*) from pg_catalog.pg_class where relnamespace='public'::regnamespace and relkind='i' and relname=any(array['access_auth_pkey','access_auth_order_unique','access_auth_id_order_revision_unique','access_auth_id_order_entries_unique','access_orders_auth_pointer_unique','payment_attempts_id_order_local_unique','payment_attempts_id_order_event_unique','idx_access_auth_event_kind_authorized_at','idx_access_auth_payment_order','idx_access_orders_authorization_pointer','idx_access_fulfillments_authorization','idx_access_orders_origin_idempotency_unique','access_email_delivery_attempts_id_order_unique','access_email_delivery_admissions_pkey','access_email_delivery_admissions_attempt_ordinal_unique']::text[]))<>15
  or(select count(*) from pg_catalog.pg_trigger t join pg_catalog.pg_class c on c.oid=t.tgrelid where c.relnamespace='public'::regnamespace and not t.tgisinternal and t.tgname=any(array['access_orders_authorization_state_guard','access_authorizations_immutable','access_order_fulfillments_authorization_guard','access_orders_courtesy_authorization_required','payment_attempts_evidence_serialization','access_email_delivery_admissions_immutable']::text[]))<>6
 then raise exception using errcode='55000',message='Migration 051 constraint, index, or trigger manifest mismatch';end if;
 if(select count(*) from pg_catalog.pg_constraint where connamespace='public'::regnamespace and contype='f' and conname=any(array['access_auth_pkey','access_auth_order_unique','access_auth_id_order_revision_unique','access_auth_id_order_entries_unique','access_auth_scope_chk','access_auth_kind_chk','access_auth_revision_chk','access_auth_serialization_chk','access_auth_summary_chk','access_auth_actor_chk','access_auth_reference_chk','access_auth_authorized_at_chk','access_auth_kind_fields_chk','access_auth_parent_pins_fk','access_auth_order_local_fk','access_auth_order_event_fk','access_auth_order_money_fk','access_auth_payment_local_fk','access_auth_payment_event_fk','access_orders_auth_pointer_unique','access_orders_revision_nonnegative_chk','access_orders_authorization_pins_chk','access_orders_order_source_chk','access_orders_origin_provenance_chk','access_orders_origin_key_chk','access_orders_auth_revision_fk','payment_attempts_id_order_local_unique','payment_attempts_id_order_event_unique','access_fulfillments_authorized_entries_fk','access_fulfillments_unbound_shape_chk','access_orders_courtesy_authorization_required','access_auth_approved_payment_evidence_chk','access_orders_payment_evidence_revision_nonnegative_chk','access_email_delivery_attempts_pre051_call_count_chk','access_email_delivery_attempts_id_order_unique','access_email_delivery_admissions_pkey','access_email_delivery_admissions_attempt_ordinal_unique','access_email_delivery_admissions_attempt_order_fk','access_email_delivery_admissions_authorization_revision_fk','access_email_delivery_admissions_values_chk','access_email_delivery_admissions_decision_chk','access_email_delivery_admissions_outcome_chk']::text[]))<>10
  or(select count(*) from pg_catalog.pg_trigger t join pg_catalog.pg_constraint c on c.oid=t.tgconstraint where c.connamespace='public'::regnamespace and c.contype='f' and c.conname=any(array['access_auth_pkey','access_auth_order_unique','access_auth_id_order_revision_unique','access_auth_id_order_entries_unique','access_auth_scope_chk','access_auth_kind_chk','access_auth_revision_chk','access_auth_serialization_chk','access_auth_summary_chk','access_auth_actor_chk','access_auth_reference_chk','access_auth_authorized_at_chk','access_auth_kind_fields_chk','access_auth_parent_pins_fk','access_auth_order_local_fk','access_auth_order_event_fk','access_auth_order_money_fk','access_auth_payment_local_fk','access_auth_payment_event_fk','access_orders_auth_pointer_unique','access_orders_revision_nonnegative_chk','access_orders_authorization_pins_chk','access_orders_order_source_chk','access_orders_origin_provenance_chk','access_orders_origin_key_chk','access_orders_auth_revision_fk','payment_attempts_id_order_local_unique','payment_attempts_id_order_event_unique','access_fulfillments_authorized_entries_fk','access_fulfillments_unbound_shape_chk','access_orders_courtesy_authorization_required','access_auth_approved_payment_evidence_chk','access_orders_payment_evidence_revision_nonnegative_chk','access_email_delivery_attempts_pre051_call_count_chk','access_email_delivery_attempts_id_order_unique','access_email_delivery_admissions_pkey','access_email_delivery_admissions_attempt_ordinal_unique','access_email_delivery_admissions_attempt_order_fk','access_email_delivery_admissions_authorization_revision_fk','access_email_delivery_admissions_values_chk','access_email_delivery_admissions_decision_chk','access_email_delivery_admissions_outcome_chk']::text[]) and t.tgisinternal and t.tgenabled='O')<>40
 then raise exception using errcode='55000',message='Migration 051 new FK enforcement mismatch';end if;
 if exists(select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['serialize_access_payment_evidence','guard_access_email_delivery_admissions','access_order_authorization_snapshot','access_order_current_eligibility','guard_access_order_authorization_state','guard_access_fulfillment_authorization_immutable','assert_access_order_courtesy_authorization','guard_access_order_items_frozen','guard_access_order_fulfillment_authorization','insert_access_order_item','update_access_order_item_quantity','delete_access_order_item','authorize_access_order_approved_payment','authorize_access_order_manual_transfer','authorize_access_order_courtesy','reconcile_access_order_fulfillment','claim_access_fulfillment_batch','create_access_paid_checkout','claim_access_email_delivery','guard_access_email_delivery_attempts','record_access_email_delivery_outcome','release_access_fulfillment_lease','record_access_email_preclaim_terminal_failure','read_access_bancard_operation','create_access_bancard_checkout','prepare_access_bancard_single_buy','record_access_bancard_single_buy_result','read_access_bancard_callback_state','admit_access_email_delivery','record_access_email_admitted_outcome']::text[])
  and(p.proowner<>'postgres'::regrole or not p.prosecdef or p.provolatile<>'v' or p.proconfig is distinct from case when p.proname in('create_access_paid_checkout','claim_access_email_delivery','guard_access_email_delivery_attempts','record_access_email_delivery_outcome','release_access_fulfillment_lease','record_access_email_preclaim_terminal_failure') then array['search_path=public, pg_temp']::text[] else array['search_path=""']::text[] end
   or exists(select 1 from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner)))a where a.privilege_type<>'EXECUTE' or a.is_grantable
    or a.grantee not in('postgres'::regrole,case when p.proname in('reconcile_access_order_fulfillment','claim_access_fulfillment_batch','create_access_paid_checkout','claim_access_email_delivery','record_access_email_delivery_outcome','release_access_fulfillment_lease','record_access_email_preclaim_terminal_failure','read_access_bancard_operation','create_access_bancard_checkout','prepare_access_bancard_single_buy','record_access_bancard_single_buy_result','read_access_bancard_callback_state','admit_access_email_delivery','record_access_email_admitted_outcome')then 'service_role'::regrole else 'postgres'::regrole end)))) then
  raise exception using errcode='55000',message='Migration 051 function security boundary mismatch';end if;
 if not exists(select 1 from pg_catalog.pg_class where oid='public.access_order_fulfillment_authorizations'::regclass and relowner='postgres'::regrole and relrowsecurity and not relforcerowsecurity)
  or exists(select 1 from pg_catalog.pg_policy where polrelid='public.access_order_fulfillment_authorizations'::regclass)
  or exists(select 1 from pg_catalog.pg_attribute where attrelid='public.payment_attempts'::regclass and attnum>0 and not attisdropped and attacl is not null)
  or exists(select 1 from(values('SELECT'),('INSERT'),('UPDATE'),('DELETE'))x(privilege) where not pg_catalog.has_table_privilege('service_role','public.payment_attempts',x.privilege))
  or exists(select 1 from pg_catalog.aclexplode((select relacl from pg_catalog.pg_class where oid='public.payment_attempts'::regclass))a
   where a.grantee not in('postgres'::regrole,'service_role'::regrole) or a.is_grantable or a.grantor<>'postgres'::regrole)
 then raise exception using errcode='55000',message='Migration 051 RLS or payment-attempt ACL preservation mismatch';end if;
 if exists(select 1 from(values('access_orders'),('access_order_items'),('access_entries'),('access_order_fulfillment_authorizations'))r(name)
  cross join(values('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE'),('REFERENCES'),('TRIGGER'),('MAINTAIN'))x(privilege)
  where pg_catalog.has_table_privilege('service_role','public.'||r.name,x.privilege))
  or exists(select 1 from(values('anon'),('authenticated'))r(role_name)
   cross join(values('access_orders'),('access_order_items'),('access_entries'),('access_order_fulfillment_authorizations'))t(name)
   cross join(values('SELECT'),('INSERT'),('UPDATE'),('DELETE'))x(privilege)
   where pg_catalog.has_table_privilege(r.role_name,'public.'||t.name,x.privilege))
  or not pg_catalog.has_column_privilege('service_role','public.access_entries','email_status','UPDATE')
  or not pg_catalog.has_column_privilege('service_role','public.access_entries','email_sent_at','UPDATE')
  or exists(select 1 from pg_catalog.pg_attribute a where a.attrelid='public.access_entries'::regclass and a.attnum>0 and not a.attisdropped and a.attname not in('email_status','email_sent_at') and pg_catalog.has_column_privilege('service_role','public.access_entries',a.attname,'UPDATE'))
 then raise exception using errcode='55000',message='Migration 051 direct DML privilege closure mismatch';end if;
 if exists(select 1 from pg_catalog.aclexplode((select relacl from pg_catalog.pg_class where oid='public.access_order_fulfillment_authorizations'::regclass))a
  where a.grantor<>'postgres'::regrole or a.grantee not in('postgres'::regrole,'service_role'::regrole) or a.is_grantable
   or(a.grantee='service_role'::regrole and a.privilege_type<>'SELECT'))
  or exists(select 1 from pg_catalog.pg_attribute a where a.attrelid in('public.access_orders'::regclass,'public.access_order_items'::regclass) and a.attnum>0 and not a.attisdropped
   and(pg_catalog.has_column_privilege('service_role',a.attrelid,a.attname,'INSERT') or pg_catalog.has_column_privilege('service_role',a.attrelid,a.attname,'UPDATE') or pg_catalog.has_column_privilege('service_role',a.attrelid,a.attname,'REFERENCES')))
 then raise exception using errcode='55000',message='Migration 051 column ACL or authorization visibility mismatch';end if;
 if exists(select 1 from public.access_order_fulfillments where authorization_id is null)
  or exists(select 1 from public.access_orders o where o.status='paid' and(o.fulfillment_authorization_id is null or o.authorized_item_set_revision<>o.item_set_revision))
  or exists(select 1 from public.access_order_fulfillment_authorizations a join public.access_orders o on o.id=a.order_id where a.authorization_id<>o.fulfillment_authorization_id or a.authorized_item_set_revision<>o.item_set_revision)
 then raise exception using errcode='55000',message='Migration 051 historical authorization closure mismatch';end if;
end;
$migration$;
commit;
