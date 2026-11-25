"""Exercise the compiled normal API/SDK through a private PostgREST process and the real SQL."""
import base64
import hashlib
import hmac
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import threading
import time
from loopback_pg import DatabaseError, digest


def token(key, role):
    def enc(data):
        return base64.urlsafe_b64encode(data).decode().rstrip("=")
    signed = enc(b'{"alg":"HS256","typ":"JWT"}') + "." + enc(json.dumps({"role":role,"exp":int(time.time())+900}).encode())
    return signed + "." + enc(hmac.new(key.encode(),signed.encode(),hashlib.sha256).digest())


def business_cut(db):
    names = ("access_orders","payment_attempts","access_entries","access_order_items","access_stock_reservations",
             "access_order_fulfillments","access_order_fulfillment_authorizations","access_email_delivery_attempts",
             "access_email_delivery_admissions","access_activity_events","access_checkout_idempotency_keys")
    return {n:db.query(f"SELECT count(*),encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(t) ORDER BY "
                       f"to_jsonb(t)::text COLLATE \"C\")::text,'[]'),'UTF8')),'hex') FROM public.{n} t")[0] for n in names}


def verify_http(cluster,args,evidence,database="ev15_contract", populated=False, *, historical_replay_only=False):
    executable = args.postgrest.resolve()
    inherited = {k:v for k,v in os.environ.items() if k.upper() in {"SYSTEMROOT","WINDIR","PATH","TEMP","TMP","COMSPEC","PATHEXT","LANG"}}
    inherited["PATH"] = str(cluster.bin) + os.pathsep + inherited.get("PATH", "")
    version = subprocess.check_output([str(executable),"--version"],env=inherited).decode().strip()
    assert "13.0.7" in version
    with cluster.connect("postgres") as admin:
        if not admin.query("SELECT 1 FROM pg_roles WHERE rolname='ev15_http'"):
            admin.query("CREATE ROLE ev15_http LOGIN NOINHERIT PASSWORD '"+cluster.password+"'")
        admin.query("GRANT anon,authenticated,service_role TO ev15_http")
    with socket.socket() as s:
        s.bind(("127.0.0.1",0));port=s.getsockname()[1]
    jwt_secret=secrets.token_hex(32);jwt=token(jwt_secret,"service_role")
    rest_env={**inherited,"PGRST_DB_URI":f"postgresql://ev15_http:{cluster.password}@127.0.0.1:{cluster.port}/{database}",
              "PGRST_DB_ANON_ROLE":"anon","PGRST_JWT_SECRET":jwt_secret,"PGRST_DB_SCHEMAS":"public",
              "PGRST_SERVER_HOST":"127.0.0.1","PGRST_SERVER_PORT":str(port),"PGRST_DB_POOL":"3",
              "PGRST_DB_CHANNEL_ENABLED":"false","PGRST_LOG_LEVEL":"error"}
    rest=subprocess.Popen([str(executable)],env=rest_env,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL,creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
    counters={}
    loss={"armed":False,"consumed":False,"readbacks":0}
    class Prefix(BaseHTTPRequestHandler):
        def log_message(self,*_): pass
        def do_POST(self):
            prefix="/rest/v1/rpc/"
            if not self.path.startswith(prefix):self.send_error(404);return
            fn=self.path[len(prefix):]
            allowed={"process_bound_access_bancard_callback","create_access_bancard_checkout","read_access_bancard_operation",
                     "issue_access_entries_for_paid_order","read_access_issuance_state","access_bancard_dispatch_matches"}
            if fn not in allowed:self.send_error(403);return
            size=int(self.headers.get("Content-Length","0"))
            if not 0<=size<=65536:self.send_error(413);return
            data=self.rfile.read(size);counters[fn]=counters.get(fn,0)+1
            httpc=http.client.HTTPConnection("127.0.0.1",port,timeout=5)
            try:
                headers={k:v for k,v in self.headers.items() if k.lower() in {"content-type","accept","authorization","prefer","accept-profile","content-profile"}}
                httpc.request("POST","/rpc/"+fn,body=data,headers=headers)
                resp=httpc.getresponse();body=resp.read()
                if fn=="process_bound_access_bancard_callback":
                    readback=json.loads(data).get("p_readback")
                    if loss["consumed"] and readback is True: loss["readbacks"]+=1
                    if loss["armed"] and not loss["consumed"] and readback is False and resp.status==200:
                        loss["consumed"]=True
                        self.close_connection=True
                        self.connection.shutdown(socket.SHUT_RDWR)
                        return
                self.send_response(resp.status)
                self.send_header("Content-Type",resp.getheader("Content-Type","application/json"));self.send_header("Content-Length",str(len(body)))
                self.end_headers();self.wfile.write(body)
            finally:httpc.close()
    prefix=ThreadingHTTPServer(("127.0.0.1",0),Prefix)
    listener=threading.Thread(target=prefix.serve_forever,daemon=True);listener.start()
    try:
        for _ in range(100):
            if rest.poll() is not None: raise RuntimeError("Private PostgREST exited at startup")
            try:
                with socket.create_connection(("127.0.0.1",port),timeout=.2):break
            except OSError: time.sleep(.1)
        else:raise RuntimeError("Private PostgREST did not bind")
        seen=[]
        def driver(mode,items):
            previous=mode=="historical"
            env={**inherited,"NODE_PATH":str(args.modules.resolve()),"EV15_DIST":str(args.api_dist.resolve()),
                 "SUPABASE_URL":f"http://127.0.0.1:{prefix.server_port}","SUPABASE_SERVICE_ROLE":jwt,
                 "BANCARD_CALLBACK_PROFILE":"historical_staging" if previous else "commercial_production",
                 "BANCARD_ENVIRONMENT":"staging" if previous else "production",
                 "BANCARD_BASE_URL":"https://vpos.infonet.com.py"+(":8888" if previous else ""),
                 "BANCARD_PUBLIC_KEY":"fixture-merchant-"+("legacy" if previous else "commercial"),
                 "BANCARD_PRIVATE_KEY":"fixture-verifier-"+("legacy" if previous else "commercial"),
                 "BANCARD_HTTP_TIMEOUT_MS":"1000","B2C_BASE_URL":"https://fixture.example.invalid",
                 "ACCESS_LEGACY_DIRECT_EMAIL_ENABLED":"false","EMAIL_ENABLED":"false",
                 "ACCESS_FULFILLMENT_WORKER_ENABLED":"false","ACCESS_FULFILLMENT_WORKER_DRY_RUN":"true"}
            run=subprocess.run([str(args.node.resolve()),str(Path(__file__).resolve().parent/"callback-http.cjs")],
                               input=json.dumps(items).encode(),capture_output=True,env=env,timeout=35)
            rows=[l[len("EV15_RESULT="):] for l in run.stdout.decode("utf8","replace").splitlines() if l.startswith("EV15_RESULT=")]
            if run.returncode or len(rows)!=1:raise RuntimeError("Local router driver failed; exit "+str(run.returncode))
            reply=json.loads(rows[0]);assert reply["blockedExternal"]==0
            seen.extend(reply["results"])
            return reply["results"]
        def call(n,ref,sign,amount,suffix):
            return {"name":n,"ref":ref,"signAs":sign,"amount":amount,"suffix":suffix}
        with cluster.connect(database) as db:
            if historical_replay_only:
                from financial_adoption_cases import snapshot
                before = snapshot(db)
                readbacks = {}
                for own, other, label, detail, other_detail in (
                    ("740000001","740000010","sent","synthetic","original held detail"),
                    ("740000010","740000001","held","original held detail","synthetic"),
                ):
                    replay = dict(call(label,own,"historical","7000.00","1"),detail=detail)
                    loss.update(armed=False,consumed=False,readbacks=0)
                    prior_calls = counters.copy()
                    swapped = dict(replay, name=label+"_signature_for_other_ref", signRef=other)
                    assert driver("historical",[swapped])[0]["http"] == 401
                    assert counters == prior_calls, "Swapped signature reached a database RPC"
                    altered = dict(replay, name=label+"_other_receipt_detail", detail=other_detail)
                    assert driver("historical",[altered])[0]["http"] == 500
                    assert counters.get("issue_access_entries_for_paid_order",0) == prior_calls.get("issue_access_entries_for_paid_order",0)
                    ok = driver("historical",[replay])[0]
                    assert (ok["http"],ok["status"]) == (200,"success")
                    loss["armed"] = True
                    before_loss = counters["process_bound_access_bancard_callback"]
                    recovered = driver("historical",[dict(replay,name=label+"_after_lost_ack")])[0]
                    assert (recovered["http"],recovered["status"]) == (200,"success")
                    assert loss["consumed"] and loss["readbacks"] == 1
                    assert counters["process_bound_access_bancard_callback"] == before_loss + 2
                    readbacks[label] = loss["readbacks"]
                    assert snapshot(db) == before
                evidence["historical_http"] = {"postgrest": version, "cases":seen, "rpc_counts":counters,
                    "lost_ack_readbacks":readbacks, "business_tables_unchanged":15, "external_calls":0}
                return
            before=business_cut(db)
            bad=driver("commercial",[
                call("signature_of_other_ingress","740000002","historical","7000.00","2"),
                call("commercial_signature_for_legacy_dispatch","740000002","commercial","7000.00","2"),
                call("unknown_reference","759999999","commercial","11000.00","X")])
            assert [x["http"] for x in bad]==[401,500,409],bad
            other=driver("historical",[call("staging_signature_for_commercial_dispatch","750000001","historical","11000.00","C")])
            assert other[0]["http"]==500,other
            assert before==business_cut(db)
            existing={"source_type":"local","local_id":"00000000-0000-4000-9000-000000000001",
                "access_date":db.query("SELECT (current_date-3)::text")[0][0],
                "buyer":{"name":"Local","last_name":"Fixture","email":"fixture@example.invalid","phone":"000000","document":"SYNTHETIC"},
                "items":[{"access_ticket_type_id":"00000000-0000-4000-9000-000000000002","quantity":1}],"idempotency_key":"synthetic-legacy-key-2"}
            result=driver("commercial",[{"name":"legacy_cached_result_on_commercial","checkout":existing}])[0]
            assert result["http"]==202 and result["status"]=="bancard_ambiguous" and not result["exposesCheckout"],result
            assert before==business_cut(db)
            day=db.query("SELECT ((now() AT TIME ZONE 'America/Asuncion')::date+1)::text")[0][0]
            commercial={"source_type":"event","event_id":"00000000-0000-4000-9000-000000000030","access_date":day,
                "buyer":{"name":"Synthetic","last_name":"Subject","email":"fixture@example.invalid","phone":"000000","document":"TEST"},
                "items":[{"access_ticket_type_id":"00000000-0000-4000-9000-000000000031","quantity":1}],"idempotency_key":"transition-control-commercial"}
            cache=driver("commercial",[{"name":"qualified_commercial_cached_result","checkout":commercial}])[0]
            assert cache["http"]==200 and cache["exposesCheckout"] and counters.get("access_bancard_dispatch_matches",0)>0,cache
            assert before==business_cut(db)
            held=driver("historical",[{"name":"historical_new_checkout_closed","checkout":existing}])[0]
            assert held["http"]==503 and not held["exposesCheckout"]
            old_ref, suffix = ("740000001","1") if populated else ("740000002","2")
            if populated:
                loss["armed"] = True
            old=driver("historical",[call("approved_legacy_replay",old_ref,"historical","7000.00",suffix)])[0]
            assert old["http"]==200,old
            after=business_cut(db)
            if populated:
                assert before == after and loss["consumed"] and loss["readbacks"] == 1
                evidence["historical_ack_loss"] = {"original_diagnostics": 2, "http": old["http"],
                    "bound_readbacks": 1, "business_rows_unchanged": True}
            for table in ("access_entries","access_stock_reservations","access_order_fulfillment_authorizations","access_email_delivery_attempts","access_email_delivery_admissions"):
                assert before[table]==after[table],table
            late=driver("historical",[call("late_expired_legacy_dispatch","740000011","historical","7000.00","11")])[0]
            outcome=db.query("SELECT o.status,p.status,r.status FROM public.access_orders o JOIN public.payment_attempts p ON p.order_id=o.id "
                             "JOIN public.access_stock_reservations r ON r.order_id=o.id WHERE p.provider_attempt_ref='740000011'")[0]
            if late["http"]!=200 or outcome not in (["paid","approved","consumed"],["manual_review","manual_review","manual_hold"]):
                raise AssertionError(("qualified late result",late,outcome))
            loss["armed"]=True
            new=driver("commercial",[call("commercial_event_confirmation","750000001","commercial","11000.00","C"),
                                     call("commercial_event_replay","750000001","commercial","11000.00","C")])
            assert all(x["http"]==200 for x in new),new
            assert loss["consumed"] and loss["readbacks"]>0,loss
            facts=db.query("SELECT o.status,p.status,(SELECT count(*) FROM public.access_order_fulfillment_authorizations a WHERE a.order_id=o.id),"
                "(SELECT count(*) FROM public.access_entries e WHERE e.order_id=o.id),(SELECT count(*) FROM public.access_stock_reservations r WHERE r.order_id=o.id AND r.status='consumed'),"
                "(SELECT count(*) FROM public.access_email_delivery_attempts e WHERE e.order_id=o.id) FROM public.access_orders o JOIN public.payment_attempts p ON p.order_id=o.id WHERE p.provider_attempt_ref='750000001'")[0]
            assert facts==["paid","approved","1","2","1","0"],facts
            db.query("BEGIN")
            first="00000000-0000-4000-8000-000000000701"
            second="00000000-0000-4000-8000-000000000702"
            actual=json.loads(db.query("SELECT public.claim_access_fulfillment_batch('"+first+"',100,60)")[0][0])
            assert actual["ok"] is True
            eligible=db.query("SELECT o.source_type,count(*) FROM public.access_order_fulfillments f JOIN public.access_orders o ON o.id=f.order_id "
                              "WHERE f.reconcile_lease_token='"+first+"' GROUP BY 1 ORDER BY 1")
            assert {k for k,v in eligible}=={"local","event"},eligible
            second_result=json.loads(db.query("SELECT public.claim_access_fulfillment_batch('"+second+"',100,60)")[0][0])
            assert second_result["ok"] is True and db.query("SELECT count(*) FROM public.access_order_fulfillments WHERE reconcile_lease_token='"+second+"'")==[["0"]]
            replay=json.loads(db.query("SELECT public.claim_access_fulfillment_batch('"+first+"',100,60)")[0][0])
            assert replay["ok"] is True
            assert eligible==db.query("SELECT o.source_type,count(*) FROM public.access_order_fulfillments f JOIN public.access_orders o ON o.id=f.order_id "
                                      "WHERE f.reconcile_lease_token='"+first+"' GROUP BY 1 ORDER BY 1")
            db.query("ROLLBACK")
            evidence["worker_scope_control"]={"classes_claimed_by_first_lease":eligible,"second_lease_rows":0,
                "same_token_scope_preserved":True,"automatic_historical_hold_available":populated,"provider_calls":0,"rolled_back":True}
            evidence["http_profiles"]={"transport":version,"router":"POST /payments/bancard/confirm","results":seen,
                "legacy_negative_business_hashes_equal":True,"approved_replay_entries_stock_A_mail_unchanged":True,
                "late_legacy_canonical":outcome,"event_payment_entries_stock_email_attempts":facts,
                "commit_response_lost_and_bound_readback":loss,"rpc_counts":counters,"provider_calls":0,"emails":0}
    finally:
        prefix.shutdown();prefix.server_close();listener.join(timeout=4)
        if rest.poll() is None:
            rest.terminate()
            try:rest.wait(timeout=6)
            except subprocess.TimeoutExpired:rest.kill();rest.wait(timeout=3)
        evidence["private_postgrest_stopped"]=rest.poll() is not None
