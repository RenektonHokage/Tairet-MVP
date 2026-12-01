"""Check and model the adjacent informational reader's prerequisite only in these synthetic databases."""
from loopback_pg import DatabaseError
from panel_fixtures import checked

LIST_COLUMNS = ("id","slug","name","type","location","city","latitude","longitude","gallery","attributes",
                "min_age","opening_hours","is_published","is_club_catalog_hidden","commercial_mode")


def verify_and_model(db):
    checked(db)
    # 060 is preserved verbatim. Its pre-Events fixture used a table-wide backend grant.
    # Here the populated v1.6.3 predecessor grants nominal columns, including all older list fields.
    sql = "SELECT "+",".join(LIST_COLUMNS)+" FROM public.locals LIMIT 0"
    inspect = ("SELECT x FROM unnest(ARRAY["+",".join("'"+x+"'" for x in LIST_COLUMNS)
               +"]) x WHERE NOT has_column_privilege('service_role','public.locals',x,'SELECT')")
    missing = [x for x, in db.query(inspect)]
    if not missing: return {"provided_by_base":True}
    if missing != ["commercial_mode"]: raise RuntimeError("Unrecognized shared-column prerequisite")
    db.query("BEGIN; SET LOCAL ROLE service_role")
    try:
        db.query(sql)
    except DatabaseError as error:
        if error.state != "42501": raise
        rejection = str(error)
    else: raise RuntimeError("Expected a missing column grant on the combined synthetic baseline")
    finally: db.query("ROLLBACK")
    grant = "GRANT SELECT(commercial_mode) ON public.locals TO service_role"
    db.query("BEGIN; "+grant+"; SET LOCAL ROLE service_role")
    db.query(sql)
    db.query("ROLLBACK")
    if [x for x, in db.query(inspect)] != missing: raise RuntimeError("Rollback did not restore the baseline")
    checked(db)
    db.query(grant)
    assert db.query("SELECT has_table_privilege('service_role','public.locals','SELECT'),"
                    "has_column_privilege('service_role','public.locals','commercial_mode','INSERT,UPDATE'),"
                    "has_column_privilege('anon','public.locals','commercial_mode','SELECT,INSERT,UPDATE'),"
                    "has_column_privilege('authenticated','public.locals','commercial_mode','SELECT,INSERT,UPDATE')")==[["f","f","f","f"]]
    return {"provided_by_base":False,"role":"service_role","relation":"public.locals","verified_columns":LIST_COLUMNS,
            "missing_select":missing,"initial_sqlstate":"42501","message":rejection,"nominal_probe_passed":True,
            "probe_rolled_back":True,"synthetic_only_select_applied":True,"new_write_privileges":False,
            "new_public_privileges":False}
