"""Local-only certification application. 'serve' is foreground; Ctrl+C closes its own children."""
import argparse
from contextlib import ExitStack
from datetime import date,timedelta
from hashlib import sha256
import json
from pathlib import Path
import secrets
import sys
import tempfile
from uuid import uuid4

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
sys.path.insert(0,str(ROOT/"tests/events-public-profile"))
from profile_launcher import (BASE_SQL_SHA256, Cluster, SCHEMA, build_api, child, clean_env,
                              execute, port, prepare, renderer, service_token, settings, wait_http)
from launcher import state_lock
from panel_fixtures import literal

SLUG="certificacion-pago-ocasional"
PORT=43978
SOURCE=SCHEMA/"065_events_private_certification.sql"
VERSION="20261204160501"
NAME=SOURCE.stem
PUB="fixture-merchant-legacy"  # Synthetic key of the accepted historical Local fixtures.
PASS="Sintetica-solo-loopback-R2"

def installer():
    raw=SOURCE.read_bytes()
    assert raw.endswith(b"COMMIT;\n") and b"$cert_source$" not in raw
    return raw[:-len(b"COMMIT;\n")]+(
        b"INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('"+
        VERSION.encode()+b"','"+NAME.encode()+b"',ARRAY[$cert_source$"+raw+b"$cert_source$]);\nCOMMIT;\n")

def seed(db):
    event,product=str(uuid4()),str(uuid4())
    day=(date.fromisoformat(db.query("SELECT (now() AT TIME ZONE 'America/Asuncion')::date")[0][0])+timedelta(days=3)).isoformat()
    ts=literal(day+" 19:00:00-03")+"::timestamptz"
    db.query(f"""INSERT INTO public.events(id,slug,title,status,organizer_name,location_name,starts_at,ends_at,
         checkin_valid_from,checkin_valid_to,timezone) VALUES('{event}','{SLUG}','Certificación de laboratorio','published',
         'Organizador sintético','Sala sintética',{ts},{ts}+interval '2 hours',{ts}-interval '1 hour',{ts}+interval '2 hours','America/Asuncion');
         INSERT INTO public.access_ticket_types(id,source_type,event_id,name,display_name,price_gs,payment_kind,
         entries_per_unit,active,event_product_code,commercial_batch_code,sales_activation_mode,sales_start_at,sales_end_at)
         VALUES('{product}','event','{event}','Acceso sintético','Acceso sintético',5000,'paid',1,true,'CERT','R2',
         'scheduled_window',now()-interval '1 hour',{ts});
         INSERT INTO public.access_stock_limits(access_ticket_type_id,source_type,event_id,access_date,stock_mode,capacity)
         VALUES('{product}','event','{event}','{day}','limited',4)""")
    users=[]
    for index, name in enumerate(("operador","otro-permiso","ajeno","camara-local","vencido")):
        uid=str(uuid4())
        email=name+"@example.invalid"
        users.append({"id":uid,"email":email})
        if index != 2:
            until="now()-interval '1 second'" if name=="vencido" else "now()+interval '2 hours'"
            gid=str(uuid4());users[-1]["permit"]=gid
            db.query(f"""INSERT INTO events_certification.permits(id,auth_user_id,event_id,product_id,batch_code,access_date,
                recipient,environment,merchant_sha256,amount_gs,currency,quantity,quota,valid_from,valid_until)
              VALUES('{gid}','{uid}','{event}','{product}','R2','{day}','{email}','staging',
                '{sha256(PUB.encode()).hexdigest()}',5000,'PYG',1,1,now()-interval '1 minute',{until})""")
    return dict(event=event,product=product,day=day,users=users)

def run(action,out,browser=None):
    cfg=settings()
    # Reuse the accepted local toolchain. No provider configuration is inherited.
    for folder in (ROOT,ROOT/"functions/api",ROOT/"apps/web-b2c"):
        if any(p.name not in (".env.example",".env.sample") for p in folder.glob(".env*")):
            raise RuntimeError("Use an isolated worktree without active environment files")
    out.mkdir(parents=True,exist_ok=True)
    origin=f"http://127.0.0.1:{PORT}"
    state=cfg["state"].parents[1]/"EventsCertificationR2"/sha256(str(ROOT).encode()).hexdigest()[:12]
    state.mkdir(parents=True,exist_ok=True);cfg["state"]=state
    with state_lock(state/"controller.lock"), tempfile.TemporaryDirectory(prefix="cert-r2-",dir=state) as temp, ExitStack() as stack:
        run=Path(temp);env=clean_env()
        def check_shutdown():
            children=[json.loads(p.read_bytes()) for p in run.glob("*-process.json")]
            if not all(child["stopped"] for child in children) or (run/"cluster/data/postmaster.pid").exists():
                raise RuntimeError("Local process did not stop")
            (out/"cierre.json").write_text(json.dumps({"local_children_stopped":len(children),"postgres_stopped":True,
                "state_lock_released_on_exit":True}),encoding="utf8")
        stack.callback(check_shutdown)
        deps=ROOT/"functions/api/node_modules/typescript/bin/tsc"
        if not deps.is_file(): raise RuntimeError("Prepare the locked offline workspace dependencies first")
        build_api(cfg,run)
        web=ROOT/"apps/web-b2c";dist=run/"dist"
        ui={**env,"CI":"true","DO_NOT_TRACK":"1","VITE_API_URL":"/api","VITE_EVENTS_CERT_AUTH_URL":origin,
            "VITE_EVENTS_CERT_AUTH_PUBLIC_KEY":"sb_publishable_synthetic_only","VITE_BANCARD_CHECKOUT_SCRIPT_URL":"/__lab/sdk.js"}
        execute([cfg["node"],web/"node_modules/vite/bin/vite.js","build","--outDir",dist],web,ui,out/"b2c-build.log",timeout=400)
        cluster=stack.enter_context(Cluster(run/"cluster",cfg["pg_bin"],"supabase_admin"))
        plan=renderer();base=plan.render();assert sha256(base).hexdigest()==BASE_SQL_SHA256
        prepare(cluster,plan)
        db=stack.enter_context(cluster.connect("ev15_pre","postgres"))
        db.query(base)
        db.query((SCHEMA/"064_events_public_profile.sql").read_bytes())
        unchanged = """SELECT proname,encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex') FROM pg_proc
           WHERE pronamespace='public'::regnamespace AND proname IN ('confirm_bancard_access_payment',
           'process_bound_access_bancard_callback','create_access_bancard_checkout','prepare_access_bancard_single_buy',
           'record_access_bancard_single_buy_result','read_access_bancard_operation') ORDER BY oid"""
        originals=db.query(unchanged)
        old_ledger=db.query("SELECT version,name,md5(statements::text) FROM supabase_migrations.schema_migrations ORDER BY version")
        db.query(installer())
        with cluster.connect("ev15_pre","postgres") as fresh:
            assert originals==fresh.query(unchanged) and len(originals)==6
            assert old_ledger==fresh.query("SELECT version,name,md5(statements::text) FROM supabase_migrations.schema_migrations WHERE version<>'"+VERSION+"' ORDER BY version")
            assert fresh.query("SELECT name,encode(sha256(convert_to(statements[1],'UTF8')),'hex') FROM supabase_migrations.schema_migrations WHERE version='"+VERSION+"'")==[[NAME,sha256(SOURCE.read_bytes()).hexdigest()]]
        (out/"esquema.json").write_text(json.dumps({"version":VERSION,"name":NAME,
            "source_sha256":sha256(SOURCE.read_bytes()).hexdigest(),"installer_sha256":sha256(installer()).hexdigest(),
            "unmodified_functions":dict(originals),"prior_synthetic_ledger_intact":len(old_ledger),"fresh_connection":True},indent=2),encoding="utf8")
        assert db.query("SELECT encode(sha256(convert_to(statements[1],'UTF8')),'hex') FROM supabase_migrations.schema_migrations WHERE version='"+VERSION+"' AND name='"+NAME+"'")==[[sha256(SOURCE.read_bytes()).hexdigest()]]
        db.query("ALTER DATABASE ev15_pre SET search_path TO public, extensions")
        db.query("CREATE ROLE cert_lab_rest LOGIN NOINHERIT PASSWORD '"+cluster.password+"'; GRANT anon,authenticated,service_role TO cert_lab_rest")
        fixture=seed(db)
        rp=port();secret=secrets.token_hex(32);db_env={**env,"PATH":str(cfg["pg_bin"])+(";"+env["PATH"] if sys.platform=="win32" else ":"+env["PATH"])}
        rest=child(stack,[cfg["postgrest"]],{**db_env,"PGRST_DB_URI":f"postgresql://cert_lab_rest:{cluster.password}@127.0.0.1:{cluster.port}/ev15_pre",
            "PGRST_DB_SCHEMAS":"public","PGRST_DB_ANON_ROLE":"anon","PGRST_JWT_SECRET":secret,
            "PGRST_SERVER_HOST":"127.0.0.1","PGRST_SERVER_PORT":str(rp),"PGRST_LOG_LEVEL":"error"},run,"rest")
        wait_http(rest,rp,"/",25)
        fault=run/"fault";cfg_file=run/"host.json"
        cfg_file.write_text(json.dumps({**fixture,"password":PASS,"port":PORT,"dist":str(dist),"fault":str(fault)}),encoding="utf8")
        private=secrets.token_hex(24)
        host=child(stack,[cfg["node"],HERE/"host.cjs"],{**env,"NODE_ENV":"test","SUPABASE_URL":f"http://127.0.0.1:{rp}",
            "SUPABASE_SERVICE_ROLE":service_token(secret),"B2C_BASE_URL":origin,"FRONTEND_ORIGIN":origin,"CERT_LAB_CONFIG":str(cfg_file),
            "BANCARD_ENVIRONMENT":"staging","BANCARD_CALLBACK_PROFILE":"historical_staging","BANCARD_BASE_URL":"https://vpos.infonet.com.py:8888",
            "BANCARD_PUBLIC_KEY":PUB,"BANCARD_PRIVATE_KEY":private,"BANCARD_HTTP_TIMEOUT_MS":"1500","EVENTS_CERTIFICATION_ENABLED":"true",
            "EMAIL_ENABLED":"false","ACCESS_FULFILLMENT_WORKER_ENABLED":"false","ACCESS_FULFILLMENT_WORKER_DRY_RUN":"true",
            "ACCESS_DURABLE_EMAIL_DELIVERY_ENABLED":"false","ACCESS_LEGACY_DIRECT_EMAIL_ENABLED":"false"},run,"api",cwd=ROOT/"functions/api")
        try:
            wait_http(host,PORT,"/api/health",30)
            print(origin+"/#/evento/"+SLUG,flush=True)
            if action=="serve":
                print("Acceso local: operador@example.invalid / "+PASS+" | Ctrl+C para cerrar.",flush=True)
                while host.poll() is None and rest.poll() is None:
                    import time
                    time.sleep(.25)
                raise RuntimeError("A local service stopped")
            from cases import verify
            verify(db,cluster,fixture,private,fault,out)
            if browser:
                execute([cfg["node"],HERE/"browser.cjs",str(browser),str(out)],ROOT,env,out/"browser.log",timeout=120)
        finally:
            for service in ("api","rest"):
                log=run/(service+".log")
                if log.exists():
                    # Keep diagnostics on failures without storing request bodies or session tokens.
                    lines=[s for s in log.read_text(encoding="utf8",errors="replace").splitlines() if s.startswith("lab-rpc ")]
                    (out/(service+"-rpc.log")).write_text("\n".join(lines),encoding="utf8")

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("action",choices=["check","serve","installer"])
    parser.add_argument("--output",type=Path,required=True)
    parser.add_argument("--playwright",type=Path)
    a=parser.parse_args()
    if a.action=="installer":
        a.output.write_bytes(installer())
    else:
        try:run(a.action,a.output.resolve(),a.playwright)
        except KeyboardInterrupt:pass
