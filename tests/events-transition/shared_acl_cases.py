"""Verify the shared-table contract on the populated loopback database after C54."""
from loopback_pg import DatabaseError


# public.ts and localPublication.ts use the two distinct visibility predicates.
# panelLocal.ts accepts these update fields and always sets updated_at itself.
LOCAL_READ = (
    "id", "name", "slug", "type", "address", "location", "city", "latitude", "longitude",
    "hours", "opening_hours", "additional_info", "phone", "whatsapp", "ticket_price",
    "gallery", "attributes", "min_age", "is_published", "is_club_catalog_hidden",
)
LOCAL_UPDATE = (
    "name", "address", "location", "city", "latitude", "longitude", "hours", "opening_hours",
    "additional_info", "phone", "whatsapp", "gallery", "attributes", "min_age", "updated_at",
)
# panelEvents.ts also reads ends_at and both check-in bounds for the EventPanel summary.
EVENT_READ = (
    "id", "slug", "title", "status", "starts_at", "timezone", "location_name", "address",
    "organizer_name", "description", "cover_image_url", "ends_at", "checkin_valid_from",
    "checkin_valid_to",
)
MEMBERSHIP_READ = ("event_id", "auth_user_id", "role", "display_name")
SERVICE_COLUMNS = {
    "locals": {"SELECT": LOCAL_READ, "UPDATE": LOCAL_UPDATE},
    "events": {"SELECT": EVENT_READ},
    "event_panel_users": {"SELECT": MEMBERSHIP_READ},
}
TABLE_RIGHTS = ("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER", "MAINTAIN")
COLUMN_RIGHTS = ("SELECT", "INSERT", "UPDATE", "REFERENCES")
SHARED_RELATIONS = """
    SELECT c.* FROM pg_catalog.pg_class c
    WHERE c.relnamespace = 'public'::regnamespace
      AND c.relname IN ('locals', 'events', 'event_panel_users')
"""


def _catalog(db):
    rows = db.query(f"""
        WITH shared AS ({SHARED_RELATIONS})
        SELECT c.relname, a.attname, pg_get_userbyid(c.relowner), c.relkind,
               c.relrowsecurity, c.relforcerowsecurity,
               EXISTS (SELECT 1 FROM pg_catalog.pg_policy p WHERE p.polrelid = c.oid)
        FROM shared c JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
        WHERE a.attnum > 0 AND NOT a.attisdropped
    """)
    columns = {name: set() for name in SERVICE_COLUMNS}
    for table, column, *properties in rows:
        assert properties == ["postgres", "r", "t", "f", "f"], (table, properties)
        columns[table].add(column)
    for table, grants in SERVICE_COLUMNS.items():
        for names in grants.values():
            assert set(names) <= columns[table], (table, set(names) - columns[table])

    # PUBLIC is a pseudo-grantee. Check raw ACLs for it and for unexpected grantees,
    # then check effective rights as well, including role inheritance and grant options.
    unexpected = db.query(f"""
        WITH shared AS ({SHARED_RELATIONS}), acls AS (
            SELECT c.relname, c.relowner, c.relacl AS acl FROM shared c
            UNION ALL
            SELECT c.relname, c.relowner, a.attacl FROM shared c
            JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
            WHERE a.attnum > 0 AND NOT a.attisdropped
        )
        SELECT relname, x.grantee::text, x.privilege_type FROM acls
        CROSS JOIN LATERAL pg_catalog.aclexplode(acl) x
        WHERE x.grantee NOT IN (relowner, 'service_role'::regrole)
           OR x.grantor <> relowner
           OR (x.grantee = 'service_role'::regrole AND x.is_grantable)
    """)
    assert not unexpected, unexpected

    actual = db.query(f"""
        WITH shared AS ({SHARED_RELATIONS}), roles(role_name) AS (
            VALUES ('postgres'), ('service_role'), ('anon'), ('authenticated')
        ), rights AS (
            SELECT c.relname, '' AS column_name, role_name, priv,
                   has_table_privilege(role_name, c.oid, priv) AS allowed,
                   has_table_privilege(role_name, c.oid, priv || ' WITH GRANT OPTION') AS grantable
            FROM shared c CROSS JOIN roles
            CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) p(priv)
            UNION ALL
            SELECT c.relname, a.attname::text, role_name, priv,
                   has_column_privilege(role_name, c.oid, a.attnum, priv),
                   has_column_privilege(role_name, c.oid, a.attnum, priv || ' WITH GRANT OPTION')
            FROM shared c JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid
            CROSS JOIN roles CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','REFERENCES']) p(priv)
            WHERE a.attnum > 0 AND NOT a.attisdropped
        )
        SELECT relname, column_name, role_name, priv, allowed, grantable
        FROM rights WHERE allowed OR grantable
    """)
    expected = set()
    for table, names in columns.items():
        for right in TABLE_RIGHTS:
            expected.add((table, "", "postgres", right, "t", "t"))
        for name in names:
            for right in COLUMN_RIGHTS:
                expected.add((table, name, "postgres", right, "t", "t"))
        for right, allowed_names in SERVICE_COLUMNS[table].items():
            for name in allowed_names:
                expected.add((table, name, "service_role", right, "t", "f"))
    present = set(map(tuple, actual))
    assert present == expected, {"missing": sorted(expected - present), "extra": sorted(present - expected)}
    return {name: sorted(values) for name, values in columns.items()}


def _must_deny(db, name, sql):
    db.query("SAVEPOINT shared_acl_denied")
    try:
        db.query(sql)
    except DatabaseError as exc:
        assert exc.state == "42501", (name, exc.state, str(exc))
    else:
        raise AssertionError(f"Expected insufficient_privilege for {name}")
    finally:
        db.query("ROLLBACK TO SAVEPOINT shared_acl_denied")
        db.query("RELEASE SAVEPOINT shared_acl_denied")


def check_shared_acl(db):
    """Use an idle loopback connection; all probes run in one rolled-back read-only transaction."""
    # EXPLAIN without ANALYZE checks DML permissions when starting the executor
    # in explain-only mode. No application write, trigger or provider runs.
    plan = "EXPLAIN (COSTS OFF) "
    update_profile = ", ".join(f"{column} = DEFAULT" for column in LOCAL_UPDATE)
    bar_read = "SELECT id, name, type, is_published, opening_hours FROM public.locals WHERE type = 'bar' AND is_published LIMIT 0"
    club_read = (f"SELECT {', '.join(LOCAL_READ)} FROM public.locals "
                 "WHERE type = 'club' AND NOT is_club_catalog_hidden ORDER BY name, id LIMIT 0")
    event_read = f"SELECT {', '.join(EVENT_READ)} FROM public.events WHERE status = 'published' ORDER BY starts_at LIMIT 0"
    membership_read = (f"SELECT {', '.join(MEMBERSHIP_READ)} FROM public.event_panel_users "
                       "WHERE event_id IS NOT NULL AND auth_user_id IS NOT NULL LIMIT 0")
    profile_write = plan + f"UPDATE public.locals SET {update_profile} WHERE id IS NULL RETURNING id, name, gallery"
    bar_publish = plan + "UPDATE public.locals SET is_published = true, updated_at = now() WHERE type = 'bar' RETURNING id, slug"
    club_hide = plan + "UPDATE public.locals SET is_club_catalog_hidden = true WHERE type = 'club' RETURNING id, slug"
    event_publish = plan + "UPDATE public.events SET status = 'published' WHERE id IS NULL"
    membership_write = plan + "UPDATE public.event_panel_users SET role = 'staff', display_name = NULL WHERE event_id IS NULL"

    read_cases = {"bar_reservations": bar_read, "club_catalog": club_read, "event_panel_and_catalog": event_read,
                  "event_membership": membership_read}
    admin_cases = {"bar_publication": bar_publish, "club_visibility": club_hide,
                   "event_publication": event_publish, "membership_management": membership_write}
    service_denied = dict(admin_cases, local_private_field="SELECT email FROM public.locals LIMIT 0",
                          event_private_field="SELECT metadata FROM public.events LIMIT 0",
                          membership_internal_id="SELECT id FROM public.event_panel_users LIMIT 0")

    probes = {}
    db.query("BEGIN READ ONLY")
    try:
        columns = _catalog(db)
        for role, allowed, denied in (
            ("postgres", admin_cases, {}),
            ("service_role", dict(read_cases, local_owner_profile=profile_write), service_denied),
            ("anon", {}, dict(read_cases, local_owner_profile=profile_write)),
            ("authenticated", {}, dict(read_cases, local_owner_profile=profile_write)),
        ):
            db.query(f"SET LOCAL ROLE {role}")
            assert db.query("SELECT current_user, current_setting('transaction_read_only')") == [[role, "on"]]
            for sql in allowed.values():
                db.query(sql)
            for name, sql in denied.items():
                _must_deny(db, name, sql)
            probes[role] = {"allowed": list(allowed), "denied_42501": list(denied)}
    finally:
        db.query("ROLLBACK")
    return {"columns_checked": columns, "service_column_privileges": SERVICE_COLUMNS,
            "postgres_table_privileges": TABLE_RIGHTS, "public_or_other_grants": 0,
            "service_table_privileges": [], "client_direct_privileges": [],
            "role_probes": probes, "read_only": True}


def _pre_cut_state(db):
    from rehearse import ledger_digest

    state = db.query("""
        SELECT current_setting('server_version_num'), host(inet_server_addr()), session_user,
               to_regclass('public.access_order_fulfillments') IS NULL,
               to_regclass('public.access_order_fulfillment_authorizations') IS NULL,
               has_table_privilege('service_role', 'public.locals', 'UPDATE')
    """)
    assert state == [["170006", "127.0.0.1", "postgres", "t", "t", "t"]], state
    return ledger_digest(db)


def _reject_without_transition(db, candidate_sql, state, message):
    from rehearse import qualified_failure

    before = _pre_cut_state(db)
    rejection = qualified_failure(db, candidate_sql, state, message)
    assert _pre_cut_state(db) == before
    return dict(rejection, prefix_rolled_back=True, ledger_preserved=True)


def _external_table(db):
    return db.query("""
        SELECT c.oid, pg_get_userbyid(c.relowner), c.relacl, c.relrowsecurity,
               a.attnotnull, a.attacl, pg_get_constraintdef(k.oid),
               has_column_privilege('authenticated', c.oid, a.attnum, 'SELECT'),
               (SELECT count(*) FROM public.ev16_external_marker WHERE id = 1 AND note = 'synthetic')
        FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
        JOIN pg_constraint k ON k.conrelid = c.oid
        WHERE c.oid = 'public.ev16_external_marker'::regclass
          AND a.attname = 'note' AND k.conname = 'ev16_external_positive'
    """)


def check_catalog_drift(cluster, clone, predecessor, candidate_sql):
    """Exercise both sides of the partition on separate cloned pre-046 loopback databases."""
    assert isinstance(candidate_sql, bytes)
    late_gate = b"-- M052_TEST_LATE_ROLLBACK_POINT"
    assert candidate_sql.count(late_gate) == 1
    with cluster.connect(predecessor, "postgres") as db:
        _pre_cut_state(db)

    evidence = {}
    for name, setup, code, rejection in (
        ("ev15_v16_acl_drift", "GRANT SELECT (email) ON public.locals TO authenticated",
         "P0001", "Unexpected shared ACL or policy on locals"),
        # This C53 name is absent from the signed C52 predecessor. The extra overload
        # survives C50/C51 and must fail the C52 application comparison itself.
        ("ev15_v16_routine_drift", """
            CREATE FUNCTION public.open_access_m053_payment_review(text) RETURNS boolean
            LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path = '' AS 'SELECT false';
            REVOKE ALL ON FUNCTION public.open_access_m053_payment_review(text)
            FROM PUBLIC, anon, authenticated, service_role
        """, "55000", "M052 exact predecessor catalogue mismatch"),
    ):
        clone(cluster, name, predecessor)
        with cluster.connect(name, "postgres") as db:
            db.query(setup)
            evidence[name] = _reject_without_transition(db, candidate_sql, code, rejection)

    target = "ev15_v16_external_catalog"
    clone(cluster, target, predecessor)
    with cluster.connect(target, "postgres") as db:
        db.query("""
            CREATE TABLE public.ev16_external_marker (
                id smallint PRIMARY KEY, note text NOT NULL,
                CONSTRAINT ev16_external_positive CHECK (id > 0)
            );
            ALTER TABLE public.ev16_external_marker ENABLE ROW LEVEL SECURITY;
            REVOKE ALL ON public.ev16_external_marker FROM PUBLIC, anon, authenticated, service_role;
            GRANT SELECT (note) ON public.ev16_external_marker TO authenticated;
            INSERT INTO public.ev16_external_marker VALUES (1, 'synthetic')
        """)
        before = _external_table(db)
        assert len(before) == 1 and before[0][1] == "postgres"
        assert before[0][3:5] == ["t", "t"] and before[0][-2:] == ["t", "1"]

        # Change one field of the synthetic external object after the M052 snapshot.
        # This test-only fault must trip the complement check and roll back the change.
        fault = b"\nALTER TABLE public.ev16_external_marker ALTER COLUMN note DROP NOT NULL;\n"
        evidence["external_column_drift"] = _reject_without_transition(
            db, candidate_sql.replace(late_gate, late_gate + fault),
            "55000", "External catalog changed during m052",
        )
        assert _external_table(db) == before

        db.query(candidate_sql)
        assert db.query("SELECT to_regprocedure('public.consume_access_event_entry(uuid,uuid,uuid,text)') IS NOT NULL "
                        "AND EXISTS (SELECT FROM pg_attribute WHERE attrelid = 'public.access_entries'::regclass "
                        "AND attname = 'event_checkin_method' AND attnum > 0 AND NOT attisdropped)") == [["t"]]
        assert _external_table(db) == before
        evidence["external_table_preserved"] = {
            "oid_owner_rls_acl_column_constraint_and_row": True, "through": "054",
        }
    return evidence
