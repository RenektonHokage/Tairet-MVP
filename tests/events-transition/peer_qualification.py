"""Qualify source comparators on the isolated local peer, independently of the rollout renderer."""
import json
import re
from hashlib import sha256

SOURCE = {
    51:"576a2cf78689df2dbe882ddfa13303cf6db0412a5e69aca50fdcae3d5de1af35",
    53:"208e61eff174919dbe0c1561d05eb7b94b904c6cb527ecbd66c7d947ffda5e47",
}

def qualify(db, stage, sql):
    if sha256(sql.encode()).hexdigest()!=SOURCE[stage]:
        raise ValueError("Peer source is not the accepted historical blob")
    identity=db.query("SELECT current_database(),current_setting('cluster_name'),current_setting('server_version_num')")[0]
    assert identity[0] in ("ev15_observed","ev15_contract") and identity[1:]==["events_transition_046bb7c519","170006"]
    db.query("BEGIN;SET LOCAL search_path=''")
    try:
        if stage==51:
            query=re.search(r"v_catalog_query constant text := \$catalogue\$(.*?)\$catalogue\$;",sql,re.S)[1]
            expected=json.loads(re.search(r"v_expected constant jsonb := '(.*?)'::jsonb;",sql)[1])
            defs=json.loads(re.search(r"v_definition_hashes constant jsonb:='(.*?)'::jsonb;",sql)[1])
            assert len(defs)==17 and len(expected)==8 and json.loads(db.query(query)[0][0])==expected
            for signature,expected_hash in defs.items():
                assert re.fullmatch(r"[a-z_0-9.(), \[\]]+",signature)
                val=db.query("SELECT encode(sha256(convert_to(pg_get_functiondef('"+signature+"'::regprocedure),'UTF8')),'hex')")
                assert val==[[expected_hash]]
            proof={"catalog_groups":{k:v[0] for k,v in expected.items()},"complete_function_definitions":17}
            gate="pg_catalog.current_setting('server_version_num')<>'170011'"
        else:
            start=sql.index("create temporary table access_m053_predecessor(expected jsonb)")
            end=sql.index("-- M053_TEST_EARLY_ROLLBACK_POINT",start)
            # This pinned prefix creates only temporary comparison objects and executes the
            # original comparison against the independently frozen M052 material catalogue.
            db.query(sql[start:end])
            row=db.query(
                "SELECT (SELECT count(*) FROM jsonb_object_keys(expected)),"
                "encode(sha256(convert_to(expected::text,'UTF8')),'hex') FROM pg_temp.access_m053_predecessor")
            proof={"complete_frozen_catalog_collections":int(row[0][0]),"complete_frozen_catalog_sha256":row[0][1]}
            gate="current_setting('server_version_num')::integer<>170011"
    finally:
        db.query("ROLLBACK")
    assert sql.count(gate)==1
    scoped="(current_setting('server_version_num') <> '170006' OR current_setting('cluster_name') <> 'events_transition_046bb7c519' OR current_database() NOT IN ('ev15_observed','ev15_contract'))"
    return sql.replace(gate,scoped),proof
