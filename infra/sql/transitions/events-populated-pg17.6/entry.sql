-- One application maintenance transaction. Keep financial ingress compatible while old writers drain.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';
SET LOCAL search_path = public, extensions;
DO $session$
BEGIN
  IF session_user <> 'postgres' OR current_user <> 'postgres'
     OR current_setting('server_version_num') <> '170006' OR current_setting('server_encoding') <> 'UTF8'
     OR current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Unqualified populated transition executor, version or isolation';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(1163284052,1229869908);
END
$session$;
-- Grab the predecessor source set before reading it. The 046 and 050 internal locks are preserved.
LOCK TABLE public.access_ticket_types, public.platform_admin_users, public.access_orders,
  public.payment_attempts, public.access_order_items, public.access_stock_limits,
  public.access_stock_reservations, public.access_entries, public.access_checkout_idempotency_keys
  IN SHARE ROW EXCLUSIVE MODE;
DO $entry$
DECLARE observed jsonb;
BEGIN
  SELECT to_jsonb(snapshot)-'read_only' INTO STRICT observed FROM (
__PREDECESSOR_QUERY__
  ) snapshot;
  IF observed IS DISTINCT FROM $expected$__PREDECESSOR_JSON__$expected$::jsonb THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Populated predecessor catalog differs';
  END IF;
  -- The sole existing member of the fifteen function names introduced or replaced by this prefix
  -- is the exact two-UUID issuer already checked in the catalog receipt. Include overloads.
  IF (SELECT count(*) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname IN (
    'access_core_entry_snapshot','claim_access_email_delivery','claim_access_fulfillment_batch','derive_access_entry_scope','derive_access_order_item_scope_snapshots','guard_access_email_delivery_attempts','guard_access_entries_fulfilled','guard_access_order_items_frozen','guard_access_ticket_types_event_contract','guard_access_ticket_types_explicit_display_assignment','issue_access_entries_for_paid_order','reconcile_access_order_fulfillment','record_access_email_delivery_outcome','record_access_email_preclaim_terminal_failure','release_access_fulfillment_lease')) <> 1 THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Unrecognized predecessor routine or overload';
  END IF;
  IF to_regclass('public.access_order_fulfillments') IS NOT NULL OR to_regclass('public.access_email_delivery_attempts') IS NOT NULL
     OR to_regclass('public.access_order_fulfillment_authorizations') IS NOT NULL
     OR EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid='public.access_orders'::regclass AND attname='fulfillment_authorization_id' AND NOT attisdropped) THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Partial or later Access transition';
  END IF;
  IF (SELECT count(*) FROM supabase_migrations.schema_migrations WHERE (version,name) IN (
      ('20260711062758','045_access_core_paid_checkin_operational_window'),
      ('20261119033453','bares_v1_050_add_bar_publication_e2498a664ac1'),
      ('20261119033525','bares_v1_051_add_bar_reservation_cancel_reason_7ac493341bbb'),
      ('20261120154820','052_add_club_catalog_visibility'))) <> 4
     OR EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations
                 WHERE name ~ '^(046|047|048|049|050|051|052|053|054|055)_access_' OR name='events_populated_pg176_to_c50') THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Migration ledger differs at the Access or protected vertical boundary';
  END IF;
  IF EXISTS (SELECT 1 FROM public.access_entries WHERE email_status NOT IN ('sent','not_sent')
                OR (email_status='sent') IS DISTINCT FROM (email_sent_at IS NOT NULL)) THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Unsettled legacy email evidence; keep old authority drained';
  END IF;
END
$entry$;

CREATE FUNCTION pg_temp.events_original_digest(rel regclass, original_columns text[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $digest$
DECLARE result jsonb;
BEGIN
  EXECUTE format('SELECT jsonb_build_array(count(*),encode(sha256(convert_to(coalesce(string_agg(h, '''' ORDER BY id), ''''),''UTF8'')),''hex''))
    FROM (SELECT r.id,encode(sha256(convert_to((SELECT jsonb_object_agg(k,to_jsonb(r)->k)
      FROM unnest($1) AS keys(k))::text,''UTF8'')),''hex'') h FROM %s AS r) hashed',rel)
    INTO STRICT result USING original_columns;
  RETURN result;
END
$digest$;
CREATE TEMP TABLE events_transition_originals ON COMMIT DROP AS
WITH tabs(rel) AS (VALUES ('public.access_ticket_types'::regclass),('public.access_orders'::regclass),
  ('public.access_order_items'::regclass),('public.access_entries'::regclass),('public.payment_attempts'::regclass),
  ('public.access_stock_limits'::regclass),('public.access_stock_reservations'::regclass),('public.access_checkout_idempotency_keys'::regclass)),
cols AS (SELECT rel,array_agg(a.attname::text ORDER BY a.attnum) original_columns FROM tabs
  JOIN pg_attribute a ON a.attrelid=rel AND a.attnum>0 AND NOT a.attisdropped GROUP BY rel)
SELECT rel,original_columns,pg_temp.events_original_digest(rel,original_columns) original_digest FROM cols;
