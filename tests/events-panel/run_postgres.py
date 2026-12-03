"""Run the affected Events panel contracts against disposable, synthetic PostgreSQL 17.6."""
from argparse import ArgumentParser
from hashlib import sha256
from importlib import import_module
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tests/events-transition"))
from loopback_pg import Cluster
from rehearse import clone
from rehearse_populated import prepare, renderer

MIGRATIONS = {
    "commercial": "057_events_panel_commercial_reads.sql",
    "operational": "058_events_panel_operational_reads.sql",
    "resend": "059_events_panel_order_resends.sql",
}
BASE_SQL_SHA256 = "bd6d6c7021a900ffb48122820d0fbb4513ea0881ff768a90fb680d2bf1cc66bc"


def run(suite, binaries, output):
    output.mkdir(parents=True, exist_ok=False)
    build = renderer()
    sql = build.render()
    assert sha256(sql).hexdigest() == BASE_SQL_SHA256
    selected = list(MIGRATIONS) if suite == "all" else [suite]
    evidence = {"server": "127.0.0.1 / 17.6", "base_sql_sha256": BASE_SQL_SHA256, "suites": {}}
    with TemporaryDirectory(prefix="synthetic-", dir=output) as temp:
        with Cluster(Path(temp) / "cluster", binaries, "supabase_admin") as cluster:
            prepare(cluster, build)
            with cluster.connect("ev15_pre", "postgres") as db:
                db.query(sql)
                installed = db.query("SELECT count(*) FROM supabase_migrations.schema_migrations "
                                     "WHERE version='20261125000004' AND name='events_populated_pg176_c46_c54_v163'")
                assert installed == [["1"]]
                if suite == "all":
                    for migration in MIGRATIONS.values():
                        db.query((ROOT / "infra/sql/migrations" / migration).read_bytes())
            for case in selected:
                name = "ev15_panel_" + case
                clone(cluster, name, "ev15_pre")
                with cluster.connect(name, "postgres") as db:
                    db.query("ALTER DATABASE " + name + " SET search_path TO public, extensions")
                    if suite != "all":
                        db.query((ROOT / "infra/sql/migrations" / MIGRATIONS[case]).read_bytes())
                evidence["suites"][case] = import_module(case + "_cases").run(cluster, name)
    evidence["cluster_stopped"] = True
    (output / "result.json").write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")
    return evidence


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--suite", choices=[*MIGRATIONS, "all"], default="all")
    parser.add_argument("--pg-bin", required=True, type=Path)
    parser.add_argument("--work-dir", required=True, type=Path)
    args = parser.parse_args()
    print(json.dumps(run(args.suite, args.pg_bin, args.work_dir), indent=2))
