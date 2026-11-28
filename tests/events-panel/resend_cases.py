"""Transition and delivery regression on the representative, disposable PG 17.6 cut.

The worker under test uses the production dispatcher, admission, message builder and
outcome parsers. Its sole provider is an in-memory counter in resend_worker.cjs.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
import json
import os
import subprocess
from uuid import uuid4

from loopback_pg import DatabaseError
from mail_hold_cases import held_subject, state as held_state
from panel_fixtures import checked, encoded, literal, new_event, purchase

ROOT = Path(__file__).resolve().parents[2]


def scalar(db, sql):
    return db.query(sql)[0][0]


def request_sql(event, actor, order, request_id):
    return "SELECT public.request_access_event_email_resend(" + ",".join(
        map(literal, [event,actor,order,request_id])) + ")"


def request(db, event, order, request_id, actor=None):
    db.query("SET ROLE service_role")
    try:
        return json.loads(scalar(db,request_sql(event["eventId"],actor or event["ownerId"],order,request_id)))
    finally:
        db.query("RESET ROLE")


def scan(db, event, entry):
    r=json.loads(scalar(db, "SELECT public.check_in_access_event_manually("+
        ",".join(map(literal,[event["eventId"],event["ownerId"],entry]))+")"))
    assert r.get("result",{}).get("outcome")=="checked_in",("first use",r.get("result",{}).get("outcome"))


def fingerprint(db, order):
    # No buyer data or QR leaves the local DB for this comparison.
    return scalar(db, f"""SELECT encode(sha256(convert_to(jsonb_build_array(to_jsonb(o),to_jsonb(f),
        (SELECT jsonb_agg(to_jsonb(a) ORDER BY authorization_id) FROM public.access_order_fulfillment_authorizations a WHERE order_id=o.id),
        (SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM public.payment_attempts p WHERE order_id=o.id),
        (SELECT jsonb_agg(to_jsonb(i) ORDER BY id) FROM public.access_order_items i WHERE order_id=o.id),
        (SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM public.access_stock_reservations s WHERE order_id=o.id),
        (SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM public.access_entries e WHERE order_id=o.id),
        (SELECT jsonb_agg(to_jsonb(d) ORDER BY id) FROM public.access_email_delivery_attempts d WHERE order_id=o.id AND trigger_type='automatic'),
        (SELECT jsonb_agg(to_jsonb(ad) ORDER BY admission_id) FROM public.access_email_delivery_admissions ad WHERE order_id=o.id AND generation=f.email_generation)
        )::text,'UTF8')),'hex') FROM public.access_orders o JOIN public.access_order_fulfillments f ON f.order_id=o.id WHERE o.id='{order}'""")


def run_worker(cluster,name,outcome="accepted",hook=None):
    env={key:value for key,value in os.environ.items() if not key.startswith(("PG","RESEND_","BANCARD_","SUPABASE_","ACCESS_","EMAIL_"))}
    env.update(PGHOST="127.0.0.1", PGPORT=str(cluster.port), PGDATABASE=name, PGUSER="postgres",
        PGPASSWORD=cluster.password, PGCLIENTENCODING="UTF8",
        EVENTS_LAB_PSQL=str(cluster.bin/("psql.exe" if os.name=="nt" else "psql")))
    proc=subprocess.run(["node",str(ROOT/"tests/events-panel/resend_worker.cjs"),outcome,json.dumps(hook or {})],
              cwd=ROOT,capture_output=True,env=env,timeout=80)
    if proc.returncode:
        raise AssertionError(("inert worker process", proc.returncode,proc.stderr.decode("utf8",errors="replace")[:300]))
    return json.loads(proc.stdout.decode().strip().splitlines()[-1])


def expect_worker(cluster,name,count,*,outcome="accepted",hook=None,attachment_counts=None):
    r=run_worker(cluster,name,outcome,hook)
    assert r["providerCalls"]==count and r["kind"] in ("completed","empty"),(
        r["providerCalls"],r["kind"],r["logs"][-5:],r["lookupErrors"])
    if attachment_counts is not None:
        assert sorted(r["attachments"])==sorted(attachment_counts),(r["attachments"],attachment_counts)
    return r


def local_order(db,held):
    checkout=json.loads(scalar(db,f"""SELECT public.create_access_paid_checkout('local',o.local_id,NULL,o.access_date,
       '{{"name":"Local","last_name":"Panel","email":"local@example.invalid","phone":"000","document":"001"}}',
       jsonb_build_array(jsonb_build_object('access_ticket_type_id',i.access_ticket_type_id,'quantity',1)),'bancard','single_buy',600)
       FROM public.access_orders o JOIN public.access_order_items i ON i.order_id=o.id WHERE o.id='{held.order}'"""))
    assert checkout.get("ok") is True
    oid,pid=checkout["order_id"],checkout["payment_attempt_id"]
    ref="745"+str(uuid4().int)[:11]
    db.query(f"UPDATE public.payment_attempts SET provider_attempt_ref='{ref}',status='provider_ready' WHERE id='{pid}'")
    cb={"shop_process_id":ref,"amount":"7000.00","currency":"PYG","response":"S","response_code":"00"}
    assert json.loads(scalar(db,f"SELECT public.confirm_bancard_access_payment('{ref}','7000.00','PYG','S','00',NULL,NULL,'A{ref}','T{ref}',{encoded(cb)})"))["status"]=="approved"
    assert json.loads(scalar(db,f"SELECT public.issue_access_entries_for_paid_order('{oid}','{pid}')"))["status"]=="issued"
    return oid


def run(cluster,name):
    checks={}
    with cluster.connect(name,"postgres") as db:
        checked(db)
        held=held_subject(db);hist=held_state(db,held)
        event=new_event(db);other=new_event(db)
        info=purchase(db,event,[1,1]);order=info["orderId"];ids=info["entryIds"]
        loc=local_order(db,held)
        pre_first=str(uuid4())
        assert request(db,event,order,pre_first)["status"]=="first_delivery_unavailable"
        assert request(db,event,order,uuid4(),event["staffId"])["status"]=="forbidden"
        assert request(db,other,order,uuid4())["status"]=="not_found"
        assert request(db,event,str(held.order),uuid4())["status"]=="not_found"
        first=expect_worker(cluster,name,2)
        assert set(first["claimSizes"])=={len(ids),int(scalar(db,f"SELECT count(*) FROM public.access_entries WHERE order_id='{loc}'"))}
        first_state=db.query(f"SELECT email_status,email_generation FROM public.access_order_fulfillments WHERE order_id IN ('{order}','{loc}') ORDER BY order_id")
        assert first_state==[["sent","1"],["sent","1"]]
        expect_worker(cluster,name,0)
        # The same UUID denied before first delivery cannot turn into an implicit new send.
        assert request(db,event,order,pre_first)=={"status":"first_delivery_unavailable"}
        assert scalar(db,"SELECT count(*) FROM access_event_resend.requests")=="0"
        checks["rechazo_de_negocio_idempotente"]=True
        checks["primera_entrega_local_y_events"]={"envios_inertes":2,"repeticion":0,"historial_retenido":True}
        scan(db,event,ids[0]); frozen=fingerprint(db,order)
        # Failure of mandatory activity rolls the whole accepted request back.
        db.query("""BEGIN; CREATE FUNCTION pg_temp.refuse_new_activity() RETURNS trigger LANGUAGE plpgsql AS
          $$BEGIN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Synthetic activity failure'; END;$$;
          CREATE TRIGGER zz_resend_test_no_activity BEFORE INSERT ON public.access_activity_events
          FOR EACH ROW WHEN(new.source='EVENTS_PANEL_RESEND') EXECUTE FUNCTION pg_temp.refuse_new_activity()""")
        try:
            scalar(db,request_sql(event["eventId"],event["ownerId"],order,uuid4()))
        except DatabaseError as ex:
            assert ex.state=="23514"
        else:
            raise AssertionError("activity failure must reject the request")
        finally:
            db.query("ROLLBACK")
        assert scalar(db,"SELECT count(*) FROM access_event_resend.requests")=="0"
        checks["actividad_atomica_rollback"]=True
        request_id=str(uuid4())
        barrier=Barrier(2)
        def race():
            with cluster.connect(name,"postgres") as worker:
                barrier.wait(timeout=5)
                return request(worker,event,order,request_id)
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures=[pool.submit(race) for _ in range(2)]
            a,b=[f.result(timeout=12) for f in futures]
        assert a==b=={"status":"requested","requestId":request_id,"eligibleCount":len(ids)-1},a
        assert scalar(db,"SELECT count(*) FROM public.access_activity_events WHERE source='EVENTS_PANEL_RESEND'")=="1"
        assert request(db,event,order,uuid4())["status"]=="previous_resend_unresolved"
        assert request(db,event,order,request_id,event["staffId"])["status"]=="forbidden"
        db.query("SET ROLE service_role")
        t=str(uuid4())
        leased=json.loads(scalar(db,f"SELECT public.claim_access_fulfillment_batch('{t}',1,300,true)"))["items"][0]
        assert leased["resend"]["request_id"]==request_id
        wrong=json.loads(scalar(db,f"SELECT public.release_access_fulfillment_lease('{order}',gen_random_uuid(),1,0,NULL,'{request_id}')"))
        assert wrong["ok"] is False and wrong["error"]["code"]=="stale_lease"
        assert json.loads(scalar(db,f"SELECT public.release_access_fulfillment_lease('{order}','{t}',1,0,NULL,'{request_id}')"))["ok"] is True
        db.query("RESET ROLE")
        expect_worker(cluster,name,1,attachment_counts=[len(ids)-1])
        expect_worker(cluster,name,0)
        assert fingerprint(db,order)==frozen
        assert request(db,event,order,request_id)==a
        checks["reenvio_parcial_y_carrera"]={"solicitudes_registradas":1,"actividad_solicitud":1,"envios_inertes":1,"accesos":len(ids)-1}
        second=str(uuid4())
        assert request(db,event,order,second)["status"]=="requested"
        expect_worker(cluster,name,1,outcome="ambiguous",attachment_counts=[len(ids)-1])
        assert scalar(db,f"SELECT state FROM access_event_resend.requests WHERE request_id='{second}'")=="ambiguous"
        assert request(db,event,order,uuid4())["status"]=="previous_resend_unresolved"
        assert request(db,event,order,second)["status"]=="requested"
        expect_worker(cluster,name,0)
        assert fingerprint(db,order)==frozen
        checks["solicitud_distinta_tras_aceptacion_y_ambiguedad_bloqueante"]=True
        x=purchase(db,event,[1,0]);o=x["orderId"];one,two=x["entryIds"]
        expect_worker(cluster,name,1)
        assert request(db,event,o,request_id)["status"]=="request_conflict"
        rpc=request(db,event,o,uuid4());assert rpc["eligibleCount"]==2
        hook={"when":"beforeAdmission","event":event["eventId"],"actor":event["staffId"],"entry":one}
        expect_worker(cluster,name,0,hook=hook)
        assert db.query(f"SELECT state,d.decision,d.decision_code FROM access_event_resend.requests r JOIN public.access_email_delivery_admissions d USING(admission_id) WHERE r.order_id='{o}'")==[["denied","DENIED_NO_SEND","payload_drift"]]
        assert request(db,event,o,uuid4())["eligibleCount"]==1
        expect_worker(cluster,name,1,hook={**hook,"when":"afterAdmission","entry":two},attachment_counts=[1])
        assert request(db,event,o,uuid4())["status"]=="no_eligible_entries"
        assert scalar(db,f"SELECT count(*) FROM public.access_entries WHERE order_id='{o}' AND checkin_status='used'")=="2"
        checks["cambios_entre_snapshot_admision_y_resultado"]={"antes_admision":0,"despues_admision":1,"sin_elegibles":True}
        y=purchase(db,event);yy=y["orderId"];expect_worker(cluster,name,1)
        for _ in range(3):
            assert request(db,event,yy,uuid4())["status"]=="requested"
            expect_worker(cluster,name,1)
        assert request(db,event,yy,uuid4())["status"]=="rate_limited"
        checks["limite_por_compra_y_actor_24h"]=3
        before=scalar(db,"SELECT count(*) FROM access_event_resend.requests")
        for role in ("anon","authenticated","service_role"):
            assert scalar(db,f"SELECT has_schema_privilege('{role}','access_event_resend','USAGE')")=="f"
            ok=scalar(db,f"SELECT has_function_privilege('{role}','public.request_access_event_email_resend(uuid,uuid,uuid,uuid)','EXECUTE')")
            assert ok==("t" if role=="service_role" else "f")
        assert held_state(db,held)==hist
        assert scalar(db,f"SELECT count(*) FROM public.access_email_delivery_attempts WHERE order_id='{held.order}'")=="0"
        assert int(before)==7
        checks["retencion_historica_y_privilegios"]=True
        separate=new_event(db)
        another=purchase(db,separate)["orderId"]
        expect_worker(cluster,name,1)
        submit=str(uuid4())
        assert request(db,separate,another,submit)["status"]=="requested"
        db.query(f"UPDATE public.events SET title='Synthetic renamed event' WHERE id='{separate['eventId']}'")
        drift=expect_worker(cluster,name,0)
        assert any(row[0]=="access_fulfillment_email_resend_denied" for row in drift["logs"])
        assert db.query(f"SELECT state,attempt_id IS NULL FROM access_event_resend.requests WHERE request_id='{submit}'")==[["denied","t"]]
        assert request(db,separate,another,uuid4())["status"]=="requested"
        expect_worker(cluster,name,1)
        checks["cambio_de_contenido_anterior_al_claim_sin_envio"]=True
        from resend_recovery import run as exercise_recovery
        checks["leases_concurrentes_y_recibos_tardios"]=exercise_recovery(cluster,name,db,event,request,expect_worker)
    return checks
