"""Render one atomic populated upgrade through C50; this program never connects to a DB."""
from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
SOURCES = [
  [
    "infra/sql/migrations/046_access_core_recoverable_fulfillment.sql",
    "6f1b39fc66b53856e19475b20539de1377f20e29fe6ad99a79472c97dba2fe0c"
  ],
  [
    "infra/sql/migrations/047_access_email_preclaim_terminal_failure.sql",
    "6bebbe803cc5c85094352bbcbc261df5ce26780fb1ae38d956089f48b67f20b4"
  ],
  [
    "infra/sql/migrations/048_access_email_preclaim_terminal_after_ambiguous.sql",
    "249a75c0da2f80a66e0d0717a88d8c4710cf51f210098078a375692fd4567532"
  ],
  [
    "infra/sql/migrations/049_access_email_delivery_claim_correlation.sql",
    "cc3b71a988fafa3298344ec73731abc0ce8219c1dc35110e59916e5344f6d234"
  ],
  [
    "infra/sql/profiles/events-hosted-r8/migrations/050_access_events_durable_tanda_and_scope_contract.sql",
    "2081db4ff47341d511757c94da55c9c31c4a012fb1b5baab5f909f0fa6089b29"
  ]
]


def read_source(path, fingerprint):
    data = (ROOT / path).read_bytes()
    if sha256(data).hexdigest() != fingerprint:
        raise ValueError(f"Historical source changed: {path}")
    sql = data.decode("utf-8")
    if not sql.startswith("begin;\n") or not sql.endswith("\ncommit;\n"):
        raise ValueError(f"Unrecognized outer transaction: {path}")
    return sql.removeprefix("begin;\n").removesuffix("\ncommit;\n")


def once(sql, old, new):
    if sql.count(old) != 1:
        raise ValueError("Historical anchor is missing or ambiguous")
    return sql.replace(old, new, 1)


def render():
    expected = json.loads((HERE / "predecessor.json").read_bytes())
    if expected.pop("read_only") != "on" or expected["version"] != "170006":
        raise ValueError("Unexpected predecessor receipt")
    gate = (HERE / "entry.sql").read_text(encoding="utf-8")
    query = (HERE / "predecessor.sql").read_text(encoding="utf-8").strip().removesuffix(";")
    gate = once(gate, "__PREDECESSOR_QUERY__", query)
    gate = once(gate, "__PREDECESSOR_JSON__", json.dumps(expected, ensure_ascii=False, separators=(",", ":")))
    parts = ["BEGIN;", gate]
    for name, digest in SOURCES:
        body = read_source(name, digest)
        if Path(name).name.startswith("050_"):
            comparator = (HERE / "050-comparator.sql").read_text(encoding="utf-8")
            acl = (HERE / "050-acl.sql").read_text(encoding="utf-8")
            search_path = "set local search_path = pg_catalog, public;"
            body = once(body, search_path, search_path + "\n" + comparator)
            marker = "-- Re-read identities after every application-lock wait, before application DDL."
            body = once(body, marker, acl + "\n" + marker)
            original = "pg_catalog.pg_get_functiondef(helper.oid)"
            if body.count(original) != 3:
                raise ValueError("Exactly three 050 predecessor checks are required")
            body = body.replace(original, "pg_temp.events_050_definition_17_6(helper.oid)")
        parts.extend([f"-- Source {name} SHA256 {digest}", body])
    parts.extend([(HERE / "preserve.sql").read_text(encoding="utf-8"), "COMMIT;", ""])
    return "\n".join(parts).encode("utf-8")


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="New output SQL file")
    args = parser.parse_args()
    rendered = render()
    with args.output.open("xb") as target:
        target.write(rendered)
    print(sha256(rendered).hexdigest())
