"""Supervisor for one private native Events panel rehearsal on loopback."""
from argparse import ArgumentParser
from contextlib import ExitStack, contextmanager
from hashlib import sha256
import http.client
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import threading
import time
from uuid import uuid4

from runtime import (ROOT, HERE, HIDDEN, FINAL_SQL, MIGRATIONS, SCHEMA, LabError, assert_tools, ensure_state, build_environment, builds, clean_env,
                     database, dependencies, inert_cycle, port, read, reviewed_database, settings, token, write)
from gateway import LocalGateway


def get_json(port_number, path, timeout=2):
    c=http.client.HTTPConnection("127.0.0.1",port_number,timeout=timeout)
    try:
        c.request("GET",path);r=c.getresponse();data=r.read()
        return json.loads(data) if r.status==200 else None
    except (OSError,ValueError,http.client.HTTPException):return None
    finally:c.close()


def wait_http(p, port_number, path, seconds):
    end=time.monotonic()+seconds
    while time.monotonic()<end:
        if p.poll() is not None:raise LabError("El proceso local terminó antes de atender "+path)
        c=http.client.HTTPConnection("127.0.0.1",port_number,timeout=1)
        try:
            c.request("GET",path);r=c.getresponse();r.read()
            if r.status==200:return
        except (OSError,http.client.HTTPException):pass
        finally:c.close()
        time.sleep(0.15)
    raise LabError("El proceso no respondió en loopback a "+path)


@contextmanager
def state_lock(path):
    """OS locks are automatically released if the controller exits."""
    f=path.open("a+b")
    if f.tell()==0:f.write(b"1");f.flush()
    f.seek(0)
    try:
        if os.name=="nt":
            import msvcrt
            msvcrt.locking(f.fileno(),msvcrt.LK_NBLCK,1)
        else:
            import fcntl
            fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
    except OSError:
        f.close();raise LabError("Ya existe un controlador de este laboratorio")
    try:yield
    finally:f.close()


def child(stack,args,env,run,label,cwd=ROOT):
    log=stack.enter_context((run/(label+".log")).open("ab"))
    proc=subprocess.Popen([str(x) for x in args],env=env,cwd=cwd,stdin=subprocess.DEVNULL,
                          stdout=log,stderr=subprocess.STDOUT,creationflags=HIDDEN)
    receipt=run/(label+"-process.json")
    def stop_owned_handle():
        if proc.poll() is None:
            proc.terminate()
            try:proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill();proc.wait(timeout=8)
        write(receipt,{"pid":proc.pid,"stopped":proc.poll() is not None})
    stack.callback(stop_owned_handle)
    write(receipt,{"pid":proc.pid,"stopped":False})
    return proc


def version_info(cfg):
    env=clean_env();env["PATH"]=str(cfg["pg_bin"])+os.pathsep+env.get("PATH","")
    out=subprocess.check_output([str(cfg["postgrest"]),"--version"],env=env,creationflags=HIDDEN).decode()
    if "13.0.7" not in out:raise LabError("Se requiere PostgREST local 13.0.7")


def ensure_running(cfg, run_id, run):
    state=cfg["state"]
    write(state/"active.json",{"run_id":run_id,"port":cfg["port"]})
    with ExitStack() as stack:
        version_info(cfg)
        dependencies(cfg,run)
        builds(cfg,run)
        if (run/"stop").exists():return
        cluster,fixture,base_key=stack.enter_context(database(cfg,run))
        write(run/"pg-owner.json",{"data":str(cluster.data)})
        db=reviewed_database(cfg,cluster,base_key)
        rest_port,api_port,web_port=port(),port(),port()
        if len({rest_port,api_port,web_port,cfg["port"],cluster.port})!=5:raise LabError("Conflicto local de puertos")
        signing=secrets.token_hex(32)
        service=token(signing,"service_role")
        # The loopback gateway binds before any upstream becomes accessible.
        gateway=LocalGateway(cfg["port"],run_id,fixture,service,api_port,rest_port,web_port)
        stack.callback(gateway.server_close)
        serving=threading.Thread(target=gateway.serve_forever,kwargs={"poll_interval":0.15},daemon=True)
        serving.start()
        stack.callback(lambda:(gateway.shutdown(),serving.join(3)))
        env=clean_env();env["PATH"]=str(cfg["pg_bin"])+os.pathsep+env.get("PATH","")
        rest=child(stack,[cfg["postgrest"]],{**env,
                   "PGRST_DB_URI":f"postgresql://organizer_local_transport:{cluster.password}@127.0.0.1:{cluster.port}/{db}",
                   "PGRST_DB_SCHEMAS":"public","PGRST_DB_ANON_ROLE":"anon","PGRST_JWT_SECRET":signing,
                   "PGRST_SERVER_HOST":"127.0.0.1","PGRST_SERVER_PORT":str(rest_port),"PGRST_DB_POOL":"3",
                   "PGRST_DB_CHANNEL_ENABLED":"false","PGRST_LOG_LEVEL":"error"},run,"rest")
        wait_http(rest,rest_port,"/",12)
        webenv=build_environment(cfg)
        api=child(stack,[cfg["node"],HERE/"api.cjs"],{**webenv,"SUPABASE_URL":gateway.origin,
                  "SUPABASE_SERVICE_ROLE":service,"EVENTS_LAB_API_PORT":str(api_port),"FRONTEND_ORIGIN":gateway.origin,
                  "EVENTS_PUBLIC_B2C_ORIGIN":"","B2C_BASE_URL":gateway.origin,
                  "EMAIL_ENABLED":"false","ACCESS_LEGACY_DIRECT_EMAIL_ENABLED":"false",
                  "ACCESS_DURABLE_EMAIL_DELIVERY_ENABLED":"false","ACCESS_FULFILLMENT_WORKER_ENABLED":"false",
                  "ACCESS_FULFILLMENT_WORKER_DRY_RUN":"true","BANCARD_CALLBACK_PROFILE":"historical_staging"},run,"api")
        wait_http(api,api_port,"/health",15)
        web=child(stack,[cfg["node"],ROOT/"apps/web-next/node_modules/next/dist/bin/next","start",
                         "--hostname","127.0.0.1","--port",str(web_port)],webenv,run,"web",ROOT/"apps/web-next")
        wait_http(web,web_port,"/panel/login",55)
        gateway.ready=True
        write(run/"ready.json",{"run_id":run_id,"url":gateway.origin+"/panel/login","database":db,
                                "eventId":fixture["eventId"],"title":fixture["title"],"search":fixture["search"],
                                "mixedOrderId":fixture["mixedOrder"]["orderId"],"pendingEmailId":fixture["pendingEmail"],
                                "pendingPaymentId":fixture["pendingPayment"],"foreignEventId":fixture["foreignEventId"],
                                "uncertainOrderId":fixture["uncertainOrder"],"unissuedOrderId":fixture["awaitingIssuance"],
                                "sql_sha256":read(cfg["state"]/"edition.json")["sql_sha256"],
                                "ownerId":fixture["ownerId"],"staffId":fixture["staffId"],
                                "processes":{"postgres":int((cluster.data/"postmaster.pid").read_text().splitlines()[0]),
                                             "postgrest":rest.pid,"api":api.pid,"web":web.pid}})
        while not (run/"stop").exists():
            if any(p.poll() is not None for p in (api,web,rest)):
                raise LabError("Un proceso del laboratorio terminó durante la sesión")
            with cluster.connect(db,"postgres") as conn:
                pending=conn.query("SELECT EXISTS(SELECT FROM access_event_resend.requests "+
                                   "WHERE state IN ('requested','leased','claimed','admitted'))")[0][0]=="t"
            if pending:inert_cycle(cluster,db,cfg)
            for _ in range(17):
                if (run/"stop").exists():break
                time.sleep(0.2)
        gateway.ready=False


def record_failure(path, error):
    # May contain a path to a local diagnostic, never a credential or a parsed payment body.
    message=str(error) if isinstance(error,LabError) else type(error).__name__
    write(path,{"error":message})


def supervise(cfg,run_id):
    run=cfg["state"]/"sessions"/run_id
    try:
        with state_lock(cfg["state"]/"supervisor.lock"):
            ensure_running(cfg,run_id,run)
    except BaseException as ex:
        record_failure(run/"failure.json",ex)
        raise
    finally:
        owned=run/"pg-owner.json"
        pg_stopped=not owned.exists() or not (Path(read(owned)["data"])/"postmaster.pid").exists()
        children={p.name.removesuffix("-process.json"):read(p) for p in run.glob("*-process.json")}
        if pg_stopped and all(c["stopped"] for c in children.values()):
            write(run/"stopped.json",{"run_id":run_id,"stopped":True,
                                      "postgres_stopped":pg_stopped,"owned_children":children})


def active(cfg):
    f=cfg["state"]/"active.json"
    if not f.exists():return None,None
    d=read(f);ident=d.get("run_id","")
    if len(ident)!=32 or any(c not in "0123456789abcdef" for c in ident):raise LabError("Marcador de sesión inválido")
    return d,cfg["state"]/"sessions"/ident


def live(cfg):
    d,run=active(cfg)
    if not d or (run/"stopped.json").exists() or not (run/"ready.json").exists():return None
    health=get_json(d["port"],"/__events_lab/health")
    if health and health=={"run":d["run_id"],"ready":True}:return read(run/"ready.json")
    return None


def reader_bytes_match(ready):
    recorded=ready.get("sql_sha256",{})
    return set(recorded)==set(FINAL_SQL)|set(MIGRATIONS.values()) and all(
        (SCHEMA/name).is_file() and sha256((SCHEMA/name).read_bytes()).hexdigest()==fingerprint
        for name,fingerprint in recorded.items())


def start(cfg,args):
    state=cfg["state"];state.mkdir(exist_ok=True)
    with state_lock(state/"launch.lock"):
        current=live(cfg)
        if current:
            if not reader_bytes_match(current):raise LabError("La sesión abierta pertenece a otra revisión SQL. Usá stop y luego start.")
            return current
        d,prev=active(cfg)
        if d and not (prev/"stopped.json").exists():
            raise LabError("Hay un arranque o una parada pendiente para esta revisión; consultá status")
        with socket.socket() as test:
            try:test.bind(("127.0.0.1",cfg["port"]))
            except OSError:raise LabError("El puerto del panel está ocupado. Seleccioná otro puerto exclusivo o revisá status.")
        run_id=uuid4().hex;run=state/"sessions"/run_id;run.mkdir(parents=True)
        argv=[sys.executable,"-B","-X","utf8",str(ROOT/"scripts/events-panel-local.py"),"_serve","--run-id",run_id]
        if args.config:argv+=["--config",str(args.config.resolve())]
        with (run/"supervisor.log").open("wb") as log:
            p=subprocess.Popen(argv,env=clean_env(),cwd=ROOT,stdin=subprocess.DEVNULL,stdout=log,stderr=subprocess.STDOUT,
                               creationflags=HIDDEN)
        end=time.monotonic()+1000
        try:
            while time.monotonic()<end:
                if (run/"failure.json").exists():raise LabError(read(run/"failure.json")["error"]+" · "+str(run))
                if (run/"ready.json").exists():
                    ready=live(cfg)
                    if ready:return ready
                if p.poll() is not None:raise LabError("El supervisor terminó; revisá "+str(run))
                time.sleep(0.35)
            raise LabError("Tiempo de arranque agotado")
        except (KeyboardInterrupt,LabError):
            (run/"stop").touch();raise


def stop(cfg):
    d,run=active(cfg)
    if not d or (run/"stopped.json").exists():return {"stopped":True,"already_stopped":True}
    (run/"stop").touch()
    end=time.monotonic()+120
    while time.monotonic()<end:
        if (run/"stopped.json").exists():
            if get_json(d["port"],"/__events_lab/health")=={"run":d["run_id"],"ready":True}:
                raise LabError("El gateway sigue atendiendo esta sesión")
            return read(run/"stopped.json")
        time.sleep(.3)
    raise LabError("No se confirmó la parada. Revisá la sesión exacta "+str(run))


def main():
    parser=ArgumentParser(description=__doc__)
    parser.add_argument("action",choices=["start","stop","status","check","prepare","reset-fixture","_serve"])
    parser.add_argument("--config",type=Path,help="JSON local de rutas de herramientas y de estado")
    parser.add_argument("--run-id",help=__import__("argparse").SUPPRESS)
    args=parser.parse_args()
    cfg=settings(args.config)
    try:
        if args.action in ("start","_serve","prepare","reset-fixture"):assert_tools(cfg)
        elif not ensure_state(cfg,create=False):
            if args.action=="check":raise LabError("Iniciá primero el laboratorio")
            print(json.dumps({"state":"stopped","started":False}));return 0
        if args.action in ("_serve","prepare","reset-fixture"):
            isolated=clean_env();os.environ.clear();os.environ.update(isolated)
        if args.action=="_serve":
            if not args.run_id or len(args.run_id)!=32 or not all(c in "0123456789abcdef" for c in args.run_id):
                raise LabError("Sesión de laboratorio inválida")
            supervise(cfg,args.run_id);return 0
        if args.action=="start":result=start(cfg,args)
        elif args.action=="stop":result=stop(cfg)
        elif args.action=="check":
            from smoke import verify
            current=live(cfg)
            if not current:raise LabError("Iniciá el laboratorio antes de comprobar las sesiones")
            if not reader_bytes_match(current):raise LabError("La sesión usa otra revisión de las lecturas. Usá stop y luego start.")
            result=verify(current)
        elif args.action=="status":
            result=live(cfg)
            if result: result["reader_bytes_match"]=reader_bytes_match(result)
            else:
                d,run=active(cfg)
                result={"state":"stopped" if not d or (run/"stopped.json").exists() else "starting_or_unavailable"}
                if d:result["diagnostics"]=str(run)
        else:
            with state_lock(cfg["state"]/"supervisor.lock"):
                run=cfg["state"]/"sessions"/uuid4().hex;run.mkdir(parents=True)
                dependencies(cfg,run)
                with database(cfg,run) as (cluster,fixture,base_key):
                    installed=all((SCHEMA/f).is_file() for f in FINAL_SQL)
                    if args.action=="reset-fixture" and not installed:raise LabError("El reset requiere las lecturas finales")
                    if installed: reviewed_database(cfg,cluster,base_key,new_fixture=args.action=="reset-fixture")
                    result={"prepared":True,"eventId":fixture["eventId"],"base":"local-v1.6.3-plus-V2",
                            "organizer_readers_installed":installed,"stopped":True}
        print(json.dumps(result,indent=2,ensure_ascii=False))
        return 0
    except (LabError,OSError,subprocess.TimeoutExpired) as ex:
        print(f"Laboratorio: {ex}",file=sys.stderr)
        return 1
