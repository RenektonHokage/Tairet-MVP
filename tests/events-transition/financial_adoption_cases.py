"""Acceptance checks on the populated, synthetic PG17.6 cut after the callback adapter."""

from hashlib import sha256


SOURCES = (
    "access_orders", "payment_attempts", "access_order_items", "access_ticket_types",
    "access_stock_limits", "access_stock_reservations", "access_entries",
    "access_order_fulfillments", "access_order_fulfillment_authorizations",
    "access_checkout_idempotency_keys", "access_email_delivery_attempts",
    "access_email_delivery_admissions", "access_activity_events",
    "access_reconciliation_cases", "access_refund_cases",
)


def snapshot(db):
    # The small corpus fits in memory. Original payloads and entry tokens stay inside PG.
    projections = (
        f"""SELECT '{table}', count(*)::text,
                   encode(sha256(convert_to(coalesce(
                     jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text COLLATE "C"),
                     '[]'::jsonb)::text, 'UTF8')), 'hex')
            FROM public.{table} t"""
        for table in SOURCES
    )
    rows = db.query(" UNION ALL ".join(projections) + " ORDER BY 1")
    return sha256("\n".join("|".join(row) for row in rows).encode()).hexdigest()


def expect(db, label, sql):
    if db.query(sql) != [["t"]]:
        raise AssertionError(label)


SUBJECT = """
CREATE TEMP TABLE financial_adoption_subject ON COMMIT DROP AS
SELECT o.id AS oid, p.id AS pid, o.fulfillment_authorization_id AS aid, o.public_ref,
       p.callback_payload AS callback, p.provider_attempt_ref AS ref, p.provider_transaction_id AS stored_id,
       encode(sha256(convert_to(p.request_payload#>>'{payload,public_key}', 'UTF8')), 'hex') AS merchant,
       (SELECT q.id FROM public.payment_attempts q WHERE q.order_id<>o.id AND q.status='approved'
        ORDER BY q.id LIMIT 1) AS other_pid,
       (SELECT count(*) FROM public.access_entries e WHERE e.order_id=o.id) AS entries
FROM public.access_orders o
JOIN public.payment_attempts p ON p.order_id=o.id
WHERE o.source_type='local' AND o.status='paid' AND p.status='approved'
  AND p.last_error IS NOT NULL AND p.manual_review_reason IS NOT NULL
"""

QUALIFIED = """
SELECT count(*)=1 FROM pg_temp.financial_adoption_subject s
JOIN public.access_orders o ON o.id=s.oid
JOIN public.payment_attempts p ON p.id=s.pid AND p.order_id=s.oid
JOIN public.access_order_fulfillments f ON f.order_id=s.oid AND f.authorization_id=s.aid
JOIN public.access_order_fulfillment_authorizations a ON a.authorization_id=s.aid AND a.order_id=s.oid
WHERE a.payment_attempt_id=p.id AND f.approved_payment_attempt_id=p.id
  AND o.payment_required AND o.order_source='electronic_checkout'
  AND o.local_id IS NOT NULL AND o.event_id IS NULL
  AND a.authorized_item_set_revision=o.item_set_revision
  AND o.authorized_item_set_revision=o.item_set_revision
  AND (p.source_type,p.local_id,p.event_id,p.access_date,p.amount_gs,p.currency)
      IS NOT DISTINCT FROM (o.source_type,o.local_id,o.event_id,o.access_date,o.amount_gs,o.currency)
  AND p.provider='bancard' AND p.provider_operation='single_buy'
  AND p.provider_response_code='00' AND isfinite(p.confirmed_at)
  AND s.callback @> '{"response":"S","response_code":"00"}'
  AND s.callback->>'shop_process_id'=s.ref AND s.callback->>'amount'=p.provider_amount_text
  AND p.provider_amount_text=o.amount_gs::text||'.00' AND s.callback->>'currency'=o.currency
  AND s.merchant IS NOT NULL
  AND s.other_pid IS NOT NULL
  AND (SELECT count(*) FROM public.payment_attempts WHERE order_id=s.oid AND status='approved')=1
  AND a.authorized_total_amount_minor=o.amount_gs AND a.authorized_currency=o.currency
  AND a.authorized_expected_entry_count=s.entries AND s.entries>0
  AND f.issuance_status='complete' AND f.issued_entries=s.entries AND f.expected_entries=s.entries
  AND f.email_status='sent' AND f.email_sent_at IS NOT NULL AND f.reconcile_lease_token IS NULL
  AND EXISTS (SELECT FROM public.access_entries WHERE order_id=s.oid AND checkin_status='used')
  AND NOT EXISTS (SELECT FROM public.access_entries WHERE order_id=s.oid
                  AND (email_status IS DISTINCT FROM 'sent' OR email_sent_at IS NULL))
  AND EXISTS (SELECT FROM public.access_stock_reservations WHERE order_id=s.oid)
  AND NOT EXISTS (SELECT FROM public.access_stock_reservations WHERE order_id=s.oid AND status<>'consumed')
  AND NOT EXISTS (SELECT FROM public.access_email_delivery_attempts WHERE order_id=s.oid)
  AND NOT EXISTS (SELECT FROM public.access_email_delivery_admissions WHERE order_id=s.oid)
"""

# Use the same frozen message on each real RPC. Only intentional business rejections
# are trapped. A broken signature, missing table/function or generic RPC error fails.
CALLBACK = """
CREATE FUNCTION pg_temp.financial_callback(route text, body jsonb, scalar_overrides jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $case$
DECLARE merchant_hash text; fields jsonb := body || scalar_overrides;
BEGIN
  CASE route
    WHEN 'confirm' THEN
      RETURN public.confirm_bancard_access_payment(
        fields->>'shop_process_id', fields->>'amount', fields->>'currency', fields->>'response',
        fields->>'response_code', fields->>'response_details', fields->>'response_description',
        fields->>'authorization_number', fields->>'ticket_number', body);
    WHEN 'readback' THEN
      RETURN public.read_access_bancard_callback_state(body->>'shop_process_id',body);
    WHEN 'bound_confirm', 'bound_readback' THEN
      SELECT merchant INTO STRICT merchant_hash FROM pg_temp.financial_adoption_subject;
      RETURN public.process_bound_access_bancard_callback('staging',merchant_hash,body,route='bound_readback');
    ELSE RAISE EXCEPTION 'Unknown test route';
  END CASE;
EXCEPTION WHEN SQLSTATE '55000' OR SQLSTATE '22023' THEN
  RETURN jsonb_build_object('ok',false,'test_sqlstate',SQLSTATE);
END;
$case$
"""

MISMATCHES = {
    "amount": "((callback->>'amount')::numeric + 1)::text",
    "currency": "'USD'::text",
    "response_code": "'05'::text",
    "response": "'N'::text",
    "ticket_number": "coalesce(callback->>'ticket_number','')||'-different'",
    "authorization_number": "coalesce(callback->>'authorization_number','')||'-different'",
}

BUSINESS_REJECTION = """r->'ok'='false'::jsonb AND (
    r->>'test_sqlstate' IN ('55000','22023') OR
    (nullif(r#>>'{error,code}','') IS NOT NULL AND
     r#>>'{error,code}' NOT IN ('internal_error','concurrency_conflict','payment_attempt_not_found')))"""


def verify_issuance_drift(db):
    """A gap in the synthetic history cannot mint a replacement or use ordinary confirmation."""
    db.query("SAVEPOINT financial_drift")
    try:
        db.query("RESET ROLE")
        db.query("""
            CREATE FUNCTION pg_temp.remove_one_synthetic_entry() RETURNS integer
            LANGUAGE plpgsql AS $control$
            DECLARE changed integer;
            BEGIN
              DELETE FROM public.access_entries WHERE id=(
                SELECT e.id FROM public.access_entries e JOIN pg_temp.financial_adoption_subject s
                  ON s.oid=e.order_id WHERE e.checkin_status='used' ORDER BY e.id LIMIT 1);
              GET DIAGNOSTICS changed=ROW_COUNT;
              IF changed<>1 THEN RAISE EXCEPTION 'Expected one synthetic used entry'; END IF;
              RETURN changed;
            EXCEPTION WHEN SQLSTATE '55000' OR foreign_key_violation OR check_violation THEN
              RETURN 0;
            END;
            $control$
        """)
        changed = db.query("SELECT pg_temp.remove_one_synthetic_entry()")
        if changed == [["0"]]:
            return 0  # The database itself protected the complete history.
        if changed != [["1"]]:
            raise AssertionError("Unproven issuance drift control")
        expect(db, "one synthetic entry absent", """
            SELECT (SELECT count(*) FROM public.access_entries WHERE order_id=s.oid)=s.entries-1
            FROM pg_temp.financial_adoption_subject s
        """)
        damaged = snapshot(db)
        db.query("SET LOCAL ROLE service_role")
        for path in ("confirm", "bound_confirm", "readback", "bound_readback"):
            rejected = BUSINESS_REJECTION
            if path.endswith("readback"):
                rejected = f"(({rejected}) OR r @> '{{\"ok\":true,\"status\":\"UNPROVEN\"}}')"
            expect(db, f"{path} on incomplete original issuance", f"""
                SELECT {rejected} FROM pg_temp.financial_adoption_subject s
                CROSS JOIN LATERAL pg_temp.financial_callback('{path}',s.callback) r
            """)
        db.query("""
            DO $no_repair$
            DECLARE receipt jsonb;
            BEGIN
              BEGIN
                SELECT public.issue_access_entries_for_paid_order(oid,pid) INTO STRICT receipt
                FROM pg_temp.financial_adoption_subject;
              EXCEPTION WHEN SQLSTATE '55000' OR SQLSTATE '22023' THEN RETURN;
              END;
              IF receipt->'ok' IS DISTINCT FROM 'false'::jsonb
                 OR coalesce(receipt#>>'{error,code}','') IN
                    ('','internal_error','concurrency_conflict','payment_attempt_not_found') THEN
                RAISE EXCEPTION 'Missing historical entry did not receive a business rejection';
              END IF;
            END;
            $no_repair$
        """)
        db.query("RESET ROLE")
        if snapshot(db) != damaged:
            raise AssertionError("A replay modified the incomplete synthetic history")
        return 1
    finally:
        db.query("ROLLBACK TO SAVEPOINT financial_drift")
        db.query("RELEASE SAVEPOINT financial_drift")


def run(db, *, split_ids=False):
    """Exercise canonical and profile-bound RPCs. Revert the complete test transaction."""
    expect(db, "private PG17.6 rehearsal required", """
        SELECT current_setting('server_version_num')='170006'
           AND current_database() ~ '^ev(15|16)_'
           AND inet_server_addr() IN ('127.0.0.1'::inet,'::1'::inet)
    """)
    db.query("BEGIN")
    try:
        db.query(SUBJECT)
        expect(db, "exactly one paid Local with both diagnostics",
               "SELECT count(*)=1 FROM pg_temp.financial_adoption_subject")
        expect(db, "historical payment, authorization, issuance, use and delivery", QUALIFIED)
        identifier_check = ("nullif(btrim(stored_id),'') <> nullif(btrim(callback->>'ticket_number'),'')"
                            if split_ids else "stored_id IS NULL OR stored_id=callback->>'ticket_number'")
        expect(db, "fixture identifier class", "SELECT " + identifier_check + " FROM pg_temp.financial_adoption_subject")
        before = snapshot(db)
        expect(db, "no authority for new financial or fulfillment actions", """
            SELECT count(*)=5 AND bool_and((gate->'eligible') IS NOT DISTINCT FROM 'false'::jsonb)
            FROM pg_temp.financial_adoption_subject s
            CROSS JOIN unnest(ARRAY['AUTHORIZE_APPROVED','ISSUE','REPAIR','CLAIM_EMAIL','ADMIT_EMAIL']) phase
            CROSS JOIN LATERAL public.access_order_current_eligibility(s.oid,phase) gate
        """)
        db.query("GRANT SELECT ON pg_temp.financial_adoption_subject TO service_role")
        db.query(CALLBACK)
        db.query("GRANT EXECUTE ON FUNCTION pg_temp.financial_callback(text,jsonb,jsonb) TO service_role")
        # M051 increments the parent's payment_evidence_revision even for an unchanged P.
        db.query("SAVEPOINT identical_payment_write")
        db.query("SET LOCAL ROLE service_role")
        db.query("""
            DO $no_op$
            BEGIN
              UPDATE public.payment_attempts SET provider_response_code=provider_response_code
              WHERE id=(SELECT pid FROM pg_temp.financial_adoption_subject);
            EXCEPTION WHEN SQLSTATE '55000' OR insufficient_privilege THEN NULL;
            END;
            $no_op$
        """)
        db.query("RESET ROLE")
        if snapshot(db) != before:
            raise AssertionError("A same-value payment write invalidated the historical facts")
        db.query("ROLLBACK TO SAVEPOINT identical_payment_write")
        db.query("RELEASE SAVEPOINT identical_payment_write")
        db.query("SET LOCAL ROLE service_role")

        for path in ("confirm", "bound_confirm"):
            expect(db, f"approved idempotent {path}", f"""
                SELECT r @> '{{"ok":true,"status":"approved","outcome":"approved",
                               "idempotent":true,"manual_review":false,"retryable":false}}'
                   AND r->>'public_ref'=s.public_ref AND nullif(s.public_ref,'') IS NOT NULL
                   AND r->>'order_id'=s.oid::text AND r->>'payment_attempt_id'=s.pid::text
                FROM pg_temp.financial_adoption_subject s
                CROSS JOIN LATERAL pg_temp.financial_callback('{path}',s.callback) r
            """)
        for path in ("readback", "bound_readback"):
            expect(db, f"matching terminal {path}", f"""
                SELECT r=jsonb_build_object('ok',true,'status','MATCHING_CURRENT_TERMINAL_STATE',
                    'idempotent',true,'order_id',s.oid,'payment_attempt_id',s.pid,'provider_attempt_ref',s.ref,
                    'checkout_id',NULL,'dispatch_id',NULL,'checkout',NULL,'public_result',NULL,'error',NULL)
                FROM pg_temp.financial_adoption_subject s
                CROSS JOIN LATERAL pg_temp.financial_callback('{path}',s.callback) r
            """)
        # The HTTP handler calls issue even after an approved idempotent confirmation.
        expect(db, "existing complete issuance receipt", """
            SELECT r @> '{"ok":true,"status":"issued","delivery_authority":"durable",
                          "idempotent":true,"inserted_entries":0}'
               AND r->>'authorization_id'=s.aid::text AND r->>'order_id'=s.oid::text
               AND r->>'payment_attempt_id'=s.pid::text AND (r->>'total_entries')::bigint=s.entries
            FROM pg_temp.financial_adoption_subject s
            CROSS JOIN LATERAL public.issue_access_entries_for_paid_order(s.oid,s.pid) r
        """)
        expect(db, "attempt from a different subject cannot obtain the issuance receipt", """
            SELECT r->'ok'='false'::jsonb AND r#>>'{error,code}' IN
                ('payment_attempt_not_found','authorization_mismatch','payment_ineligible')
            FROM pg_temp.financial_adoption_subject s
            CROSS JOIN LATERAL public.issue_access_entries_for_paid_order(s.oid,s.other_pid) r
        """)
        conflicts = list(MISMATCHES.items())
        if split_ids:
            # The stored transaction ID cannot substitute for the bank ticket. Optional
            # descriptions in an otherwise valid replay must also belong to this receipt.
            conflicts.extend([("ticket_number", "s.stored_id"),
                              ("response_details", "'changed detail'::text"),
                              ("response_description", "'changed description'::text")])
        for key, changed_value in conflicts:
            for path in ("confirm", "bound_confirm", "readback", "bound_readback"):
                if path.endswith("readback"):
                    rejected = ("r @> '{\"ok\":true,\"status\":\"UNPROVEN\"}' "
                                "AND r->>'order_id'=s.oid::text AND r->>'payment_attempt_id'=s.pid::text")
                else:
                    rejected = BUSINESS_REJECTION
                expect(db, f"{path} must reject conflicting {key}", f"""
                    SELECT {rejected} FROM pg_temp.financial_adoption_subject s
                    CROSS JOIN LATERAL pg_temp.financial_callback(
                      '{path}',s.callback||jsonb_build_object('{key}',{changed_value})) r
                """)
            # The direct RPC has separate scalar arguments and a persisted callback document.
            expect(db, f"conflicting direct arguments for {key}", f"""
                SELECT count(*)=2 AND bool_and(coalesce(({BUSINESS_REJECTION}),false))
                FROM pg_temp.financial_adoption_subject s
                CROSS JOIN LATERAL (SELECT jsonb_build_object('{key}',{changed_value}) AS change) x
                CROSS JOIN LATERAL (VALUES (s.callback,x.change),
                    (s.callback||x.change,jsonb_build_object('{key}',s.callback->'{key}'))) a(body,fields)
                CROSS JOIN LATERAL pg_temp.financial_callback('confirm',a.body,a.fields) r
            """)
        expect(db, "direct reference disagrees with the callback document", f"""
            SELECT {BUSINESS_REJECTION} FROM pg_temp.financial_adoption_subject s
            CROSS JOIN LATERAL pg_temp.financial_callback('confirm',
                s.callback||jsonb_build_object('shop_process_id',s.ref||'-different'),s.callback) r
        """)

        expect(db, "direct email claim cannot create a new delivery", """
            SELECT r->'ok'='false'::jsonb AND r#>>'{error,code}' IN
                ('stale_lease','issuance_ineligible','payment_ineligible','authorization_mismatch')
            FROM pg_temp.financial_adoption_subject s
            CROSS JOIN LATERAL public.claim_access_email_delivery(s.oid,gen_random_uuid(),1,
                ARRAY(SELECT id FROM public.access_entries WHERE order_id=s.oid ORDER BY id),
                repeat('a',64),'financial-adoption-test','resend') r
        """)
        expect(db, "no underlying delivery for a fresh admission", """
            SELECT r->'ok'='false'::jsonb AND r#>>'{error,code}' IN
                ('delivery_identity_conflict','stale_lease','issuance_ineligible','payment_ineligible')
            FROM pg_temp.financial_adoption_subject s
            CROSS JOIN LATERAL (SELECT gen_random_uuid() AS delivery) d
            CROSS JOIN LATERAL public.admit_access_email_delivery(gen_random_uuid(),s.oid,d.delivery,1,
                1,gen_random_uuid(),1,repeat('a',64),'access-email-delivery/'||d.delivery::text) r
        """)

        # A batch can claim other eligible controls. Roll its transaction effects back separately.
        db.query("SAVEPOINT financial_batch")
        expect(db, "batch excludes the financial historical subject", """
            WITH batch AS MATERIALIZED (SELECT public.claim_access_fulfillment_batch(gen_random_uuid(),100,30) AS r)
            SELECT r->'ok'='true'::jsonb AND jsonb_typeof(r->'items')='array'
               AND NOT EXISTS (SELECT FROM jsonb_array_elements(r->'items') i WHERE i->>'order_id'=s.oid::text)
            FROM batch, pg_temp.financial_adoption_subject s
        """)
        expect(db, "no saved lease for the historical subject", """
            SELECT f.reconcile_lease_token IS NULL AND f.reconcile_lease_expires_at IS NULL
            FROM public.access_order_fulfillments f JOIN pg_temp.financial_adoption_subject s ON s.oid=f.order_id
        """)
        db.query("ROLLBACK TO SAVEPOINT financial_batch")
        drift_exercised = verify_issuance_drift(db)
        db.query("RESET ROLE")
        after = snapshot(db)
        if before != after:
            raise AssertionError("Financial acceptance changed original business rows")
        return {
            "qualified_terminal_orders": 1, "approved_replays": 2, "matching_terminal_readbacks": 2,
            "rejected_incompatible_callbacks_and_readbacks": 4 * len(conflicts),
            "rejected_direct_argument_disagreements": 2 * len(conflicts) + 1,
            "distinct_historical_identifiers": split_ids,
            "drifted_histories_exercised": drift_exercised, "drift_prevented_by_database": 1 - drift_exercised,
            "ineligible_new_action_phases": 5, "historical_leases": 0,
            "protected_source_tables": len(SOURCES), "before_sha256": before, "after_sha256": after,
        }
    finally:
        db.query("ROLLBACK")
