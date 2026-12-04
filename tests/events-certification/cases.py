"""Focused HTTP/SQL assertions. All HTTP goes to the synthetic host on IPv4 loopback."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import md5
from http.client import HTTPConnection
import json
from pathlib import Path
import threading
from uuid import uuid4

PORT=43978
SLUG="certificacion-pago-ocasional"
CAT="/api/events/catalog"
BUY="/api/payments/access/bancard/single-buy"
CONFIRM="/api/payments/bancard/confirm"

def http(path, body=None, token=None, extra=None):
    headers={"Content-Type":"application/json",**(extra or {})}
    if token:headers["Authorization"]="Bearer "+token
    c=HTTPConnection("127.0.0.1",PORT,timeout=65)
    try:
        c.request("GET" if body is None else "POST",path,None if body is None else json.dumps(body),headers)
        r=c.getresponse(); data=r.read()
        return r.status,json.loads(data),dict((k.lower(),v) for k,v in r.getheaders())
    finally:c.close()

def login(mail):
    status,data,_=http("/auth/v1/token?grant_type=password",{"email":mail,"password":"Sintetica-solo-loopback-R2"},
                       extra={"apikey":"sb_publishable_synthetic_only"})
    assert status==200
    return data["access_token"]

def counters(db):
    tables=("access_orders","payment_attempts","access_order_items","access_stock_reservations","access_entries",
            "access_order_fulfillment_authorizations","access_email_delivery_attempts","access_email_delivery_admissions")
    values=db.query("SELECT "+",".join("(SELECT count(*) FROM public."+k+")" for k in tables))[0]
    return dict(zip(tables,map(int,values)))

def verify(db,cluster,fx,secret,fault,out):
    events={}
    def step(name, value):
        events[name]=value
        (out/"integracion.json").write_text(json.dumps(events,indent=2)+"\n",encoding="utf8")
    def provider():return http("/__lab/stats")[1]["provider"]
    def request(which,key=None):
        return {"source_type":"event","local_id":None,"event_id":fx["event"],"access_date":fx["day"],
                "items":[{"access_ticket_type_id":fx["product"],"quantity":1}],"idempotency_key":key or str(uuid4()),
                "buyer":{"name":"Persona","last_name":"Sintética","email":fx["users"][which]["email"],
                         "phone":"0981000000","document":"1234567"}}
    def callback(ref, token=None):
        signed=md5((secret+ref+"confirm5000.00PYG").encode(),usedforsecurity=False).hexdigest()
        return {"operation":{"shop_process_id":ref,"currency":"PYG","amount":"5000.00","token":token or signed,
                "response":"S","response_code":"00","response_details":"Proceso sintético",
                "response_description":"Transaccion aprobada","authorization_number":"142351","ticket_number":"94155231"}}
    from compatibility import compatibility
    step("compatibilidad",compatibility(db,secret))
    from temporal_cases import temporal_cases
    step("limites",temporal_cases(db,cluster,fx))
    base=counters(db)
    t=[login(u["email"]) for u in fx["users"]]
    initial=http(CAT)
    assert http("/__lab/stats")[1]["filteredBeforeLimit"]
    assert initial[0]==200 and all(row["slug"]!=SLUG for row in initial[1]["items"])
    for suffix in ("","?view=profile"):
        for tok in (None,"invalid",t[2],t[4]):
            s,d,h=http(CAT+"/"+SLUG+suffix,token=tok)
            assert (s,d)==(200,{"result":{"kind":"not_found"}}) and "no-store" in h["cache-control"] and "Authorization" in h["vary"]
        s,d,h=http(CAT+"/"+SLUG+suffix,token=t[0])
        assert s==200 and d["result"]["kind"]=="found" and d["result"]["value"]["id"]==fx["event"]
        assert [p["id"] for p in d["result"]["value"]["products"]]==[fx["product"]]
        assert "no-store" in h["cache-control"] and "private" in h["cache-control"]
    req=request(0)
    for tok in (None,"invalid",t[2],t[4]):
        assert http(BUY,req,tok)[0]!=200
    for mod in ({"amount":"1.00"},{"currency":"USD"},{"environment":"production"},{"access_date":"1990-01-01"},{"items":[{"access_ticket_type_id":fx["product"],"quantity":2}]},
                {"items":[{"access_ticket_type_id":str(uuid4()),"quantity":1}]},
                {"buyer":dict(req["buyer"],email=fx["users"][2]["email"])},{"event_id":str(uuid4())}):
        assert http(BUY,req|mod,t[0])[0]!=200
    assert counters(db)==base and provider()==0
    step("acceso",{"anonymous_invalid_foreign_hidden_both_views":True,"filtered_list":True,"direct_post_denied":True,
                   "forbidden_selection_delta":0,"session_verified_by_auth":http("/__lab/stats")[1]["verifiedUsers"]>0})
    fault.write_text("lost-prepare")
    gate=threading.Barrier(2)
    def buy():
        gate.wait(10)
        return http(BUY,req,t[0])[:2]
    with ThreadPoolExecutor(max_workers=2) as pool:
        jobs=[pool.submit(buy) for _ in range(2)]
        answers=[j.result() for j in jobs]
    good=[body for status,body in answers if status==200 and body.get("ok")]
    assert good and provider()==1,("concurrencia",[s for s,_ in answers],provider())
    result=good[0]; ref=result["shop_process_id"]
    assert http(BUY,req,t[0])[:2]==(200,result)
    assert http(BUY,dict(req,idempotency_key=str(uuid4())),t[0])[0]!=200
    assert http(BUY,req,t[1])[0]!=200
    assert http(BUY,dict(request(1),idempotency_key=req["idempotency_key"]),t[1])[0]!=200
    n=counters(db)
    for table in ("access_orders","payment_attempts","access_order_items","access_stock_reservations"):assert n[table]==base[table]+1,table
    assert provider()==1 and http("/__lab/stats")[1]["committedPrepareRepliesDropped"]==1
    row=db.query("SELECT a.order_id,a.attempt_id,a.dispatch_id,g.merchant_sha256,a.permit_id FROM events_certification.admissions a JOIN events_certification.permits g ON a.permit_id=g.id WHERE a.reference='"+ref+"'")[0]
    order,attempt,dispatch,merchant,gid=row
    step("concurrencia_y_acuse",{"orders":1,"attempts":1,"reservations":1,"http_inerte":1,
         "lost_commit_ack_recovered":True,"same_public_result":True,"different_key_or_identity_denied":True})
    expr=f"public.access_bancard_dispatch_matches('{order}','{attempt}','{ref}','staging','{merchant}')"
    assert db.query("SELECT "+expr)==[["t"]]
    for old,new in [(order,str(uuid4())),(attempt,str(uuid4())),(ref,"9"*15),("staging","production"),(merchant,"0"*64)]:
        assert db.query("SELECT "+expr.replace(old,new))==[["f"]]
    for old,new in [(fx["event"],str(uuid4())),(order,str(uuid4())),(attempt,str(uuid4())),(ref,"0"*15),
                    (merchant,"0"*64),("5000.00","4000.00"),("PYG","USD")]:
        exact=f"events_certification.matches('{fx['event']}','{order}','{attempt}','{ref}','{merchant}','5000.00','PYG')"
        assert db.query("SELECT "+exact.replace(old,new))==[["f"]]
    # Withhold the independent post-commit proof for a separate synthetic permit.
    fault.write_text("missing-proof")
    uncertain=request(1)
    assert http(BUY,uncertain,t[1])[0]!=200 and provider()==1
    fault.unlink()
    assert http(BUY,uncertain,t[1])[0]!=200 and http(BUY,dict(uncertain,idempotency_key=str(uuid4())),t[1])[0]!=200
    assert provider()==1 and http("/__lab/stats")[1]["proofsWithheld"]>0
    before=counters(db)
    # Isolate a known canonical attempt without its certification proof.
    db.query("BEGIN")
    try:
        db.query("UPDATE events_certification.admissions SET dispatch_id=NULL,reference=NULL WHERE attempt_id='"+attempt+"'")
        db.query("SET LOCAL ROLE service_role")
        payload=json.dumps(callback(ref)["operation"])
        db.query("""DO $$ BEGIN
          PERFORM public.process_bound_access_bancard_callback('staging','"""+merchant+"','"+payload+"""',false);
          RAISE EXCEPTION 'Unbound Event accepted';
        EXCEPTION WHEN SQLSTATE '55000' THEN
          IF SQLERRM <> 'Callback profile disagrees with the original dispatch' THEN RAISE; END IF;
        END $$""")
    finally:db.query("ROLLBACK")
    invalid=http(CONFIRM,callback(ref,"0"*32))[0]
    unknown=http(CONFIRM,callback("9"*15))[0]
    assert invalid==401 and unknown!=200 and counters(db)==before
    step("procedencia",{"original_staging":True,"known_event_without_binding":"rejected_before_writer","invalid_signature_http":invalid,"unknown_subject_http":unknown,"swaps_at_matcher":7,"missing_proof_new_http":0,"bad_signature_or_unknown_new_effects":0})
    db.query("UPDATE events_certification.permits SET revoked_at=clock_timestamp() WHERE id='"+gid+"'")
    assert http(CAT+"/"+SLUG,token=t[0])[1]["result"]["kind"]=="not_found"
    assert http(BUY,dict(req,idempotency_key=str(uuid4())),t[0])[0]!=200
    assert http(CONFIRM,callback(ref))[:2]==(200,{"status":"success"})
    after=counters(db)
    assert db.query("SELECT status FROM public.access_orders WHERE id='"+order+"'")==[["paid"]]
    assert after["access_entries"]==before["access_entries"]+1 and after["access_order_fulfillment_authorizations"]==before["access_order_fulfillment_authorizations"]+1
    assert http(CONFIRM,callback(ref))[:2]==(200,{"status":"success"}) and counters(db)==after
    assert after["access_email_delivery_attempts"]==base["access_email_delivery_attempts"] and provider()==1
    step("callback_tardio",{"closed_to_new_purchases":True,"canonical_paid":True,"entries":1,"replay_http":200,
                            "replay_new_effects":0,"provider_email_calls":0})
    # SELECT-only ACL and ledger checks against the installed functions, not mocked decisions.
    acl=db.query("""SELECT NOT has_table_privilege(role,'events_certification.permits','SELECT'),
        NOT has_table_privilege(role,'events_certification.admissions','INSERT'),
        has_function_privilege(role,'public.read_event_certification_permit(uuid,text)','EXECUTE')=(role='service_role')
        FROM unnest(ARRAY['anon','authenticated','service_role']) role""")
    assert acl==[["t"]*3]*3
    assert http("/__lab/stats")[1]["deniedOutbound"]==0
    step("privilegios",{"anon_authenticated_private_registry_denied":True,"service_rpc_only":True,"external_network":0})
