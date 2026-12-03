"""Run the three organizer read contracts on isolated clones of one V2 installation."""
from argparse import ArgumentParser
from hashlib import sha256
import importlib.util
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "events-panel"))
from run_postgres import BASE_SQL_SHA256, MIGRATIONS, ROOT, Cluster, clone, prepare, renderer

SUCCESSORS = (
    "061_events_organizer_commercial.sql",
    "062_events_organizer_entries.sql",
    "063_events_organizer_activity.sql",
)


def focused(suite, pg_bin, output):
    output.mkdir(parents=True, exist_ok=False)
    sources = ROOT / "infra/sql/migrations"
    files = [*MIGRATIONS.values(), *SUCCESSORS]
    result = {"postgres": "17.6", "sha256": {f: sha256((sources / f).read_bytes()).hexdigest() for f in files}, "cases": {}}
    with TemporaryDirectory(prefix="organizer-", dir=output) as directory:
        with Cluster(Path(directory) / "cluster", pg_bin, "supabase_admin") as cluster:
            build = renderer()
            sql = build.render()
            assert sha256(sql).hexdigest() == BASE_SQL_SHA256
            prepare(cluster, build)
            with cluster.connect("ev15_pre", "postgres") as db:
                db.query(sql)
                for filename in files:
                    db.query((sources / filename).read_bytes())
            for key, filename in {"commerce": "commercial_contract", "entries": "operational_cases", "activity": "activity_cases"}.items():
                if suite not in ("all", key):
                    continue
                database = "ev15_organizer_" + key
                clone(cluster, database, "ev15_pre")
                with cluster.connect(database, "postgres") as db:
                    db.query("ALTER DATABASE " + database + " SET search_path TO public, extensions")
                # V2 has similarly named cases. Load the requested file by its exact path.
                spec = importlib.util.spec_from_file_location("organizer_" + key, HERE / (filename + ".py"))
                module = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(module)
                result["cases"][key] = module.run(cluster, database)
    result["cluster_stopped"] = True
    (output / "result.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return result


if __name__ == "__main__":
    args = ArgumentParser(description=__doc__)
    args.add_argument("--pg-bin", required=True, type=Path)
    args.add_argument("--work-dir", required=True, type=Path)
    args.add_argument("--suite", choices=["commerce", "entries", "activity", "all"], default="all")
    options = args.parse_args()
    print(json.dumps(focused(options.suite, options.pg_bin, options.work_dir), indent=2))
