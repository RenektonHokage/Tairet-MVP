"""Two authenticated admissions with different keys at RR; a catalog lock across expiry."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from time import monotonic, sleep
from uuid import uuid4
import json
from loopback_pg import DatabaseError
from cases import counters

def temporal_cases(db, cluster, fx):
    def grant(window):
        gid,uid=str(uuid4()),str(uuid4())
        db.query(f"""INSERT INTO events_certification.permits SELECT '{gid}','{uid}',event_id,product_id,
          batch_code,access_date,recipient,environment,merchant_sha256,amount_gs,currency,quantity,quota,
          clock_timestamp()-interval '1 minute',clock_timestamp()+interval '{window}',NULL
          FROM events_certification.permits WHERE id='{fx["users"][0]["permit"]}'""")
        return gid,uid
    def create(g):
        gid,uid=g;key=str(uuid4()); h=sha256(key.encode()).hexdigest()
        mh=sha256(b"fixture-merchant-legacy").hexdigest()
        buyer=json.dumps(dict(name="Persona",last_name="Sintetica",email=fx["users"][0]["email"],phone="000000",document="LAB001"))
        items=json.dumps([{"access_ticket_type_id":fx["product"],"quantity":1}])
        return f"""SELECT public.create_event_certification_checkout('{gid}','{uid}','{mh}','{key}','{h}',
          'event',NULL,'{fx["event"]}','{fx["day"]}','{buyer}','{items}',600)"""
    initial=counters(db)
    g=grant("1 hour")
    with cluster.connect("ev15_pre","postgres") as a, cluster.connect("ev15_pre","postgres") as b:
        for conn in (a,b):
            conn.query("BEGIN ISOLATION LEVEL REPEATABLE READ; SET LOCAL ROLE service_role")
            conn.query("SELECT count(*) FROM public.access_orders")
        assert json.loads(a.query(create(g))[0][0])["status"]=="CREATED"
        a.query("COMMIT")
        try:
            b.query(create(g))
        except DatabaseError as exc:
            assert exc.state in ("23505","40001","42501"),exc.state
        else:raise AssertionError("second key admitted at repeatable read")
        finally:b.query("ROLLBACK")
    assert db.query(f"SELECT slot FROM events_certification.admissions WHERE permit_id='{g[0]}'")==[["1"]]
    before=counters(db)
    for k in ("access_orders","payment_attempts","access_stock_reservations"):
        assert before[k]==initial[k]+1,k
    with cluster.connect("ev15_pre","postgres") as blocker, cluster.connect("ev15_pre","postgres") as waiter:
        ephemeral=grant("3 seconds")
        blocker.query("BEGIN")
        blocker.query("SELECT id FROM public.access_ticket_types WHERE id='"+fx["product"]+"' FOR UPDATE")
        waiter.query("SET ROLE service_role")
        pid=waiter.query("SELECT pg_backend_pid()")[0][0]
        with ThreadPoolExecutor(1) as pool:
            future=pool.submit(waiter.query,create(ephemeral))
            try:
                deadline=monotonic()+5
                while monotonic()<deadline:
                    if db.query("SELECT wait_event_type FROM pg_stat_activity WHERE pid="+pid)==[["Lock"]]:break
                    sleep(.02)
                else:raise AssertionError("waiter did not reach catalog lock")
                while db.query("SELECT clock_timestamp()<valid_until FROM events_certification.permits WHERE id='"+ephemeral[0]+"'")==[["t"]]:
                    sleep(.08)
            finally:blocker.query("ROLLBACK")
            try:future.result(8)
            except DatabaseError as exc:assert exc.state=="42501",exc.state
            else:raise AssertionError("expired admission committed")
    assert db.query(f"SELECT count(*) FROM events_certification.admissions WHERE permit_id='{ephemeral[0]}'")==[["0"]]
    assert before==counters(db)
    return {"repeatable_read_overlapping_distinct_keys":{"new_orders":1,"new_attempts":1,"new_slots":1,"provider_calls":0},
            "expiry_after_catalog_lock":{"new_slots":0,"new_orders":0,"new_attempts":0,"new_reservations":0}}
