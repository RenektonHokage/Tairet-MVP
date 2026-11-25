"""Split-ID regression on a freshly seeded loopback PostgreSQL 17.6 predecessor."""
from hashlib import sha256

from financial_adoption_cases import run as financial_cases
from http_cases import verify_http
from rehearse import clone, counts, ledger_digest, qualified_failure


SUBJECT = "provider_attempt_ref='740000001' AND last_error IS NOT NULL AND manual_review_reason IS NOT NULL"
EXPECTED_REJECTION = "Historical recognition cannot prove the original receipt or issuance"
V16_SHA = "87bbb48bafbe09bbf62d3b9902c3bc6852c6f59b8621e345eb34f7b7c44fc601"


def original_receipt_hash(db):
    # Include the complete original observation (including the original local timestamp),
    # both diagnostics and both identifiers. Only this digest leaves PostgreSQL.
    return db.query(f"""
        SELECT encode(sha256(convert_to(jsonb_build_array(id,order_id,provider_transaction_id,
               callback_payload,last_error,manual_review_reason,status,provider_response_code,confirmed_at)::text,
               'UTF8')),'hex') FROM public.payment_attempts WHERE {SUBJECT}
    """)[0][0]


def refused_adoption(db, sql):
    prior = ledger_digest(db), original_receipt_hash(db)
    rejection = qualified_failure(db, sql, "55000", EXPECTED_REJECTION)
    assert (ledger_digest(db),original_receipt_hash(db)) == prior
    assert db.query("SELECT to_regnamespace('access_transition_history') IS NULL "
                    "AND to_regclass('public.access_order_fulfillments') IS NULL") == [["t"]]
    return rejection


def seed_split_ids(db):
    changed = db.query(f"""
        UPDATE public.payment_attempts SET provider_transaction_id='LAB-STORED-1',
          callback_payload=callback_payload||jsonb_build_object('received_at','2001-01-01T00:00:00.000Z')
        WHERE {SUBJECT} AND provider_transaction_id=callback_payload->>'ticket_number'
        RETURNING provider_transaction_id <> callback_payload->>'ticket_number'
    """)
    assert changed == [["t"]]


def exercise(cluster, args, evidence, build, sql):
    # The original matching fixture remains a separate regression control.
    split_db = "ev15_historical_split"
    clone(cluster, split_db, "ev15_pre")
    with cluster.connect(split_db, "postgres") as db:
        seed_split_ids(db)

    clone(cluster, "ev15_ticket_collision", split_db)
    with cluster.connect("ev15_ticket_collision", "postgres") as db:
        # The same bank ticket attached to a different attempt must not be adopted.
        for field, assignment in (
            ("provider_transaction_id", "provider_transaction_id='LAB-T-1'"),
            ("callback_ticket", """provider_transaction_id='LAB-T-2',
                callback_payload=jsonb_set(callback_payload,'{ticket_number}',to_jsonb(' LAB-T-1 '::text))"""),
        ):
            assert db.query("UPDATE public.payment_attempts SET " + assignment +
                            " WHERE provider_attempt_ref='740000002' RETURNING true") == [["t"]]
            evidence.setdefault("other_attempt_collision", {})[field] = refused_adoption(db, sql)

    with cluster.connect(split_db, "postgres") as db:
        original_hash, before = original_receipt_hash(db), counts(db)
        if args.v16_sql:
            previous = args.v16_sql.read_bytes()
            assert sha256(previous).hexdigest() == V16_SHA
            evidence["v16_negative_control"] = refused_adoption(db, previous)
        db.query(sql)
        assert original_receipt_hash(db) == original_hash and counts(db) == before
        evidence["original_receipt_and_diagnostics_preserved"] = True
        evidence["historical_counts_unchanged"] = before
        body = sql.removeprefix(b"BEGIN;\n").split(
            b"\nINSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES (\n", 1)[0]
        body_sha = sha256(body).hexdigest()
        assert db.query("SELECT name,cardinality(statements),encode(sha256(convert_to(statements[1],'UTF8')),'hex')"
                        f" FROM supabase_migrations.schema_migrations WHERE version='{build.LEDGER_VERSION}'"
                        ) == [[build.LEDGER_NAME, "1", body_sha]]
        assert db.query("SELECT count(*) FROM supabase_migrations.schema_migrations") == [["22"]]
        evidence["ledger"] = {"version":build.LEDGER_VERSION, "name":build.LEDGER_NAME, "body_sha256":body_sha}
        evidence["split_receipt"] = financial_cases(db, split_ids=True)
    verify_http(cluster, args, evidence, split_db, historical_replay_only=True)
    with cluster.connect(split_db, "postgres") as db:
        assert original_receipt_hash(db) == original_hash

    for variant in ("matching", "absent"):
        name = "ev15_ticket_" + variant
        clone(cluster, name, "ev15_pre")
        with cluster.connect(name, "postgres") as db:
            if variant == "absent":
                assert db.query(f"""UPDATE public.payment_attempts SET provider_transaction_id=NULL,
                    callback_payload=callback_payload-'ticket_number'-'authorization_number'
                    WHERE {SUBJECT} RETURNING true""") == [["t"]]
            db.query(sql)
            evidence[variant + "_ids"] = financial_cases(db)
