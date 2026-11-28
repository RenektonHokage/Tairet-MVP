"""Same-token concurrency, crash before admission, and late-receipt recovery on loopback."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from queue import Queue
from time import monotonic, sleep
from uuid import uuid4
import json

from panel_fixtures import literal, purchase


def run(cluster,name,db,event,request,expect_worker):
    def call(connection,sql):
        return json.loads(connection.query("SELECT "+sql)[0][0])

    def batch(connection,token):
        return call(connection,f"public.claim_access_fulfillment_batch('{token}',1,300,true)")

    def claim(item,token):
        ids="ARRAY["+",".join(literal(x) for x in item["resend"]["entry_ids"])+"]::uuid[]"
        payload=sha256(("local-synthetic-"+item["resend"]["request_id"]).encode()).hexdigest()
        d=call(db,f"""public.claim_access_email_delivery('{item['order_id']}','{token}',{item['reconcile_lease_epoch']},
           {ids},'{payload}','access-entries-v1','resend','{item['resend']['request_id']}')""")
        assert d.get("status")=="processing",d.get("error")
        return d

    def admit(item,token,d):
        ad=call(db,f"""public.admit_access_email_delivery('{uuid4()}','{item['order_id']}','{d['delivery_attempt_id']}',1,
            {d['generation']},'{token}',{d['epoch']},'{d['request_payload_hash']}','{d['idempotency_key']}','{item['resend']['request_id']}')""")
        assert ad.get("status")=="ADMITTED",ad.get("error")
        return ad

    def expire(item):
        # Advance only the synthetic obligation's fence; no financial/entry facts are changed.
        db.query(f"UPDATE access_event_resend.requests SET lease_expires_at=clock_timestamp()-interval '2 seconds' WHERE request_id='{item['resend']['request_id']}'")

    left=purchase(db,event);right=purchase(db,event)
    expect_worker(cluster,name,2)
    for order in (left,right):
        assert request(db,event,order["orderId"],uuid4())["status"]=="requested"

    token=str(uuid4());started=Queue()
    def waiter():
        with cluster.connect(name,"postgres") as other:
            other.query("SET ROLE service_role")
            started.put(int(other.query("SELECT pg_backend_pid()")[0][0]))
            return batch(other,token)
    db.query("BEGIN")
    db.query(f"SELECT pg_advisory_xact_lock(hashtextextended('access-fulfillment-batch:{token}',0))")
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures=[pool.submit(waiter) for _ in range(2)]
        try:
            pids=[started.get(timeout=6) for _ in futures]
            deadline=monotonic()+6
            while monotonic()<deadline:
                waiters=db.query("SELECT count(*) FROM pg_locks WHERE NOT granted AND locktype='advisory' AND pid IN ("+
                                 ",".join(map(str,pids))+")")[0][0]
                if waiters=="2":break
                sleep(.02)
            else:raise AssertionError("Both independent SQL sessions must be waiting on the exact batch mutex")
        finally:
            db.query("COMMIT")
        reply=[f.result(timeout=8) for f in futures]
    assert reply[0]["items"]==reply[1]["items"] and sorted(q["idempotent"] for q in reply)==[False,True]
    item=reply[0]["items"][0]
    assert item["order_id"] in [left["orderId"],right["orderId"]]
    assert db.query("SELECT count(*) FROM access_event_resend.requests WHERE state='leased'")==[["1"]]
    # A normal first delivery becomes ready while the manual acknowledgment is in flight.
    mixed=purchase(db,event)
    assert batch(db,token)["items"]==[item]
    d=claim(item,token); expire(item)
    expect_worker(cluster,name,1)  # new first delivery has priority
    expect_worker(cluster,name,0)  # the expired claim could never call a provider
    assert db.query(f"""SELECT r.state,d.status,ad.decision,ad.decision_code,ad.observed_outcome,r.lease_epoch
      FROM access_event_resend.requests r JOIN public.access_email_delivery_attempts d ON d.id=r.attempt_id
      JOIN public.access_email_delivery_admissions ad ON ad.admission_id=r.admission_id
      WHERE r.request_id='{item['resend']['request_id']}'""")==[["denied","failed","DENIED_NO_SEND","lease_expired",None,"2"]]

    token2=str(uuid4());item2=batch(db,token2)["items"][0]
    d2=claim(item2,token2);ad2=admit(item2,token2,d2);expire(item2)
    assert request(db,event,item2["order_id"],uuid4())["status"]=="previous_resend_unresolved"
    expect_worker(cluster,name,0)  # ADMITTED without a receipt is never redriven
    provider_id="late-inert-"+str(uuid4())
    settlement_sql=f"""public.record_access_email_admitted_outcome('{ad2['admission_id']}','{item2['order_id']}',
       '{d2['delivery_attempt_id']}','{token2}',{d2['epoch']},'accepted','{provider_id}',NULL,NULL,'{item2['resend']['request_id']}')"""
    late=call(db,settlement_sql)
    assert late["status"]=="RECEIPT_RECORDED_PENDING_RECONCILIATION" and late["settlement"] is None
    assert request(db,event,item2["order_id"],uuid4())["status"]=="previous_resend_unresolved"
    expect_worker(cluster,name,0)
    assert db.query(f"""SELECT r.state,d.status,r.lease_epoch,d.provider_call_count,ad.observed_outcome
      FROM access_event_resend.requests r JOIN public.access_email_delivery_attempts d ON d.id=r.attempt_id
      JOIN public.access_email_delivery_admissions ad ON ad.admission_id=r.admission_id
      WHERE r.request_id='{item2['resend']['request_id']}'""")==[["accepted","accepted","2","1","accepted"]]
    replay=call(db,settlement_sql)
    assert replay["status"]=="SETTLED" and replay["idempotent"] is True

    # If a first-delivery lease exists, the opt-in overload preserves the exact same job
    # even with a new manual request ready for this worker.
    newfirst=purchase(db,event); t3=str(uuid4())
    first=call(db,f"public.claim_access_fulfillment_batch('{t3}',1,300)")
    assert first["items"][0]["order_id"]==newfirst["orderId"]
    assert request(db,event,mixed["orderId"],uuid4())["status"]=="requested"
    mixed_replay=batch(db,t3)
    assert mixed_replay["items"]==first["items"] and mixed_replay["idempotent"] is True
    # One command UUID cannot be accepted for one subject and also recorded as
    # refused for another. Force both contenders to enter while its mutex is held.
    shared=str(uuid4()); waiting=Queue()
    subjects=(item2["order_id"],newfirst["orderId"])
    def attempt(subject):
        with cluster.connect(name,"postgres") as connection:
            waiting.put(int(connection.query("SELECT pg_backend_pid()")[0][0]))
            return request(connection,event,subject,shared)
    db.query("BEGIN")
    db.query(f"SELECT pg_advisory_xact_lock(hashtextextended('access-event-resend-request:{shared}',0))")
    with ThreadPoolExecutor(max_workers=2) as pool:
        contested=[pool.submit(attempt,subject) for subject in subjects]
        try:
            pids=[waiting.get(timeout=6) for _ in contested]
            deadline=monotonic()+6
            while monotonic()<deadline:
                if db.query("SELECT count(*) FROM pg_locks WHERE NOT granted AND locktype='advisory' AND pid IN ("+
                            ",".join(map(str,pids))+")")==[["2"]]:break
                sleep(.02)
            else:raise AssertionError("Both subjects must enter the same idempotency mutex")
        finally:
            db.query("COMMIT")
        outcomes=[f.result(timeout=8) for f in contested]
    statuses=[o["status"] for o in outcomes]
    assert statuses.count("request_conflict")==1 and set(statuses)<={"request_conflict","requested","first_delivery_unavailable"}
    assert db.query(f"SELECT count(*) FROM access_event_resend.decisions WHERE request_id='{shared}'")==[["1"]]
    assert db.query(f"SELECT count(*) FROM access_event_resend.requests WHERE request_id='{shared}'")==[[str(statuses.count("requested"))]]
    for subject,outcome in zip(subjects,outcomes):
        assert request(db,event,subject,shared)==outcome
    return {"same_token_waiters":2,"leased_requests":1,"epoch_after_recovery":2,
        "early_expiry_provider_calls":0,"late_settlement_provider_calls":0,"missing_receipt_provider_calls":0,"mixed_replay":True,
        "cross_subject_identity_responses":statuses,"cross_subject_persisted_decisions":1}
