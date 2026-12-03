"""Read-only gate projections and their handoff to the existing manual check-in RPC."""
import json
from uuid import uuid4

from loopback_pg import DatabaseError
from panel_fixtures import encoded, literal, new_event, purchase


def run(cluster, database):
    with cluster.connect(database, "postgres") as db:
        group = new_event(db)
        other = new_event(db)
        paid = purchase(db, group, [1, 1])
        foreign = purchase(db, other)
        event, owner, staff = (group[k] for k in ("eventId", "ownerId", "staffId"))
        signature = "public.read_events_panel_operational_entries(uuid,uuid,text,text,jsonb,timestamptz,uuid,integer)"
        access = db.query(f"""select r,has_function_privilege(r,{literal(signature)},'execute')
                             from unnest(array['anon','authenticated','service_role']) as r""")
        assert access == [["anon", "f"], ["authenticated", "f"], ["service_role", "t"]]
        assert db.query(f"select prosecdef, provolatile from pg_proc where oid={literal(signature)}::regprocedure") == [["f", "s"]]

        def rpc(mode="page", filters=None, *, actor=owner, role="owner", scope=event, limit=25, cursor=None):
            time, entry = ("NULL", "NULL") if cursor is None else (literal(cursor["createdAt"]), literal(cursor["id"]))
            value = db.query(f"""select public.read_events_panel_operational_entries(
                {literal(scope)}, {literal(actor)}, {literal(role)}, {literal(mode)}, {encoded(filters or {})},
                {time}, {entry}, {int(limit)})""")
            return json.loads(value[0][0])

        def expect_denied(fn, code):
            try:
                fn()
            except DatabaseError as err:
                if err.state != code:
                    raise
            else:
                raise AssertionError("missing expected SQLSTATE " + code)

        db.query("set role service_role")
        expect_denied(lambda: rpc(actor=other["ownerId"]), "42501")
        expect_denied(lambda: rpc(actor=str(uuid4())), "42501")
        expect_denied(lambda: rpc(actor=staff, role="owner"), "42501")
        expect_denied(lambda: rpc(mode="export", actor=staff, role="staff"), "42501")
        expect_denied(lambda: rpc(filters={"actor": owner}), "22023")
        expect_denied(lambda: rpc(filters={"access_date_from": "2026-02-30"}), "22023")
        expect_denied(lambda: rpc(mode="count", filters={"status": "issued"}), "22023")
        expect_denied(lambda: rpc(limit=101), "22023")
        for principal in ("anon", "authenticated"):
            db.query("reset role")
            db.query("set role " + principal)
            expect_denied(lambda: rpc(), "42501")
        db.query("reset role")
        db.query("set role service_role")

        filters = {"name": "NA pru", "document": "001234", "access_date_from": group["accessDate"],
                   "access_date_to": group["accessDate"], "status": "issued", "checkin_status": "unused"}
        ids = set(paid["entryIds"])
        assert len(ids) == 3 and set(foreign["entryIds"]).isdisjoint(ids)
        rows = rpc(filters=filters)["items"]
        assert {r["entryId"] for r in rows} == ids
        assert all(r["buyer"]["document"] == r["registered"]["document"] == "001234" for r in rows)
        assert all(r["buyer"]["name"] == "Ana" and r["eventId"] == event for r in rows)
        assert not rpc(filters={"document": "1234"})["items"]
        assert not rpc(filters={"public_ref": foreign["publicRef"]})["items"]
        assert {r["entryId"] for r in rpc(filters={"public_ref": paid["publicRef"]})["items"]} == ids
        assert not rpc(filters={"name": "%_"})["items"]
        assert not rpc(filters={"name": "' or true --"})["items"]
        by_ticket = rpc(filters={"ticket_type_id": group["ticketTypeIds"][0], "product_code": "GENERAL", "batch_code": "A"})
        assert len(by_ticket["items"]) == 2 and {r["unitIndex"] for r in by_ticket["items"]} == {1, 2}
        assert not rpc(filters={"product_code": "GENERAL", "batch_code": "B"})["items"]
        assert not rpc(filters={"access_date_from": "2999-12-31"})["items"]
        staff_rows = rpc(filters={"document": "001234"}, actor=staff, role="staff")["items"]
        assert {r["entryId"] for r in staff_rows} == ids
        for row in staff_rows:
            assert row["buyer"] is None
            assert row["registered"] == {"name": "Ana", "lastName": "Prueba", "documentSuffix": "1234"}
            assert not set(row).intersection({"email", "phone", "amount", "authorization", "checkinToken", "provider"})

        for sort in ("created_at_asc", "created_at_desc"):
            flt = {**filters, "sort": sort}
            pages, cursor = [], None
            for _ in range(3):
                page = rpc(filters=flt, limit=1, cursor=cursor)
                assert len(page["items"]) == 1
                pages.extend(page["items"])
                cursor = page["nextPosition"]
            assert cursor is None and {row["entryId"] for row in pages} == ids
            assert rpc("export", flt) == {"items": pages, "nextPosition": None}

        assert rpc("count", actor=staff, role="staff") == {"usedCount": "0"}
        selected = by_ticket["items"][1]["entryId"]
        def consume(entry):
            v = db.query(f"select public.check_in_access_event_manually('{event}','{staff}','{entry}')")
            return json.loads(v[0][0])
        result, duplicate = consume(selected), consume(selected)
        assert result["result"]["outcome"] == "checked_in" and duplicate["result"]["outcome"] == "already_used"
        assert result["result"]["checkedInAt"] == duplicate["result"]["checkedInAt"]
        assert rpc("count", actor=staff, role="staff") == {"usedCount": "1"}
        assert rpc("count", actor=other["staffId"], role="staff", scope=other["eventId"]) == {"usedCount": "0"}
        used = rpc(filters={"checkin_status": "used"})["items"]
        assert len(used) == 1 and used[0]["entryId"] == selected and used[0]["firstUseMethod"] == "manual"
        assert len(rpc(filters={"checkin_status": "unused"})["items"]) == 2
        db.query("reset role")

        # A historical row can carry a different recorded name/document. Model
        # it as an initial synthetic entry, before completion and with all guards
        # enabled. The fixture never edits a completed entry or its buyer.
        sample = purchase(db, group, [0, 1], issued=False)
        db.query(f"""insert into public.access_entries(order_id,order_item_id,access_ticket_type_id,
                       unit_index,attendee_name,attendee_last_name,attendee_email,attendee_phone,attendee_document,access_date)
                     select i.order_id,i.id,i.access_ticket_type_id,1,'Ángeles','Iniciales',
                            'entry@example.invalid','000','000080',o.access_date
                       from public.access_order_items i join public.access_orders o on o.id=i.order_id
                      where i.order_id='{sample["orderId"]}'""")
        db.query("set role service_role")
        diff = rpc(filters={"name":"iniciales", "document":"000080"})["items"]
        assert len(diff) == 1 and diff[0]["registered"]["document"] == "000080" and diff[0]["buyer"]["document"] == "001234"
        assert diff[0]["buyer"]["name"] == "Ana" and diff[0]["registered"]["name"] == "Ángeles"
        assert rpc(filters={"name": "a\u0301ngel"})["items"] == diff
        via_buyer = rpc(filters={"name":"Ana", "public_ref":sample["publicRef"]})["items"]
        assert via_buyer == diff
        assert not rpc(filters={"name":"Ana", "document":"000080"})["items"]
        assert not rpc(filters={"name":"iniciales", "document":"001234"})["items"]
        db.query("reset role")
    return {"acl":"service_role only, invoker and live event roles", "two_event_isolation":True,
            "owner_and_staff_projections":True, "distinct_buyer_and_entry_snapshots":True,
            "literal_name_and_exact_document":True, "filtered_snapshot_export_both_sorts":True,
            "eligible_package_choices":2, "selected_manual_first_use":1, "duplicate_additional_uses":0}
