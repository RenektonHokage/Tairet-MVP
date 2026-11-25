"""Exercise the Local administrative mail hold on the populated loopback rehearsal."""
from contextlib import contextmanager
from hashlib import sha256
import json
from pathlib import Path
from typing import NamedTuple
from uuid import UUID, uuid4

from loopback_pg import DatabaseError


HOLD = "access_transition_history.email_holds"
RELEASE = "access_transition_history.release_email_hold"
REASON = "LOCAL_REVIEW_RELEASED"
PAYLOAD_HASH = sha256(b"synthetic-local-hold-control").hexdigest()
CUT = Path(__file__).resolve().parents[2] / "infra/sql/transitions/events-populated-pg17.6/c51-c54/cut.sql"


class Obligation(NamedTuple):
    order: UUID
    authorization: UUID
    payment: UUID
    generation: int


def obligation(db, order):
    rows = db.query(f"""
        SELECT order_id, authorization_id, approved_payment_attempt_id, email_generation
        FROM public.access_order_fulfillments WHERE order_id = '{order}'
    """)
    assert len(rows) == 1, "Expected one bound fulfillment"
    order, authorization, payment, generation = rows[0]
    return Obligation(UUID(order), UUID(authorization), UUID(payment), int(generation))


def held_subject(db):
    rows = db.query(f"""
        SELECT h.order_id
        FROM {HOLD} h
        JOIN public.access_orders o ON o.id = h.order_id
        JOIN public.access_order_fulfillments f ON f.order_id = o.id
        JOIN public.access_order_fulfillment_authorizations a
          ON a.order_id = o.id AND a.authorization_id = o.fulfillment_authorization_id
        WHERE o.source_type = 'local' AND o.status = 'paid'
          AND a.fulfillment_authorization_kind = 'APPROVED_PAYMENT'
          AND h.authorization_id = a.authorization_id AND f.authorization_id = a.authorization_id
          AND h.generation = f.email_generation AND f.approved_payment_attempt_id = a.payment_attempt_id
          AND isfinite(h.held_at) AND h.released_at IS NULL
          AND h.released_by IS NULL AND h.release_reason IS NULL
          AND f.issuance_status = 'complete' AND f.issuance_review_status = 'none'
          AND f.expected_entries = f.issued_entries AND f.issued_entries > 0
          AND f.email_status = 'pending' AND f.reconcile_lease_epoch = 0
          AND f.email_next_attempt_at IS NOT NULL AND f.email_next_attempt_at <= clock_timestamp()
          AND num_nonnulls(f.reconcile_lease_token, f.reconcile_lease_expires_at, f.email_sent_at,
                           f.email_last_error_code, f.email_last_error_at, f.email_provider_message_id,
                           f.email_preclaim_terminal_request_hash) = 0
          AND (SELECT count(*) FROM public.access_entries e WHERE e.order_id = o.id
               AND e.status = 'issued' AND e.checkin_status = 'used' AND e.used_at IS NOT NULL
               AND e.email_status = 'not_sent' AND e.email_sent_at IS NULL) = f.issued_entries
          AND NOT EXISTS (SELECT FROM public.access_email_delivery_attempts WHERE order_id = o.id)
          AND NOT EXISTS (SELECT FROM public.access_email_delivery_admissions WHERE order_id = o.id)
    """)
    assert len(rows) == 1 and db.query(f"SELECT count(*) FROM {HOLD}") == [["1"]]
    return obligation(db, UUID(rows[0][0]))


def state(db, subject):
    # Compare original rows inside PostgreSQL. Only their digests leave the server.
    return db.query(f"""
        SELECT encode(sha256(convert_to(ROW(to_jsonb(o), to_jsonb(a), to_jsonb(f),
            (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM public.payment_attempts p
             WHERE p.order_id = o.id),
            (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM public.access_entries e
             WHERE e.order_id = o.id),
            (SELECT count(*) FROM public.access_email_delivery_attempts WHERE order_id = o.id),
            (SELECT count(*) FROM public.access_email_delivery_admissions WHERE order_id = o.id)
        )::text, 'UTF8')), 'hex'), encode(sha256(convert_to(to_jsonb(h)::text, 'UTF8')), 'hex')
        FROM public.access_orders o
        JOIN public.access_order_fulfillments f ON f.order_id = o.id
        JOIN public.access_order_fulfillment_authorizations a ON a.order_id = o.id
        JOIN {HOLD} h ON h.order_id = o.id WHERE o.id = '{subject.order}'
    """)[0]


@contextmanager
def rolled_back(db):
    db.query("BEGIN")
    try:
        yield
    finally:
        db.query("ROLLBACK")


def denied_sql(db, sql, states, message=None):
    db.query("SAVEPOINT refused_operation")
    try:
        db.query(sql)
    except DatabaseError as error:
        assert error.state in states, f"Unexpected SQLSTATE {error.state}"
        if message is not None:
            assert message in str(error), "Unexpected rejection of the historical class"
    else:
        raise AssertionError("Operation unexpectedly succeeded")
    finally:
        db.query("ROLLBACK TO SAVEPOINT refused_operation")
        db.query("RELEASE SAVEPOINT refused_operation")


def response(db, query):
    return json.loads(db.query(query)[0][0])


def denied_rpc(result, codes):
    assert result["ok"] is False and result["error"]["code"] in codes, (
        "Unexpected RPC verdict", result.get("status"), result.get("error", {}).get("code")
    )


def batch(db, token):
    result = response(db, f"SELECT public.claim_access_fulfillment_batch('{token}',100,300)")
    assert result["ok"] is True and result["claimed_count"] == len(result["items"])
    items = {UUID(item["order_id"]): item for item in result["items"]}
    assert len(items) == result["claimed_count"]
    return items


def claim_email(db, subject, token, epoch):
    return response(db, f"""
        SELECT public.claim_access_email_delivery('{subject.order}', '{token}', {epoch},
            ARRAY(SELECT id FROM public.access_entries WHERE order_id = '{subject.order}'
                  ORDER BY order_item_id, unit_index, id), '{PAYLOAD_HASH}', 'local-hold-control', 'resend')
    """)


def admit_email(db, subject, token, epoch, attempt, ordinal=1):
    return response(db, f"""
        SELECT public.admit_access_email_delivery('{uuid4()}', '{subject.order}', '{attempt}',
            {ordinal}, {subject.generation}, '{token}', {epoch},
            '{PAYLOAD_HASH}', 'access-email-delivery/{attempt}')
    """)


def release_sql(subject, reason=REASON):
    # All substitutions are fixture UUIDs, integers or module-owned reason literals.
    return (f"SELECT {RELEASE}('{subject.order}', '{subject.authorization}', "
            f"{subject.generation}, '{reason}')")


def private_release(db, subject):
    assert db.query("""
        SELECT count(*) FROM pg_proc p
        CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
        WHERE p.pronamespace = 'access_transition_history'::regnamespace
          AND acl.grantee <> p.proowner AND acl.privilege_type = 'EXECUTE'
    """) == [["0"]], "Private transition helpers must only be callable by their owner"
    privileges = db.query(f"""
        SELECT rolname, has_function_privilege(oid, '{RELEASE}(uuid,uuid,integer,text)'::regprocedure, 'EXECUTE'),
            has_table_privilege(oid, '{HOLD}'::regclass, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER'),
            has_any_column_privilege(oid, '{HOLD}'::regclass, 'SELECT,INSERT,UPDATE,REFERENCES')
        FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role') ORDER BY rolname
    """)
    assert len(privileges) == 3 and all(row[1:] == ["f", "f", "f"] for row in privileges)
    invalid_identity = {"55000", "22023", "P0002", "23514"}
    for wrong in (subject._replace(order=uuid4()), subject._replace(authorization=uuid4()),
                  subject._replace(generation=subject.generation + 1)):
        denied_sql(db, release_sql(wrong), invalid_identity)
    denied_sql(db, release_sql(subject, ""), invalid_identity)
    denied_sql(db, f"""
        UPDATE {HOLD} SET released_at = clock_timestamp(), released_by = current_user,
                          release_reason = '{REASON}' WHERE order_id = '{subject.order}'
    """, {"55000"})
    denied_sql(db, f"""
        UPDATE public.access_order_fulfillments SET email_generation = email_generation + 1
        WHERE order_id = '{subject.order}'
    """, {"55000"})
    denied_sql(db, f"""
        UPDATE public.access_order_fulfillments
        SET reconcile_lease_token = gen_random_uuid(), reconcile_lease_epoch = 1,
            reconcile_lease_expires_at = clock_timestamp() + interval '5 minutes'
        WHERE order_id = '{subject.order}'
    """, {"55000"})

    for role in ("anon", "authenticated", "service_role"):
        db.query(f"SET LOCAL ROLE {role}")
        denied_sql(db, release_sql(subject), {"42501"})
        denied_sql(db, f"DELETE FROM {HOLD} WHERE order_id = '{subject.order}'", {"42501"})
        db.query("RESET ROLE")


def held_worker(db, subject):
    token = uuid4()
    db.query("SET LOCAL ROLE service_role")
    for attempt_token in (token, token, uuid4()):
        assert subject.order not in batch(db, attempt_token)
    issued = response(db, f"""
        SELECT public.reconcile_access_order_fulfillment('{subject.order}', '{subject.payment}')
    """)
    if issued["ok"]:
        assert issued["status"] == "issued" and issued["idempotent"] and issued["inserted_entries"] == 0
    else:
        denied_rpc(issued, {"issuance_ineligible"})
    denied_rpc(response(db, f"""
        SELECT public.reconcile_access_authorized_order(
            '{subject.order}', '{subject.authorization}', '{token}', 1)
    """), {"stale_lease", "issuance_ineligible"})
    expected = {
        "ok": False, "contract_version": 2, "status": "ERROR", "context": "AUTHORIZATION",
        "order_id": str(subject.order), "authorization_id": str(subject.authorization), "retryable": False,
        "error": {"code": "issuance_ineligible", "message": "Issuance is ineligible"},
    }
    assert claim_email(db, subject, token, 1) == expected
    assert admit_email(db, subject, token, 1, uuid4()) == expected
    denied_rpc(response(db, f"""
        SELECT public.record_access_email_preclaim_terminal_failure(
            '{subject.order}', '{token}', 1, {subject.generation}, 'entry_not_deliverable')
    """), {"stale_lease", "issuance_ineligible"})
    denied_rpc(response(db, f"""
        SELECT public.release_access_fulfillment_lease('{subject.order}', '{token}', 1, 0, 'entry_not_deliverable')
    """), {"stale_lease", "issuance_ineligible"})

    # The legacy direct sender can normally claim an entry by setting this marker.
    assert db.query("SELECT has_column_privilege(current_user, 'public.access_entries', 'email_status', 'UPDATE')") == [["t"]]
    for change in ("email_status = 'failed'", "email_status = 'sent', email_sent_at = clock_timestamp()"):
        denied_sql(db, f"UPDATE public.access_entries SET {change} WHERE order_id = '{subject.order}'", {"55000"})
    db.query("RESET ROLE")


def eligible_local(db, held):
    # Create an unrelated unused Local obligation through checkout, confirm and issue,
    # so an overbroad hold which blocks every Local or every generation 1 will fail.
    checkout = response(db, f"""
        SELECT public.create_access_paid_checkout('local', o.local_id, NULL, o.access_date,
          '{{"name":"Local","last_name":"Control","email":"fixture@example.invalid","phone":"000000","document":"TEST"}}',
          jsonb_build_array(jsonb_build_object('access_ticket_type_id', i.access_ticket_type_id, 'quantity', 1)),
          'bancard', 'single_buy', 600)
        FROM public.access_orders o JOIN public.access_order_items i ON i.order_id = o.id
        WHERE o.id = '{held.order}'
    """)
    assert checkout["ok"] is True
    order, payment = UUID(checkout["order_id"]), UUID(checkout["payment_attempt_id"])
    db.query(f"""
        UPDATE public.payment_attempts SET provider_attempt_ref = '740000097', status = 'provider_ready'
        WHERE id = '{payment}'
    """)
    approved = response(db, """
        SELECT public.confirm_bancard_access_payment('740000097','7000.00','PYG','S','00',NULL,NULL,
          'LOCAL-CONTROL-A','LOCAL-CONTROL-T',
          '{"shop_process_id":"740000097","amount":"7000.00","currency":"PYG","response":"S","response_code":"00"}')
    """)
    assert approved["status"] == "approved"
    issued = response(db, f"SELECT public.issue_access_entries_for_paid_order('{order}', '{payment}')")
    assert issued["ok"] is True and issued["status"] == "issued"
    subject = obligation(db, order)
    token = uuid4()
    db.query("SET LOCAL ROLE service_role")
    items = batch(db, token)
    assert held.order not in items and subject.order in items
    item = items[subject.order]
    assert item["work_type"] == "email" and UUID(item["authorization"]["authorization_id"]) == subject.authorization
    epoch = int(item["reconcile_lease_epoch"])
    delivery = claim_email(db, subject, token, epoch)
    assert delivery["ok"] is True and delivery["status"] == "processing"
    admitted = admit_email(db, subject, token, epoch, UUID(delivery["delivery_attempt_id"]),
                           int(delivery["provider_call_ordinal"]))
    assert admitted["ok"] is True and admitted["status"] == "ADMITTED"
    db.query("RESET ROLE")
    denied_sql(db, f"""
        WITH probe AS MATERIALIZED (SELECT gen_random_uuid() AS id)
        INSERT INTO public.access_email_delivery_attempts
        SELECT (jsonb_populate_record(NULL::public.access_email_delivery_attempts, to_jsonb(d) ||
            jsonb_build_object('id', probe.id, 'order_id', '{held.order}', 'generation', {held.generation},
              'idempotency_key', 'access-email-delivery/' || probe.id::text,
              'entry_ids', es.entry_ids, 'entry_count', es.entry_count, 'entry_snapshot_hash', es.entry_snapshot_hash))).*
        FROM public.access_email_delivery_attempts d CROSS JOIN probe
        CROSS JOIN public.access_core_entry_snapshot('{held.order}') es WHERE d.order_id = '{subject.order}'
    """, {"55000"})


def in_flight_cut(db, peer, subject, token, epoch, cut_sql):
    # Re-run the one-time classifier on these hypothetical states. No receipt or
    # provider result is recorded. The real installer normally sees this class at C50.
    reason = "Observed historical disposition class changed"
    denied_sql(db, cut_sql, {"55000"}, reason)
    db.query("SAVEPOINT lease_history")
    db.query("SET LOCAL ROLE service_role")
    released = response(db, f"""
        SELECT public.release_access_fulfillment_lease('{subject.order}', '{token}', {epoch}, NULL, NULL)
    """)
    assert released["ok"] and released["status"] == "released"
    db.query("RESET ROLE")
    assert db.query(f"""
        SELECT email_status, reconcile_lease_token IS NULL, reconcile_lease_epoch > 0
        FROM public.access_order_fulfillments WHERE order_id = '{subject.order}'
    """) == [["pending", "t", "t"]]
    denied_sql(db, cut_sql, {"55000"}, reason)
    db.query("ROLLBACK TO SAVEPOINT lease_history")
    db.query("RELEASE SAVEPOINT lease_history")
    db.query("SET LOCAL ROLE service_role")
    claimed = claim_email(db, subject, token, epoch)
    assert claimed["ok"] is True and claimed["status"] == "processing"
    db.query("RESET ROLE")
    denied_sql(db, cut_sql, {"55000"}, reason)
    db.query("SET LOCAL ROLE service_role")
    admitted = admit_email(db, subject, token, epoch, UUID(claimed["delivery_attempt_id"]),
                           int(claimed["provider_call_ordinal"]))
    assert admitted["ok"] is True and admitted["status"] == "ADMITTED"
    db.query("RESET ROLE")
    denied_sql(db, cut_sql, {"55000"}, reason)
    assert db.query(f"""
        SELECT count(*), count(observed_outcome) FROM public.access_email_delivery_admissions
        WHERE order_id = '{subject.order}' AND decision = 'ADMITTED'
    """) == [["1", "0"]]
    if peer is not None:
        with rolled_back(peer):
            peer.query("SET LOCAL lock_timeout = '250ms'")
            denied_sql(peer, cut_sql, {"55P03"})


def run(db, peer=None):
    identity_sql = """
        SELECT current_database(), current_setting('cluster_name'), current_setting('server_version_num'),
               host(inet_server_addr()), inet_server_port(), pg_backend_pid()
    """
    identity = db.query(identity_sql)[0]
    assert identity[0].startswith("ev15_") and identity[1:4] == ["events_transition_046bb7c519", "170006", "127.0.0.1"]
    if peer is not None:
        other = peer.query(identity_sql)[0]
        assert other[:-1] == identity[:-1] and other[-1] != identity[-1]
    subject = held_subject(db)
    before = state(db, subject)
    assert db.query(f"""
        SELECT phase, r->>'eligible', r->>'code'
        FROM unnest(ARRAY['ADMIT_EMAIL','CLAIM_EMAIL','ISSUE','REPAIR','REPLAY']) AS p(phase)
        CROSS JOIN LATERAL public.access_order_current_eligibility('{subject.order}', p.phase) r
        ORDER BY p.phase COLLATE "C"
    """) == [
        ["ADMIT_EMAIL", "false", "issuance_ineligible"], ["CLAIM_EMAIL", "false", "issuance_ineligible"],
        ["ISSUE", "true", None], ["REPAIR", "false", "issuance_ineligible"], ["REPLAY", "true", None],
    ], "The administrative hold must preserve the valid Local payment"
    cut_sql = CUT.read_bytes()
    with rolled_back(db):
        db.query(cut_sql)
        assert db.query(f"""
            SELECT count(*) FROM pg_temp.events_adoption_cut
            WHERE order_id = '{subject.order}' AND disposition = 'email_hold'
        """) == [["1"]]
    with rolled_back(db):
        private_release(db, subject)
        held_worker(db, subject)
        assert state(db, subject) == before, "The held obligation changed during worker calls"
        eligible_local(db, subject)
        assert state(db, subject) == before, "A different order changed the held obligation"

    with rolled_back(db):
        assert db.query(release_sql(subject)) == [["t"]]
        audit = db.query(f"""
            SELECT isfinite(released_at) AND released_at >= held_at,
                   released_by::text = current_user, release_reason = '{REASON}'
            FROM {HOLD} WHERE order_id = '{subject.order}'
        """)
        assert audit == [["t", "t", "t"]]
        first_release = state(db, subject)
        assert first_release[0] == before[0], "Release changed business facts"
        assert db.query(release_sql(subject)) == [["f"]]
        denied_sql(db, release_sql(subject, "CONFLICTING_REVIEW"), {"22023", "55000", "23514"})
        assert state(db, subject) == first_release, "The first release decision changed on replay"
        if peer is not None:
            with rolled_back(peer):
                denied_sql(peer, f"SELECT FROM public.access_orders WHERE id = '{subject.order}' FOR UPDATE NOWAIT", {"55P03"})
                peer.query("SET LOCAL ROLE service_role")
                assert subject.order not in batch(peer, uuid4())
        db.query("SET LOCAL ROLE service_role")
        token = uuid4()
        item = batch(db, token)[subject.order]
        replay = batch(db, token)[subject.order]
        assert item == replay and item["work_type"] == "email"
        assert int(item["email_generation"]) == subject.generation
        assert UUID(item["authorization"]["authorization_id"]) == subject.authorization
        db.query("RESET ROLE")
        in_flight_cut(db, peer, subject, token, int(item["reconcile_lease_epoch"]), cut_sql)
    assert state(db, subject) == before, "The rehearsal must leave the original hold in place"
    return {
        "held_local_obligations": 1, "held_leases": 0, "held_attempts": 0, "held_admissions": 0,
        "legacy_marker_updates_refused": 2, "application_roles_denied_release": 3,
        "direct_history_fulfillment_attempt_writes_refused": 4,
        "concurrent_release_checks": int(peer is not None), "release_replays": 1,
        "cut_class_refusals_with_lease_history_attempt_admission": 4,
        "concurrent_delivery_cut_lock_conflicts": int(peer is not None),
        "eligible_local_control_admissions": 1, "provider_calls": 0,
    }
