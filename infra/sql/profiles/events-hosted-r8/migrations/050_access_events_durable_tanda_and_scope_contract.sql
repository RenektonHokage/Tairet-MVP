begin;

set local search_path = pg_catalog, public;

-- MIGRATION_050_EXECUTOR_REQUIREMENT = POSTGRES_WITH_COMMON_TRANSACTION_ADVISORY_LOCK_AND_CONTROLLED_DDL_EXCLUSIVITY
-- PRODUCTION_EXECUTOR_COMPATIBILITY = UNKNOWN_PENDING_G5_G6P_EXECUTOR_PREFLIGHT

-- Acquire the common installation lock before resolving exact predecessor signatures.
-- No handler or savepoint releases protection to continue after an error.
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

do $migration_050_function_locks$
declare
  v_locked_function_oid oid;
  v_locked_function_oids oid[] := array[]::oid[];
  v_locked_function_count bigint := 0;
begin
  for v_locked_function_oid in
    select helper.oid
    from (values
      ('public.create_access_paid_checkout(text,uuid,uuid,date,jsonb,jsonb,text,text,integer)'),
      ('public.guard_access_order_items_frozen()'),
      ('public.guard_access_entries_fulfilled()'),
      ('public.reconcile_access_order_fulfillment(uuid,uuid,uuid,bigint)')
    ) as expected(identity)
    join pg_catalog.pg_proc as helper
      on helper.oid = pg_catalog.to_regprocedure(expected.identity)
    where helper.pronamespace = 'public'::regnamespace
      and helper.prokind = 'f'
    order by helper.oid
  loop
    if v_locked_function_oid = any(v_locked_function_oids) then
      raise exception using
        errcode = '55000',
        message = 'Migration 050 preflight failed: protected predecessor function identity duplicated';
    end if;

    v_locked_function_oids := pg_catalog.array_append(
      v_locked_function_oids,
      v_locked_function_oid
    );
    v_locked_function_count := v_locked_function_count + 1;
  end loop;

  if v_locked_function_count <> 4
    or pg_catalog.cardinality(v_locked_function_oids) <> 4 then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: protected predecessor signatures could not be resolved',
      detail = pg_catalog.format(
        'resolved_functions=%s,expected_functions=4',
        v_locked_function_count
      );
  end if;
  if (select count(*) from pg_catalog.pg_proc p
      where p.pronamespace='public'::regnamespace
       and p.proname in('create_access_paid_checkout','guard_access_order_items_frozen','guard_access_entries_fulfilled','reconcile_access_order_fulfillment'))<>4 then
    raise exception using errcode='55000',message='Migration 050 protected predecessor overload set drifted';
  end if;
end;
$migration_050_function_locks$;

-- Read the post-acquisition snapshot under the common installation lock.
-- Operational exclusivity excludes non-participating DDL during this window.
do $migration_050_function_identity$
begin
  if not (
    select count(*) = 4
      and count(distinct helper.oid) = 4
    from (values
      (
        'public.create_access_paid_checkout(text,uuid,uuid,date,jsonb,jsonb,text,text,integer)',
        'p_source_type text, p_local_id uuid, p_event_id uuid, p_access_date date, p_buyer jsonb, p_items jsonb, p_provider text, p_provider_operation text, p_reservation_ttl_seconds integer',
        'jsonb'::regtype,
        9,
        true,
        '39fe960c70d4f6dff79aa4910f913762831745191f4c6634e77a987b327123ad',
        '[
          ["postgres", "postgres", "EXECUTE", false],
          ["service_role", "postgres", "EXECUTE", false]
        ]'::jsonb
      ),
      (
        'public.guard_access_order_items_frozen()',
        '',
        'trigger'::regtype,
        0,
        false,
        '5f188496b3014f8c52f86fe1bddf5fda9228aa0a4d52e5e95086d0edd626aeed',
        '[["postgres", "postgres", "EXECUTE", false]]'::jsonb
      ),
      (
        'public.guard_access_entries_fulfilled()',
        '',
        'trigger'::regtype,
        0,
        false,
        '085012c3283c678e75cec72956f613790036a9a6c604f204a71ec6ba42d35fcf',
        '[["postgres", "postgres", "EXECUTE", false]]'::jsonb
      ),
      (
        'public.reconcile_access_order_fulfillment(uuid,uuid,uuid,bigint)',
        'p_order_id uuid, p_payment_attempt_id uuid, p_reconcile_lease_token uuid, p_reconcile_lease_epoch bigint',
        'jsonb'::regtype,
        4,
        true,
        '8629fb4ce091ac106062e199cb3b9b95151b0c82aa336383969d582fbd55a47e',
        '[
          ["postgres", "postgres", "EXECUTE", false],
          ["service_role", "postgres", "EXECUTE", false]
        ]'::jsonb
      )
    ) as expected(
      identity,
      identity_arguments,
      return_type,
      argument_count,
      service_role_execute,
      definition_fingerprint,
      effective_acl
    )
    join pg_catalog.pg_proc as helper
      on helper.oid = pg_catalog.to_regprocedure(expected.identity)
    join pg_catalog.pg_language as language_row
      on language_row.oid = helper.prolang
    join pg_catalog.pg_roles as owner_row
      on owner_row.oid = helper.proowner
    where helper.pronamespace = 'public'::regnamespace
      and helper.prokind = 'f'
      and helper.pronargs = expected.argument_count
      and pg_catalog.pg_get_function_identity_arguments(helper.oid)
        = expected.identity_arguments
      and helper.prorettype = expected.return_type
      and language_row.lanname = 'plpgsql'
      and helper.provolatile = 'v'
      and helper.proparallel = 'u'
      and not helper.proisstrict
      and not helper.proleakproof
      and not helper.proretset
      and helper.prosecdef
      and owner_row.rolname = 'postgres'
      and helper.proconfig = array['search_path=public, pg_temp']::text[]
      and not pg_catalog.has_function_privilege('anon', helper.oid, 'EXECUTE')
      and not pg_catalog.has_function_privilege(
        'authenticated', helper.oid, 'EXECUTE'
      )
      and pg_catalog.has_function_privilege(
        'service_role', helper.oid, 'EXECUTE'
      ) = expected.service_role_execute
      and (
        select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(
          case
            when privilege_row.grantee = 0 then 'PUBLIC'
            else grantee_role.rolname
          end,
          grantor_role.rolname,
          privilege_row.privilege_type,
          privilege_row.is_grantable
        ) order by
          case
            when privilege_row.grantee = 0 then 'PUBLIC'
            else grantee_role.rolname
          end,
          grantor_role.rolname,
          privilege_row.privilege_type,
          privilege_row.is_grantable), '[]'::jsonb)
        from pg_catalog.aclexplode(coalesce(
          helper.proacl,
          pg_catalog.acldefault('f', helper.proowner)
        )) as privilege_row
        left join pg_catalog.pg_roles as grantee_role
          on grantee_role.oid = privilege_row.grantee
        join pg_catalog.pg_roles as grantor_role
          on grantor_role.oid = privilege_row.grantor
      ) = expected.effective_acl
      and pg_catalog.encode(
        pg_catalog.sha256(pg_catalog.convert_to(
          pg_catalog.pg_get_functiondef(helper.oid),
          'UTF8'
        )),
        'hex'
      ) = expected.definition_fingerprint
  ) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: predecessor function behavior identity drifted';
  end if;
end;
$migration_050_function_identity$;

-- Migration 050 decision manifest (frozen by the primary Events authority):
-- - Event products use one scheduled_window with timestamptz start/end,
--   [start, end), while access_ticket_types.active remains the immediate veto.
-- - Commercial identity is the permanent, non-partial tuple
--   (event_id, event_product_code, commercial_batch_code).
-- - Codes are 1..64 uppercase underscore-delimited machine identifiers;
--   whitespace, lowercase, hyphens, empty strings, and silent normalization fail.
-- - display_name begins as the exact current name; existing name_snapshot bytes
--   remain untouched and future item snapshots use display_name.
-- - Local display_name must equal name; Event display_name remains independent.
--   A column-specific trigger rejects explicit local display divergence before
--   the general name-only synchronization trigger can run.
-- - Generic UPDATE cannot change an item's ticket parent, name snapshot, or
--   Event commercial-code snapshots until Migration 051 adds revision authority.
-- - stock_units is the commercial quantity, never entry cardinality.
-- - Existing pre-050 Event Access rows make the whole migration fail before DDL.
-- - Existing 037/046 signatures remain unchanged; triggers derive omitted fields
--   from authoritative Access parents and reject explicit conflicts.
-- - Exact PG17.11 predecessor column-catalog SHA-256 fingerprints:
--   access_ticket_types=9fd33564b7f33ecd05aa5a57016214752cf955cfc61564de05732ebe43b415ff
--   access_orders=45db5881fc35d71b68a5f4658ffd82135adb715e006cde8b71108c5971af34e8
--   payment_attempts=b043d8f1c76b3a7eea71785a252ca50071ef6c34fbcf43a99d9a75699d2ebee5
--   access_order_items=b2ec5ba57de6e90cbcc59fff52cf12259e5b909fe152320c37f97801c1a04317
--   access_entries=c074595d2ac1ad3f1007665d177bb98758d21f192c2cac6da854c519d5792e16
-- - Exact PG17.11 predecessor constraint-catalog SHA-256 fingerprints:
--   access_ticket_types=56450fc94047dbbaee01a79e4f2e28e8b4999dc1eff861ed1a4301bb35e33d87
--   access_orders=98c02c1eb2531be221a113a3134c06c59cccca19fe93ae109dc583e4bae0eff9
--   payment_attempts=8637c2f0b52324ea9376cb2c49de0d09a4613f41d1764bc459372e48832f304d
--   access_order_items=79ed8cad10dc275001f5de85012c3f002fe8d13f92963f1646aa4ff78d95ee03
--   access_entries=1e9061d77fe22aaf62f5b9548184f351970c912a5cc769eed5dfe1d8502c2c5d
-- - Exact PG17.11 pg_get_functiondef SHA-256 fingerprints:
--   create_access_paid_checkout=39fe960c70d4f6dff79aa4910f913762831745191f4c6634e77a987b327123ad
--   guard_access_order_items_frozen=5f188496b3014f8c52f86fe1bddf5fda9228aa0a4d52e5e95086d0edd626aeed
--   guard_access_entries_fulfilled=085012c3283c678e75cec72956f613790036a9a6c604f204a71ec6ba42d35fcf
--   reconcile_access_order_fulfillment=8629fb4ce091ac106062e199cb3b9b95151b0c82aa336383969d582fbd55a47e
--   These prove compatibility without replacing any complete 037/046 writer.
-- - The exact predecessor graph has 18 relied FKs and 72 bound internal RI
--   triggers (four semantic roles each), all enabled for normal-origin writes.
-- - The common transaction advisory lock coordinates participating installers.
--   Controlled operational exclusivity excludes other DDL; identities are rechecked
--   after waits and before commit. No pg_proc row-lock equivalence is claimed.
-- - Local/Event scope uses split MATCH SIMPLE foreign keys plus exact-one scope
--   checks. No check-in, authorization, refund, provider, or legacy-cutover work.
-- - Future 050-055 sandbox/production package application must keep all relevant
--   Access writers, function DDL, and trigger/constraint DDL quiesced from
--   preflight through postvalidation or rollback.

-- The common installation advisory lock above is first. Acquire every source
-- relation lock in the frozen deterministic order. Relations that
-- receive ALTER TABLE/trigger DDL take ACCESS EXCLUSIVE immediately so there is
-- no later lock upgrade. Parent/payment/stock relations are write-quiesced for
-- the complete preflight and backfill.
lock table public.access_ticket_types in access exclusive mode;
lock table public.access_orders in share row exclusive mode;
lock table public.payment_attempts in share row exclusive mode;
lock table public.access_order_items in access exclusive mode;
lock table public.access_stock_reservations in share row exclusive mode;
lock table public.access_entries in access exclusive mode;

-- Re-read identities after every application-lock wait, before application DDL.
do $migration_050_identity_after_app_wait$
begin
  if not (
    select count(*) = 4
      and count(distinct helper.oid) = 4
    from (values
      (
        'public.create_access_paid_checkout(text,uuid,uuid,date,jsonb,jsonb,text,text,integer)',
        'p_source_type text, p_local_id uuid, p_event_id uuid, p_access_date date, p_buyer jsonb, p_items jsonb, p_provider text, p_provider_operation text, p_reservation_ttl_seconds integer',
        'jsonb'::regtype,
        9,
        true,
        '39fe960c70d4f6dff79aa4910f913762831745191f4c6634e77a987b327123ad',
        '[
          ["postgres", "postgres", "EXECUTE", false],
          ["service_role", "postgres", "EXECUTE", false]
        ]'::jsonb
      ),
      (
        'public.guard_access_order_items_frozen()',
        '',
        'trigger'::regtype,
        0,
        false,
        '5f188496b3014f8c52f86fe1bddf5fda9228aa0a4d52e5e95086d0edd626aeed',
        '[["postgres", "postgres", "EXECUTE", false]]'::jsonb
      ),
      (
        'public.guard_access_entries_fulfilled()',
        '',
        'trigger'::regtype,
        0,
        false,
        '085012c3283c678e75cec72956f613790036a9a6c604f204a71ec6ba42d35fcf',
        '[["postgres", "postgres", "EXECUTE", false]]'::jsonb
      ),
      (
        'public.reconcile_access_order_fulfillment(uuid,uuid,uuid,bigint)',
        'p_order_id uuid, p_payment_attempt_id uuid, p_reconcile_lease_token uuid, p_reconcile_lease_epoch bigint',
        'jsonb'::regtype,
        4,
        true,
        '8629fb4ce091ac106062e199cb3b9b95151b0c82aa336383969d582fbd55a47e',
        '[
          ["postgres", "postgres", "EXECUTE", false],
          ["service_role", "postgres", "EXECUTE", false]
        ]'::jsonb
      )
    ) as expected(
      identity,
      identity_arguments,
      return_type,
      argument_count,
      service_role_execute,
      definition_fingerprint,
      effective_acl
    )
    join pg_catalog.pg_proc as helper
      on helper.oid = pg_catalog.to_regprocedure(expected.identity)
    join pg_catalog.pg_language as language_row
      on language_row.oid = helper.prolang
    join pg_catalog.pg_roles as owner_row
      on owner_row.oid = helper.proowner
    where helper.pronamespace = 'public'::regnamespace
      and helper.prokind = 'f'
      and helper.pronargs = expected.argument_count
      and pg_catalog.pg_get_function_identity_arguments(helper.oid)
        = expected.identity_arguments
      and helper.prorettype = expected.return_type
      and language_row.lanname = 'plpgsql'
      and helper.provolatile = 'v'
      and helper.proparallel = 'u'
      and not helper.proisstrict
      and not helper.proleakproof
      and not helper.proretset
      and helper.prosecdef
      and owner_row.rolname = 'postgres'
      and helper.proconfig = array['search_path=public, pg_temp']::text[]
      and not pg_catalog.has_function_privilege('anon', helper.oid, 'EXECUTE')
      and not pg_catalog.has_function_privilege(
        'authenticated', helper.oid, 'EXECUTE'
      )
      and pg_catalog.has_function_privilege(
        'service_role', helper.oid, 'EXECUTE'
      ) = expected.service_role_execute
      and (
        select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(
          case
            when privilege_row.grantee = 0 then 'PUBLIC'
            else grantee_role.rolname
          end,
          grantor_role.rolname,
          privilege_row.privilege_type,
          privilege_row.is_grantable
        ) order by
          case
            when privilege_row.grantee = 0 then 'PUBLIC'
            else grantee_role.rolname
          end,
          grantor_role.rolname,
          privilege_row.privilege_type,
          privilege_row.is_grantable), '[]'::jsonb)
        from pg_catalog.aclexplode(coalesce(
          helper.proacl,
          pg_catalog.acldefault('f', helper.proowner)
        )) as privilege_row
        left join pg_catalog.pg_roles as grantee_role
          on grantee_role.oid = privilege_row.grantee
        join pg_catalog.pg_roles as grantor_role
          on grantor_role.oid = privilege_row.grantor
      ) = expected.effective_acl
      and pg_catalog.encode(
        pg_catalog.sha256(pg_catalog.convert_to(
          pg_catalog.pg_get_functiondef(helper.oid),
          'UTF8'
        )),
        'hex'
      ) = expected.definition_fingerprint
  ) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: predecessor function behavior identity drifted';
  end if;
end;
$migration_050_identity_after_app_wait$;

-- Pre-DDL fail-closed gate. Only object categories and aggregate counts may be
-- emitted; never row identifiers, buyer/attendee data, tokens, or provider data.
do $$
declare
  v_event_ticket_type_count bigint;
  v_event_order_count bigint;
  v_event_payment_attempt_count bigint;
  v_event_item_count bigint;
  v_event_entry_count bigint;
  v_scope_mismatch_count bigint;
  v_material_fk_count bigint;
  v_expected_ri_trigger_count bigint;
  v_enabled_expected_ri_trigger_count bigint;
  v_invalid_fk_count bigint;
  v_bound_internal_ri_trigger_count bigint;
  v_external_child_column_match_count bigint;
  v_external_child_required_not_null_match_count bigint;
  v_external_child_fk_match_count bigint;
  v_external_child_quantity_check_match_count bigint;
begin
  if current_setting('server_version_num')::integer < 170000
    or current_setting('server_version_num')::integer >= 180000 then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: PostgreSQL major version must be 17';
  end if;

  if session_user <> 'postgres' then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: session_user must be postgres';
  end if;

  if to_regclass('public.access_ticket_types') is null
    or to_regclass('public.access_orders') is null
    or to_regclass('public.payment_attempts') is null
    or to_regclass('public.access_order_items') is null
    or to_regclass('public.access_entries') is null then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: required Access relations are absent';
  end if;

  if exists (
    select 1
    from pg_attribute
    where attrelid in (
      'public.access_ticket_types'::regclass,
      'public.access_order_items'::regclass,
      'public.access_entries'::regclass
    )
      and attnum > 0
      and not attisdropped
      and attname in (
        'event_product_code',
        'commercial_batch_code',
        'display_name',
        'sales_activation_mode',
        'sales_start_at',
        'sales_end_at',
        'stock_units'
      )
  )
  or to_regprocedure('public.guard_access_ticket_types_event_contract()') is not null
  or to_regprocedure(
    'public.guard_access_ticket_types_explicit_display_assignment()'
  ) is not null
  or to_regprocedure('public.derive_access_order_item_scope_snapshots()') is not null
  or to_regprocedure('public.derive_access_entry_scope()') is not null then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: Migration 050 artifacts already exist';
  end if;

  -- Accepted external-child structural preflight.
  -- The two accepted incoming stock-reservation FKs rely on these exact four
  -- predecessor child columns. MATCH SIMPLE does not make nullability part of
  -- the FK identity, so preserve the complete column contract independently.
  with expected(
    column_name,
    type_id,
    formatted_type,
    type_modifier,
    required_not_null,
    default_present,
    default_expression,
    identity_kind,
    generated_kind,
    collation_id
  ) as (
    values
      ('order_item_id', 2950::oid, 'uuid', -1, true, false, null::text,
        ''::"char", ''::"char", 0::oid),
      ('order_id', 2950::oid, 'uuid', -1, true, false, null::text,
        ''::"char", ''::"char", 0::oid),
      ('access_ticket_type_id', 2950::oid, 'uuid', -1, true, false, null::text,
        ''::"char", ''::"char", 0::oid),
      ('quantity', 23::oid, 'integer', -1, true, false, null::text,
        ''::"char", ''::"char", 0::oid)
  )
  select
    count(*) filter (where
      attribute_row.attnum > 0
      and not attribute_row.attisdropped
      and attribute_row.atttypid = expected.type_id
      and pg_catalog.format_type(
        attribute_row.atttypid,
        attribute_row.atttypmod
      ) = expected.formatted_type
      and attribute_row.atttypmod = expected.type_modifier
      and attribute_row.attnotnull = expected.required_not_null
      and attribute_row.attidentity = expected.identity_kind
      and attribute_row.attgenerated = expected.generated_kind
      and attribute_row.attcollation = expected.collation_id
      and (
        (not expected.default_present and default_row.oid is null)
        or (
          expected.default_present
          and default_row.oid is not null
          and pg_catalog.pg_get_expr(
            default_row.adbin,
            default_row.adrelid,
            true
          ) = expected.default_expression
        )
      )
    ),
    count(*) filter (where
      attribute_row.attnum > 0
      and not attribute_row.attisdropped
      and attribute_row.attnotnull = expected.required_not_null
    )
  into
    v_external_child_column_match_count,
    v_external_child_required_not_null_match_count
  from expected
  left join pg_catalog.pg_attribute as attribute_row
    on attribute_row.attrelid = 'public.access_stock_reservations'::regclass
    and attribute_row.attname = expected.column_name
  left join pg_catalog.pg_attrdef as default_row
    on default_row.adrelid = attribute_row.attrelid
    and default_row.adnum = attribute_row.attnum;

  with expected(
    constraint_name,
    child_columns,
    parent_columns
  ) as (
    values
      (
        'access_stock_reservations_order_item_alignment_fk',
        array['order_item_id', 'order_id', 'access_ticket_type_id']::text[],
        array['id', 'order_id', 'access_ticket_type_id']::text[]
      ),
      (
        'access_stock_reservations_order_item_quantity_fk',
        array['order_item_id', 'quantity']::text[],
        array['id', 'quantity']::text[]
      )
  )
  select count(*)
  into v_external_child_fk_match_count
  from expected
  join pg_catalog.pg_constraint as constraint_row
    on constraint_row.conname = expected.constraint_name
    and constraint_row.connamespace = 'public'::regnamespace
    and constraint_row.conrelid
      = 'public.access_stock_reservations'::regclass
    and constraint_row.confrelid = 'public.access_order_items'::regclass
    and constraint_row.contype = 'f'
    and constraint_row.confmatchtype = 's'
    and constraint_row.confupdtype = 'a'
    and constraint_row.confdeltype = 'r'
    and constraint_row.convalidated
    and not constraint_row.condeferrable
    and not constraint_row.condeferred
    and constraint_row.conparentid = 0
    and constraint_row.conislocal
    and constraint_row.coninhcount = 0
    and expected.child_columns = (
      select pg_catalog.array_agg(
        attribute_row.attname::text order by key_column.ordinality
      )
      from pg_catalog.unnest(constraint_row.conkey)
        with ordinality as key_column(attribute_number, ordinality)
      join pg_catalog.pg_attribute as attribute_row
        on attribute_row.attrelid = constraint_row.conrelid
        and attribute_row.attnum = key_column.attribute_number
    )
    and expected.parent_columns = (
      select pg_catalog.array_agg(
        attribute_row.attname::text order by key_column.ordinality
      )
      from pg_catalog.unnest(constraint_row.confkey)
        with ordinality as key_column(attribute_number, ordinality)
      join pg_catalog.pg_attribute as attribute_row
        on attribute_row.attrelid = constraint_row.confrelid
        and attribute_row.attnum = key_column.attribute_number
    );

  select count(*)
  into v_external_child_quantity_check_match_count
  from pg_catalog.pg_constraint as constraint_row
  join pg_catalog.pg_attribute as quantity_attribute
    on quantity_attribute.attrelid = constraint_row.conrelid
    and quantity_attribute.attname = 'quantity'
    and quantity_attribute.attnum > 0
    and not quantity_attribute.attisdropped
  where constraint_row.connamespace = 'public'::regnamespace
    and constraint_row.conrelid
      = 'public.access_stock_reservations'::regclass
    and constraint_row.conname
      = 'access_stock_reservations_quantity_positive_chk'
    and constraint_row.contype = 'c'
    and constraint_row.convalidated
    and not constraint_row.condeferrable
    and not constraint_row.condeferred
    and not constraint_row.connoinherit
    and constraint_row.conparentid = 0
    and constraint_row.conislocal
    and constraint_row.coninhcount = 0
    and constraint_row.conkey
      = array[quantity_attribute.attnum]::smallint[]
    and constraint_row.conbin is not null
    and pg_catalog.pg_get_constraintdef(constraint_row.oid, true)
      = 'CHECK (quantity > 0)';

  if v_external_child_column_match_count <> 4
    or v_external_child_required_not_null_match_count <> 4
    or v_external_child_fk_match_count <> 2 then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: accepted external-child column structure drifted',
      detail = pg_catalog.format(
        'column_matches=%s,required_not_null_matches=%s,accepted_fk_matches=%s,expected_columns=4,expected_required_not_null=4,expected_fks=2',
        v_external_child_column_match_count,
        v_external_child_required_not_null_match_count,
        v_external_child_fk_match_count
      );
  end if;

  if v_external_child_quantity_check_match_count <> 1 then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: accepted external-child quantity check drifted',
      detail = pg_catalog.format(
        'quantity_check_matches=%s,expected_quantity_checks=1',
        v_external_child_quantity_check_match_count
      );
  end if;

  if exists (
    with expected(relation_id, expected_count, expected_fingerprint) as (
      values
        ('public.access_ticket_types'::regclass, 14::bigint,
          '9fd33564b7f33ecd05aa5a57016214752cf955cfc61564de05732ebe43b415ff'),
        ('public.access_orders'::regclass, 22::bigint,
          '45db5881fc35d71b68a5f4658ffd82135adb715e006cde8b71108c5971af34e8'),
        ('public.payment_attempts'::regclass, 31::bigint,
          'b043d8f1c76b3a7eea71785a252ca50071ef6c34fbcf43a99d9a75699d2ebee5'),
        ('public.access_order_items'::regclass, 11::bigint,
          'b2ec5ba57de6e90cbcc59fff52cf12259e5b909fe152320c37f97801c1a04317'),
        ('public.access_entries'::regclass, 21::bigint,
          'c074595d2ac1ad3f1007665d177bb98758d21f192c2cac6da854c519d5792e16')
    ), actual as (
      select
        expected.relation_id,
        count(attribute_row.*) as column_count,
        pg_catalog.encode(
          pg_catalog.sha256(
            pg_catalog.convert_to(
              coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(
                attribute_row.attnum,
                attribute_row.attname,
                attribute_row.atttypid,
                pg_catalog.format_type(
                  attribute_row.atttypid,
                  attribute_row.atttypmod
                ),
                attribute_row.atttypmod,
                attribute_row.attnotnull,
                attribute_row.attidentity,
                attribute_row.attgenerated,
                attribute_row.attcollation,
                coalesce(
                  collation_namespace.nspname || '.' || collation_row.collname,
                  ''
                ),
                default_row.oid is not null,
                coalesce(pg_temp.ev_hosted_default(attribute_row.attrelid,attribute_row.attname,pg_catalog.pg_get_expr(
                  default_row.adbin,
                  default_row.adrelid,
                  true
                ),'050'), '')
              ) order by attribute_row.attnum), '[]'::jsonb)::text,
              'UTF8'
            )
          ),
          'hex'
        ) as fingerprint
      from expected
      join pg_catalog.pg_attribute as attribute_row
        on attribute_row.attrelid = expected.relation_id
        and attribute_row.attnum > 0
        and not attribute_row.attisdropped
      left join pg_catalog.pg_attrdef as default_row
        on default_row.adrelid = attribute_row.attrelid
        and default_row.adnum = attribute_row.attnum
      left join pg_catalog.pg_collation as collation_row
        on collation_row.oid = attribute_row.attcollation
      left join pg_catalog.pg_namespace as collation_namespace
        on collation_namespace.oid = collation_row.collnamespace
      group by expected.relation_id
    )
    select 1
    from expected
    left join actual using (relation_id)
    where actual.relation_id is null
      or actual.column_count <> expected.expected_count
      or actual.fingerprint <> expected.expected_fingerprint
  ) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: predecessor column identity drifted';
  end if;

  if not exists (
    select 1 from pg_constraint as constraint_row
    join pg_index as index_row on index_row.indexrelid = constraint_row.conindid
    where constraint_row.conrelid = 'public.access_ticket_types'::regclass
      and constraint_row.conname = 'access_ticket_types_id_local_id_unique'
      and constraint_row.contype = 'u' and constraint_row.convalidated
      and not constraint_row.condeferrable and not constraint_row.condeferred
      and pg_get_constraintdef(constraint_row.oid, true) = 'UNIQUE (id, local_id)'
      and index_row.indisunique and index_row.indisvalid
      and index_row.indisready and index_row.indislive
      and index_row.indpred is null and index_row.indexprs is null
      and index_row.indnkeyatts = 2
  )
  or not exists (
    select 1 from pg_constraint as constraint_row
    join pg_index as index_row on index_row.indexrelid = constraint_row.conindid
    where constraint_row.conrelid = 'public.access_ticket_types'::regclass
      and constraint_row.conname = 'access_ticket_types_id_event_id_unique'
      and constraint_row.contype = 'u' and constraint_row.convalidated
      and not constraint_row.condeferrable and not constraint_row.condeferred
      and pg_get_constraintdef(constraint_row.oid, true) = 'UNIQUE (id, event_id)'
      and index_row.indisunique and index_row.indisvalid
      and index_row.indisready and index_row.indislive
      and index_row.indpred is null and index_row.indexprs is null
      and index_row.indnkeyatts = 2
  )
  or not exists (
    select 1 from pg_constraint as constraint_row
    join pg_index as index_row on index_row.indexrelid = constraint_row.conindid
    where constraint_row.conrelid = 'public.access_orders'::regclass
      and constraint_row.conname = 'access_orders_id_local_id_unique'
      and constraint_row.contype = 'u' and constraint_row.convalidated
      and not constraint_row.condeferrable and not constraint_row.condeferred
      and pg_get_constraintdef(constraint_row.oid, true) = 'UNIQUE (id, local_id)'
      and index_row.indisunique and index_row.indisvalid
      and index_row.indisready and index_row.indislive
      and index_row.indpred is null and index_row.indexprs is null
      and index_row.indnkeyatts = 2
  )
  or not exists (
    select 1 from pg_constraint as constraint_row
    join pg_index as index_row on index_row.indexrelid = constraint_row.conindid
    where constraint_row.conrelid = 'public.access_orders'::regclass
      and constraint_row.conname = 'access_orders_id_event_id_unique'
      and constraint_row.contype = 'u' and constraint_row.convalidated
      and not constraint_row.condeferrable and not constraint_row.condeferred
      and pg_get_constraintdef(constraint_row.oid, true) = 'UNIQUE (id, event_id)'
      and index_row.indisunique and index_row.indisvalid
      and index_row.indisready and index_row.indislive
      and index_row.indpred is null and index_row.indexprs is null
      and index_row.indnkeyatts = 2
  ) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: required scope candidate keys drifted';
  end if;

  if exists (
    with expected(relation_id, expected_count, expected_fingerprint) as (
      values
        ('public.access_ticket_types'::regclass, 13::bigint,
          '56450fc94047dbbaee01a79e4f2e28e8b4999dc1eff861ed1a4301bb35e33d87'),
        ('public.access_orders'::regclass, 20::bigint,
          '98c02c1eb2531be221a113a3134c06c59cccca19fe93ae109dc583e4bae0eff9'),
        ('public.payment_attempts'::regclass, 24::bigint,
          '8637c2f0b52324ea9376cb2c49de0d09a4613f41d1764bc459372e48832f304d'),
        ('public.access_order_items'::regclass, 14::bigint,
          '79ed8cad10dc275001f5de85012c3f002fe8d13f92963f1646aa4ff78d95ee03'),
        ('public.access_entries'::regclass, 19::bigint,
          '1e9061d77fe22aaf62f5b9548184f351970c912a5cc769eed5dfe1d8502c2c5d')
    ), actual as (
      select
        expected.relation_id,
        count(constraint_row.*) as constraint_count,
        pg_catalog.encode(
          pg_catalog.sha256(
            pg_catalog.convert_to(
              coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(
                constraint_row.conname,
                constraint_row.contype,
                coalesce((
                  select pg_catalog.jsonb_agg(
                    attribute_row.attname order by key_row.ordinality
                  )
                  from unnest(constraint_row.conkey) with ordinality
                    as key_row(attnum, ordinality)
                  join pg_catalog.pg_attribute as attribute_row
                    on attribute_row.attrelid = constraint_row.conrelid
                    and attribute_row.attnum = key_row.attnum
                ), '[]'::jsonb),
                coalesce(
                  reference_namespace.nspname || '.' || reference_relation.relname,
                  ''
                ),
                coalesce((
                  select pg_catalog.jsonb_agg(
                    attribute_row.attname order by key_row.ordinality
                  )
                  from unnest(constraint_row.confkey) with ordinality
                    as key_row(attnum, ordinality)
                  join pg_catalog.pg_attribute as attribute_row
                    on attribute_row.attrelid = constraint_row.confrelid
                    and attribute_row.attnum = key_row.attnum
                ), '[]'::jsonb),
                pg_catalog.pg_get_constraintdef(constraint_row.oid, true),
                constraint_row.convalidated,
                constraint_row.condeferrable,
                constraint_row.condeferred,
                constraint_row.confmatchtype,
                constraint_row.confupdtype,
                constraint_row.confdeltype,
                coalesce(
                  index_namespace.nspname || '.' || index_relation.relname,
                  ''
                ),
                coalesce(index_row.indisunique, false),
                coalesce(index_row.indisprimary, false),
                coalesce(index_row.indisvalid, false),
                coalesce(index_row.indisready, false),
                coalesce(index_row.indislive, false),
                coalesce(index_row.indnkeyatts, 0),
                coalesce(pg_catalog.pg_get_expr(
                  index_row.indpred,
                  index_row.indrelid,
                  true
                ), ''),
                coalesce(pg_catalog.pg_get_expr(
                  index_row.indexprs,
                  index_row.indrelid,
                  true
                ), ''),
                coalesce(pg_catalog.pg_get_indexdef(index_row.indexrelid), '')
              ) order by constraint_row.conname), '[]'::jsonb)::text,
              'UTF8'
            )
          ),
          'hex'
        ) as fingerprint
      from expected
      join pg_catalog.pg_constraint as constraint_row
        on constraint_row.conrelid = expected.relation_id
      left join pg_catalog.pg_class as reference_relation
        on reference_relation.oid = constraint_row.confrelid
      left join pg_catalog.pg_namespace as reference_namespace
        on reference_namespace.oid = reference_relation.relnamespace
      left join pg_catalog.pg_index as index_row
        on index_row.indexrelid = constraint_row.conindid
      left join pg_catalog.pg_class as index_relation
        on index_relation.oid = constraint_row.conindid
      left join pg_catalog.pg_namespace as index_namespace
        on index_namespace.oid = index_relation.relnamespace
      group by expected.relation_id
    )
    select 1
    from expected
    left join actual using (relation_id)
    where actual.relation_id is null
      or actual.constraint_count <> expected.expected_count
      or actual.fingerprint <> expected.expected_fingerprint
  ) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: predecessor constraint identity drifted';
  end if;

  with core_expected_fk(constraint_name, child_name, parent_name) as (
    values
      ('access_ticket_types_local_id_fkey',
        'public.access_ticket_types', 'public.locals'),
      ('access_ticket_types_event_id_fkey',
        'public.access_ticket_types', 'public.events'),
      ('access_orders_local_id_fkey',
        'public.access_orders', 'public.locals'),
      ('access_orders_event_id_fkey',
        'public.access_orders', 'public.events'),
      ('payment_attempts_order_id_fkey',
        'public.payment_attempts', 'public.access_orders'),
      ('payment_attempts_local_id_fkey',
        'public.payment_attempts', 'public.locals'),
      ('payment_attempts_event_id_fkey',
        'public.payment_attempts', 'public.events'),
      ('payment_attempts_order_access_date_alignment_fk',
        'public.payment_attempts', 'public.access_orders'),
      ('payment_attempts_order_local_alignment_fk',
        'public.payment_attempts', 'public.access_orders'),
      ('payment_attempts_order_event_alignment_fk',
        'public.payment_attempts', 'public.access_orders'),
      ('payment_attempts_order_amount_currency_alignment_fk',
        'public.payment_attempts', 'public.access_orders'),
      ('access_order_items_order_id_fkey',
        'public.access_order_items', 'public.access_orders'),
      ('access_order_items_access_ticket_type_id_fkey',
        'public.access_order_items', 'public.access_ticket_types'),
      ('access_entries_order_id_fkey',
        'public.access_entries', 'public.access_orders'),
      ('access_entries_order_item_alignment_fk',
        'public.access_entries', 'public.access_order_items'),
      ('access_entries_order_access_date_alignment_fk',
        'public.access_entries', 'public.access_orders')
  ), accepted_incoming_fk(
    constraint_name,
    child_name,
    parent_name,
    child_columns,
    parent_columns,
    candidate_key_name
  ) as (
    values
      (
        'access_stock_reservations_order_item_alignment_fk',
        'public.access_stock_reservations',
        'public.access_order_items',
        array['order_item_id', 'order_id', 'access_ticket_type_id']::text[],
        array['id', 'order_id', 'access_ticket_type_id']::text[],
        'access_order_items_entry_alignment_unique'
      ),
      (
        'access_stock_reservations_order_item_quantity_fk',
        'public.access_stock_reservations',
        'public.access_order_items',
        array['order_item_id', 'quantity']::text[],
        array['id', 'quantity']::text[],
        'access_order_items_id_quantity_unique'
      )
  ), expected_fk(
    constraint_name,
    child_name,
    parent_name,
    child_columns,
    parent_columns,
    candidate_key_name
  ) as (
    select
      core_expected_fk.constraint_name,
      core_expected_fk.child_name,
      core_expected_fk.parent_name,
      null::text[],
      null::text[],
      null::text
    from core_expected_fk

    union all

    select
      accepted_incoming_fk.constraint_name,
      accepted_incoming_fk.child_name,
      accepted_incoming_fk.parent_name,
      accepted_incoming_fk.child_columns,
      accepted_incoming_fk.parent_columns,
      accepted_incoming_fk.candidate_key_name
    from accepted_incoming_fk
  ), material_fk as (
    select
      constraint_row.oid as constraint_id,
      constraint_row.conindid,
      constraint_row.conrelid as child_relation,
      constraint_row.confrelid as parent_relation,
      expected_fk.constraint_name
    from expected_fk
    join pg_catalog.pg_constraint as constraint_row
      on constraint_row.conname = expected_fk.constraint_name
      and constraint_row.conrelid
        = pg_catalog.to_regclass(expected_fk.child_name)
      and constraint_row.confrelid
        = pg_catalog.to_regclass(expected_fk.parent_name)
      and constraint_row.contype = 'f'
      and constraint_row.confmatchtype = 's'
      and constraint_row.confupdtype = 'a'
      and constraint_row.confdeltype = 'r'
      and constraint_row.convalidated
      and not constraint_row.condeferrable
      and not constraint_row.condeferred
      and constraint_row.conparentid = 0
      and constraint_row.conislocal
      and constraint_row.coninhcount = 0
      and (
        expected_fk.child_columns is null
        or expected_fk.child_columns = (
          select pg_catalog.array_agg(
            attribute_row.attname::text order by key_column.ordinality
          )
          from pg_catalog.unnest(constraint_row.conkey)
            with ordinality as key_column(attribute_number, ordinality)
          join pg_catalog.pg_attribute as attribute_row
            on attribute_row.attrelid = constraint_row.conrelid
            and attribute_row.attnum = key_column.attribute_number
        )
      )
      and (
        expected_fk.parent_columns is null
        or expected_fk.parent_columns = (
          select pg_catalog.array_agg(
            attribute_row.attname::text order by key_column.ordinality
          )
          from pg_catalog.unnest(constraint_row.confkey)
            with ordinality as key_column(attribute_number, ordinality)
          join pg_catalog.pg_attribute as attribute_row
            on attribute_row.attrelid = constraint_row.confrelid
            and attribute_row.attnum = key_column.attribute_number
        )
      )
      and (
        expected_fk.candidate_key_name is null
        or exists (
          select 1
          from pg_catalog.pg_constraint as candidate_key
          join pg_catalog.pg_class as candidate_index
            on candidate_index.oid = candidate_key.conindid
          join pg_catalog.pg_namespace as candidate_index_namespace
            on candidate_index_namespace.oid = candidate_index.relnamespace
          join pg_catalog.pg_index as candidate_index_row
            on candidate_index_row.indexrelid = candidate_index.oid
          join pg_catalog.pg_am as candidate_index_method
            on candidate_index_method.oid = candidate_index.relam
          where candidate_key.conrelid = constraint_row.confrelid
            and candidate_key.conindid = constraint_row.conindid
            and candidate_key.conkey = constraint_row.confkey
            and candidate_key.conname = expected_fk.candidate_key_name
            and candidate_key.contype = 'u'
            and candidate_key.convalidated
            and not candidate_key.condeferrable
            and not candidate_key.condeferred
            and candidate_key.conparentid = 0
            and candidate_key.conislocal
            and candidate_key.coninhcount = 0
            and candidate_index_namespace.nspname = 'public'
            and candidate_index.relname = expected_fk.candidate_key_name
            and candidate_index.relkind = 'i'
            and candidate_index_method.amname = 'btree'
            and candidate_index_row.indrelid = constraint_row.confrelid
            and candidate_index_row.indisunique
            and candidate_index_row.indisvalid
            and candidate_index_row.indisready
            and candidate_index_row.indislive
            and candidate_index_row.indimmediate
            and candidate_index_row.indnkeyatts
              = pg_catalog.cardinality(constraint_row.confkey)
            and candidate_index_row.indnatts
              = candidate_index_row.indnkeyatts
            and candidate_index_row.indpred is null
            and candidate_index_row.indexprs is null
        )
      )
  ), expected_ri as (
    select
      material_fk.*,
      expected_role.role_name,
      expected_role.trigger_relation,
      expected_role.other_relation,
      expected_role.function_name,
      expected_role.trigger_type
    from material_fk
    cross join lateral (values
      ('parent_delete', material_fk.parent_relation,
        material_fk.child_relation, 'RI_FKey_restrict_del', 9::smallint),
      ('parent_update', material_fk.parent_relation,
        material_fk.child_relation, 'RI_FKey_noaction_upd', 17::smallint),
      ('child_insert', material_fk.child_relation,
        material_fk.parent_relation, 'RI_FKey_check_ins', 5::smallint),
      ('child_update', material_fk.child_relation,
        material_fk.parent_relation, 'RI_FKey_check_upd', 17::smallint)
    ) as expected_role(
      role_name,
      trigger_relation,
      other_relation,
      function_name,
      trigger_type
    )
  ), role_match as (
    select
      expected_ri.constraint_id,
      expected_ri.role_name,
      count(trigger_row.oid) filter (where
        trigger_row.tgisinternal
        and trigger_row.tgenabled = 'O'
        and trigger_row.tgrelid = expected_ri.trigger_relation
        and trigger_row.tgconstrrelid = expected_ri.other_relation
        and trigger_row.tgconstrindid = expected_ri.conindid
        and trigger_row.tgtype = expected_ri.trigger_type
        and not trigger_row.tgdeferrable
        and not trigger_row.tginitdeferred
        and trigger_row.tgparentid = 0
        and trigger_row.tgqual is null
        and pg_catalog.cardinality(trigger_row.tgattr::smallint[]) = 0
        and trigger_row.tgnargs = 0
        and pg_catalog.octet_length(trigger_row.tgargs) = 0
        and trigger_row.tgoldtable is null
        and trigger_row.tgnewtable is null
        and function_namespace.nspname = 'pg_catalog'
        and function_row.proname = expected_ri.function_name
        and function_row.prokind = 'f'
        and function_row.pronargs = 0
        and function_row.prorettype = 'trigger'::regtype
        and language_row.lanname = 'internal'
      )::bigint as match_count
    from expected_ri
    left join pg_catalog.pg_trigger as trigger_row
      on trigger_row.tgconstraint = expected_ri.constraint_id
      and trigger_row.tgrelid = expected_ri.trigger_relation
    left join pg_catalog.pg_proc as function_row
      on function_row.oid = trigger_row.tgfoid
    left join pg_catalog.pg_namespace as function_namespace
      on function_namespace.oid = function_row.pronamespace
    left join pg_catalog.pg_language as language_row
      on language_row.oid = function_row.prolang
    group by expected_ri.constraint_id, expected_ri.role_name
  ), inventory as (
    select
      (select count(*) from material_fk)::bigint as material_fk_count,
      (select count(*) from expected_ri)::bigint as expected_ri_trigger_count,
      coalesce((select sum(match_count) from role_match), 0)::bigint
        as enabled_expected_ri_trigger_count,
      (select count(distinct constraint_id)
       from role_match where match_count <> 1)::bigint as invalid_fk_count,
      (select count(*)
       from pg_catalog.pg_trigger as trigger_row
       join material_fk
         on material_fk.constraint_id = trigger_row.tgconstraint
       where trigger_row.tgisinternal)::bigint
        as bound_internal_ri_trigger_count
  )
  select
    material_fk_count,
    expected_ri_trigger_count,
    enabled_expected_ri_trigger_count,
    invalid_fk_count,
    bound_internal_ri_trigger_count
  into
    v_material_fk_count,
    v_expected_ri_trigger_count,
    v_enabled_expected_ri_trigger_count,
    v_invalid_fk_count,
    v_bound_internal_ri_trigger_count
  from inventory;

  if v_material_fk_count <> 18
    or v_expected_ri_trigger_count <> 72
    or v_enabled_expected_ri_trigger_count <> 72
    or v_invalid_fk_count <> 0
    or v_bound_internal_ri_trigger_count <> 72 then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: predecessor FK trigger enforcement drifted',
      detail = pg_catalog.format(
        'material_fks=%s,expected_roles=%s,effective_roles=%s,invalid_fks=%s,bound_internal_triggers=%s',
        v_material_fk_count,
        v_expected_ri_trigger_count,
        v_enabled_expected_ri_trigger_count,
        v_invalid_fk_count,
        v_bound_internal_ri_trigger_count
      );
  end if;

  if (
    select count(*)
    from (values
      (
        'public.access_order_items'::regclass,
        'access_order_items_freeze_after_approval',
        'public.guard_access_order_items_frozen()'
      ),
      (
        'public.access_entries'::regclass,
        'access_entries_freeze_after_fulfillment',
        'public.guard_access_entries_fulfilled()'
      )
    ) as expected(relation_id, trigger_name, function_identity)
    join pg_catalog.pg_trigger as trigger_row
      on trigger_row.tgrelid = expected.relation_id
      and trigger_row.tgname = expected.trigger_name
      and trigger_row.tgfoid
        = pg_catalog.to_regprocedure(expected.function_identity)
      and not trigger_row.tgisinternal
      and trigger_row.tgenabled = 'O'
      and trigger_row.tgtype = 31
      and trigger_row.tgqual is null
      and cardinality(trigger_row.tgattr::smallint[]) = 0
      and trigger_row.tgnargs = 0
      and octet_length(trigger_row.tgargs) = 0
  ) <> 2 then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: predecessor trigger binding drifted';
  end if;

  if exists (
    select 1
    from pg_class
    where oid in (
      'public.access_ticket_types'::regclass,
      'public.access_order_items'::regclass,
      'public.access_entries'::regclass
    )
      and not relrowsecurity
  )
  or exists (
    select 1 from pg_policy
    where polrelid in (
      'public.access_ticket_types'::regclass,
      'public.access_order_items'::regclass,
      'public.access_entries'::regclass
    )
  ) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: required RLS state drifted';
  end if;

  if exists (
    select 1
    from (values ('anon'), ('authenticated')) as client(role_name)
    cross join (values
      ('public.access_ticket_types'),
      ('public.access_order_items'),
      ('public.access_entries')
    ) as target(relation_name)
    cross join (values
      ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'),
      ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')
    ) as checked(privilege_name)
    where has_table_privilege(
      client.role_name,
      target.relation_name,
      checked.privilege_name
    )
  )
  or exists (
    select 1 from pg_attribute
    where attrelid in (
      'public.access_ticket_types'::regclass,
      'public.access_order_items'::regclass,
      'public.access_entries'::regclass
    )
      and attnum > 0 and not attisdropped and attacl is not null
  ) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: direct-client ACL drifted';
  end if;

  select count(*) into v_event_ticket_type_count
  from public.access_ticket_types
  where source_type = 'event';

  select count(*) into v_event_order_count
  from public.access_orders
  where source_type = 'event';

  select count(*) into v_event_payment_attempt_count
  from public.payment_attempts
  where source_type = 'event';

  select count(distinct item.id) into v_event_item_count
  from public.access_order_items as item
  join public.access_orders as access_order on access_order.id = item.order_id
  join public.access_ticket_types as ticket
    on ticket.id = item.access_ticket_type_id
  where access_order.source_type = 'event' or ticket.source_type = 'event';

  select count(distinct entry.id) into v_event_entry_count
  from public.access_entries as entry
  join public.access_order_items as item on item.id = entry.order_item_id
  join public.access_orders as access_order on access_order.id = entry.order_id
  join public.access_ticket_types as ticket
    on ticket.id = entry.access_ticket_type_id
  where access_order.source_type = 'event' or ticket.source_type = 'event';

  if v_event_ticket_type_count + v_event_order_count
    + v_event_payment_attempt_count + v_event_item_count
    + v_event_entry_count > 0 then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: pre-existing Event Access rows require approved preparation',
      detail = format(
        'access_ticket_types=%s,access_orders=%s,payment_attempts=%s,access_order_items=%s,access_entries=%s',
        v_event_ticket_type_count,
        v_event_order_count,
        v_event_payment_attempt_count,
        v_event_item_count,
        v_event_entry_count
      );
  end if;

  select count(*) into v_scope_mismatch_count
  from public.access_order_items as item
  join public.access_orders as access_order on access_order.id = item.order_id
  join public.access_ticket_types as ticket
    on ticket.id = item.access_ticket_type_id
  where access_order.source_type is distinct from ticket.source_type
    or access_order.local_id is distinct from ticket.local_id
    or access_order.event_id is distinct from ticket.event_id;

  if v_scope_mismatch_count > 0 then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 preflight failed: Access item parent scope mismatch',
      detail = format('access_order_items=%s', v_scope_mismatch_count);
  end if;
end;
$$;

-- End exact pre-DDL preflight. No Migration 050 DDL or backfill has run.

alter table public.access_ticket_types
  add column event_product_code text null,
  add column commercial_batch_code text null,
  add column display_name text null,
  add column sales_activation_mode text null,
  add column sales_start_at timestamptz null,
  add column sales_end_at timestamptz null;

alter table public.access_order_items
  add column source_type text null,
  add column local_id uuid null,
  add column event_id uuid null,
  add column event_product_code_snapshot text null,
  add column commercial_batch_code_snapshot text null,
  add column stock_units integer null;

alter table public.access_entries
  add column source_type text null,
  add column local_id uuid null,
  add column event_id uuid null;

update public.access_ticket_types
set display_name = name;

set local app.access_core_allow_paid_item_cleanup = 'on';

update public.access_order_items as item
set
  source_type = access_order.source_type,
  local_id = access_order.local_id,
  event_id = access_order.event_id,
  event_product_code_snapshot = ticket.event_product_code,
  commercial_batch_code_snapshot = ticket.commercial_batch_code,
  stock_units = item.quantity
from public.access_orders as access_order,
     public.access_ticket_types as ticket
where access_order.id = item.order_id
  and ticket.id = item.access_ticket_type_id;

set local app.access_core_allow_paid_item_cleanup = 'off';
set local app.access_core_allow_fulfillment_cleanup = 'on';

update public.access_entries as entry
set
  source_type = item.source_type,
  local_id = item.local_id,
  event_id = item.event_id
from public.access_order_items as item
where item.id = entry.order_item_id
  and item.order_id = entry.order_id
  and item.access_ticket_type_id = entry.access_ticket_type_id;

set local app.access_core_allow_fulfillment_cleanup = 'off';

alter table public.access_ticket_types
  alter column display_name set not null;

alter table public.access_order_items
  alter column source_type set not null,
  alter column stock_units set not null;

alter table public.access_entries
  alter column source_type set not null;

alter table public.access_ticket_types
  add constraint access_ticket_types_display_name_non_empty_chk
    check (char_length(trim(display_name)) > 0),
  add constraint access_ticket_types_local_display_name_chk
    check (source_type <> 'local' or display_name = name),
  add constraint access_ticket_types_event_product_code_chk
    check (
      event_product_code is null
      or (
        char_length(event_product_code) between 1 and 64
        and event_product_code = btrim(event_product_code)
        and event_product_code ~ '^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$'
      )
    ),
  add constraint access_ticket_types_commercial_batch_code_chk
    check (
      commercial_batch_code is null
      or (
        char_length(commercial_batch_code) between 1 and 64
        and commercial_batch_code = btrim(commercial_batch_code)
        and commercial_batch_code ~ '^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$'
      )
    ),
  add constraint access_ticket_types_event_commercial_fields_chk
    check (
      (source_type = 'local'
        and event_product_code is null
        and commercial_batch_code is null)
      or
      (source_type = 'event'
        and event_product_code is not null
        and commercial_batch_code is not null)
    ),
  add constraint access_ticket_types_sales_activation_chk
    check (
      (source_type = 'local'
        and sales_activation_mode is null
        and sales_start_at is null
        and sales_end_at is null)
      or
      (source_type = 'event'
        and sales_activation_mode is not null
        and sales_activation_mode = 'scheduled_window'
        and sales_start_at is not null
        and sales_end_at is not null
        and sales_start_at < sales_end_at)
    ),
  add constraint access_ticket_types_event_product_batch_unique
    unique (event_id, event_product_code, commercial_batch_code);

alter table public.access_order_items
  add constraint access_order_items_source_type_chk
    check (source_type in ('local', 'event')),
  add constraint access_order_items_source_consistency_chk
    check (
      (source_type = 'local' and local_id is not null and event_id is null)
      or
      (source_type = 'event' and event_id is not null and local_id is null)
    ),
  add constraint access_order_items_event_product_code_snapshot_chk
    check (
      event_product_code_snapshot is null
      or (
        char_length(event_product_code_snapshot) between 1 and 64
        and event_product_code_snapshot = btrim(event_product_code_snapshot)
        and event_product_code_snapshot ~ '^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$'
      )
    ),
  add constraint access_order_items_commercial_batch_code_snapshot_chk
    check (
      commercial_batch_code_snapshot is null
      or (
        char_length(commercial_batch_code_snapshot) between 1 and 64
        and commercial_batch_code_snapshot = btrim(commercial_batch_code_snapshot)
        and commercial_batch_code_snapshot ~ '^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$'
      )
    ),
  add constraint access_order_items_commercial_snapshot_scope_chk
    check (
      (source_type = 'local'
        and event_product_code_snapshot is null
        and commercial_batch_code_snapshot is null)
      or
      (source_type = 'event'
        and event_product_code_snapshot is not null
        and commercial_batch_code_snapshot is not null)
    ),
  add constraint access_order_items_stock_units_positive_chk
    check (stock_units > 0),
  add constraint access_order_items_stock_units_quantity_chk
    check (stock_units = quantity),
  add constraint access_order_items_id_local_id_unique
    unique (id, local_id),
  add constraint access_order_items_id_event_id_unique
    unique (id, event_id),
  add constraint access_order_items_order_local_alignment_fk
    foreign key (order_id, local_id)
    references public.access_orders(id, local_id)
    match simple on delete restrict not deferrable,
  add constraint access_order_items_order_event_alignment_fk
    foreign key (order_id, event_id)
    references public.access_orders(id, event_id)
    match simple on delete restrict not deferrable,
  add constraint access_order_items_ticket_type_local_alignment_fk
    foreign key (access_ticket_type_id, local_id)
    references public.access_ticket_types(id, local_id)
    match simple on delete restrict not deferrable,
  add constraint access_order_items_ticket_type_event_alignment_fk
    foreign key (access_ticket_type_id, event_id)
    references public.access_ticket_types(id, event_id)
    match simple on delete restrict not deferrable;

alter table public.access_entries
  add constraint access_entries_source_type_chk
    check (source_type in ('local', 'event')),
  add constraint access_entries_source_consistency_chk
    check (
      (source_type = 'local' and local_id is not null and event_id is null)
      or
      (source_type = 'event' and event_id is not null and local_id is null)
    ),
  add constraint access_entries_order_item_local_alignment_fk
    foreign key (order_item_id, local_id)
    references public.access_order_items(id, local_id)
    match simple on delete restrict not deferrable,
  add constraint access_entries_order_item_event_alignment_fk
    foreign key (order_item_id, event_id)
    references public.access_order_items(id, event_id)
    match simple on delete restrict not deferrable,
  add constraint access_entries_order_local_alignment_fk
    foreign key (order_id, local_id)
    references public.access_orders(id, local_id)
    match simple on delete restrict not deferrable,
  add constraint access_entries_order_event_alignment_fk
    foreign key (order_id, event_id)
    references public.access_orders(id, event_id)
    match simple on delete restrict not deferrable,
  add constraint access_entries_ticket_type_local_alignment_fk
    foreign key (access_ticket_type_id, local_id)
    references public.access_ticket_types(id, local_id)
    match simple on delete restrict not deferrable,
  add constraint access_entries_ticket_type_event_alignment_fk
    foreign key (access_ticket_type_id, event_id)
    references public.access_ticket_types(id, event_id)
    match simple on delete restrict not deferrable;

create index idx_access_order_items_event_order_id
  on public.access_order_items(event_id, order_id)
  where event_id is not null;

create index idx_access_order_items_event_ticket_type_id
  on public.access_order_items(event_id, access_ticket_type_id)
  where event_id is not null;

create index idx_access_entries_event_order_item_id
  on public.access_entries(event_id, order_item_id)
  where event_id is not null;

create index idx_access_entries_event_order_id
  on public.access_entries(event_id, order_id)
  where event_id is not null;

create index idx_access_entries_event_ticket_type_id
  on public.access_entries(event_id, access_ticket_type_id)
  where event_id is not null;

create index idx_access_entries_event_status_checkin_created_at
  on public.access_entries(event_id, status, checkin_status, created_at desc)
  where event_id is not null;

create function public.guard_access_ticket_types_explicit_display_assignment()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.source_type = 'local'
    and new.display_name is distinct from new.name then
    raise exception using
      errcode = '23514',
      message = 'Explicit local access ticket display_name must match name';
  end if;

  return new;
end;
$$;

alter function public.guard_access_ticket_types_explicit_display_assignment()
  owner to postgres;
revoke all on function public.guard_access_ticket_types_explicit_display_assignment()
  from public, anon, authenticated, service_role;

create trigger access_ticket_types_00_explicit_display_assignment_guard
before update of display_name
on public.access_ticket_types
for each row
execute function
  public.guard_access_ticket_types_explicit_display_assignment();

create function public.guard_access_ticket_types_event_contract()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.source_type is distinct from old.source_type
      or new.local_id is distinct from old.local_id
      or new.event_id is distinct from old.event_id
      or new.event_product_code is distinct from old.event_product_code
      or new.commercial_batch_code is distinct from old.commercial_batch_code then
      raise exception using
        errcode = '55000',
        message = 'Access ticket commercial identity is immutable';
    end if;

    if new.source_type = 'local'
      and new.name is distinct from old.name
      and new.display_name is not distinct from old.display_name then
      new.display_name := new.name;
    end if;
  end if;

  if tg_op = 'INSERT' and new.display_name is null then
    new.display_name := new.name;
  elsif tg_op = 'UPDATE' and new.display_name is null then
    raise exception using
      errcode = '23514',
      message = 'Access ticket display_name conflicts';
  end if;

  if new.source_type = 'local'
    and new.display_name is distinct from new.name then
    raise exception using
      errcode = '23514',
      message = 'Local access ticket display_name must match name';
  end if;

  return new;
end;
$$;

alter function public.guard_access_ticket_types_event_contract() owner to postgres;
revoke all on function public.guard_access_ticket_types_event_contract()
  from public, anon, authenticated, service_role;

create trigger access_ticket_types_event_contract_guard
before insert or update
on public.access_ticket_types
for each row
execute function public.guard_access_ticket_types_event_contract();

create function public.derive_access_order_item_scope_snapshots()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.access_orders%rowtype;
  v_ticket public.access_ticket_types%rowtype;
  v_parent_changed boolean := false;
  v_relevant_changed boolean := true;
begin
  if tg_op = 'UPDATE' then
    if new.access_ticket_type_id is distinct from old.access_ticket_type_id then
      raise exception using
        errcode = '55000',
        message = 'Access order item ticket parent is immutable before revision authorization';
    end if;

    if new.name_snapshot is distinct from old.name_snapshot
      or new.event_product_code_snapshot
        is distinct from old.event_product_code_snapshot
      or new.commercial_batch_code_snapshot
        is distinct from old.commercial_batch_code_snapshot then
      raise exception using
        errcode = '55000',
        message = 'Access order item snapshots are immutable before revision authorization';
    end if;

    v_parent_changed := new.order_id is distinct from old.order_id;
    v_relevant_changed := v_parent_changed
      or new.payment_kind is distinct from old.payment_kind
      or new.unit_price_gs is distinct from old.unit_price_gs
      or new.currency is distinct from old.currency
      or new.quantity is distinct from old.quantity
      or new.entries_per_unit is distinct from old.entries_per_unit
      or new.source_type is distinct from old.source_type
      or new.local_id is distinct from old.local_id
      or new.event_id is distinct from old.event_id
      or new.stock_units is distinct from old.stock_units;

    if not v_relevant_changed then
      return new;
    end if;
  end if;

  select ticket.* into v_ticket
  from public.access_ticket_types as ticket
  where ticket.id = new.access_ticket_type_id;

  if not found then
    raise exception using
      errcode = '23503',
      message = 'Access order item ticket type is missing';
  end if;

  select access_order.* into v_order
  from public.access_orders as access_order
  where access_order.id = new.order_id;

  if not found then
    raise exception using
      errcode = '23503',
      message = 'Access order item order is missing';
  end if;

  if v_order.source_type is distinct from v_ticket.source_type
    or v_order.local_id is distinct from v_ticket.local_id
    or v_order.event_id is distinct from v_ticket.event_id then
    raise exception using
      errcode = '23514',
      message = 'Access order item parent scope conflicts';
  end if;

  if tg_op = 'INSERT' and new.source_type is null then
    new.source_type := v_order.source_type;
  elsif tg_op = 'UPDATE' and v_parent_changed
      and new.source_type is not distinct from old.source_type then
    new.source_type := v_order.source_type;
  elsif new.source_type is distinct from v_order.source_type then
    raise exception using errcode = '23514', message = 'Access order item source_type conflicts';
  end if;

  if tg_op = 'INSERT' and new.local_id is null then
    new.local_id := v_order.local_id;
  elsif tg_op = 'UPDATE' and v_parent_changed
      and new.local_id is not distinct from old.local_id then
    new.local_id := v_order.local_id;
  elsif new.local_id is distinct from v_order.local_id then
    raise exception using errcode = '23514', message = 'Access order item local scope conflicts';
  end if;

  if tg_op = 'INSERT' and new.event_id is null then
    new.event_id := v_order.event_id;
  elsif tg_op = 'UPDATE' and v_parent_changed
      and new.event_id is not distinct from old.event_id then
    new.event_id := v_order.event_id;
  elsif new.event_id is distinct from v_order.event_id then
    raise exception using errcode = '23514', message = 'Access order item event scope conflicts';
  end if;

  if tg_op = 'INSERT' then
    if new.event_product_code_snapshot is null then
      new.event_product_code_snapshot := v_ticket.event_product_code;
    elsif new.event_product_code_snapshot is distinct from v_ticket.event_product_code then
      raise exception using errcode = '23514', message = 'Access order item product snapshot conflicts';
    end if;
  end if;

  if tg_op = 'INSERT' then
    if new.commercial_batch_code_snapshot is null then
      new.commercial_batch_code_snapshot := v_ticket.commercial_batch_code;
    elsif new.commercial_batch_code_snapshot
      is distinct from v_ticket.commercial_batch_code then
      raise exception using errcode = '23514', message = 'Access order item batch snapshot conflicts';
    end if;
  end if;

  if tg_op = 'INSERT' then
    if new.name_snapshot is null then
      new.name_snapshot := v_ticket.display_name;
    elsif new.name_snapshot is distinct from v_ticket.display_name then
      raise exception using errcode = '23514', message = 'Access order item display snapshot conflicts';
    end if;
  end if;

  if tg_op = 'INSERT' or v_parent_changed
    or new.payment_kind is distinct from old.payment_kind then
    if new.payment_kind is distinct from v_ticket.payment_kind then
      raise exception using errcode = '23514', message = 'Access order item payment snapshot conflicts';
    end if;
  end if;

  if tg_op = 'INSERT' or v_parent_changed
    or new.unit_price_gs is distinct from old.unit_price_gs then
    if new.unit_price_gs is distinct from v_ticket.price_gs then
      raise exception using errcode = '23514', message = 'Access order item price snapshot conflicts';
    end if;
  end if;

  if tg_op = 'INSERT' or v_parent_changed
    or new.currency is distinct from old.currency then
    if new.currency is distinct from v_ticket.currency then
      raise exception using errcode = '23514', message = 'Access order item currency snapshot conflicts';
    end if;
  end if;

  if tg_op = 'INSERT' or v_parent_changed
    or new.entries_per_unit is distinct from old.entries_per_unit then
    if new.entries_per_unit is distinct from v_ticket.entries_per_unit then
      raise exception using errcode = '23514', message = 'Access order item cardinality snapshot conflicts';
    end if;
  end if;

  if tg_op = 'INSERT' and new.stock_units is null then
    new.stock_units := new.quantity;
  elsif tg_op = 'UPDATE'
      and new.quantity is distinct from old.quantity
      and new.stock_units is not distinct from old.stock_units then
    new.stock_units := new.quantity;
  elsif new.stock_units is distinct from new.quantity then
    raise exception using errcode = '23514', message = 'Access order item stock snapshot conflicts';
  end if;

  return new;
end;
$$;

alter function public.derive_access_order_item_scope_snapshots() owner to postgres;
revoke all on function public.derive_access_order_item_scope_snapshots()
  from public, anon, authenticated, service_role;

create trigger access_order_items_derive_scope_snapshots
before insert or update
on public.access_order_items
for each row
execute function public.derive_access_order_item_scope_snapshots();

create function public.derive_access_entry_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.access_orders%rowtype;
  v_item public.access_order_items%rowtype;
  v_ticket public.access_ticket_types%rowtype;
  v_parent_changed boolean := false;
  v_relevant_changed boolean := true;
begin
  if tg_op = 'UPDATE' then
    v_parent_changed := new.order_id is distinct from old.order_id
      or new.order_item_id is distinct from old.order_item_id
      or new.access_ticket_type_id is distinct from old.access_ticket_type_id;
    v_relevant_changed := v_parent_changed
      or new.source_type is distinct from old.source_type
      or new.local_id is distinct from old.local_id
      or new.event_id is distinct from old.event_id;

    if not v_relevant_changed then
      return new;
    end if;
  end if;

  select ticket.* into v_ticket
  from public.access_ticket_types as ticket
  where ticket.id = new.access_ticket_type_id;

  if not found then
    raise exception using errcode = '23503', message = 'Access entry ticket type is missing';
  end if;

  select access_order.* into v_order
  from public.access_orders as access_order
  where access_order.id = new.order_id;

  if not found then
    raise exception using errcode = '23503', message = 'Access entry order is missing';
  end if;

  select item.* into v_item
  from public.access_order_items as item
  where item.id = new.order_item_id;

  if not found then
    raise exception using errcode = '23503', message = 'Access entry order item is missing';
  end if;

  if v_item.order_id is distinct from v_order.id
    or v_item.access_ticket_type_id is distinct from v_ticket.id
    or v_item.source_type is distinct from v_order.source_type
    or v_item.local_id is distinct from v_order.local_id
    or v_item.event_id is distinct from v_order.event_id
    or v_ticket.source_type is distinct from v_order.source_type
    or v_ticket.local_id is distinct from v_order.local_id
    or v_ticket.event_id is distinct from v_order.event_id then
    raise exception using errcode = '23514', message = 'Access entry parent scope conflicts';
  end if;

  if tg_op = 'INSERT' and new.source_type is null then
    new.source_type := v_item.source_type;
  elsif tg_op = 'UPDATE' and v_parent_changed
      and new.source_type is not distinct from old.source_type then
    new.source_type := v_item.source_type;
  elsif new.source_type is distinct from v_item.source_type then
    raise exception using errcode = '23514', message = 'Access entry source_type conflicts';
  end if;

  if tg_op = 'INSERT' and new.local_id is null then
    new.local_id := v_item.local_id;
  elsif tg_op = 'UPDATE' and v_parent_changed
      and new.local_id is not distinct from old.local_id then
    new.local_id := v_item.local_id;
  elsif new.local_id is distinct from v_item.local_id then
    raise exception using errcode = '23514', message = 'Access entry local scope conflicts';
  end if;

  if tg_op = 'INSERT' and new.event_id is null then
    new.event_id := v_item.event_id;
  elsif tg_op = 'UPDATE' and v_parent_changed
      and new.event_id is not distinct from old.event_id then
    new.event_id := v_item.event_id;
  elsif new.event_id is distinct from v_item.event_id then
    raise exception using errcode = '23514', message = 'Access entry event scope conflicts';
  end if;

  return new;
end;
$$;

alter function public.derive_access_entry_scope() owner to postgres;
revoke all on function public.derive_access_entry_scope()
  from public, anon, authenticated, service_role;

create trigger access_entries_derive_scope
before insert or update
on public.access_entries
for each row
execute function public.derive_access_entry_scope();

-- Final in-transaction verification binds the migration to its catalog,
-- security, and future-slice boundaries before commit.
do $$
declare
  v_expected_constraints text[] := array[
    'access_ticket_types_display_name_non_empty_chk',
    'access_ticket_types_local_display_name_chk',
    'access_ticket_types_event_product_code_chk',
    'access_ticket_types_commercial_batch_code_chk',
    'access_ticket_types_event_commercial_fields_chk',
    'access_ticket_types_sales_activation_chk',
    'access_ticket_types_event_product_batch_unique',
    'access_order_items_source_type_chk',
    'access_order_items_source_consistency_chk',
    'access_order_items_event_product_code_snapshot_chk',
    'access_order_items_commercial_batch_code_snapshot_chk',
    'access_order_items_commercial_snapshot_scope_chk',
    'access_order_items_stock_units_positive_chk',
    'access_order_items_stock_units_quantity_chk',
    'access_order_items_id_local_id_unique',
    'access_order_items_id_event_id_unique',
    'access_order_items_order_local_alignment_fk',
    'access_order_items_order_event_alignment_fk',
    'access_order_items_ticket_type_local_alignment_fk',
    'access_order_items_ticket_type_event_alignment_fk',
    'access_entries_source_type_chk',
    'access_entries_source_consistency_chk',
    'access_entries_order_item_local_alignment_fk',
    'access_entries_order_item_event_alignment_fk',
    'access_entries_order_local_alignment_fk',
    'access_entries_order_event_alignment_fk',
    'access_entries_ticket_type_local_alignment_fk',
    'access_entries_ticket_type_event_alignment_fk'
  ];
  v_constraint_count integer;
  v_function_count integer;
begin
  select count(*) into v_constraint_count
  from (values
    ('public.access_ticket_types'::regclass, 'access_ticket_types_display_name_non_empty_chk', 'c'::"char"),
    ('public.access_ticket_types'::regclass, 'access_ticket_types_local_display_name_chk', 'c'::"char"),
    ('public.access_ticket_types'::regclass, 'access_ticket_types_event_product_code_chk', 'c'::"char"),
    ('public.access_ticket_types'::regclass, 'access_ticket_types_commercial_batch_code_chk', 'c'::"char"),
    ('public.access_ticket_types'::regclass, 'access_ticket_types_event_commercial_fields_chk', 'c'::"char"),
    ('public.access_ticket_types'::regclass, 'access_ticket_types_sales_activation_chk', 'c'::"char"),
    ('public.access_ticket_types'::regclass, 'access_ticket_types_event_product_batch_unique', 'u'::"char"),
    ('public.access_order_items'::regclass, 'access_order_items_source_type_chk', 'c'::"char"),
    ('public.access_order_items'::regclass, 'access_order_items_source_consistency_chk', 'c'::"char"),
    ('public.access_order_items'::regclass, 'access_order_items_event_product_code_snapshot_chk', 'c'::"char"),
    ('public.access_order_items'::regclass, 'access_order_items_commercial_batch_code_snapshot_chk', 'c'::"char"),
    ('public.access_order_items'::regclass, 'access_order_items_commercial_snapshot_scope_chk', 'c'::"char"),
    ('public.access_order_items'::regclass, 'access_order_items_stock_units_positive_chk', 'c'::"char"),
    ('public.access_order_items'::regclass, 'access_order_items_stock_units_quantity_chk', 'c'::"char"),
    ('public.access_order_items'::regclass, 'access_order_items_id_local_id_unique', 'u'::"char"),
    ('public.access_order_items'::regclass, 'access_order_items_id_event_id_unique', 'u'::"char"),
    ('public.access_order_items'::regclass, 'access_order_items_order_local_alignment_fk', 'f'::"char"),
    ('public.access_order_items'::regclass, 'access_order_items_order_event_alignment_fk', 'f'::"char"),
    ('public.access_order_items'::regclass, 'access_order_items_ticket_type_local_alignment_fk', 'f'::"char"),
    ('public.access_order_items'::regclass, 'access_order_items_ticket_type_event_alignment_fk', 'f'::"char"),
    ('public.access_entries'::regclass, 'access_entries_source_type_chk', 'c'::"char"),
    ('public.access_entries'::regclass, 'access_entries_source_consistency_chk', 'c'::"char"),
    ('public.access_entries'::regclass, 'access_entries_order_item_local_alignment_fk', 'f'::"char"),
    ('public.access_entries'::regclass, 'access_entries_order_item_event_alignment_fk', 'f'::"char"),
    ('public.access_entries'::regclass, 'access_entries_order_local_alignment_fk', 'f'::"char"),
    ('public.access_entries'::regclass, 'access_entries_order_event_alignment_fk', 'f'::"char"),
    ('public.access_entries'::regclass, 'access_entries_ticket_type_local_alignment_fk', 'f'::"char"),
    ('public.access_entries'::regclass, 'access_entries_ticket_type_event_alignment_fk', 'f'::"char")
  ) as expected(relation_id, constraint_name, constraint_type)
  join pg_constraint as constraint_row
    on constraint_row.conrelid = expected.relation_id
    and constraint_row.conname = expected.constraint_name
    and constraint_row.contype = expected.constraint_type
    and constraint_row.convalidated;

  if v_constraint_count <> cardinality(v_expected_constraints) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 verification failed: constraint catalog mismatch';
  end if;

  if exists (
    select 1 from pg_constraint
    where conname = any(v_expected_constraints)
      and conrelid in (
        'public.access_ticket_types'::regclass,
        'public.access_order_items'::regclass,
        'public.access_entries'::regclass
      )
      and not convalidated
  ) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 verification failed: unvalidated constraint';
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.access_ticket_types'::regclass
      and conname = 'access_ticket_types_local_display_name_chk'
      and contype = 'c'
      and convalidated
      and not condeferrable
      and not condeferred
      and pg_get_constraintdef(oid, true)
        = 'CHECK (source_type <> ''local''::text OR display_name = name)'
  ) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 verification failed: local display compatibility mismatch';
  end if;

  if (
    select count(*)
    from pg_constraint
    where conname = any(v_expected_constraints)
      and conrelid in (
        'public.access_order_items'::regclass,
        'public.access_entries'::regclass
      )
      and contype = 'f'
      and confmatchtype = 's'
      and confdeltype = 'r'
      and not condeferrable
      and not condeferred
      and convalidated
  ) <> 10 then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 verification failed: scope foreign key mismatch';
  end if;

  if not exists (
    select 1
    from pg_constraint as constraint_row
    join pg_index as index_row on index_row.indexrelid = constraint_row.conindid
    where constraint_row.conrelid = 'public.access_ticket_types'::regclass
      and constraint_row.conname = 'access_ticket_types_event_product_batch_unique'
      and constraint_row.contype = 'u'
      and index_row.indisvalid
      and index_row.indisready
      and index_row.indpred is null
  ) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 verification failed: commercial uniqueness is not permanent';
  end if;

  if not exists (
    select 1
    from pg_trigger as explicit_trigger
    join pg_proc as explicit_function
      on explicit_function.oid = explicit_trigger.tgfoid
    join pg_trigger as general_trigger
      on general_trigger.tgrelid = explicit_trigger.tgrelid
      and general_trigger.tgname = 'access_ticket_types_event_contract_guard'
    where explicit_trigger.tgrelid = 'public.access_ticket_types'::regclass
      and explicit_trigger.tgname
        = 'access_ticket_types_00_explicit_display_assignment_guard'
      and explicit_function.oid
        = 'public.guard_access_ticket_types_explicit_display_assignment()'::regprocedure
      and not explicit_trigger.tgisinternal
      and explicit_trigger.tgenabled = 'O'
      and explicit_trigger.tgtype = 19
      and explicit_trigger.tgqual is null
      and (
        select array_agg(
          target_attribute.attname::text order by target_column.ordinality
        )
        from unnest(explicit_trigger.tgattr::smallint[]) with ordinality
          as target_column(attnum, ordinality)
        join pg_attribute as target_attribute
          on target_attribute.attrelid = explicit_trigger.tgrelid
          and target_attribute.attnum = target_column.attnum
          and target_attribute.attnum > 0
          and not target_attribute.attisdropped
      ) = array['display_name']::text[]
      and explicit_trigger.tgnargs = 0
      and octet_length(explicit_trigger.tgargs) = 0
      and explicit_trigger.tgname collate "C"
        < general_trigger.tgname collate "C"
  ) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 verification failed: explicit display trigger mismatch';
  end if;

  if (
    select count(*)
    from (values
      ('public.access_ticket_types'::regclass, 'display_name', 'text'::regtype, true),
      ('public.access_ticket_types'::regclass, 'event_product_code', 'text'::regtype, false),
      ('public.access_ticket_types'::regclass, 'commercial_batch_code', 'text'::regtype, false),
      ('public.access_ticket_types'::regclass, 'sales_activation_mode', 'text'::regtype, false),
      ('public.access_ticket_types'::regclass, 'sales_start_at', 'timestamptz'::regtype, false),
      ('public.access_ticket_types'::regclass, 'sales_end_at', 'timestamptz'::regtype, false),
      ('public.access_order_items'::regclass, 'source_type', 'text'::regtype, true),
      ('public.access_order_items'::regclass, 'local_id', 'uuid'::regtype, false),
      ('public.access_order_items'::regclass, 'event_id', 'uuid'::regtype, false),
      ('public.access_order_items'::regclass, 'event_product_code_snapshot', 'text'::regtype, false),
      ('public.access_order_items'::regclass, 'commercial_batch_code_snapshot', 'text'::regtype, false),
      ('public.access_order_items'::regclass, 'stock_units', 'integer'::regtype, true),
      ('public.access_entries'::regclass, 'source_type', 'text'::regtype, true),
      ('public.access_entries'::regclass, 'local_id', 'uuid'::regtype, false),
      ('public.access_entries'::regclass, 'event_id', 'uuid'::regtype, false)
    ) as expected(relation_id, column_name, type_id, required_not_null)
    join pg_attribute as attribute_row
      on attribute_row.attrelid = expected.relation_id
      and attribute_row.attname = expected.column_name
      and attribute_row.atttypid = expected.type_id
      and attribute_row.attnotnull = expected.required_not_null
      and attribute_row.attidentity = ''
      and attribute_row.attgenerated = ''
      and attribute_row.attnum > 0
      and not attribute_row.attisdropped
    left join pg_attrdef as default_row
      on default_row.adrelid = attribute_row.attrelid
      and default_row.adnum = attribute_row.attnum
    where default_row.oid is null
  ) <> 15 then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 verification failed: column catalog mismatch';
  end if;

  if (
    select count(*)
    from pg_index as index_row
    join pg_class as index_relation on index_relation.oid = index_row.indexrelid
    where index_relation.relnamespace = 'public'::regnamespace
      and index_relation.relname in (
        'idx_access_order_items_event_order_id',
        'idx_access_order_items_event_ticket_type_id',
        'idx_access_entries_event_order_item_id',
        'idx_access_entries_event_order_id',
        'idx_access_entries_event_ticket_type_id',
        'idx_access_entries_event_status_checkin_created_at'
      )
      and index_row.indisvalid
      and index_row.indisready
      and index_row.indpred is not null
      and pg_get_indexdef(index_row.indexrelid) like '% USING btree (event_id, %'
  ) <> 6 then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 verification failed: supporting index mismatch';
  end if;

  if (
    select count(*)
    from (values
      ('public.access_ticket_types'::regclass,
        'access_ticket_types_event_contract_guard',
        'public.guard_access_ticket_types_event_contract()'::regprocedure),
      ('public.access_order_items'::regclass,
        'access_order_items_derive_scope_snapshots',
        'public.derive_access_order_item_scope_snapshots()'::regprocedure),
      ('public.access_entries'::regclass,
        'access_entries_derive_scope',
        'public.derive_access_entry_scope()'::regprocedure)
    ) as expected(relation_id, trigger_name, function_id)
    join pg_trigger as trigger_row
      on trigger_row.tgrelid = expected.relation_id
      and trigger_row.tgname = expected.trigger_name
      and trigger_row.tgfoid = expected.function_id
      and not trigger_row.tgisinternal
      and trigger_row.tgenabled = 'O'
      and trigger_row.tgtype = 23
  ) <> 3 then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 verification failed: trigger binding mismatch';
  end if;

  select count(*) into v_function_count
  from pg_proc
  where oid in (
    'public.guard_access_ticket_types_event_contract()'::regprocedure,
    'public.derive_access_order_item_scope_snapshots()'::regprocedure,
    'public.derive_access_entry_scope()'::regprocedure
  )
    and proowner = 'postgres'::regrole
    and prosecdef
    and exists (
      select 1
      from unnest(coalesce(proconfig, array[]::text[])) as config(setting)
      where config.setting in ('search_path=', 'search_path=""')
    );

  if v_function_count <> 3 then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 verification failed: privileged helper security mismatch';
  end if;

  if not exists (
    select 1
    from pg_proc as helper
    join pg_roles as owner_row on owner_row.oid = helper.proowner
    join pg_language as language_row on language_row.oid = helper.prolang
    where helper.oid
      = 'public.guard_access_ticket_types_explicit_display_assignment()'::regprocedure
      and helper.pronamespace = 'public'::regnamespace
      and helper.pronargs = 0
      and pg_get_function_identity_arguments(helper.oid) = ''
      and helper.prokind = 'f'
      and helper.prorettype = 'trigger'::regtype
      and language_row.lanname = 'plpgsql'
      and not helper.prosecdef
      and owner_row.rolname = 'postgres'
      and cardinality(helper.proconfig) = 1
      and exists (
        select 1
        from unnest(helper.proconfig) as config(setting)
        where config.setting in ('search_path=', 'search_path=""')
      )
      and not has_function_privilege('anon', helper.oid, 'EXECUTE')
      and not has_function_privilege('authenticated', helper.oid, 'EXECUTE')
      and not has_function_privilege('service_role', helper.oid, 'EXECUTE')
      and (
        select count(*)
        from aclexplode(coalesce(
          helper.proacl, acldefault('f', helper.proowner)
        )) as privilege_row
        where privilege_row.grantee = helper.proowner
          and privilege_row.privilege_type = 'EXECUTE'
          and not privilege_row.is_grantable
      ) = 1
      and not exists (
        select 1
        from aclexplode(coalesce(
          helper.proacl, acldefault('f', helper.proowner)
        )) as privilege_row
        where privilege_row.grantee <> helper.proowner
          or privilege_row.privilege_type <> 'EXECUTE'
      )
  ) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 verification failed: explicit display helper security mismatch';
  end if;

  if has_function_privilege(
    'anon',
    'public.guard_access_ticket_types_explicit_display_assignment()',
    'EXECUTE'
  )
    or has_function_privilege(
      'authenticated',
      'public.guard_access_ticket_types_explicit_display_assignment()',
      'EXECUTE'
    )
    or has_function_privilege(
      'service_role',
      'public.guard_access_ticket_types_explicit_display_assignment()',
      'EXECUTE'
    )
    or has_function_privilege('anon', 'public.guard_access_ticket_types_event_contract()', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.guard_access_ticket_types_event_contract()', 'EXECUTE')
    or has_function_privilege('service_role', 'public.guard_access_ticket_types_event_contract()', 'EXECUTE')
    or has_function_privilege('anon', 'public.derive_access_order_item_scope_snapshots()', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.derive_access_order_item_scope_snapshots()', 'EXECUTE')
    or has_function_privilege('service_role', 'public.derive_access_order_item_scope_snapshots()', 'EXECUTE')
    or has_function_privilege('anon', 'public.derive_access_entry_scope()', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.derive_access_entry_scope()', 'EXECUTE')
    or has_function_privilege('service_role', 'public.derive_access_entry_scope()', 'EXECUTE') then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 verification failed: helper execution is exposed';
  end if;

  if exists (
    select 1
    from pg_class
    where oid in (
      'public.access_ticket_types'::regclass,
      'public.access_order_items'::regclass,
      'public.access_entries'::regclass
    )
      and not relrowsecurity
  )
  or exists (
    select 1
    from pg_policy
    where polrelid in (
      'public.access_ticket_types'::regclass,
      'public.access_order_items'::regclass,
      'public.access_entries'::regclass
    )
  ) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 verification failed: RLS or policy boundary changed';
  end if;

  if exists (
    select 1
    from (values ('anon'), ('authenticated')) as client(role_name)
    cross join (values
      ('public.access_ticket_types'),
      ('public.access_order_items'),
      ('public.access_entries')
    ) as target(relation_name)
    cross join (values
      ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'),
      ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')
    ) as checked(privilege_name)
    where has_table_privilege(
      client.role_name,
      target.relation_name,
      checked.privilege_name
    )
  )
  or exists (
    select 1
    from (values
      ('public.access_ticket_types', 'SELECT', true),
      ('public.access_ticket_types', 'INSERT', true),
      ('public.access_ticket_types', 'UPDATE', true),
      ('public.access_ticket_types', 'DELETE', true),
      ('public.access_ticket_types', 'TRUNCATE', false),
      ('public.access_ticket_types', 'REFERENCES', false),
      ('public.access_ticket_types', 'TRIGGER', false),
      ('public.access_ticket_types', 'MAINTAIN', false),
      ('public.access_order_items', 'SELECT', true),
      ('public.access_order_items', 'INSERT', false),
      ('public.access_order_items', 'UPDATE', false),
      ('public.access_order_items', 'DELETE', false),
      ('public.access_order_items', 'TRUNCATE', false),
      ('public.access_order_items', 'REFERENCES', false),
      ('public.access_order_items', 'TRIGGER', false),
      ('public.access_order_items', 'MAINTAIN', false),
      ('public.access_entries', 'SELECT', true),
      ('public.access_entries', 'INSERT', true),
      ('public.access_entries', 'UPDATE', true),
      ('public.access_entries', 'DELETE', true),
      ('public.access_entries', 'TRUNCATE', false),
      ('public.access_entries', 'REFERENCES', false),
      ('public.access_entries', 'TRIGGER', false),
      ('public.access_entries', 'MAINTAIN', false)
    ) as expected(relation_name, privilege_name, allowed)
    where has_table_privilege(
      'service_role', expected.relation_name, expected.privilege_name
    ) <> expected.allowed
  )
  or exists (
    select 1 from pg_attribute
    where attrelid in (
      'public.access_ticket_types'::regclass,
      'public.access_order_items'::regclass,
      'public.access_entries'::regclass
    )
      and attnum > 0 and not attisdropped and attacl is not null
  ) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 verification failed: table ACL boundary changed';
  end if;

  if to_regclass('public.access_order_fulfillment_authorizations') is not null
    or exists (
      select 1 from pg_attribute
      where attrelid = 'public.access_orders'::regclass
        and attname in ('item_set_revision', 'authorized_item_set_revision')
        and attnum > 0 and not attisdropped
    ) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 verification failed: later-slice artifact detected';
  end if;
end;
$$;

-- Final accepted external-child structural recheck.
-- Recheck the accepted external-child structure after all Migration 050 work.
-- The transaction still holds SHARE ROW EXCLUSIVE on stock reservations, so
-- concurrent predecessor column, FK, or CHECK DDL cannot cross this boundary.
do $migration_050_external_child_final_structure$
declare
  v_external_child_column_match_count bigint;
  v_external_child_required_not_null_match_count bigint;
  v_external_child_fk_match_count bigint;
  v_external_child_quantity_check_match_count bigint;
begin
  with expected(
    column_name,
    type_id,
    formatted_type,
    type_modifier,
    required_not_null,
    default_present,
    default_expression,
    identity_kind,
    generated_kind,
    collation_id
  ) as (
    values
      ('order_item_id', 2950::oid, 'uuid', -1, true, false, null::text,
        ''::"char", ''::"char", 0::oid),
      ('order_id', 2950::oid, 'uuid', -1, true, false, null::text,
        ''::"char", ''::"char", 0::oid),
      ('access_ticket_type_id', 2950::oid, 'uuid', -1, true, false, null::text,
        ''::"char", ''::"char", 0::oid),
      ('quantity', 23::oid, 'integer', -1, true, false, null::text,
        ''::"char", ''::"char", 0::oid)
  )
  select
    count(*) filter (where
      attribute_row.attnum > 0
      and not attribute_row.attisdropped
      and attribute_row.atttypid = expected.type_id
      and pg_catalog.format_type(
        attribute_row.atttypid,
        attribute_row.atttypmod
      ) = expected.formatted_type
      and attribute_row.atttypmod = expected.type_modifier
      and attribute_row.attnotnull = expected.required_not_null
      and attribute_row.attidentity = expected.identity_kind
      and attribute_row.attgenerated = expected.generated_kind
      and attribute_row.attcollation = expected.collation_id
      and (
        (not expected.default_present and default_row.oid is null)
        or (
          expected.default_present
          and default_row.oid is not null
          and pg_catalog.pg_get_expr(
            default_row.adbin,
            default_row.adrelid,
            true
          ) = expected.default_expression
        )
      )
    ),
    count(*) filter (where
      attribute_row.attnum > 0
      and not attribute_row.attisdropped
      and attribute_row.attnotnull = expected.required_not_null
    )
  into
    v_external_child_column_match_count,
    v_external_child_required_not_null_match_count
  from expected
  left join pg_catalog.pg_attribute as attribute_row
    on attribute_row.attrelid = 'public.access_stock_reservations'::regclass
    and attribute_row.attname = expected.column_name
  left join pg_catalog.pg_attrdef as default_row
    on default_row.adrelid = attribute_row.attrelid
    and default_row.adnum = attribute_row.attnum;

  with expected(
    constraint_name,
    child_columns,
    parent_columns
  ) as (
    values
      (
        'access_stock_reservations_order_item_alignment_fk',
        array['order_item_id', 'order_id', 'access_ticket_type_id']::text[],
        array['id', 'order_id', 'access_ticket_type_id']::text[]
      ),
      (
        'access_stock_reservations_order_item_quantity_fk',
        array['order_item_id', 'quantity']::text[],
        array['id', 'quantity']::text[]
      )
  )
  select count(*)
  into v_external_child_fk_match_count
  from expected
  join pg_catalog.pg_constraint as constraint_row
    on constraint_row.conname = expected.constraint_name
    and constraint_row.connamespace = 'public'::regnamespace
    and constraint_row.conrelid
      = 'public.access_stock_reservations'::regclass
    and constraint_row.confrelid = 'public.access_order_items'::regclass
    and constraint_row.contype = 'f'
    and constraint_row.confmatchtype = 's'
    and constraint_row.confupdtype = 'a'
    and constraint_row.confdeltype = 'r'
    and constraint_row.convalidated
    and not constraint_row.condeferrable
    and not constraint_row.condeferred
    and constraint_row.conparentid = 0
    and constraint_row.conislocal
    and constraint_row.coninhcount = 0
    and expected.child_columns = (
      select pg_catalog.array_agg(
        attribute_row.attname::text order by key_column.ordinality
      )
      from pg_catalog.unnest(constraint_row.conkey)
        with ordinality as key_column(attribute_number, ordinality)
      join pg_catalog.pg_attribute as attribute_row
        on attribute_row.attrelid = constraint_row.conrelid
        and attribute_row.attnum = key_column.attribute_number
    )
    and expected.parent_columns = (
      select pg_catalog.array_agg(
        attribute_row.attname::text order by key_column.ordinality
      )
      from pg_catalog.unnest(constraint_row.confkey)
        with ordinality as key_column(attribute_number, ordinality)
      join pg_catalog.pg_attribute as attribute_row
        on attribute_row.attrelid = constraint_row.confrelid
        and attribute_row.attnum = key_column.attribute_number
    );

  select count(*)
  into v_external_child_quantity_check_match_count
  from pg_catalog.pg_constraint as constraint_row
  join pg_catalog.pg_attribute as quantity_attribute
    on quantity_attribute.attrelid = constraint_row.conrelid
    and quantity_attribute.attname = 'quantity'
    and quantity_attribute.attnum > 0
    and not quantity_attribute.attisdropped
  where constraint_row.connamespace = 'public'::regnamespace
    and constraint_row.conrelid
      = 'public.access_stock_reservations'::regclass
    and constraint_row.conname
      = 'access_stock_reservations_quantity_positive_chk'
    and constraint_row.contype = 'c'
    and constraint_row.convalidated
    and not constraint_row.condeferrable
    and not constraint_row.condeferred
    and not constraint_row.connoinherit
    and constraint_row.conparentid = 0
    and constraint_row.conislocal
    and constraint_row.coninhcount = 0
    and constraint_row.conkey
      = array[quantity_attribute.attnum]::smallint[]
    and constraint_row.conbin is not null
    and pg_catalog.pg_get_constraintdef(constraint_row.oid, true)
      = 'CHECK (quantity > 0)';

  if v_external_child_column_match_count <> 4
    or v_external_child_required_not_null_match_count <> 4
    or v_external_child_fk_match_count <> 2
    or v_external_child_quantity_check_match_count <> 1 then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 verification failed: accepted external-child structure changed',
      detail = pg_catalog.format(
        'column_matches=%s,required_not_null_matches=%s,accepted_fk_matches=%s,quantity_check_matches=%s,expected_columns=4,expected_required_not_null=4,expected_fks=2,expected_quantity_checks=1',
        v_external_child_column_match_count,
        v_external_child_required_not_null_match_count,
        v_external_child_fk_match_count,
        v_external_child_quantity_check_match_count
      );
  end if;
end;
$migration_050_external_child_final_structure$;

-- Recheck every relied predecessor function as the final semantic assertion.
-- The transaction still owns the common installation advisory lock here.
-- The controlled DDL window remains required until commit; nonparticipants are not blocked.
do $$
begin
  if not (
    select count(*) = 4
      and count(distinct helper.oid) = 4
    from (values
      (
        'public.create_access_paid_checkout(text,uuid,uuid,date,jsonb,jsonb,text,text,integer)',
        'p_source_type text, p_local_id uuid, p_event_id uuid, p_access_date date, p_buyer jsonb, p_items jsonb, p_provider text, p_provider_operation text, p_reservation_ttl_seconds integer',
        'jsonb'::regtype,
        9,
        true,
        '39fe960c70d4f6dff79aa4910f913762831745191f4c6634e77a987b327123ad',
        '[
          ["postgres", "postgres", "EXECUTE", false],
          ["service_role", "postgres", "EXECUTE", false]
        ]'::jsonb
      ),
      (
        'public.guard_access_order_items_frozen()',
        '',
        'trigger'::regtype,
        0,
        false,
        '5f188496b3014f8c52f86fe1bddf5fda9228aa0a4d52e5e95086d0edd626aeed',
        '[["postgres", "postgres", "EXECUTE", false]]'::jsonb
      ),
      (
        'public.guard_access_entries_fulfilled()',
        '',
        'trigger'::regtype,
        0,
        false,
        '085012c3283c678e75cec72956f613790036a9a6c604f204a71ec6ba42d35fcf',
        '[["postgres", "postgres", "EXECUTE", false]]'::jsonb
      ),
      (
        'public.reconcile_access_order_fulfillment(uuid,uuid,uuid,bigint)',
        'p_order_id uuid, p_payment_attempt_id uuid, p_reconcile_lease_token uuid, p_reconcile_lease_epoch bigint',
        'jsonb'::regtype,
        4,
        true,
        '8629fb4ce091ac106062e199cb3b9b95151b0c82aa336383969d582fbd55a47e',
        '[
          ["postgres", "postgres", "EXECUTE", false],
          ["service_role", "postgres", "EXECUTE", false]
        ]'::jsonb
      )
    ) as expected(
      identity,
      identity_arguments,
      return_type,
      argument_count,
      service_role_execute,
      definition_fingerprint,
      effective_acl
    )
    join pg_catalog.pg_proc as helper
      on helper.oid = pg_catalog.to_regprocedure(expected.identity)
    join pg_catalog.pg_language as language_row
      on language_row.oid = helper.prolang
    join pg_catalog.pg_roles as owner_row
      on owner_row.oid = helper.proowner
    where helper.pronamespace = 'public'::regnamespace
      and helper.prokind = 'f'
      and helper.pronargs = expected.argument_count
      and pg_catalog.pg_get_function_identity_arguments(helper.oid)
        = expected.identity_arguments
      and helper.prorettype = expected.return_type
      and language_row.lanname = 'plpgsql'
      and helper.provolatile = 'v'
      and helper.proparallel = 'u'
      and not helper.proisstrict
      and not helper.proleakproof
      and not helper.proretset
      and helper.prosecdef
      and owner_row.rolname = 'postgres'
      and helper.proconfig = array['search_path=public, pg_temp']::text[]
      and not pg_catalog.has_function_privilege('anon', helper.oid, 'EXECUTE')
      and not pg_catalog.has_function_privilege(
        'authenticated', helper.oid, 'EXECUTE'
      )
      and pg_catalog.has_function_privilege(
        'service_role', helper.oid, 'EXECUTE'
      ) = expected.service_role_execute
      and (
        select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(
          case
            when privilege_row.grantee = 0 then 'PUBLIC'
            else grantee_role.rolname
          end,
          grantor_role.rolname,
          privilege_row.privilege_type,
          privilege_row.is_grantable
        ) order by
          case
            when privilege_row.grantee = 0 then 'PUBLIC'
            else grantee_role.rolname
          end,
          grantor_role.rolname,
          privilege_row.privilege_type,
          privilege_row.is_grantable), '[]'::jsonb)
        from pg_catalog.aclexplode(coalesce(
          helper.proacl,
          pg_catalog.acldefault('f', helper.proowner)
        )) as privilege_row
        left join pg_catalog.pg_roles as grantee_role
          on grantee_role.oid = privilege_row.grantee
        join pg_catalog.pg_roles as grantor_role
          on grantor_role.oid = privilege_row.grantor
      ) = expected.effective_acl
      and pg_catalog.encode(
        pg_catalog.sha256(pg_catalog.convert_to(
          pg_catalog.pg_get_functiondef(helper.oid),
          'UTF8'
        )),
        'hex'
      ) = expected.definition_fingerprint
  ) then
    raise exception using
      errcode = '55000',
      message = 'Migration 050 final verification failed: predecessor function behavior identity changed';
  end if;
end;
$$;

commit;
