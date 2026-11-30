"""Review data for this local Events edition. No network transport is used to seed it."""
from uuid import uuid4
from commercial_cases import grant_courtesy
from panel_fixtures import checked, literal, new_event, purchase
from resend_cases import request, scan

OWNER = ("owner@events.test", "Owner-Panel-Local1!")
STAFF = ("staff@events.test", "Staff-Panel-Local1!")
SEARCH = {"name": "Alba", "lastName": "Núñez", "document": "00042001",
          "email": "alba.entradas@example.test", "phone": "0981000001"}


def seed(cluster, dbname, worker):
    products = [
        {"name": "General", "productCode": "GENERAL", "batchCode": "PRIMERA", "price": 5000, "entriesPerUnit": 2, "capacity": 70},
        {"name": "Mirador", "productCode": "MIRADOR", "batchCode": "PRIMERA", "price": 7000, "entriesPerUnit": 1, "capacity": 35},
        {"name": "General · Segunda", "productCode": "GENERAL", "batchCode": "SEGUNDA", "price": 9000, "entriesPerUnit": 2, "capacity": 50},
        {"name": "Terraza", "productCode": "TERRAZA", "batchCode": "PRIMERA", "price": 12000, "entriesPerUnit": 1, "capacity": None},
    ]
    with cluster.connect(dbname, "postgres") as db:
        checked(db)
        event = new_event(db, products)
        foreign = new_event(db, products[:1])
        event_id = literal(event["eventId"])
        db.query(f"""UPDATE public.events SET title='Horizonte en vivo', location_name='Patio del Río',
          organizer_name='Colectivo Horizonte (laboratorio)', address='Paseo del Río · sala central',
          starts_at=access_day+interval '19 hours', ends_at=access_day+interval '23 hours 45 minutes',
          checkin_valid_from=now()-interval '2 days', checkin_valid_to=now()+interval '60 days'
          FROM (SELECT {literal(event['accessDate'])}::date::timestamp AT TIME ZONE 'America/Asuncion' AS access_day) d
          WHERE id={event_id}""")
        db.query(f"""UPDATE public.event_panel_users SET display_name=CASE role WHEN 'owner'
          THEN 'Luz · Producción' ELSE 'Sol · Acceso' END WHERE event_id={event_id}""")
        contacts = [
            (SEARCH["name"], SEARCH["lastName"], SEARCH["document"], SEARCH["email"], SEARCH["phone"], [1, 2]),
            ("Darío", "Rojas", "00042002", "dario@example.test", "0981000002", [2, 0, 0, 1]),
            ("Lía", "Medina", "00042003", "lia@example.test", "0981000003", [0, 1, 1]),
            ("Nora", "Vera", "00042004", "nora@example.test", "0981000004", [0, 3]),
            ("Ivo", "Colmán", "00042005", "ivo@example.test", "0981000005", [1]),
            ("Paz", "Ayala", "00042006", "paz@example.test", "0981000006", [0, 1, 1]),
            ("Óscar", "Páez", "00042007", "oscar@example.test", "0981000007", [0, 1, 0, 1]),
            ("Luz", "Vargas", "00042008", "luz@example.test", "0981000008", [2]),
            ("Leo", "Ortiz", "00042009", "leo@example.test", "0981000009", [0, 1]),
            ("Sara", "Ibáñez", "00042010", "sara@example.test", "0981000010", [2, 1]),
        ]
        sales = []
        for name, last, document, email, phone, items in contacts:
            buyer = dict(name=name, last_name=last, document=document, email=email, phone=phone)
            sales.append(purchase(db, event, items, buyer=buyer))
        non_sale = grant_courtesy(db, event)
        assert non_sale["status"] == "authorized"
        # The V2 worker and message builder run; its provider is an in-memory counter.
        for _ in range(len(sales)+3):
            if int(db.query("SELECT count(*) FROM public.access_order_fulfillments f JOIN public.access_orders o ON o.id=f.order_id "
                            f"WHERE o.event_id={event_id} AND f.email_status<>'sent'")[0][0]) == 0:
                break
            worker(cluster, dbname)
        else:
            raise RuntimeError("No se alcanzó la primera entrega sintética")
        for index in (1, 2, 4):
            scan(db, event, sales[index]["entryIds"][0])
        # Represent an already voided historical access only in the seed, with no public command.
        db.query("UPDATE public.access_entries SET status='voided',voided_at=clock_timestamp(),"
                 "void_reason='Archivo sintético de laboratorio' WHERE id="+literal(sales[3]["entryIds"][0]))
        prior = str(uuid4())
        assert request(db,event,sales[1]["orderId"],prior)["status"] == "requested"
        assert worker(cluster,dbname) == 1
        uncertain = str(uuid4())
        assert request(db,event,sales[5]["orderId"],uncertain)["status"] == "requested"
        assert worker(cluster,dbname,"ambiguous") == 1
        assert db.query("SELECT state FROM access_event_resend.requests WHERE request_id="+literal(uncertain)) == [["ambiguous"]]
        pending_email = purchase(db, event, [1, 1])
        awaiting_issuance = purchase(db, event, [1], issued=False)
        pending_payment = purchase(db, event, [1], paid=False)
        # A prior recognized sale retains its original price after a catalog change.
        db.query(f"UPDATE public.access_ticket_types SET price_gs=8000 WHERE id={literal(event['ticketTypeIds'][1])}")
        db.query("UPDATE public.access_ticket_types SET display_name='General' WHERE id="+literal(event["ticketTypeIds"][3]))
        # Extra membership-free event for scope checks. Its rows cannot be accessed by the two users.
        return {**event, "title":"Horizonte en vivo", "foreignEventId":foreign["eventId"],
                "mixedOrder":sales[0], "otherOrder":sales[1], "pendingPayment":pending_payment["orderId"],
                "pendingEmail":pending_email["orderId"], "uncertainOrder":sales[5]["orderId"],
                "awaitingIssuance":awaiting_issuance["orderId"],
                "search":{**SEARCH, "publicRef":sales[0]["publicRef"]}}
