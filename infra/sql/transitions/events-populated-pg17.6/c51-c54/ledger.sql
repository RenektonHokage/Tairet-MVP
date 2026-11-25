SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='120s';
SET LOCAL search_path=pg_catalog,public;
DO $operator$ BEGIN
 IF session_user<>'postgres' OR current_user<>'postgres' OR current_setting('server_version_num')<>'170006'
    OR current_setting('transaction_isolation')<>'read committed' OR current_setting('server_encoding')<>'UTF8' THEN
   RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Unqualified ledger executor or transaction';
 END IF;
END;$operator$;
SELECT pg_catalog.pg_advisory_xact_lock(1163284052,1229869908);
LOCK TABLE supabase_migrations.schema_migrations IN SHARE ROW EXCLUSIVE MODE;
CREATE TEMP TABLE events_prior_ledger ON COMMIT DROP AS
SELECT version,to_jsonb(m) AS original FROM supabase_migrations.schema_migrations m;
DO $ledger_entry$
BEGIN
 IF EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE coalesce(cardinality(statements),0)=0)
    OR EXISTS(SELECT FROM pg_temp.events_prior_ledger WHERE version='__VERSION__' OR original->>'name'='__NAME__')
    OR EXISTS(SELECT FROM pg_namespace WHERE nspname IN ('access_transition_history','access_bancard_evidence'))
    OR (SELECT jsonb_agg(jsonb_build_array(version,original->>'name') ORDER BY version COLLATE "C")
           FROM pg_temp.events_prior_ledger) IS DISTINCT FROM '__LEDGER_ROWS__'::jsonb THEN
   RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Unexpected populated ledger, conflicting transition or reconciliation installation';
 END IF;
END;$ledger_entry$;
