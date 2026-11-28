"""Exercise Owner reads with real Access subjects and inert gateway fixtures."""
import json
from uuid import uuid4

from loopback_pg import DatabaseError
from panel_fixtures import checked, encoded, literal, new_event, purchase


def rpc(db, event, view, filters=None, *, limit=25, cursor=None, order=None, actor=None):
    query = (
        "SELECT public.read_events_panel_commercial(" +
        ",".join((literal(event["eventId"]), literal(actor or event["ownerId"]), literal(view),
                  encoded(filters or {}), str(limit), "NULL" if cursor is None else encoded(cursor),
                  "NULL" if order is None else literal(order))) + ")"
    )
    return json.loads(db.query(query)[0][0])


def rejects(code, fn):
    try:
        fn()
    except DatabaseError as exc:
        assert exc.state == code, (exc.state, str(exc))
    else:
        raise AssertionError("Expected SQLSTATE " + code)


def review_order(db, event):
    subject = purchase(db, event, [1], paid=False)
    ref = subject["reference"]
    # A validly-shaped synthetic acknowledgement with a contradictory amount.
    payload = {"shop_process_id": ref, "amount": "4999.00", "currency": "PYG", "response": "S",
               "response_code": "00", "response_details": "Synthetic", "response_description": "Synthetic",
               "authorization_number": "A"+ref, "ticket_number": "T"+ref}
    got = db.query("SELECT public.confirm_bancard_access_payment(" + ",".join([
        literal(ref), "'4999.00'", "'PYG'", "'S'", "'00'", "'Synthetic'", "'Synthetic'",
        literal("A"+ref), literal("T"+ref), encoded(payload)]) + ")")
    assert json.loads(got[0][0])["status"] == "manual_review"
    return subject


def grant_courtesy(db, event):
    beneficiary = {"buyer_name": "Invitada", "buyer_last_name": "Sintetica",
                   "buyer_email": "fixture@example.invalid", "buyer_phone": "0000000", "buyer_document": "00011"}
    items = [{"access_ticket_type_id": event["ticketTypeIds"][0], "quantity": 1}]
    result = json.loads(db.query("SELECT public.issue_access_event_courtesy(" + ",".join((
        literal(event["eventId"]), literal(event["ownerId"]), literal("panel-courtesy-"+str(uuid4())),
        literal(event["accessDate"]), encoded(beneficiary), encoded(items), "'STAFF_GUEST'", "'Local fixture'")) + ")")[0][0])
    assert result["status"] == "authorized" and result["expected_entries"] == 2
    return result


def check_availability(db):
    products = [
        {"name": state, "productCode": state.upper(), "batchCode": "A", "price": 2,
         "entriesPerUnit": 2, "capacity": cap}
        for state,cap in (("future",3),("finished",3),("full",0),("unlimited",None),("unconfigured",4))
    ]
    edition = new_event(db,products)
    future,ended,_,_,missing = edition["ticketTypeIds"]
    db.query("UPDATE public.access_ticket_types SET sales_start_at=now()+interval '1 hour' WHERE id="+literal(future))
    db.query("UPDATE public.access_ticket_types SET sales_start_at=now()-interval '2 hours',"
             "sales_end_at=now()-interval '1 hour' WHERE id="+literal(ended))
    db.query("DELETE FROM public.access_stock_limits WHERE access_ticket_type_id="+literal(missing))
    db.query("SET ROLE service_role")
    try:
        result=rpc(db,edition,"summary")
        rows={r["name"]:r for r in result["availability"]}
        assert [rows[p["name"]]["state"] for p in products]==["not_started","ended","sold_out","available","unavailable"]
        assert rows["unlimited"]["remainingUnits"] is None and rows["unlimited"]["availableAccesses"] is None
        assert rows["future"]["remainingUnits"]=="3" and rows["future"]["availableUnits"]=="0"
        assert result["metrics"]["salesDenominatorUnits"] is None and result["metrics"]["salesPercent"] is None
        assert rpc(db,edition,"summary",{"ticketTypeId":future})["metrics"]["salesPercent"]=="0.00"
    finally: db.query("RESET ROLE")
    for lifecycle in ("draft","paused","finished"):
        db.query("UPDATE public.events SET status="+literal(lifecycle)+" WHERE id="+literal(edition["eventId"]))
        db.query("SET ROLE service_role")
        try:
            result=rpc(db,edition,"summary")
            assert result["event"]["status"]==lifecycle
            assert all(r["state"]=="event_closed" and r["availableUnits"]=="0" and
                       r["availableAccesses"]=="0" for r in result["availability"])
            closed=next(row for row in result["availability"] if row["ticketTypeId"]==future)
            assert closed["remainingUnits"]=="3" and closed["capacityUnits"]=="3" and closed["occupiedUnits"]=="0"
        finally: db.query("RESET ROLE")


def check_large_amount(db):
    price=9007199254740993
    edition=new_event(db,[{"name":"Exact", "productCode":"EXACT","batchCode":"A","price":price,
                           "entriesPerUnit":1,"capacity":8}])
    purchase(db,edition,issued=False)
    db.query("SET ROLE service_role")
    try:
        for view in ("sales","export"):
            r=rpc(db,edition,view)
            assert r["totals"]["grossGs"]==r["orders"][0]["orderTotalGs"]==r["orders"][0]["items"][0]["unitPriceGs"]==str(price)
        assert rpc(db,edition,"summary")["metrics"]["grossGs"]==str(price)
    finally: db.query("RESET ROLE")


def check_one_product_two_batches(db):
    products=[{"name":name, "productCode":"SAME", "batchCode":batch, "price":price,
               "entriesPerUnit":n, "capacity":cap} for name,batch,price,n,cap in
              (("Primera","A",3000,1,10),("Segunda","B",7000,2,20))]
    edition=new_event(db,products)
    purchase(db,edition,[1,2],issued=False)
    db.query("SET ROLE service_role")
    try:
        full=rpc(db,edition,"summary")
        product,=full["products"]
        assert product=={"productCode":"SAME","names":["Primera","Segunda"],"orders":"1","units":"3","accesses":"5",
                         "subtotalGs":"17000","salesDenominatorUnits":"30","salesPercent":"10.00"}
        assert {b["batchCode"]:(b["orders"],b["salesDenominatorUnits"],b["salesPercent"]) for b in full["batches"]}=={
            "A":("1","10","10.00"),"B":("1","20","10.00")}
        assert full["metrics"]["paidOrders"]=="1" and len(full["batches"])==2
    finally: db.query("RESET ROLE")


def check_unicode_search(db):
    event=new_event(db)
    sale=purchase(db,event,paid=False,buyer={"name":"Ángela","last_name":"Niñez","document":"00Ab77",
             "email":"buyer@example.invalid","phone":"0000000"})
    db.query("SET ROLE service_role")
    try:
        for name in ("ÁNGELA","A\u0301NGELA","NIN\u0303EZ ÁNGELA","00Ab77",sale["publicRef"]):
            filters={"search":name}
            rows=rpc(db,event,"sales",filters)["orders"]
            assert [r["orderId"] for r in rows]==[sale["orderId"]]
            assert rpc(db,event,"export",filters)["orders"]==rows
        for changed in ("00ab77","0Ab77",sale["publicRef"].upper()):
            assert rpc(db,event,"sales",{"search":changed})["orders"]==[]
    finally: db.query("RESET ROLE")


def check_export_limit(db):
    edition=new_event(db)
    # Pending synthetic orders model scale; no callbacks or authorized payments.
    db.query("""INSERT INTO public.access_orders
      (source_type,event_id,access_date,buyer_name,buyer_last_name,buyer_email,buyer_phone,buyer_document,amount_gs)
      SELECT 'event',"""+literal(edition["eventId"])+","+literal(edition["accessDate"])+""",
        'Synthetic','Range','fixture@example.invalid','0000','0001',1 FROM generate_series(1,5001)""")
    db.query("SET ROLE service_role")
    try:
        rejects("54000",lambda:rpc(db,edition,"export"))
        page=rpc(db,edition,"sales",limit=2)
        assert len(page["orders"])==2 and page["nextCursor"] and page["totals"]["paidOrders"]=="0"
    finally: db.query("RESET ROLE")


def check_stock_and_entry_facts(db, edition, paid, pending, review, courtesy):
    # Exercise the read projections of pre-existing stock/voided states inside an
    # isolated transaction. Nothing here exposes a product action for voids.
    db.query("BEGIN")
    try:
        db.query("UPDATE public.access_stock_reservations SET created_at=now()-interval '2 days', "
                 "expires_at=now()-interval '1 day' WHERE order_id IN ("+
                 literal(pending["orderId"])+","+literal(review["orderId"])+")")
        stock_id=edition["ticketTypeIds"][0]
        rows=rpc(db,edition,"summary")["availability"]
        assert next(s for s in rows if s["ticketTypeId"]==stock_id)["occupiedUnits"]=="5"
        db.query("UPDATE public.access_entries SET status='voided',voided_at=now(),void_reason='fixture' WHERE id="+literal(paid["entryIds"][1]))
        counts=rpc(db,edition,"summary")["metrics"]
        assert (counts["paidOrders"],counts["grossGs"],counts["issuedAccesses"],counts["voidedAccesses"],
                counts["attendanceDenominator"],counts["attendancePercent"])==("2","29000","4","1","3","33.33")
        detail=rpc(db,edition,"detail",order=paid["orderId"])["order"]
        assert detail["issuedEntries"]=="4" and detail["voidedEntries"]=="1" and detail["usedEntries"]=="1"
        token=str(uuid4())
        batch=json.loads(db.query("SELECT public.claim_access_fulfillment_batch("+literal(token)+",100,60)")[0][0])
        claim=next(x for x in batch["items"] if x["order_id"]==courtesy["order_id"])
        assert claim["work_type"]=="issuance"
        row=json.loads(db.query("SELECT public.reconcile_access_authorized_order("+",".join((
            literal(courtesy["order_id"]),literal(courtesy["authorization"]["authorization_id"]),
            literal(token),str(int(claim["reconcile_lease_epoch"]))))+")")[0][0])
        assert row["ok"] is True, (row.get("status"),(row.get("error") or {}).get("code"))
        counts=rpc(db,edition,"summary")["metrics"]
        assert counts["nonSaleIssuedAccesses"]=="2" and counts["grossGs"]=="29000"
    finally:
        db.query("ROLLBACK")


def run(cluster, dbname):
    with cluster.connect(dbname, "postgres") as db:
        checked(db)
        # Pick a documented IANA zone in which this instant and UTC cross midnight.
        zone = db.query("""SELECT CASE WHEN (now() AT TIME ZONE 'Pacific/Kiritimati')::date <>
            (now() AT TIME ZONE 'UTC')::date THEN 'Pacific/Kiritimati' ELSE 'Etc/GMT+12' END""")[0][0]
        event = new_event(db, timezone=zone)
        another = new_event(db)
        first = purchase(db, event, [1,2])
        second = purchase(db, event, [2,0], issued=False)
        unresolved = review_order(db, event)
        pending = purchase(db, event, [1,0], paid=False)
        comp = grant_courtesy(db,event)
        db.query("SELECT public.check_in_access_event_manually(" + ",".join(map(literal,(
            event["eventId"],event["staffId"],first["entryIds"][0]))) + ")")
        stock = event["ticketTypeIds"]
        db.query("UPDATE public.access_ticket_types SET display_name='New catalog label' WHERE id="+literal(stock[0]))
        order_refs = [i["publicRef"] for i in (first,second,unresolved,pending)]
        db.query("SET ROLE service_role")
        try:
            summary = rpc(db,event,"summary"); totals = summary["metrics"]
            assert (totals["paidOrders"],totals["grossGs"],totals["filteredItemSubtotalGs"],
                    totals["soldUnits"],totals["soldAccesses"],totals["issuedAccesses"],
                    totals["usedAccesses"],totals["approvedReviewOrders"]) == ("2","29000","29000","5","8","4","1","1"), totals
            assert (totals["attendanceNumerator"],totals["attendanceDenominator"],totals["attendancePercent"])==("1","4","25.00")
            assert totals["salesDenominatorUnits"]=="80" and totals["salesPercent"]=="6.25"
            assert {row["productCode"]:row["subtotalGs"] for row in summary["products"]}=={"GENERAL":"15000","VIP":"14000"}
            assert set(sum((row["names"] for row in summary["products"]), []))=={"General","Preferencial"}
            assert sum(int(row["grossGs"]) for row in summary["evolution"]["sales"])==29000
            local_day = event["accessDate"]
            assert db.query("SELECT (now() AT TIME ZONE 'UTC')::date")[0][0] != local_day
            assert [r["date"] for r in summary["evolution"]["sales"]]==[local_day]
            assert summary["evolution"]["checkins"]==[{"date":local_day,"usedAccesses":"1"}]
            assert rpc(db,event,"summary",{"dateFrom":local_day,"dateTo":local_day,"dateField":"paidAt"})["metrics"]["paidOrders"]=="2"
            outside = rpc(db,event,"summary",{"dateFrom":"2000-01-01","dateTo":"2000-01-01"})
            assert outside["metrics"]["paidOrders"]=="0" and outside["metrics"]["attendancePercent"] is None
            assert all(len(v)==0 for v in outside["evolution"].values())
            grp = {row["ticketTypeId"]:row for row in summary["availability"]}
            assert grp[stock[0]]["occupiedUnits"]=="6" and grp[stock[0]]["remainingUnits"]=="44", grp
            assert grp[stock[1]]["occupiedUnits"]=="2" and grp[stock[1]]["state"]=="available"
            filtered={"productCode":"VIP","batchCode":"B","paymentClass":"recognized"}
            assert rpc(db,event,"summary",filtered)["metrics"]["grossGs"]=="14000"
            filtered_export = rpc(db,event,"export",filtered)
            exp = filtered_export["orders"]
            assert len(exp)==1 and exp[0]["orderTotalGs"]=="19000" and exp[0]["filteredSubtotalGs"]=="14000"
            assert exp[0]["units"]=="2" and exp[0]["expectedEntries"]=="2" and len(exp[0]["items"])==1
            export_totals = filtered_export["totals"]
            filtered_metrics = rpc(db,event,"summary",filtered)["metrics"]
            assert {k:filtered_metrics[k] for k in export_totals} == export_totals == rpc(db,event,"sales",filtered)["totals"]
            assert str(sum(int(row["recognizedGrossGs"]) for row in exp)) == export_totals["grossGs"]
            assert rpc(db,event,"sales",filtered)["orders"]==exp
            assert rpc(db,event,"detail",filtered,order=first["orderId"])["order"]==exp[0]
            assert rpc(db,event,"summary",{"productCode":"VIP","batchCode":"A"})["metrics"]["paidOrders"]=="0"
            assert rpc(db,event,"detail",order=comp["order_id"])["order"] is None
            assert rpc(db,event,"detail",order=unresolved["orderId"])["order"]["paymentClass"]=="approved_review"
            assert rpc(db,event,"detail",order=unresolved["orderId"])["order"]["recognizedGrossGs"]=="0"
            incomplete=rpc(db,event,"detail",order=second["orderId"])["order"]
            fulfillment=db.query("SELECT issuance_status FROM public.access_order_fulfillments WHERE order_id="+literal(second["orderId"]))
            assert incomplete["issuanceStatus"]==(fulfillment[0][0] if fulfillment else None)
            assert incomplete["issuanceStatus"]!="complete" and incomplete["paymentClass"]=="recognized"
            assert incomplete["issuedEntries"]=="0" and incomplete["latestAttemptStatus"]=="approved"
            first_page=rpc(db,event,"sales",limit=1); next_page=rpc(db,event,"sales",limit=1,cursor=first_page["nextCursor"])
            assert first_page["orders"][0]["orderId"]!=next_page["orders"][0]["orderId"]
            all_rows=rpc(db,event,"export")["orders"]
            assert str(sum(int(r["recognizedGrossGs"]) for r in all_rows))==totals["grossGs"]
            assert rpc(db,event,"sales",limit=1)["totals"]["grossGs"]==totals["grossGs"]
            assert sorted(r["publicRef"] for r in all_rows)==sorted(order_refs)
            seen=[]; page=first_page
            while True:
                seen.extend(row["publicRef"] for row in page["orders"])
                if not page["nextCursor"]:break
                page=rpc(db,event,"sales",limit=1,cursor=page["nextCursor"])
            assert seen==[row["publicRef"] for row in all_rows]
            assert len(rpc(db,event,"sales",{"search":"001234"})["orders"])==4
            assert rpc(db,event,"sales",{"search":"01234"})["orders"]==[]
            assert rpc(db,event,"sales",{"search":"%_"})["orders"]==[]
            assert rpc(db,event,"sales",{"search":"PRUEBA ANA"})["orders"]==all_rows
            assert [r["publicRef"] for r in rpc(db,event,"sales",{"search":first["publicRef"]})["orders"]]==[first["publicRef"]]
            assert rpc(db,another,"detail",order=first["orderId"])["order"] is None
            rejects("42501",lambda:rpc(db,event,"summary",actor=event["staffId"]))
            rejects("42501",lambda:rpc(db,event,"sales",actor=another["ownerId"]))
            rejects("22023",lambda:rpc(db,event,"sales",{"productCode":"GENERAL"},cursor=first_page["nextCursor"]))
            rejects("22023",lambda:rpc(db,another,"sales",cursor=first_page["nextCursor"]))
            rejects("22023",lambda:rpc(db,event,"sales",{"dateFrom":"2026-02-30"}))
            rejects("22023",lambda:rpc(db,event,"sales",{"anything":"x"}))
        finally:
            db.query("RESET ROLE")
        for role in ("authenticated","anon"):
            db.query("SET ROLE "+role)
            try: rejects("42501",lambda:rpc(db,event,"summary"))
            finally: db.query("RESET ROLE")
        # No direct check-in or email effects from any reader, including replay.
        assert db.query("SELECT count(*) FROM public.access_entries WHERE event_id="+literal(event["eventId"])+" AND used_at IS NOT NULL")==[["1"]]
        assert db.query("SELECT count(*) FROM public.access_email_delivery_attempts")==[["0"]]
        check_stock_and_entry_facts(db,event,first,pending,unresolved,comp)
        check_availability(db)
        check_large_amount(db)
        check_one_product_two_batches(db)
        check_unicode_search(db)
        check_export_limit(db)
        return {"postgres_role":"service_role","authorized_orders":2,"review_orders":1,"synthetic_checkout_orders":4,
                "courtesy_is_not_sale":True,"all_page_export_order_count":len(seen),"filtered_total_subtotal":["19000","14000"],
                "zone_date_crosses_utc":zone,"stable_cursor_scope":True,"first_uses":1,"attendance_percent":"25.00",
                "wrong_actor_staff_anon_authenticated_denied":True,"published_stock_states_exercised":5,
                "unpublished_states_closed":["draft","paused","finished"],"bigint_above_js_safe":True,
                "export_over_5000_rejected":True,"expired_reservation_vs_expired_manual_hold":True,
                "void_does_not_reduce_gross":True,"non_sale_issued_separate":True,
                "distinct_order_across_two_batches":True,"normalized_unicode_names_and_literal_refs":True,
                "bank_http":0,"external_email":0}
