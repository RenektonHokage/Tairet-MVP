"""Pinned local tools, build cache and reusable synthetic database for the organizer panel."""
from contextlib import contextmanager
from hashlib import sha256
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import sys
from uuid import uuid4

ROOT=Path(__file__).resolve().parents[3]
sys.path.insert(0,str(ROOT/"tests/events-panel"))
from run_postgres import BASE_SQL_SHA256, MIGRATIONS, Cluster, clone, prepare, renderer
from http_cases import token
from fixtures import seed

FINAL_SQL=("061_events_organizer_commercial.sql","062_events_organizer_entries.sql","063_events_organizer_activity.sql")
SCHEMA=ROOT/"infra/sql/migrations"
HERE=Path(__file__).resolve().parent
HIDDEN=getattr(subprocess,"CREATE_NO_WINDOW",0)


class LabError(RuntimeError):
    pass


def write(path,obj):
    temp=path.with_name(path.name+"."+uuid4().hex+".tmp")
    fd=os.open(temp,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
    with os.fdopen(fd,"w",encoding="utf-8") as f:json.dump(obj,f,ensure_ascii=False,indent=2)
    os.replace(temp,path)


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def digest(paths,context=""):
    h=sha256(context.encode())
    for path in sorted(paths,key=str):
        data=path.read_bytes()
        h.update(path.relative_to(ROOT).as_posix().encode()+b"\0"+sha256(data).digest())
    return h.hexdigest()


def port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        return sock.getsockname()[1]


def clean_env():
    # No inherited application, provider, email, database or instrumentation configuration.
    names={"PATH","SYSTEMROOT","WINDIR","COMSPEC","PATHEXT","TMP","TEMP","LANG","USERPROFILE",
           "LOCALAPPDATA","APPDATA","NUMBER_OF_PROCESSORS","PROCESSOR_ARCHITECTURE","HOMEDRIVE","HOMEPATH"}
    return {k:v for k,v in os.environ.items() if k.upper() in names}


def settings(config=None):
    localdata=Path(os.environ.get("LOCALAPPDATA",str(Path.home()/".local/share")))
    default_tools=Path(ROOT.anchor)/"Importante/Python/tairet-events-env-m053-r1-418111f6121244ec9bba91ff6fd8c6e8"
    services=Path.home()/"Documents/Codex/TAIRET-Events-Flow/EV_EVENTS_TRANSICION_POBLADA_20261124_v1.5_046bb7c519/lab"
    values={"pg_bin":str(services/"pgsql/bin"),"postgrest":str(services/"postgrest.exe"),
            "node":str(default_tools/"manager/node-v24.19.0/node.exe"),"pnpm":str(default_tools/"manager/pnpm-10.27.0/bin/pnpm.cjs"),
            "pnpm_store":str(default_tools/"store"),"port":43780,
            "state":str(localdata/"Tairet/EventsPanelLocal"/sha256(str(ROOT).encode()).hexdigest()[:12])}
    if config:
        custom=read(config)
        if not isinstance(custom,dict) or set(custom)-set(values):
            raise LabError("Claves de configuración del laboratorio no válidas")
        values.update(custom)
    if type(values["port"]) is not int or not 1024<=values["port"]<=65535:
        raise LabError("Elegí un puerto local entre 1024 y 65535")
    for k in values.keys()-{"port"}:
        values[k]=Path(values[k]).expanduser().resolve()
    return values


def assert_tools(cfg):
    for f in (cfg["pg_bin"]/("postgres.exe" if os.name=="nt" else "postgres"),cfg["postgrest"],cfg["node"]):
        if not f.is_file():raise LabError(f"Falta el ejecutable local {f}. Indicá su ruta mediante --config.")
    for folder in (ROOT,ROOT/"functions/api",ROOT/"apps/web-next"):
        forbidden={".env",".env.local",".env.production",".env.production.local",".env.development",".env.development.local",".env.test",".env.test.local"}
        if any((folder/f).exists() for f in forbidden):
            raise LabError("Se requiere un worktree aislado sin archivos .env activos en raíz, API o panel")
    ensure_state(cfg, create=True)


def ensure_state(cfg, *, create):
    state=cfg["state"]
    if state==Path(state.anchor) or state==ROOT or state.is_relative_to(ROOT):
        raise LabError("El directorio de estado debe ser exclusivo y estar fuera del repositorio")
    if not state.exists() and not create:return False
    state.mkdir(parents=True,exist_ok=True)
    mark=state/"events-panel-worktree.json"
    if mark.exists():
        if read(mark)!={"root":str(ROOT),"kind":"events-organizer-local-v1"}:raise LabError("Identidad de estado ajena")
    elif not create or any(state.iterdir()):
        raise LabError("El directorio de estado está ocupado por otro contenido")
    else:write(mark,{"root":str(ROOT),"kind":"events-organizer-local-v1"})
    return True


def execute(command,cwd,env,log,timeout=360):
    with log.open("wb") as out:
        p=subprocess.run(list(map(str,command)),cwd=cwd,env=env,stdout=out,stderr=subprocess.STDOUT,timeout=timeout,creationflags=HIDDEN)
    if p.returncode:raise LabError(f"{log.name} terminó con código {p.returncode}; revisá el log local en {log.parent}")


def build_environment(cfg):
    origin=f"http://127.0.0.1:{cfg['port']}"
    return {**clean_env(),"NEXT_PUBLIC_API_URL":origin+"/api","NEXT_PUBLIC_SUPABASE_URL":origin,
            "NEXT_PUBLIC_SUPABASE_ANON_KEY":"local-panel-public-anon","NODE_ENV":"production",
            "NEXT_TELEMETRY_DISABLED":"1","SENTRY_TELEMETRY":"false","DO_NOT_TRACK":"1","CI":"true",
            "COREPACK_ENABLE_NETWORK":"0","npm_config_offline":"true","PNPM_DISABLE_SELF_UPDATE_CHECK":"1",
            "CIRCLE_NODE_TOTAL":"2"}


def dependencies(cfg,run):
    api=ROOT/"functions/api/node_modules"
    web=ROOT/"apps/web-next/node_modules"
    if not all(p.exists() for p in (api/"typescript/bin/tsc",api/"tsx",web/"next/dist/bin/next")):
        if not cfg["pnpm"].is_file() or not cfg["pnpm_store"].is_dir():
            raise LabError("Faltan las dependencias locales y la caché pnpm offline")
        execute([cfg["node"],cfg["pnpm"],"install","--offline","--frozen-lockfile","--ignore-scripts","--store-dir",
                 cfg["pnpm_store"],"--filter","@tairet/api","--filter","@tairet/web-next..."],ROOT,
                 {**build_environment(cfg),"NODE_ENV":"test"},run/"pnpm-offline.log")


def builds(cfg,run):
    env=build_environment(cfg)
    git=shutil.which("git")
    for target,paths,output,cmd in (
        ("api",["functions/api","packages","pnpm-lock.yaml","package.json"],ROOT/"functions/api/dist/server.js",
         [cfg["node"],ROOT/"functions/api/node_modules/typescript/bin/tsc","--project",ROOT/"functions/api/tsconfig.json","--pretty","false"]),
        ("web",["apps/web-next","packages","pnpm-lock.yaml","package.json"],ROOT/"apps/web-next/.next/BUILD_ID",
         [cfg["node"],ROOT/"apps/web-next/node_modules/next/dist/bin/next","build"])):
        raw=subprocess.check_output([git,"-C",str(ROOT),"ls-files","-co","--exclude-standard","-z","--",*paths])
        sources={ROOT/os.fsdecode(n) for n in raw.split(b"\0") if n and (ROOT/os.fsdecode(n)).is_file()}
        fingerprint=digest(sources,env["NEXT_PUBLIC_API_URL"]+"|local-panel-public-anon|"+str(cfg["node"]))
        marker=cfg["state"]/(target+"-build.json")
        if marker.is_file() and output.is_file() and read(marker)=={"input":fingerprint,"output":sha256(output.read_bytes()).hexdigest()}:
            continue
        execute(cmd,ROOT/("apps/web-next" if target=="web" else "functions/api"),env,run/(target+"-build.log"),timeout=650)
        write(marker,{"input":fingerprint,"output":sha256(output.read_bytes()).hexdigest()})


def inert_cycle(cluster, dbname, cfg, outcome="accepted"):
    # Use the accepted worker with local libpq transport and its in-memory provider.
    env={**clean_env(),"PGHOST":"127.0.0.1","PGPORT":str(cluster.port),"PGDATABASE":dbname,
         "PGUSER":"postgres","PGPASSWORD":cluster.password,"PGCLIENTENCODING":"UTF8",
         "EVENTS_LAB_PSQL":str(cluster.bin/("psql.exe" if os.name=="nt" else "psql"))}
    if outcome not in ("accepted","ambiguous"): raise LabError("Resultado inerte fuera del contrato")
    result=subprocess.run([str(cfg["node"]),str(ROOT/"tests/events-panel/resend_worker.cjs"),outcome,"{}"],
                          cwd=ROOT,env=env,capture_output=True,timeout=80,creationflags=HIDDEN)
    if result.returncode:
        raise LabError("El worker inerte no pudo procesar su ciclo local")
    obj=json.loads(result.stdout.decode().splitlines()[-1])
    if obj["kind"] not in ("completed","empty") or obj["lookupErrors"]:
        raise LabError("El worker inerte devolvió un resultado no concluyente")
    return obj["providerCalls"]


@contextmanager
def database(cfg, run):
    """Keep the already initialized PG cluster, stop the postmaster between sessions."""
    state=cfg["state"]
    base_sources=[ROOT/"tests/events-panel/panel_fixtures.py",HERE/"fixtures.py",*(SCHEMA/v for v in MIGRATIONS.values())]
    key=digest(base_sources,BASE_SQL_SHA256+"|lab-baseline-1")
    index=state/"baseline.json"
    known=read(index) if index.exists() else {}
    reuse=known.get("version")==key
    cluster=Cluster(run/"pg-control",cfg["pg_bin"],"supabase_admin")
    key_dir=known.get("directory") if reuse else "pg-"+uuid4().hex
    import re
    if not re.fullmatch("pg-[0-9a-f]{32}",str(key_dir)):raise LabError("Referencia de clúster inválida")
    dbdir=state/key_dir
    if dbdir.resolve().parent!=state or dbdir.is_symlink():raise LabError("Directorio de clúster inesperado")
    dbdir.mkdir(exist_ok=reuse)
    cluster.data=dbdir/"data"
    if reuse:
        if (cluster.data/"postmaster.pid").exists():
            check=subprocess.run([str(cfg["pg_bin"]/("pg_ctl.exe" if os.name=="nt" else "pg_ctl")),
                                  "status","-D",str(cluster.data)],env=clean_env(),capture_output=True,creationflags=HIDDEN)
            if check.returncode!=3:raise LabError("El clúster de esta revisión ya figura iniciado. Usá primero status o stop.")
        cluster.password=known["password"]
        if (cluster.data/"PG_VERSION").read_text().strip()!="17":raise LabError("Versión de directorio de datos inesperada")
        options=f"-h 127.0.0.1 -p {cluster.port} -c cluster_name={cluster.marker} -c shared_buffers=24MB -c max_connections=20 -c TimeZone=UTC -c log_min_messages=warning -c log_min_error_statement=panic"
        execute([cfg["pg_bin"]/("pg_ctl.exe" if os.name=="nt" else "pg_ctl"),"-D",cluster.data,"-l",run/"postgres.log",
                 "-o",options,"-w","-t","40","start"],run,clean_env(),run/"pg-start.log",timeout=55)
        cluster.started=True
    else:
        cluster.__enter__()
    try:
        if not reuse:
            with cluster.connect("postgres") as admin:
                # Synthetic/search material must also stay out of database error statement logs.
                admin.query("ALTER SYSTEM SET log_min_error_statement TO 'panic'")
                admin.query("SELECT pg_reload_conf()")
            build=renderer();sql=build.render()
            if sha256(sql).hexdigest()!=BASE_SQL_SHA256:raise LabError("La transición aceptada cambió de identidad")
            prepare(cluster,build)
            with cluster.connect("ev15_pre","postgres") as db:
                db.query(sql)
                for filename in MIGRATIONS.values():db.query((SCHEMA/filename).read_bytes())
            with cluster.connect("postgres") as admin:
                admin.query("CREATE ROLE organizer_local_transport LOGIN NOINHERIT PASSWORD '"+cluster.password+"';"
                            "GRANT anon,authenticated,service_role TO organizer_local_transport")
            fixture=seed(cluster,"ev15_pre",lambda c,n,outcome="accepted":inert_cycle(c,n,cfg,outcome))
            known={"version":key,"directory":key_dir,"password":cluster.password,"fixture":fixture}
            write(index,known)
        else:
            with cluster.connect("ev15_pre","postgres") as db:
                if db.query("SELECT count(*) FROM supabase_migrations.schema_migrations WHERE version='20261125000004'")!=[["1"]]:
                    raise LabError("No coincide el ledger sintético guardado")
        yield cluster, known["fixture"], key
    finally:
        cluster.__exit__(None,None,None)


def reviewed_database(cfg,cluster,base_key,*,new_fixture=False):
    paths=[SCHEMA/f for f in FINAL_SQL]
    if not all(p.is_file() for p in paths):
        raise LabError("Faltan las lecturas 061, 062 o 063 de esta candidata local")
    source={name:(SCHEMA/name).read_bytes() for name in (*MIGRATIONS.values(),*FINAL_SQL)}
    signatures={name:sha256(raw).hexdigest() for name,raw in source.items()}
    key=sha256((base_key+"|receipt-v1|"+json.dumps(signatures,sort_keys=True)).encode()).hexdigest()
    cache=cfg["state"]/"edition.json"
    if cache.exists() and not new_fixture:
        previous=read(cache)
        if previous["version"]==key:
            current=previous["database"]
            with cluster.connect(current,"postgres") as db:
                if db.query("SELECT current_database()")!=[[current]]:raise LabError("Edición sintética inesperada")
                if dict(db.query("SELECT filename, sha256 FROM events_panel_lab.installation"))!=signatures:
                    raise LabError("El recibo de instalación dentro de la base sintética difiere del código")
            return current
    target="ev15_panel_"+uuid4().hex[:20]
    clone(cluster,target,"ev15_pre")
    with cluster.connect(target,"postgres") as db:
        db.query("ALTER DATABASE "+target+" SET search_path TO public,extensions")
        db.query("SET search_path TO public,extensions")
        for name in FINAL_SQL:
            db.query(source[name])
        # This private receipt belongs only to the disposable lab. It does not enter the product migration ledger.
        db.query("CREATE SCHEMA events_panel_lab; REVOKE ALL ON SCHEMA events_panel_lab FROM PUBLIC,anon,authenticated,service_role; "
                 "CREATE TABLE events_panel_lab.installation(filename text PRIMARY KEY,sha256 text NOT NULL);"
                 "REVOKE ALL ON events_panel_lab.installation FROM PUBLIC,anon,authenticated,service_role")
        for filename, fingerprint in signatures.items():
            db.query(f"INSERT INTO events_panel_lab.installation VALUES ('{filename}','{fingerprint}')")
        if dict(db.query("SELECT filename, sha256 FROM events_panel_lab.installation"))!=signatures:
            raise LabError("La lectura independiente del recibo de las migraciones no coincide")
    write(cache,{"version":key,"database":target,"sql_sha256":signatures})
    return target
