"""An isolated public Events B2C, Express, PostgREST and PostgreSQL rehearsal on loopback."""
import argparse
import base64
from contextlib import ExitStack
from hashlib import sha256
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import sys
import time
from uuid import uuid4

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT/"tests/events-panel-final/lab"))
from runtime import (BASE_SQL_SHA256, Cluster, HIDDEN, LabError, SCHEMA, clean_env, clone, digest,
                     execute, port, prepare, read, renderer, settings, write)
from launcher import active, child, get_json, state_lock, version_info, wait_http
from gateway_public import serve_gateway
from profile_seed import SCENARIOS, seed_editions, seed_venues
from informational_boundary import verify_and_model

ENTRY = ROOT/"scripts/events-public-profile-local.py"
NAME = "events-public-profile-r1"
EXTRA = ("060_local_commercial_mode.sql", "064_events_public_profile.sql")
PORT = 43964
INFO_PORT = 43965
COUNT_TABLES = ("access_orders","payment_attempts","access_order_items","access_stock_reservations",
                "access_entries","access_order_fulfillment_authorizations","access_order_fulfillments",
                "access_checkout_idempotency_keys","access_email_delivery_attempts","access_email_delivery_admissions",
                "access_activity_events","access_ticket_types","access_stock_limits")


def config():
    cfg = settings()
    cfg["port"] = PORT
    cfg["state"] = cfg["state"].parents[1]/"EventsPublicProfileLocal"/sha256(str(ROOT).encode()).hexdigest()[:12]
    return cfg


def validate_state(cfg):
    state = cfg["state"].resolve()
    if state == ROOT or state.is_relative_to(ROOT) or state.parent.name != "EventsPublicProfileLocal" or state.is_symlink():
        raise LabError("Directorio de laboratorio inválido")
    state.mkdir(exist_ok=True, parents=True)
    marker = state/"owner.json"
    expected = {"root":str(ROOT),"kind":NAME}
    if marker.exists():
        if read(marker) != expected: raise LabError("El directorio está reservado para otra revisión")
    elif any(state.iterdir()): raise LabError("El directorio local ya contiene datos")
    else: write(marker,expected)


def ensure_tools(cfg):
    version_info(cfg)
    for f in (cfg["node"],cfg["pg_bin"]/("postgres.exe" if os.name == "nt" else "postgres"),
              ROOT/"apps/web-b2c/node_modules/vite/bin/vite.js",ROOT/"functions/api/node_modules/tsx/package.json"):
        if not f.is_file(): raise LabError(f"Falta la herramienta preparada {f}")
    for d in (ROOT,ROOT/"apps/web-b2c",ROOT/"functions/api"):
        if any(f.name not in (".env.example",".env.sample") for f in d.glob(".env*")):
            raise LabError("El laboratorio requiere un worktree sin configuración .env activa")


def frontend(cfg, run):
    web = ROOT/"apps/web-b2c"
    env = {**clean_env(),"NODE_ENV":"production","CI":"true","DO_NOT_TRACK":"1",
           "VITE_API_URL":"/api","VITE_BANCARD_CHECKOUT_SCRIPT_URL":"/__profile_lab/checkout-sdk.js"}
    # Fingerprint tracked and new files, including CSS and local font/map bytes.
    raw = subprocess.check_output(["git","-C",str(ROOT),"ls-files","-co","--exclude-standard","-z","--",
                                   "apps/web-b2c","packages","pnpm-lock.yaml","package.json"])
    src = {ROOT/os.fsdecode(n) for n in raw.split(b"\0") if n and (ROOT/os.fsdecode(n)).is_file()}
    key = digest(src,"public-profile-v1.1|/api|/__profile_lab/checkout-sdk.js|"+str(cfg["node"]))
    directory = cfg["state"]/"builds"/key
    marker = directory.parent/(key+".json")
    if not marker.exists() or not (directory/"index.html").exists() or sha256((directory/"index.html").read_bytes()).hexdigest()!=read(marker)["index"]:
        directory.mkdir(parents=True,exist_ok=True)
        execute([cfg["node"],web/"node_modules/vite/bin/vite.js","build","--outDir",directory],
                web,env,run/"b2c-build.log",timeout=450)
        write(marker,{"inputs":key,"index":sha256((directory/"index.html").read_bytes()).hexdigest()})
    return directory,key


def build_api(cfg,run):
    api=ROOT/"functions/api"
    output=api/"dist/server.js"
    raw=subprocess.check_output(["git","-C",str(ROOT),"ls-files","-co","--exclude-standard","-z","--","functions/api/src","functions/api/tsconfig.json","functions/api/package.json","pnpm-lock.yaml"])
    key=digest({ROOT/os.fsdecode(n) for n in raw.split(b"\0") if n and (ROOT/os.fsdecode(n)).is_file()},str(cfg["node"]))
    marker=cfg["state"]/"api-build.json"
    if not marker.is_file() or not output.is_file() or read(marker)!={"input":key,"emit":sha256(output.read_bytes()).hexdigest()}:
        execute([cfg["node"],api/"node_modules/typescript/bin/tsc","--project",api/"tsconfig.json","--pretty","false"],
                api,clean_env(),run/"api-build.log",timeout=400)
        write(marker,{"input":key,"emit":sha256(output.read_bytes()).hexdigest()})
    return key


def service_token(secret):
    # Its signing key exists only in child memory for this run. No refresh or external Auth required.
    def enc(raw): return base64.urlsafe_b64encode(raw).decode().rstrip("=")
    signed = enc(b'{"alg":"HS256","typ":"JWT"}')+"."+enc(b'{"role":"service_role"}')
    return signed+"."+enc(hmac.digest(secret.encode(),signed.encode(),"sha256"))


def counts(cluster, name):
    with cluster.connect(name,"postgres") as db:
        rows = db.query("SELECT "+",".join(f"(SELECT count(*) FROM public.{t})" for t in COUNT_TABLES))
    return {t:int(v) for t,v in zip(COUNT_TABLES,rows[0])}


def install(cluster,run):
    plan=renderer()
    sql=plan.render()
    if sha256(sql).hexdigest()!=BASE_SQL_SHA256: raise LabError("El SQL de base no coincide con la versión aceptada")
    prepare(cluster,plan)
    hashes = {"events_populated_pg176_c46_c54_v163":BASE_SQL_SHA256}
    with cluster.connect("ev15_pre","postgres") as db:
        db.query(sql)
        for n in EXTRA:
            raw=(SCHEMA/n).read_bytes()
            db.query(raw)
            hashes[n]=sha256(raw).hexdigest()
        write(run/"shared-reader.json",verify_and_model(db))
        seed_venues(db)
        assert db.query("SELECT count(*) FROM public.events WHERE status='published'") == [["0"]]
    with cluster.connect("postgres") as db:
        db.query("CREATE ROLE public_profile_transport LOGIN NOINHERIT PASSWORD '"+cluster.password+"';"
                 "GRANT anon,authenticated,service_role TO public_profile_transport")
    clone(cluster,"ev15_public_edition","ev15_pre")
    with cluster.connect("ev15_public_edition","postgres") as db:
        db.query("ALTER DATABASE ev15_public_edition SET search_path TO public,extensions")
        fixture=seed_editions(db,ROOT,f"http://127.0.0.1:{PORT}")
        db.query((HERE/"permissions.sql").read_bytes())
    write(run/"fixture.json",fixture)
    return hashes,fixture


def boot(cfg, run_id, run):
    ensure_tools(cfg)
    dist,key=frontend(cfg,run)
    api_key=build_api(cfg,run)
    with ExitStack() as stack:
        cluster=stack.enter_context(Cluster(run/"cluster",cfg["pg_bin"],"supabase_admin"))
        write(run/"pg-owner.json",{"data":str(cluster.data)})
        hashes,fixture=install(cluster,run)
        gateways=[]
        children=[]
        scopes=[("edition","ev15_public_edition",PORT),("information","ev15_pre",INFO_PORT)]
        for scenario,name,outside in scopes:
            rest_port,api_port=port(),port()
            if len({rest_port,api_port,PORT,INFO_PORT,cluster.port})!=5:
                raise LabError("Conflicto de puertos de laboratorio")
            secret=secrets.token_hex(32)
            hdr=service_token(secret)
            env=clean_env()
            env["PATH"]=str(cfg["pg_bin"])+os.pathsep+env.get("PATH","")
            rest=child(stack,[cfg["postgrest"]],{**env,
                "PGRST_DB_URI":f"postgresql://public_profile_transport:{cluster.password}@127.0.0.1:{cluster.port}/{name}",
                "PGRST_DB_SCHEMAS":"public","PGRST_DB_ANON_ROLE":"anon","PGRST_JWT_SECRET":secret,
                "PGRST_SERVER_HOST":"127.0.0.1","PGRST_SERVER_PORT":str(rest_port),"PGRST_DB_POOL":"2",
                "PGRST_DB_CHANNEL_ENABLED":"false","PGRST_LOG_LEVEL":"error"},run,"postgrest-"+scenario)
            wait_http(rest,rest_port,"/",15)
            origin=f"http://127.0.0.1:{outside}"
            is_edition=scenario=="edition"
            api=child(stack,[cfg["node"],HERE/"api.cjs"],{**env,"NODE_ENV":"test","B2C_BASE_URL":origin,
                "FRONTEND_ORIGIN":origin,"SUPABASE_URL":f"http://127.0.0.1:{rest_port}","SUPABASE_SERVICE_ROLE":hdr,
                "EVENTS_PROFILE_SCENARIO":scenario,"EVENTS_PROFILE_API_PORT":str(api_port),
                "EVENTS_PROFILE_SUBJECT":fixture["editions"][SCENARIOS[0]]["eventId"],
                "BANCARD_CALLBACK_PROFILE":"commercial_production" if is_edition else "historical_staging",
                "BANCARD_ENVIRONMENT":"production" if is_edition else "staging",
                "BANCARD_BASE_URL":"https://vpos.infonet.com.py"+("" if is_edition else ":8888"),
                "BANCARD_PUBLIC_KEY":"profile-lab-public-"+scenario,"BANCARD_PRIVATE_KEY":secrets.token_hex(24),
                "BANCARD_HTTP_TIMEOUT_MS":"1500","EMAIL_ENABLED":"false","ACCESS_LEGACY_DIRECT_EMAIL_ENABLED":"false",
                "ACCESS_DURABLE_EMAIL_DELIVERY_ENABLED":"false","ACCESS_FULFILLMENT_WORKER_ENABLED":"false",
                "ACCESS_FULFILLMENT_WORKER_DRY_RUN":"true","DO_NOT_TRACK":"1"},run,"api-"+scenario,cwd=ROOT/"functions/api")
            wait_http(api,api_port,"/health",35)
            gateway=serve_gateway(stack,outside,run_id,dist,api_port,scenario,lambda n=name:counts(cluster,n))
            gateways.append(gateway)
            children.extend((rest,api))
        for gateway in gateways:gateway.ready=True
        ready={"run_id":run_id,"url":f"http://127.0.0.1:{PORT}/#/evento/{SCENARIOS[0]}",
               "information":f"http://127.0.0.1:{INFO_PORT}/#/eventos",
               "scenarios":f"http://127.0.0.1:{PORT}/__profile_lab/","fixtureDate":fixture["day"],
               "coordinates":fixture["point"],"frontendInput":key,"apiInput":api_key,"sharedReader":read(run/"shared-reader.json"),"sql":hashes,"effectiveRoleTest":"passed"}
        write(run/"ready.json",ready)
        while not (run/"stop").exists():
            if any(p.poll() is not None for p in children): raise LabError("Un proceso del laboratorio dejó de atender")
            time.sleep(.35)
        for gateway in gateways:gateway.ready=False


def live(cfg):
    d,run=active(cfg)
    if not d or (run/"stopped.json").exists() or not (run/"ready.json").is_file(): return None
    expected={"run":d["run_id"],"ready":True}
    if not all(get_json(p,"/__events_lab/health")==expected for p in (PORT,INFO_PORT)):return None
    return read(run/"ready.json")


def start(cfg):
    with state_lock(cfg["state"]/"launch.lock"):
        current=live(cfg)
        if current:return current
        d,old=active(cfg)
        if d and not (old/"stopped.json").is_file():
            raise LabError("Esta copia tiene un arranque o cierre pendiente. Revisá status.")
        for p in (PORT,INFO_PORT):
            with socket.socket() as s:
                try:s.bind(("127.0.0.1",p))
                except OSError:raise LabError("Puerto de perfil ocupado: "+str(p))
        run_id=uuid4().hex
        run=cfg["state"]/"sessions"/run_id
        run.mkdir(parents=True)
        write(cfg["state"]/"active.json",{"run_id":run_id,"port":PORT})
        with (run/"supervisor.log").open("wb") as log:
            proc=subprocess.Popen([sys.executable,"-B","-X","utf8",str(ENTRY),"_serve","--run-id",run_id],
                                  stdin=subprocess.DEVNULL,stdout=log,stderr=subprocess.STDOUT,cwd=ROOT,
                                  env=clean_env(),creationflags=HIDDEN)
        try:
            end=time.monotonic()+540
            while time.monotonic()<end:
                if (run/"failure.json").exists():raise LabError(read(run/"failure.json")["error"]+" · "+str(run))
                if proc.poll() is not None:raise LabError("Falló el supervisor. Revisá "+str(run))
                if (run/"ready.json").exists():
                    current=live(cfg)
                    if current:return current
                time.sleep(.35)
            raise LabError("El laboratorio no terminó de arrancar")
        except (KeyboardInterrupt,LabError):
            (run/"stop").touch()
            raise


def stop(cfg):
    d,run=active(cfg)
    if not d or (run/"stopped.json").exists():return {"stopped":True}
    (run/"stop").touch()
    end=time.monotonic()+100
    while time.monotonic()<end:
        if (run/"stopped.json").exists():
            if any(get_json(p,"/__events_lab/health")=={"run":d["run_id"],"ready":True} for p in (PORT,INFO_PORT)):
                raise LabError("Las URLs de la sesión aún responden")
            return read(run/"stopped.json")
        time.sleep(.3)
    raise LabError("No se pudo acreditar la parada. Revisá "+str(run))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action",choices=["start","status","stop","check","check-checkout","_serve"])
    parser.add_argument("--run-id",help=argparse.SUPPRESS)
    a=parser.parse_args()
    cfg=config()
    try:
        validate_state(cfg)
        if a.action=="_serve":
            d,run=active(cfg)
            if not d or not re.fullmatch("[0-9a-f]{32}",a.run_id or "") or a.run_id!=d["run_id"]:raise LabError("Revisión distinta")
            with state_lock(cfg["state"]/"supervisor.lock"):
                try:boot(cfg,a.run_id,run)
                except BaseException as e:
                    write(run/"failure.json",{"error":str(e) if isinstance(e,LabError) else type(e).__name__})
                    raise
                finally:
                    if (run/"pg-owner.json").exists():
                        data=Path(read(run/"pg-owner.json")["data"])
                        if (data/"postmaster.pid").exists():raise LabError("El clúster aún está iniciado")
                    children=[read(p) for p in run.glob("*-process.json")]
                    if all(r["stopped"] for r in children):write(run/"stopped.json",{"stopped":True,"children":len(children)})
            return 0
        if a.action=="start":result=start(cfg)
        elif a.action=="stop":result=stop(cfg)
        elif a.action=="status":
            result=live(cfg)
            if not result:
                d,run=active(cfg)
                result={"state":"stopped" if not d or (run/"stopped.json").exists() else "starting_or_unavailable"}
                if d:result["diagnostics"]=str(run)
        else:
            ready=live(cfg)
            if not ready:raise LabError("Iniciá primero el laboratorio")
            from profile_check import verify, verify_checkout
            _,run=active(cfg)
            result=(verify if a.action=="check" else verify_checkout)(PORT,INFO_PORT)
            write(run/(a.action+".json"),result)
        print(json.dumps(result,indent=2,ensure_ascii=False))
        return 0
    except (LabError,OSError,subprocess.SubprocessError) as e:
        print(str(e),file=sys.stderr)
        return 1
