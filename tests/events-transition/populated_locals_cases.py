"""Check the four populated catalogue comparisons and final preservation on loopback PostgreSQL 17.6."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from loopback_pg import Cluster
from rehearse import counts, ledger_digest, qualified_failure
from rehearse_populated import ledger_rows, prepare, renderer
from shared_acl_cases import check_shared_acl


def locals_shape(db):
    columns = db.query("""
        SELECT a.attname, a.attnum, format_type(a.atttypid,a.atttypmod), a.attnotnull,
               pg_get_expr(d.adbin,d.adrelid), a.attidentity, a.attgenerated, a.attcollation
        FROM pg_attribute a LEFT JOIN pg_attrdef d ON (d.adrelid,d.adnum)=(a.attrelid,a.attnum)
        WHERE a.attrelid='public.locals'::regclass AND a.attnum>0 AND NOT a.attisdropped ORDER BY a.attnum
    """)
    indexes = db.query("""
        SELECT c.relname, pg_get_indexdef(c.oid), pg_get_expr(i.indpred,i.indrelid), i.indisunique,
               i.indisprimary, i.indisvalid, i.indisready, i.indimmediate, i.indnullsnotdistinct, i.indisreplident
        FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
        WHERE i.indrelid='public.locals'::regclass ORDER BY c.relname
    """)
    return columns, indexes


def verify(cluster):
    build = renderer()
    sql = build.render()
    prepare(cluster, build)
    cases = [
        ("m052_entry_position", "do $m052_assert_predecessor$", """
            ALTER TABLE public.locals RENAME COLUMN phone TO test_swap;
            ALTER TABLE public.locals RENAME COLUMN whatsapp TO phone;
            ALTER TABLE public.locals RENAME COLUMN test_swap TO whatsapp;
        """, "M052 exact predecessor catalogue mismatch"),
        ("m052_exit_default", "do $m052_final$",
         "ALTER TABLE public.locals ALTER COLUMN type DROP DEFAULT;",
         "M052 predecessor catalogue changed outside declared FK effects"),
        ("m053_entry_nullability", "do $m053_assert_predecessor$",
         "ALTER TABLE public.locals ALTER COLUMN panel_handle DROP NOT NULL;",
         "M053 exact predecessor catalogue mismatch"),
        ("m053_exit_predicate", "do $m053_postcheck$", """
            DROP INDEX public.locals_panel_handle_unique;
            CREATE UNIQUE INDEX locals_panel_handle_unique ON public.locals(panel_handle)
              WHERE panel_handle IS NOT NULL AND type='club';
        """, "M053 undeclared predecessor catalogue drift"),
        ("m052_entry_uniqueness", "do $m052_assert_predecessor$", """
            DROP INDEX public.locals_panel_handle_unique;
            CREATE INDEX locals_panel_handle_unique ON public.locals(panel_handle) WHERE panel_handle IS NOT NULL;
        """, "M052 exact predecessor catalogue mismatch"),
        ("final_visibility_column", "DO $preserve_locals$",
         "ALTER TABLE public.locals ALTER COLUMN is_published SET DEFAULT true;",
         "Populated public.locals structure changed before ledger seal"),
    ]
    evidence = {"sql_sha256": sha256(sql).hexdigest(), "rejections": {}}
    with cluster.connect("ev15_pre", "postgres") as db:
        shape = locals_shape(db)
        assert len(shape[0]) == 25 and len(shape[1]) == 4
        assert shape[0][11][:5] == ["type", "12", "text", "t", "'bar'::text"]
        assert shape[0][12][:5] == ["panel_handle", "13", "text", "t", None]
        assert [c[3] for c in shape[0][14:18]] == ["f"] * 4
        assert any(i[0] == "locals_panel_handle_unique" and i[2:4] == ["(panel_handle IS NOT NULL)", "t"] for i in shape[1])
        baseline, original = ledger_digest(db), counts(db)
        assert baseline[0] == "21"
        # Inject a single deviation in a disposable transaction immediately before the named guard.
        for name, anchor, change, expected in cases:
            marker = anchor.encode()
            assert sql.count(marker) == 1
            altered = sql.replace(marker, change.encode() + b"\n" + marker)
            evidence["rejections"][name] = qualified_failure(db, altered, "55000", expected)
            assert ledger_digest(db) == baseline and counts(db) == original and locals_shape(db) == shape
            assert db.query("SELECT to_regnamespace('access_transition_history') IS NULL") == [["t"]]
        db.query(sql)
    with cluster.connect("ev15_pre", "postgres") as db:
        assert locals_shape(db) == shape and counts(db) == original
        assert ledger_rows(db, build.LEDGER_VERSION) == baseline and ledger_digest(db)[0] == "22"
        assert db.query("SELECT name FROM supabase_migrations.schema_migrations WHERE version='" +
                        build.LEDGER_VERSION + "'") == [[build.LEDGER_NAME]]
        evidence["role_checks"] = check_shared_acl(db)["role_probes"]
        evidence["commit"] = {"before": 21, "after": 22, "columns": 25, "indexes": 4,
                              "original_rows_and_catalogue_preserved": True}
    return evidence


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pg-bin", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=False)
    with TemporaryDirectory(prefix="locals-", dir=args.output) as temp:
        with Cluster(Path(temp)/"pg", args.pg_bin, "supabase_admin") as cluster:
            result = verify(cluster)
        assert not cluster.started
    (args.output/"results.json").write_text(json.dumps(result, indent=2)+"\n", encoding="utf-8")
    print("PASS_POPULATED_LOCALS_LOCAL")
