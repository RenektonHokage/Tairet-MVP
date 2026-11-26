"""Exercise the populated 17.6 transition with two real connections and loopback PostgREST."""
from argparse import ArgumentParser
from hashlib import sha256
import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from financial_adoption_cases import run as financial_cases
from historical_ticket_cases import exercise, check_prior_artifacts, seed_historical_pair
from http_cases import verify_http
from loopback_pg import Cluster
from mail_hold_cases import run as hold_cases
from rehearse import PROFILE, clone, counts, qualified_failure, schema_to_045, seed, seed_commercial
from shared_acl_cases import check_catalog_drift, check_shared_acl


def renderer():
    spec = importlib.util.spec_from_file_location("populated_upgrade", PROFILE/"c51-c54/render.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def prepare(cluster, build, *, populated_locals=True):
    schema_to_045(cluster, True, populated_locals=populated_locals)
    with cluster.connect("ev15_pre", "postgres") as db:
        seed(db, clean=False)
        seed_historical_pair(db)
        # Model the 21 observed version/name pairs. Statements are intentionally synthetic.
        db.query("DELETE FROM supabase_migrations.schema_migrations")
        for version, name in json.loads(build.read("prior-ledger.json")):
            db.query("INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES (" +
                     build.literal(version) + "," + build.literal(name) + ",ARRAY['-- synthetic predecessor'])")


def ledger_rows(db, exclude):
    return db.query("SELECT count(*),encode(sha256(convert_to(jsonb_agg(to_jsonb(l) ORDER BY version)::text,'UTF8')),'hex')"
                    " FROM supabase_migrations.schema_migrations l WHERE version<>'"+exclude+"'" )[0]


def verify_historical_replay(cluster, args, evidence):
    build = renderer()
    sql = build.render()
    assert sql == build.render()
    evidence["render_sha256"] = sha256(sql).hexdigest()
    if args.v16_sql or args.v161_sql:
        # Those optional controls must reach their historical financial gate on their original catalogue.
        with TemporaryDirectory(prefix="prior-controls-", dir=args.output) as temp:
            with Cluster(Path(temp)/"reference", args.pg_bin, "supabase_admin") as prior:
                prepare(prior, build, populated_locals=False)
                with prior.connect("ev15_pre", "postgres") as db:
                    check_prior_artifacts(db, args, evidence)
    prepare(cluster, build)
    exercise(cluster, args, evidence, build, sql)


def verify(cluster, args, evidence):
    build = renderer()
    sql = build.render()
    assert sql == build.render()
    prepare(cluster, build)
    evidence["render_sha256"] = sha256(sql).hexdigest()
    name = "ev15_populated_final"
    clone(cluster, name, "ev15_pre")
    with cluster.connect(name,"postgres") as db, cluster.connect(name,"postgres") as peer:
        old_ledger = ledger_rows(db,build.LEDGER_VERSION)
        before = counts(db)
        peer.query("BEGIN; LOCK TABLE supabase_migrations.schema_migrations IN ACCESS EXCLUSIVE MODE")
        try:
            evidence["ledger_contention"] = qualified_failure(db,sql,"55P03","lock timeout")
        finally:
            peer.query("ROLLBACK")
        assert ledger_rows(db,build.LEDGER_VERSION)==old_ledger and old_ledger[0]=="21"
        assert db.query("SELECT to_regclass('public.access_order_fulfillments') IS NULL")==[["t"]]
        db.query(sql)
        assert ledger_rows(db,build.LEDGER_VERSION)==old_ledger
        row = db.query("SELECT name,cardinality(statements),encode(sha256(convert_to(statements[1],'UTF8')),'hex') "
                       "FROM supabase_migrations.schema_migrations WHERE version='"+build.LEDGER_VERSION+"'")
        core=sql.removeprefix(b"BEGIN;\n").split(b"\nINSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES (\n",1)[0]
        body_hash=sha256(core).hexdigest()
        assert row==[[build.LEDGER_NAME,"1",body_hash]]
        assert db.query("SELECT count(*) FROM supabase_migrations.schema_migrations")==[["22"]]
        evidence["ledger"]={"version":build.LEDGER_VERSION,"name":row[0][0],"body_sha256":body_hash,
                            "before":21,"after":22,"prior_rows_equal":True}
        assert before==counts(db)
        evidence["historical_counts_unchanged"]=before
        evidence["rerun"]=qualified_failure(db,sql,"55000","Unexpected populated ledger")
        assert ledger_rows(db,build.LEDGER_VERSION)==old_ledger
        evidence["financial"]=financial_cases(db, split_ids=True)
        evidence["hold"]=hold_cases(db,peer=peer)
        evidence["acl"]=check_shared_acl(db)
        assert db.query("SELECT (SELECT count(*) FROM access_transition_history.email_holds WHERE released_at IS NULL), "
                        "(SELECT count(*) FROM access_transition_history.terminal_receipts), "
                        "(SELECT count(*) FROM public.access_email_delivery_attempts), "
                        "(SELECT count(*) FROM public.access_email_delivery_admissions), "
                        "to_regnamespace('access_bancard_evidence') IS NULL")==[["1","1","0","0","t"]]
    # Each negative is a private rollback experiment against the same predecessor.
    clone(cluster,"ev15_varied_entry","ev15_pre")
    with cluster.connect("ev15_varied_entry","postgres") as db:
        db.query("UPDATE supabase_migrations.schema_migrations SET statements=ARRAY[]::text[] WHERE version='20260711062758'")
        evidence["empty_ledger_refused"]=qualified_failure(db,sql,"55000","Unexpected populated ledger")
        assert db.query("SELECT to_regclass('public.access_order_fulfillments') IS NULL")==[["t"]]
        db.query("UPDATE supabase_migrations.schema_migrations SET statements=ARRAY['-- synthetic predecessor'] WHERE version='20260711062758'")
        marker=b"-- Default privileges from the host"
        assert sql.count(marker)==1
        injected=sql.replace(marker,b"GRANT USAGE ON SCHEMA access_transition_history TO authenticated;\n"+marker)
        evidence["late_unexpected_private_grant"]=qualified_failure(db,injected,"55000","Unexpected final historical disposition privileges")
        assert ledger_rows(db,build.LEDGER_VERSION)==old_ledger and db.query(
            "SELECT to_regnamespace('access_transition_history') IS NULL AND to_regclass('public.access_order_fulfillments') IS NULL")==[["t"]]
        # This release is pinned to the observed pair. Absence of either required member
        # is a different predecessor; its earlier qualification belongs to the earlier SQL.
        db.query("UPDATE public.payment_attempts SET provider_transaction_id=NULL,"
                 " callback_payload=callback_payload-'ticket_number'-'authorization_number' "
                 "WHERE last_error IS NOT NULL AND manual_review_reason IS NOT NULL AND status='approved'")
        evidence["missing_pair_refused"]=qualified_failure(
            db,sql,"55000","Historical recognition cannot prove the original receipt or issuance")
    evidence["catalog_drift"]=check_catalog_drift(cluster,clone,"ev15_pre",sql)
    clone(cluster,"ev15_http_populated",name)
    with cluster.connect("ev15_http_populated","postgres") as db:
        seed_commercial(db)
    verify_http(cluster,args,evidence,"ev15_http_populated",populated=True)


def main():
    parser = ArgumentParser(description=__doc__)
    for arg in ("pg-bin","postgrest","api-dist","modules","node","output"):
        parser.add_argument("--"+arg,type=Path,required=True)
    parser.add_argument("--historical-replay-only", action="store_true",
                        help="Rehearse the pair of historical receipts through the real RPCs and API")
    parser.add_argument("--v16-sql", type=Path, help="Optional immutable v1.6 SQL as a negative control")
    parser.add_argument("--v161-sql", type=Path, help="Optional immutable v1.6.1 SQL as a negative control")
    args=parser.parse_args()
    if (args.v16_sql or args.v161_sql) and not args.historical_replay_only:
        parser.error("Predecessor SQL controls require --historical-replay-only")
    output=args.output.resolve()
    output.mkdir(parents=True,exist_ok=False)
    evidence={"result":"INCOMPLETE","scope":"local populated candidate","external_provider_calls":0}
    try:
        with TemporaryDirectory(prefix="populated-",dir=output) as temp:
            with Cluster(Path(temp)/"hosted",args.pg_bin,"supabase_admin") as cluster:
                if args.historical_replay_only:
                    verify_historical_replay(cluster,args,evidence)
                else:
                    verify(cluster,args,evidence)
            assert not cluster.started
            evidence["loopback_postgres_stopped"]=True
        evidence["result"]="PASS_HISTORICAL_REPLAY_LOCAL" if args.historical_replay_only else "PASS_POPULATED_C46_C54_LOCAL"
    finally:
        (output/"results.json").write_text(json.dumps(evidence,indent=2,ensure_ascii=False)+"\n",encoding="utf8")
    print(evidence["result"])


if __name__=="__main__":
    main()
