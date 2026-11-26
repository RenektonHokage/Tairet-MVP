"""Run only the migrated-boundary cases on disposable native PostgreSQL 17.6 clusters.
Example: python rehearse.py --pg-bin /path/to/17.6/bin --output /new/private/folder
For the HTTP cases also pass the verified PostgREST 13.0.7 executable, Node, the emitted
functions/api dist and its installed node_modules. No provider or remote database may be used.
"""
from argparse import ArgumentParser
from contextlib import ExitStack
from datetime import datetime, timezone
import importlib.util
import json
from pathlib import Path
import re
import tempfile
from loopback_pg import Cluster, DatabaseError, digest, row_json

TESTS = Path(__file__).resolve().parent
ROOT = TESTS.parents[1]
PROFILE = ROOT / "infra/sql/transitions/events-populated-pg17.6"
MIG = ROOT / "infra/sql/migrations"
R8 = ROOT / "infra/sql/profiles/events-hosted-r8/manifest.json"
EXPECTED_PROFILE = "b2dac80ea5c0685dca93b4777f0a9066039ed8e2046dcc07961e65a931c9654b"

def source(stem):
    candidates = list(MIG.glob(stem + "_access*"))
    assert len(candidates) == 1, stem
    return candidates[0]

def prefix_bytes():
    spec = importlib.util.spec_from_file_location("events_transition_render", PROFILE / "render.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.render()

def qualified_failure(db, sql, state, message):
    try:
        db.query(sql)
    except DatabaseError as error:
        if error.state != state or message not in str(error):
            raise
        db.query("ROLLBACK")
        return {"sqlstate": state, "message": str(error)}
    raise AssertionError("The expected rejection did not occur: " + message)

def clone(cluster, name, source_db):
    assert all(re.fullmatch(r"ev15_[a-z0-9_]+", n) for n in (name, source_db))
    with cluster.connect("postgres") as admin:
        admin.query(f"CREATE DATABASE {name} TEMPLATE {source_db} OWNER postgres")

def schema_to_045(cluster, hosted, *, populated_locals=False):
    with cluster.connect("postgres") as admin:
        if hosted:
            admin.query("CREATE ROLE postgres LOGIN CREATEDB CREATEROLE INHERIT REPLICATION BYPASSRLS PASSWORD '"
                        + cluster.password + "'")
        admin.query("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS")
        if hosted:
            admin.query("GRANT anon,authenticated,service_role TO postgres WITH ADMIN OPTION")
        admin.query("CREATE DATABASE ev15_pre OWNER postgres TEMPLATE template0")
    if hosted:
        with cluster.connect("ev15_pre") as admin:
            admin.query("CREATE SCHEMA extensions AUTHORIZATION postgres; GRANT USAGE ON SCHEMA extensions TO public;"
                        "GRANT ALL ON SCHEMA public TO postgres; ALTER DATABASE ev15_pre SET search_path TO public,extensions")
        with cluster.connect("ev15_pre","postgres") as db:
            db.query('CREATE EXTENSION "uuid-ossp" WITH SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions;'
                     "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role,anon,authenticated;"
                     "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role,anon,authenticated;"
                     "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO service_role,anon,authenticated")
        # Community trusted-extension installation uses the bootstrap owner. Model the two
        # verified hosted extension functions without changing the system UUID generator.
        with cluster.connect("ev15_pre") as admin:
            admin.query("ALTER FUNCTION extensions.gen_random_bytes(integer) OWNER TO postgres;"
                        "ALTER FUNCTION extensions.uuid_generate_v4() OWNER TO postgres")
    profile = json.loads(R8.read_bytes())
    assert profile["candidateContentId"] == EXPECTED_PROFILE
    steps = profile["installationSteps"][:48]
    assert steps[-1]["logicalPath"].endswith("045_access_core_paid_checkin_operational_window.sql")
    with cluster.connect("ev15_pre","postgres") as db:
        if populated_locals:
            db.query((TESTS / "populated-locals.sql").read_bytes())
        for step in steps:
            # Empty rehearsal DB only: use committed historical originals, not the R8 fresh-install overlay.
            path = step["logicalPath"] or step["physicalPath"]
            sql = (ROOT / path).read_bytes()
            if hosted:
                sql = sql.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
            db.query(sql)
        if hosted:
            for filename in ["050_add_bar_publication.sql","051_add_bar_reservation_cancel_reason.sql","052_add_club_catalog_visibility.sql"]:
                db.query((MIG / filename).read_bytes())
            db.query("CREATE SCHEMA supabase_migrations;CREATE TABLE supabase_migrations.schema_migrations("
                     "version text PRIMARY KEY,name text,statements text[])")
            # Reproduce the four relevant ledger names; the other 17 rows are inert preservation sentinels.
            rows = [("20260711062758","045_access_core_paid_checkin_operational_window"),
                    ("20261119033453","bares_v1_050_add_bar_publication_e2498a664ac1"),
                    ("20261119033525","bares_v1_051_add_bar_reservation_cancel_reason_7ac493341bbb"),
                    ("20261120154820","052_add_club_catalog_visibility")]
            rows.extend((str(20261001000000 + i),"synthetic_other_vertical_" + str(i)) for i in range(17))
            for version,name in rows:
                db.query(f"INSERT INTO supabase_migrations.schema_migrations VALUES ('{version}','{name}',NULL)")

def seed(db, clean=False):
    if clean:
        db.query("SET ev15.fixture_variant='independent_clean_control'")
    db.query((TESTS / "populated-predecessor.sql").read_bytes())
    legacy_input = {"source_type":"local","local_id":"00000000-0000-4000-9000-000000000001","event_id":None,
        "access_date":db.query("SELECT (current_date-3)::text")[0][0],
        "buyer":{"name":"Local","last_name":"Fixture","email":"fixture@example.invalid","phone":"000000","document":"SYNTHETIC"},
        "items":[{"access_ticket_type_id":"00000000-0000-4000-9000-000000000002","quantity":1}]}
    request_hash = digest(json.dumps(legacy_input, sort_keys=True, separators=(",",":")).encode())
    db.query("SET ev15.fixture_request_hash='"+request_hash+"'")
    db.query((TESTS / "legacy-idempotency.sql").read_bytes())

def seed_commercial(db,early=False):
    day=db.query("SELECT ((now() AT TIME ZONE 'America/Asuncion')::date+1)::text")[0][0]
    request={"source_type":"event","local_id":None,"event_id":"00000000-0000-4000-9000-000000000030","access_date":day,
             "buyer":{"name":"Synthetic","last_name":"Subject","email":"fixture@example.invalid","phone":"000000","document":"TEST"},
             "items":[{"access_ticket_type_id":"00000000-0000-4000-9000-000000000031","quantity":1}]}
    db.query("SET ev15.commercial_cache_hash='"+digest(json.dumps(request,sort_keys=True,separators=(",",":")).encode())+"'")
    if early: db.query("SET ev15.early_callback='yes'")
    db.query((TESTS/"commercial-dispatch.sql").read_bytes())
    return request

def counts(db):
    return row_json(db,(PROFILE/"history.sql").read_text(encoding="utf8"))

def ledger_digest(db):
    return db.query("SELECT count(*),encode(sha256(convert_to(jsonb_agg(to_jsonb(l) ORDER BY version)::text,'UTF8')),'hex') "
                    "FROM supabase_migrations.schema_migrations l")[0]

def verify_hosted(cluster, evidence):
    schema_to_045(cluster,True)
    with cluster.connect("ev15_pre","postgres") as db:
        db.query("BEGIN READ ONLY")
        actual = row_json(db,(PROFILE/"predecessor.sql").read_text(encoding="utf8"))
        assert actual == json.loads((PROFILE/"predecessor.json").read_bytes())
        db.query("COMMIT")
        evidence["nominal_predecessor"] = {"catalog_groups": len(actual["catalog"]), "exact_functions":len(actual["functions"]),
            "protected_columns":len(actual["other_vertical_columns"]), "server_version":actual["version"]}
        seed(db)
    clone(cluster,"ev15_negative","ev15_pre")
    with cluster.connect("ev15_negative","postgres") as db:
        db.query("UPDATE public.access_entries SET email_status='failed',email_sent_at=NULL "
                 "WHERE id=(SELECT id FROM public.access_entries WHERE email_status='not_sent' LIMIT 1)")
        evidence["outgoing_provider_ambiguous"] = qualified_failure(db,prefix_bytes(),"55000","Unsettled legacy email")
        assert db.query("SELECT to_regclass('public.access_order_fulfillments') IS NULL")==[["t"]]
    clone(cluster,"ev15_drift","ev15_pre")
    with cluster.connect("ev15_drift","postgres") as db:
        db.query("ALTER TABLE public.access_orders ADD COLUMN synthetic_drift integer")
        evidence["unrecognized_catalog"] = qualified_failure(db,prefix_bytes(),"55000","Populated predecessor catalog differs")
    clone(cluster,"ev15_overload","ev15_pre")
    with cluster.connect("ev15_overload","postgres") as db:
        db.query("CREATE FUNCTION public.claim_access_fulfillment_batch(text) RETURNS boolean LANGUAGE sql AS 'SELECT true'")
        evidence["unexpected_overload"]=qualified_failure(db,prefix_bytes(),"55000","Unrecognized predecessor routine or overload")
        assert db.query("SELECT to_regclass('public.access_order_fulfillments') IS NULL")==[["t"]]
    clone(cluster,"ev15_cut","ev15_pre")
    with cluster.connect("ev15_cut","postgres") as db, cluster.connect("ev15_cut","postgres") as outgoing:
        before=counts(db);ledger=ledger_digest(db)
        assert list(before.values()) == [10,1,9,1,0,2]
        # A genuine old issuance replay holds row/table locks until its transaction settles.
        outgoing.query("BEGIN")
        ran=outgoing.query("SELECT public.issue_access_entries_for_paid_order(p.order_id,p.id)->>'ok' FROM public.payment_attempts p WHERE p.provider_attempt_ref='740000002'")
        assert ran==[["true"]]
        evidence["outgoing_issuance_inflight"] = qualified_failure(db,prefix_bytes(),"55P03","lock timeout")
        outgoing.query("COMMIT")
        assert db.query("SELECT to_regclass('public.access_order_fulfillments') IS NULL")==[["t"]]
        db.query(prefix_bytes())
        after=counts(db)
        assert after==before and ledger==ledger_digest(db)
        fulfillment=db.query("SELECT issuance_status,email_status,count(*) FROM public.access_order_fulfillments GROUP BY 1,2 ORDER BY 1,2")
        assert fulfillment==[["complete","pending","1"],["complete","sent","9"]]
        evidence["populated_cut"]={"history_before":before,"history_after":after,"original_row_digest_check":"passed inside atomic transaction",
            "fulfillment":fulfillment,"legacy_cache":db.query("SELECT status,count(*) FROM public.access_checkout_idempotency_keys GROUP BY 1 ORDER BY 1"),
            "ledger_rows":int(ledger[0]),"ledger_digest_preserved":True,"rendered_sha256":digest(prefix_bytes())}
        db.query("BEGIN")
        flagged_before=db.query("SELECT p.last_error,p.manual_review_reason,e.used_at,e.email_sent_at FROM public.payment_attempts p "
                                "JOIN public.access_entries e ON e.order_id=p.order_id WHERE p.provider_attempt_ref='740000001'")
        old_replay=json.loads(db.query("SELECT public.confirm_bancard_access_payment('740000001','7000.00','PYG','S','00','synthetic','synthetic',"
            "'LAB-A-1','LAB-T-1',(SELECT callback_payload FROM public.payment_attempts WHERE provider_attempt_ref='740000001'))")[0][0])
        flagged_after=db.query("SELECT p.last_error,p.manual_review_reason,e.used_at,e.email_sent_at FROM public.payment_attempts p "
                               "JOIN public.access_entries e ON e.order_id=p.order_id WHERE p.provider_attempt_ref='740000001'")
        assert old_replay["status"]=="approved" and old_replay["idempotent"] and flagged_before==flagged_after
        db.query("ROLLBACK")
        evidence["flagged_044_replay"]={"canonical_status":"approved","idempotent":True,"diagnostics_usage_and_email_preserved":True}
        evidence["known_051_applicability"]=qualified_failure(db,(PROFILE/"051-readiness.sql").read_bytes(),"55000","historical approved predecessor is ineligible")
        assert db.query("SELECT to_regclass('public.access_order_fulfillment_authorizations') IS NULL")==[["t"]]
        evidence["rerun_closed"]=qualified_failure(db,prefix_bytes(),"55000","Populated predecessor catalog differs")

def verify_reference(cluster,evidence):
    schema_to_045(cluster,False)
    for name,clean in [("ev15_observed",False),("ev15_contract",True)]:
        clone(cluster,name,"ev15_pre")
        with cluster.connect(name) as db:
            seed(db,clean)
            for n in range(46,55):
                sql=source(str(n).zfill(3)).read_text(encoding="utf8")
                if n in (51,53):
                    from peer_qualification import qualify
                    sql,proof=qualify(db,n,sql)
                    evidence.setdefault("native_peer_qualification",{})[name+"_"+str(n)]=proof
                if n==51 and not clean:
                    evidence["actual_051_on_observed_class"]=qualified_failure(db,sql,"55000","Migration 051 historical approved predecessor is ineligible")
                    assert db.query("SELECT to_regclass('public.access_order_fulfillment_authorizations') IS NULL")==[["t"]]
                    break
                db.query(sql)
            if clean:
                evidence["peer_control"]={"through":"054","target":"independent synthetic Local corpus with clean payment evidence",
                    "055_installed":db.query("SELECT to_regnamespace('access_bancard_evidence') IS NOT NULL")==[["t"]]}
                assert not evidence["peer_control"]["055_installed"]
                evidence["adoption_without_financial_conflict"]=db.query(
                    "SELECT count(*),count(*) FILTER(WHERE f.email_status='sent' AND f.email_provider_message_id IS NULL),"
                    "count(*) FILTER(WHERE f.email_status='pending'),(SELECT count(*) FROM public.access_email_delivery_attempts) "
                    "FROM public.access_order_fulfillments f JOIN public.access_order_fulfillment_authorizations a "
                    "ON a.authorization_id=f.authorization_id AND a.order_id=f.order_id")
                assert evidence["adoption_without_financial_conflict"]==[["10","9","1","0"]]
                db.query("BEGIN")
                db.query("SELECT public.claim_access_fulfillment_batch(gen_random_uuid(),100,60)")
                claimed=db.query("SELECT count(*) FROM public.access_order_fulfillments f JOIN public.access_entries e "
                                 "ON e.order_id=f.order_id WHERE e.checkin_status='used' AND e.email_status='not_sent' "
                                 "AND f.reconcile_lease_token IS NOT NULL")
                db.query("ROLLBACK")
                assert claimed==[["1"]]
                evidence["held_order_current_claim"]={"leased_in_control":1,"provider_calls":0,"effects_rolled_back":True}
                db.query((PROFILE/"callback-profiles.sql").read_bytes())
    # Distinct subjects in isolated databases; the target's twelve existing orders remain untouched.
    clone(cluster,"ev15_early","ev15_contract")
    with cluster.connect("ev15_early") as early:
        seed_commercial(early,True)
        merchant=digest(b"fixture-merchant-commercial")
        payload=json.dumps({"shop_process_id":"750000001","amount":"11000.00","currency":"PYG","response":"S","response_code":"00",
                            "authorization_number":"LAB-A-C","ticket_number":"LAB-T-C"})
        early.query("SET ROLE service_role")
        verdict=json.loads(early.query("SELECT public.process_bound_access_bancard_callback('production','"+merchant+"','"+payload+"',false)")[0][0])
        early.query("RESET ROLE")
        status=early.query("SELECT o.status,p.status,r.status,p.last_error FROM public.payment_attempts p JOIN public.access_orders o ON o.id=p.order_id "
                           "JOIN public.access_stock_reservations r ON r.order_id=o.id WHERE p.provider_attempt_ref='750000001'")[0]
        assert verdict["status"]=="manual_review" and status==["manual_review","manual_review","manual_hold","attempt_status_incompatible"]
        evidence["callback_before_provider_ready"]={"canonical_outcome":verdict["status"],"state":status,"provider_calls":0}
    with cluster.connect("ev15_contract") as db:
        seed_commercial(db)

def main():
    p=ArgumentParser(description=__doc__);p.add_argument("--pg-bin",required=True,type=Path)
    p.add_argument("--output",required=True,type=Path);p.add_argument("--postgrest",type=Path)
    p.add_argument("--node",type=Path);p.add_argument("--api-dist",type=Path);p.add_argument("--modules",type=Path)
    args=p.parse_args()
    out=args.output.resolve();out.mkdir(exist_ok=False,parents=True)
    evidence={"utc_start":datetime.now(timezone.utc).isoformat(),"external_calls":0}
    try:
        with tempfile.TemporaryDirectory(prefix="events-transition-",dir=out) as temp:
            with ExitStack() as resources:
                host=resources.enter_context(Cluster(Path(temp)/"hosted",args.pg_bin,"supabase_admin"))
                verify_hosted(host,evidence)
                from transaction_cases import check_outgoing_email,check_locked_dispatch
                check_outgoing_email(host,clone,evidence)
                ref=resources.enter_context(Cluster(Path(temp)/"reference",args.pg_bin,"postgres"))
                verify_reference(ref,evidence)
                check_locked_dispatch(ref,clone,evidence)
                if any([args.postgrest,args.node,args.api_dist,args.modules]):
                    assert all([args.postgrest,args.node,args.api_dist,args.modules])
                    from http_cases import verify_http
                    verify_http(ref,args,evidence)
            evidence["clusters_verified_stopped"]=not host.started and not ref.started
        evidence["result"]="PASS_LOCAL_SCOPE_WITH_DOCUMENTED_BLOCKERS"
    finally:
        evidence["utc_end"]=datetime.now(timezone.utc).isoformat()
        (out/"results.json").write_text(json.dumps(evidence,ensure_ascii=False,indent=2)+"\n",encoding="utf8")
    print(evidence["result"])

if __name__=="__main__":
    main()
