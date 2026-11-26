"""Directed regression for two frozen Local orders with one bank ticket. Loopback only."""
from hashlib import sha256

from financial_adoption_cases import CALLBACK, SUBJECT as FINANCIAL_SUBJECT, expect, snapshot
from http_cases import verify_http
from mail_hold_cases import held_subject, held_worker, rolled_back, state
from rehearse import clone, counts, ledger_digest, qualified_failure


SENT = "740000001"
HELD = "740000010"
EXPECTED_REJECTION = "Historical recognition cannot prove the original receipt or issuance"
V16_SHA = "87bbb48bafbe09bbf62d3b9902c3bc6852c6f59b8621e345eb34f7b7c44fc601"
V161_SHA = "e530fbb910b7d0cb8f79a5c4a5c367a750dc3648af2ce2bd9b3a97c99929da35"


def seed_historical_pair(db):
    # Two different original, authenticated subjects. Only the bank ticket and
    # authorization number are shared. The stored transaction IDs stay unique.
    assert db.query(f"""
        UPDATE public.payment_attempts SET provider_transaction_id='LAB-STORED-1',
          callback_payload=callback_payload||jsonb_build_object('received_at','2001-01-01T00:00:00.000Z')
        WHERE provider_attempt_ref='{SENT}' AND last_error IS NOT NULL AND manual_review_reason IS NOT NULL
          AND provider_transaction_id=callback_payload->>'ticket_number' RETURNING true
    """) == [["t"]]
    assert db.query(f"""
        UPDATE public.payment_attempts SET provider_transaction_id='LAB-T-1',
          callback_payload=callback_payload||jsonb_build_object('ticket_number','LAB-T-1',
            'authorization_number','LAB-A-1','response_details','original held detail','received_at','2001-01-02T00:00:00.000Z')
        WHERE provider_attempt_ref='{HELD}' AND last_error IS NULL AND manual_review_reason IS NULL
          AND EXISTS(SELECT FROM public.access_entries e WHERE e.order_id=payment_attempts.order_id
              AND e.checkin_status='used' AND e.email_status='not_sent') RETURNING true
    """) == [["t"]]


def original_hash(db):
    rows = db.query(f"""
        SELECT count(*), encode(sha256(convert_to(jsonb_agg(jsonb_build_array(id,order_id,provider_transaction_id,
          callback_payload,last_error,manual_review_reason,status,provider_response_code,confirmed_at)
          ORDER BY provider_attempt_ref)::text,'UTF8')),'hex')
        FROM public.payment_attempts WHERE provider_attempt_ref IN ('{SENT}','{HELD}')
    """)
    assert rows[0][0] == "2"
    return rows[0][1]


def unique_index(db):
    row = db.query("""SELECT indisunique AND indisvalid AND indisready, pg_get_indexdef(indexrelid)
        FROM pg_index WHERE indexrelid='public.idx_payment_attempts_provider_transaction_unique'::regclass""")
    assert len(row) == 1 and row[0][0] == "t"
    return row[0][1]


def refused_adoption(db, sql):
    prior = ledger_digest(db), original_hash(db), unique_index(db)
    rejection = qualified_failure(db, sql, "55000", EXPECTED_REJECTION)
    assert (ledger_digest(db),original_hash(db),unique_index(db)) == prior
    assert db.query("SELECT to_regnamespace('access_transition_history') IS NULL "
                    "AND to_regclass('public.access_order_fulfillments') IS NULL") == [["t"]]
    return rejection


def reject_other_cuts(cluster, sql, evidence):
    wrong_partner = f"""UPDATE public.payment_attempts SET provider_transaction_id='LAB-T-10',
        callback_payload=callback_payload||jsonb_build_object('ticket_number','LAB-T-10') WHERE provider_attempt_ref='{HELD}';
        UPDATE public.payment_attempts SET provider_transaction_id='LAB-T-1',
        callback_payload=callback_payload||jsonb_build_object('ticket_number','LAB-T-1','authorization_number','LAB-A-1')
        WHERE provider_attempt_ref='740000002'"""
    changes = {
        "wrong_partner":wrong_partner,
        "third_stored":"""UPDATE public.payment_attempts SET provider_transaction_id=' LAB-T-1 ' WHERE provider_attempt_ref='740000002'""",
        "third_callback":"""UPDATE public.payment_attempts SET callback_payload=callback_payload||jsonb_build_object('ticket_number','LAB-T-1') WHERE provider_attempt_ref='740000002'""",
        "third_uses_sent_stored_id":"""UPDATE public.payment_attempts SET callback_payload=callback_payload||jsonb_build_object('ticket_number','LAB-STORED-1') WHERE provider_attempt_ref='740000002'""",
        "other_authorization":f"""UPDATE public.payment_attempts SET callback_payload=callback_payload||jsonb_build_object('authorization_number','different') WHERE provider_attempt_ref='{HELD}'""",
    }
    for case, change in changes.items():
        name = "ev15_pair_" + case
        clone(cluster,name,"ev15_pre")
        with cluster.connect(name,"postgres") as db:
            db.query(change)
            evidence[case] = refused_adoption(db,sql)


def check_both(db):
    """Cross order, attempt, message and scalar identities; prove the held email is unchanged."""
    holder = held_subject(db)
    held_before = state(db,holder)
    before = snapshot(db)
    with rolled_back(db):
        db.query(FINANCIAL_SUBJECT)
        db.query(CALLBACK)
        db.query(f"""CREATE TEMP TABLE pair_test AS SELECT p.order_id AS oid,p.id AS pid,
          p.provider_attempt_ref AS ref,p.callback_payload AS body,p.provider_transaction_id AS stored
          FROM public.payment_attempts p WHERE p.provider_attempt_ref IN ('{SENT}','{HELD}')""")
        db.query("GRANT SELECT ON pair_test,financial_adoption_subject TO service_role")
        # Only the exact order + attempt + original observation tuple is qualified.
        expect(db,"private tuple cannot cross subjects","""
          SELECT count(*)=8 AND count(*) FILTER (WHERE ok)=2 AND bool_and(ok=(s.ref=a.ref AND s.ref=b.ref))
          FROM pair_test s CROSS JOIN pair_test a CROSS JOIN pair_test b CROSS JOIN LATERAL
          access_transition_history.compatible_observation(s.oid,a.pid,b.body) ok""")
        db.query("SET LOCAL ROLE service_role")
        for route in ("confirm","bound_confirm","readback","bound_readback"):
            read = route.endswith("readback")
            verdict = "MATCHING_CURRENT_TERMINAL_STATE" if read else "approved"
            expect(db,"only the original subject gets its idempotent receipt",f"""
              SELECT count(*)=2 AND bool_and(coalesce(r->>'status'='{verdict}' AND r->'idempotent'='true'::jsonb
                AND r->>'order_id'=s.oid::text AND r->>'payment_attempt_id'=s.pid::text,false))
              FROM pair_test s CROSS JOIN LATERAL pg_temp.financial_callback('{route}',s.body) r""")
            rejected = "r->>'status'='UNPROVEN'" if read else "r->>'test_sqlstate'='55000'"
            expect(db,"mirror fields and ticket impersonation rejected",f"""
              SELECT count(*)=4 AND bool_and(coalesce({rejected},false)) FROM pair_test s
              JOIN pair_test other ON other.oid<>s.oid
              CROSS JOIN LATERAL (VALUES
                (other.body||jsonb_build_object('shop_process_id',s.ref)),
                (s.body||jsonb_build_object('ticket_number','LAB-STORED-1'))) f(body)
              CROSS JOIN LATERAL pg_temp.financial_callback('{route}',f.body) r""")
        expect(db,"direct scalar reference cannot change subject","""
          SELECT count(*)=2 AND bool_and(coalesce(r->>'test_sqlstate'='55000',false))
          FROM pair_test s JOIN pair_test other ON s.oid<>other.oid
          CROSS JOIN LATERAL pg_temp.financial_callback('confirm',s.body,other.body) r""")
        expect(db,"crossed attempt cannot claim prior issuance","""
          SELECT count(*)=2 AND bool_and(coalesce(r->'ok'='false'::jsonb AND r#>>'{error,code}' IN
             ('payment_attempt_not_found','authorization_mismatch','payment_ineligible'),false))
          FROM pair_test s JOIN pair_test other ON s.oid<>other.oid
          CROSS JOIN LATERAL public.issue_access_entries_for_paid_order(s.oid,other.pid) r""")
        db.query("RESET ROLE")
        assert snapshot(db)==before
        # Ordinary third-party payments retain the canonical conflict and review decision.
        db.query("SAVEPOINT ordinary_control")
        db.query("SET LOCAL ROLE service_role")
        expect(db,"ordinary attempted reuse of the assigned ticket still goes to review",f"""
          SELECT r->>'status'='manual_review' AND r#>>'{{error,code}}'='provider_transaction_conflict'
          FROM pair_test s CROSS JOIN LATERAL pg_temp.financial_callback('bound_confirm',
          s.body||jsonb_build_object('shop_process_id','740000011')) r WHERE s.ref='{SENT}'""")
        db.query("ROLLBACK TO SAVEPOINT ordinary_control")
        # If the other witness drifts, neither member may fall through to the normal writer.
        db.query("SAVEPOINT held_drift")
        db.query(f"UPDATE public.access_orders SET updated_at=updated_at+interval '1 second' "
                 f"WHERE id=(SELECT oid FROM pair_test WHERE ref='{HELD}')")
        assert state(db,holder)!=held_before
        db.query("SET LOCAL ROLE service_role")
        for route in ("bound_readback","bound_confirm"):
            predicate = "r->>'status'='UNPROVEN'" if route.endswith("readback") else "r->>'test_sqlstate'='55000'"
            expect(db,"mutated peer must prevent both receipts",f"""SELECT count(*)=2 AND bool_and(coalesce({predicate},false))
              FROM pair_test s CROSS JOIN LATERAL pg_temp.financial_callback('{route}',s.body) r""")
        db.query("ROLLBACK TO SAVEPOINT held_drift")
        held_worker(db,holder)
    assert state(db,holder)==held_before and snapshot(db)==before
    return {"members":2,"exact_private_tuples":2,"crossed_private_tuples_refused":6,
            "canonical_and_bound_receipts":4,"canonical_and_bound_readbacks":4,
            "foreign_body_and_identifier_refusals":16,"crossed_direct_scalar_refs_refused":2,
            "crossed_issuance_attempts_refused":2,"drifted_peer_confirm_and_readback_refusals":4,
            "ordinary_third_payment":"provider_transaction_conflict/manual_review; test rolled back",
            "business_tables":15,"before":before,"after":snapshot(db),
            "active_hold_and_facts_unchanged":True}


def check_prior_artifacts(db, args, evidence):
    for path, label, expected in ((args.v16_sql, "v16", V16_SHA), (args.v161_sql, "v161", V161_SHA)):
        if path:
            previous = path.read_bytes()
            assert sha256(previous).hexdigest() == expected
            evidence[label + "_negative_control"] = refused_adoption(db, previous)


def exercise(cluster,args,evidence,build,sql):
    name="ev15_pair_receipts"
    clone(cluster,name,"ev15_pre")
    with cluster.connect(name,"postgres") as db:
        original, census, index = original_hash(db), counts(db), unique_index(db)
        import time
        started=time.monotonic()
        db.query(sql)
        evidence["installation_seconds_local"]=round(time.monotonic()-started,3)
        assert original_hash(db)==original and counts(db)==census and unique_index(db)==index
        evidence["original_pair_hash_preserved"]=original
        evidence["historic_census"]=census
        core=sql.removeprefix(b"BEGIN;\n").split(b"\nINSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES (\n",1)[0]
        body_sha=sha256(core).hexdigest()
        assert db.query("SELECT name,cardinality(statements),encode(sha256(convert_to(statements[1],'UTF8')),'hex') "
                        f"FROM supabase_migrations.schema_migrations WHERE version='{build.LEDGER_VERSION}'"
                        )==[[build.LEDGER_NAME,"1",body_sha]]
        assert db.query("SELECT count(*) FROM supabase_migrations.schema_migrations")==[["22"]]
        evidence["ledger"]={"version":build.LEDGER_VERSION,"name":build.LEDGER_NAME,"body_sha256":body_sha}
        evidence["pair"]=check_both(db)
        holder=held_subject(db)
        before_http=state(db,holder)
    verify_http(cluster,args,evidence,name,historical_replay_only=True)
    with cluster.connect(name,"postgres") as db:
        assert state(db,holder)==before_http and original_hash(db)==original
    evidence["rejected_cuts"]={}
    reject_other_cuts(cluster,sql,evidence["rejected_cuts"])
