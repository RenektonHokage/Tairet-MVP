"""Synthetic event, buyer and payment fixtures, restricted to the loopback transition cluster."""
from hashlib import sha256
import json
from uuid import uuid4


def literal(value):
    return "'" + str(value).replace("'", "''") + "'"


def encoded(value):
    return literal(json.dumps(value, ensure_ascii=False, separators=(",", ":"))) + "::jsonb"


def checked(db):
    assert db.query("SELECT current_setting('cluster_name'), host(inet_server_addr()), current_database() LIKE 'ev15_%'") == [
        ["events_transition_046bb7c519", "127.0.0.1", "t"]]


def new_event(db, products=None, *, timezone="America/Asuncion"):
    checked(db)
    event, owner, staff = [str(uuid4()) for _ in range(3)]
    day = db.query("SELECT (now() AT TIME ZONE " + literal(timezone) + ")::date")[0][0]
    db.query(f"""INSERT INTO public.events(id,title,slug,starts_at,ends_at,checkin_valid_from,checkin_valid_to,
                timezone,location_name,organizer_name,status)
        VALUES ('{event}', 'Synthetic edition', 'panel-{event}', now()+interval '1 minute', now()+interval '12 hours',
                now()-interval '1 hour', now()+interval '12 hours', {literal(timezone)}, 'Synthetic venue', 'Panel lab','published');
        INSERT INTO public.event_panel_users(event_id,auth_user_id,role) VALUES
               ('{event}','{owner}','owner'), ('{event}','{staff}','staff')""")
    if products is None:
        products = [
            {"name": "General", "productCode": "GENERAL", "batchCode": "A", "price": 5000, "entriesPerUnit": 2, "capacity": 50},
            {"name": "Preferencial", "productCode": "VIP", "batchCode": "B", "price": 7000, "entriesPerUnit": 1, "capacity": 30},
        ]
    tickets = []
    for spec in products:
        ticket = str(uuid4())
        name = literal(spec["name"])
        price, entries = int(spec["price"]), int(spec["entriesPerUnit"])
        cap = spec.get("capacity")
        mode, capacity = ("unlimited", "NULL") if cap is None else ("limited", str(int(cap)))
        db.query(f"""INSERT INTO public.access_ticket_types
            (id,source_type,event_id,name,display_name,price_gs,payment_kind,entries_per_unit,active,
              event_product_code,commercial_batch_code,sales_activation_mode,sales_start_at,sales_end_at)
            VALUES ('{ticket}','event','{event}',{name},{name},{price},'paid',{entries},true,
              {literal(spec['productCode'])},{literal(spec['batchCode'])},'scheduled_window',now()-interval '1 hour',now()+interval '8 hours');
            INSERT INTO public.access_stock_limits(access_ticket_type_id,source_type,event_id,access_date,stock_mode,capacity)
            VALUES ('{ticket}','event','{event}','{day}','{mode}',{capacity})""")
        tickets.append(ticket)
    return {"eventId": event, "ownerId": owner, "staffId": staff, "accessDate": day, "ticketTypeIds": tickets, "products": products}


def purchase(db, event, quantities=None, *, paid=True, issued=True, buyer=None):
    """Build the original checkout and its local gateway result through the installed RPCs."""
    checked(db)
    buyer = buyer or {"name": "Ana", "last_name": "Prueba", "email": "panel@example.invalid", "phone": "000000", "document": "001234"}
    quantities = [1] if quantities is None else quantities
    assert quantities and len(quantities) <= len(event["ticketTypeIds"])
    items = [{"access_ticket_type_id": event["ticketTypeIds"][i], "quantity": q} for i,q in enumerate(quantities) if q]
    assert items and all(isinstance(i["quantity"], int) and i["quantity"] > 0 for i in items)
    request = {"source_type":"event", "local_id":None, "event_id":event["eventId"], "access_date":event["accessDate"], "buyer":buyer, "items":items}
    digest = sha256(json.dumps(request, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    subject = "panel-" + str(uuid4())
    created = json.loads(db.query(f"""SELECT public.create_access_bancard_checkout('{subject}','{digest}','event',NULL,
        '{event["eventId"]}','{event["accessDate"]}',{encoded(buyer)},{encoded(items)},600)""")[0][0])
    assert created.get("status") == "CREATED", ("checkout", created.get("status"), (created.get("error") or {}).get("code"))
    order, attempt, checkout = (created[key] for key in ("order_id","payment_attempt_id","checkout_id"))
    ref = str(510000000000000 + uuid4().int % 100000000000000)
    dispatch = str(uuid4())
    order_ref, amount = db.query(f"SELECT public_ref,amount_gs FROM public.access_orders WHERE id='{order}'")[0]
    money = amount + ".00"
    wire = {"provider":"bancard","provider_operation":"single_buy","environment":"staging",
            "endpoint":"https://vpos.infonet.com.py:8888/vpos/api/0.3/single_buy",
            "payload":{"public_key":"synthetic-panel-merchant","operation":{"shop_process_id":ref,"amount":money,"currency":"PYG"}}}
    admission = json.loads(db.query(f"SELECT public.prepare_access_bancard_single_buy('{order}','{attempt}','{checkout}','{dispatch}','{ref}',{encoded(wire)})")[0][0])
    assert admission.get("status")=="ADMITTED", ("prepare",admission.get("status"))
    pid = "synthetic-" + str(uuid4())
    hosted = json.loads(db.query(f"""SELECT public.record_access_bancard_single_buy_result('{order}','{attempt}','{checkout}','{dispatch}','{ref}',
        'KNOWN_SUCCESS',200,{encoded({'status':'success','process_id':pid})}, jsonb_build_object('status',200,'body',jsonb_build_object('ok',true,
        'public_ref',o.public_ref,'expires_at',o.expires_at,'amount_gs',o.amount_gs,'currency','PYG','provider_amount_text','{money}',
        'provider','bancard','provider_operation','single_buy','shop_process_id','{ref}','process_id','{pid}',
        'iframe',jsonb_build_object('public_key','synthetic-panel-merchant','process_id','{pid}')))) FROM public.access_orders o WHERE o.id='{order}'""")[0][0])
    assert hosted.get("status")=="RECORDED", ("hosted",hosted.get("status"))
    if paid:
        callback = {"shop_process_id":ref,"amount":money,"currency":"PYG","response":"S","response_code":"00",
                    "response_details":"Synthetic","response_description":"Synthetic","authorization_number":"A"+ref,"ticket_number":"T"+ref}
        response = json.loads(db.query(f"""SELECT public.confirm_bancard_access_payment('{ref}','{money}','PYG','S','00',
                'Synthetic','Synthetic','A{ref}','T{ref}',{encoded(callback)})""")[0][0])
        assert response.get("status")=="approved", ("financial",response.get("status"),(response.get("error") or {}).get("code"))
        if issued:
            result=json.loads(db.query(f"SELECT public.issue_access_entries_for_paid_order('{order}','{attempt}')")[0][0])
            assert result.get("ok") is True, ("issuance",result.get("status"),(result.get("error") or {}).get("code"))
    return {"orderId":order,"attemptId":attempt,"publicRef":order_ref,"reference":ref,
            "itemIds":[x[0] for x in db.query(f"SELECT id FROM public.access_order_items WHERE order_id='{order}' ORDER BY id")],
            "entryIds":[x[0] for x in db.query(f"SELECT id FROM public.access_entries WHERE order_id='{order}' ORDER BY id")]}
