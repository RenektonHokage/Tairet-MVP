"""Build the artifact for the documented populated 17.6 predecessor. No database connection."""
from pathlib import Path
from hashlib import sha256
from argparse import ArgumentParser
import importlib.util
import json
import re

HERE = Path(__file__).resolve().parent
PARENT = HERE.parent
ROOT = PARENT.parents[3]
R8 = ROOT / "infra/sql/profiles/events-hosted-r8/manifest.json"
PREFIX = "351424772cddd652b7012b204d0fd1b960dacb780f2fb5f207968a2d816e53d3"
LEDGER_VERSION = "20261125000004"
LEDGER_NAME = "events_populated_pg176_c46_c54_v163"


def read(name):
    return (HERE / name).read_text(encoding="utf-8")


def checked(text, old, new, count=1):
    if text.count(old) != count:
        raise ValueError("Unexpected source anchor: " + old[:100])
    return text.replace(old, new)


def digest(raw):
    return sha256(raw).hexdigest()


def literal(value):
    return "'" + value.replace("'", "''") + "'"


def source(stage):
    raw_manifest = R8.read_bytes()
    if digest(raw_manifest) != "a967925c77e7f2423472f0dbdb792017db42f7fe4ce208fe11787ab057d80af7":
        raise ValueError("Historical R8 manifest bytes changed")
    manifest = json.loads(raw_manifest)
    if manifest["candidateContentId"] != "b2dac80ea5c0685dca93b4777f0a9066039ed8e2046dcc07961e65a931c9654b":
        raise ValueError("Unexpected reference profile")
    row, = (r for r in manifest["installationSteps"] if r["logicalPath"] and
            Path(r["logicalPath"]).name.startswith(f"{stage:03}_access"))
    raw = (ROOT / row["physicalPath"]).read_bytes()
    if digest(raw) != row["sha256"]:
        raise ValueError("Historical source drift: " + row["physicalPath"])
    return raw.decode("utf8")


def inner(sql):
    if not re.search(r"(?im)^begin;\r?$",sql) or not sql.rstrip().lower().endswith("commit;"):
        raise ValueError("Missing historical transaction boundary")
    return re.sub(r"(?im)^begin;\r?$","",sql,count=1).rstrip()[:-len("commit;")]


def prefix():
    spec=importlib.util.spec_from_file_location("v15_populated_render",PARENT/"render.py")
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    raw=module.render()
    if digest(raw)!=PREFIX or not raw.endswith(b"COMMIT;\n"):
        raise ValueError("v1.5 prefix drift")
    return raw.decode("utf8").removesuffix("COMMIT;\n")


def cut_sql():
    matrix=json.loads(read("shared-columns.json"))
    values=[]; grants=[]
    for rel,rights in matrix.items():
        for priv,columns in rights.items():
            if priv not in ("select","update") or not all(re.fullmatch("[a-z_]+",c) for c in [rel,*columns]):
                raise ValueError("Invalid shared ACL source")
            values.extend("("+",".join(map(literal,[rel,priv,col]))+")" for col in columns)
            grants.append(f"GRANT {priv.upper()} ({','.join(columns)}) ON TABLE public.{rel} TO service_role;")
    acl=checked(checked(read("shared-acl.sql"),"__COLUMN_MATRIX__",",\n".join(values)),"__COLUMN_GRANTS__","\n".join(grants))
    pins=json.loads(read("function-pins.json"))
    rows=",\n".join("("+",".join(map(literal,row))+")" for row in pins)
    return acl+"\n"+checked(read("definition-comparison.sql"),"__FUNCTION_PINS__",rows)+"\n"+read("cut.sql")


def stage51():
    sql=inner(source(51))
    # The installed source and LF reference both remain pinned; only their comparison changes.
    sql=checked(sql,"pg_catalog.current_setting('server_version_num')<>'170011'",
                "pg_catalog.current_setting('server_version_num')<>'170006'")
    sql=checked(sql,"requires qualified PostgreSQL 17.11","requires qualified PostgreSQL 17.6")
    sql=checked(sql,"pg_get_function_arguments(p.oid),p.prosrc,",
                "pg_get_function_arguments(p.oid),pg_temp.events_definition_176(p.oid,true),")
    needle="pg_catalog.pg_get_functiondef(pg_catalog.to_regprocedure(v_proc.key))"
    sql=checked(sql,needle,"pg_temp.events_definition_176(pg_catalog.to_regprocedure(v_proc.key),false)",2)
    # Only the independently checked column grants on the three shared relations differ from
    # the original column descriptor; everything else in the eight-group comparison is retained.
    sql=checked(sql,"coalesce(co.collname,''),a.attacl)",
                "coalesce(co.collname,''),case when r.relname in('locals','events','event_panel_users') then null::aclitem[] else a.attacl end)")
    sql=checked(sql,"execute v_catalog_query into v_catalog;\n if v_catalog is distinct from v_expected",
                "perform pg_temp.events_assert_acl(true);\n execute v_catalog_query into v_catalog;\n if v_catalog is distinct from v_expected")
    old="or v_attempt.last_error is not null or v_attempt.manual_review_reason is not null then\n   raise exception using errcode='55000',message='Migration 051 historical approved predecessor is ineligible'"
    new="""or ((v_attempt.last_error is not null or v_attempt.manual_review_reason is not null)
      and not exists(select from pg_temp.events_adoption_cut h where h.order_id=v_order.id
       and h.payment_attempt_id=v_attempt.id and h.disposition='financial_receipt')) then
   raise exception using errcode='55000',message='Migration 051 historical approved predecessor is ineligible'"""
    return checked(sql,old,new)



CORE_TABLES = """access_checkout_idempotency_keys access_email_delivery_admissions access_email_delivery_attempts
access_entries access_order_fulfillment_authorizations access_order_fulfillments access_order_items access_orders
access_stock_limits access_stock_reservations access_ticket_types bancard_shop_process_id_seq payment_attempts
access_activity_events access_reconciliation_cases access_refund_cases""".split()


def projection_support():
    signatures = json.loads(re.search(r"v_definition_hashes constant jsonb:='(.*?)'::jsonb;",source(51))[1])
    names = {s.split("(")[0].split(".")[1] for s in signatures}
    for stage in (51,52,53,54):
        names.update(re.findall(r"(?i)create\s+(?:or\s+replace\s+)?function\s+public\.([a-z_0-9]+)\s*\(",source(stage)))
    return checked(checked(read("catalog-partition.sql"),"__OWN_TABLES__",",".join(map(literal,CORE_TABLES))),
                   "__OWN_FUNCTIONS__",",".join(map(literal,sorted(names))))


def populated_locals_reference(text, stage):
    """Adapt only the pinned expected literal. The observed catalogue is read as before."""
    delimiter = f"$m{stage:03}_frozen_predecessor$"
    before, frozen, after = text.split(delimiter)
    catalog = json.loads(frozen)
    profile = json.loads(read("locals-reference.json"))
    columns = {row["name"]: row for row in catalog["columns"]
               if (row["schema"], row["table"]) == ("public", "locals")}
    order = profile["columnOrder"]
    if len(order) != len(columns) or set(order) != columns.keys():
        raise ValueError("Unexpected public.locals columns in the pinned reference")
    for position, name in enumerate(order, start=1):
        columns[name]["position"] = position
    for name, properties in profile["columnOverrides"].items():
        columns[name].update(properties)
    catalog["columns"].extend(profile["additionalColumns"])
    catalog["indexes"].append(profile["additionalIndex"])
    return delimiter.join((before, "\n" + json.dumps(catalog, indent=2, ensure_ascii=False) + "\n", after))


def catalog_stage(stage):
    text=populated_locals_reference(inner(source(stage)), stage)
    if stage==53:
        text=checked(text,"current_setting('server_version_num')::integer<>170011","current_setting('server_version_num')::integer<>170006")
        text=checked(text,"requires PostgreSQL 17.11","requires qualified PostgreSQL 17.6")
    anchor="create function pg_temp.ev_hosted_platform_reference("
    end="end;$ev_hosted_platform$;"
    start=text.index(anchor); stop=text.index(end,start)+len(end)
    text=text[:start]+"-- Fresh-only platform adapter superseded by the populated comparative and preservation gates.\n"+text[stop:]
    text=checked(text,"p_catalog:=pg_temp.ev_hosted_platform_reference(p_catalog);","p_catalog:=pg_temp.events_catalog_partition(p_catalog,false);")
    name="pg_get_functiondef(p.oid)"
    old="'definitionSHA256',encode(sha256(convert_to("+name+",'UTF8'))"
    compare="case when p.proname in('create_access_paid_checkout','confirm_bancard_access_payment','next_bancard_shop_process_id') and position(chr(13) in p.prosrc)>0 then pg_temp.events_definition_176(p.oid,false) else "+name+" end"
    text=checked(text,old,"'definitionSHA256',encode(sha256(convert_to("+compare+",'UTF8'))")
    tag=f"m{stage:03}";read_catalog=f"pg_temp.access_{tag}_catalog()"
    marker="end;$"+tag+"_assert_predecessor$;"
    text=checked(text,marker,marker+f"\nCREATE TEMP TABLE events_{tag}_external ON COMMIT DROP AS SELECT pg_temp.events_catalog_partition({read_catalog},true) AS original;")
    return text+f"""
DO $outside$
BEGIN
 IF pg_temp.events_catalog_partition({read_catalog},true) IS DISTINCT FROM
     (SELECT original FROM pg_temp.events_{tag}_external) THEN
   RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='External catalog changed during {tag}';
 END IF;
 PERFORM pg_temp.events_assert_acl(true);
END;$outside$;
"""


def outside_capture():
    raw = source(52)
    start = raw.index("create function pg_temp.access_m052_catalog()")
    end_tag = "$m052_temp_catalog$;"
    stop = raw.index(end_tag, start) + len(end_tag)
    original = checked(raw[start:stop], "access_m052_catalog()", "events_outside_catalog()")
    return original + """
CREATE TEMP TABLE events_outside_before ON COMMIT DROP AS
  WITH original AS MATERIALIZED (SELECT pg_temp.events_outside_catalog() AS value)
  SELECT pg_temp.events_catalog_partition(value,true) AS catalogue,
         pg_temp.events_locals_structure(value) AS locals_structure FROM original;
"""


def canonical_contract():
    pins = json.loads(read("rpc-digests.json"))
    rows = ",\n".join("(" + ",".join(literal(r[k]) for k in ("signature","before","after")) + ")" for r in pins)
    return "\n".join([read("historical-disposition.sql"), read("historical-guards.sql"),
                      checked(read("rpc-apply.sql"), "__RPC_DIGESTS__", rows), read("rpc-deltas.sql"), read("final-rights.sql")])


def render():
    import base64
    ledger = read("ledger.sql").replace("__VERSION__", LEDGER_VERSION).replace("__NAME__", LEDGER_NAME)
    ledger = checked(ledger, "__LEDGER_ROWS__", json.dumps(json.loads(read("prior-ledger.json")), separators=(",",":")))
    old = prefix()
    if not old.startswith("BEGIN;\n"):
        raise ValueError("Missing original BEGIN")
    # The registered payload is the executable body between the single outer transaction's boundaries.
    core = "\n".join(["SET LOCAL timezone='UTC'; SET LOCAL datestyle='ISO,YMD';",ledger,old[len("BEGIN;\n"):],
        cut_sql(),read("vertical-preimages.sql"),projection_support(),outside_capture(),stage51(),catalog_stage(52),catalog_stage(53),
        inner(source(54)), """
DO $preserve_outside$ BEGIN
 IF pg_temp.events_catalog_partition(pg_temp.events_outside_catalog(),true) IS DISTINCT FROM
    (SELECT catalogue FROM pg_temp.events_outside_before) THEN
    RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='External environment changed between C50 and C54';
 END IF;
 PERFORM pg_temp.events_assert_acl(true);
END;$preserve_outside$;""",
        inner((PARENT/"callback-profiles.sql").read_text(encoding="utf-8")),canonical_contract(),
        (PARENT/"preserve.sql").read_text(encoding="utf-8"), """
DO $preserve_locals$ BEGIN
 IF pg_temp.events_locals_structure(pg_temp.events_outside_catalog()) IS DISTINCT FROM
    (SELECT locals_structure FROM pg_temp.events_outside_before) THEN
   RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Populated public.locals structure changed before ledger seal';
 END IF;
END;$preserve_locals$;"""])
    payload = core.encode("utf-8")
    identity = digest(payload)
    encoded = base64.b64encode(payload).decode("ascii")
    seal = f"""
INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES (
 '{LEDGER_VERSION}','{LEDGER_NAME}',ARRAY[convert_from(decode('{encoded}','base64'),'UTF8')]);
DO $seal_ledger$ BEGIN
 IF (SELECT count(*) FROM supabase_migrations.schema_migrations)<>(SELECT count(*)+1 FROM pg_temp.events_prior_ledger)
    OR EXISTS(SELECT FROM pg_temp.events_prior_ledger p LEFT JOIN supabase_migrations.schema_migrations m USING(version)
       WHERE to_jsonb(m) IS DISTINCT FROM p.original)
    OR NOT EXISTS(SELECT FROM supabase_migrations.schema_migrations WHERE version='{LEDGER_VERSION}' AND name='{LEDGER_NAME}'
       AND cardinality(statements)=1 AND encode(sha256(convert_to(statements[1],'UTF8')),'hex')='{identity}') THEN
   RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Populated ledger final seal mismatch';
 END IF;
END;$seal_ledger$;
COMMIT;
"""
    return b"BEGIN;\n" + payload + seal.encode("utf-8")


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="New SQL file; existing files are never overwritten")
    target = parser.parse_args().output
    result = render()
    with target.open("xb") as output:
        output.write(result)
    print(digest(result))
