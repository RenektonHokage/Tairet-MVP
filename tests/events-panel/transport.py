"""Exercise the compiled panel router and SDK against local PostgREST and synthetic PostgreSQL."""
from argparse import ArgumentParser
from hashlib import sha256
import http.client
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
from tempfile import TemporaryDirectory
import time

from run_postgres import BASE_SQL_SHA256, MIGRATIONS, ROOT, Cluster, prepare, renderer
from panel_fixtures import new_event, purchase
from resend_cases import expect_worker
from http_cases import token


def exercise(args):
    output = args.work_dir.resolve()
    output.mkdir(parents=True, exist_ok=False)
    env = {k:v for k,v in os.environ.items() if k.upper() in {"PATH","SYSTEMROOT","WINDIR","COMSPEC","PATHEXT","TMP","TEMP","LANG"}}
    env["PATH"] = str(args.pg_bin.resolve()) + os.pathsep + os.environ.get("PATH", "")
    version = subprocess.check_output([str(args.postgrest), "--version"], env=env).decode()
    assert "13.0.7" in version
    with TemporaryDirectory(prefix="panel-http-", dir=output) as temp:
        with Cluster(Path(temp)/"postgres", args.pg_bin, "supabase_admin") as cluster:
            build=renderer()
            sql=build.render()
            assert sha256(sql).hexdigest()==BASE_SQL_SHA256
            prepare(cluster,build)
            with cluster.connect("ev15_pre","postgres") as db:
                db.query(sql)
                for file in [*MIGRATIONS.values(), "061_events_organizer_commercial.sql",
                             "062_events_organizer_entries.sql", "063_events_organizer_activity.sql"]:
                    db.query((ROOT/"infra/sql/migrations"/file).read_bytes())
                event=new_event(db)
                foreign=new_event(db)
                # Formula-like text and a leading-zero document must stay literal in XLSX.
                buyer={"name":"=1+1","last_name":"Prueba","document":"001234","phone":"000000","email":"panel@example.invalid"}
                sale=purchase(db,event,[1,1],buyer=buyer)
                expect_worker(cluster,"ev15_pre",1,attachment_counts=[3])
                pending=purchase(db,event,[1,0],buyer=buyer)
            with cluster.connect("postgres") as admin:
                admin.query("CREATE ROLE panel_transport LOGIN NOINHERIT PASSWORD '"+cluster.password+"';"
                            "GRANT anon, authenticated, service_role TO panel_transport")
            with socket.socket() as s:
                s.bind(("127.0.0.1",0)); port=s.getsockname()[1]
            jwt_key=secrets.token_hex(32)
            rest_env={**env,"PGRST_DB_URI":f"postgresql://panel_transport:{cluster.password}@127.0.0.1:{cluster.port}/ev15_pre",
                      "PGRST_DB_SCHEMAS":"public","PGRST_DB_ANON_ROLE":"anon","PGRST_JWT_SECRET":jwt_key,
                      "PGRST_SERVER_HOST":"127.0.0.1","PGRST_SERVER_PORT":str(port),
                      "PGRST_DB_CHANNEL_ENABLED":"false","PGRST_DB_POOL":"3","PGRST_LOG_LEVEL":"error"}
            rest=subprocess.Popen([str(args.postgrest)],env=rest_env,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,
                                  stderr=subprocess.DEVNULL,creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
            try:
                for _ in range(80):
                    conn=http.client.HTTPConnection("127.0.0.1",port,timeout=0.5)
                    try:
                        conn.request("GET","/"); res=conn.getresponse(); res.read()
                        if res.status==200:break
                    except OSError:pass
                    finally:conn.close()
                    if rest.poll() is not None:raise RuntimeError("Local PostgREST exited during startup")
                    time.sleep(0.1)
                else:raise RuntimeError("Local PostgREST did not become ready")
                child_env={**env,"NODE_ENV":"test","SUPABASE_URL":f"http://127.0.0.1:{port}",
                           "SUPABASE_SERVICE_ROLE":token(jwt_key,"service_role"),"NEXT_TELEMETRY_DISABLED":"1"}
                subject={"eventId":event["eventId"],"ownerId":event["ownerId"],"staffId":event["staffId"],
                         "otherOwnerId":foreign["ownerId"],"orderId":sale["orderId"],"publicRef":sale["publicRef"],
                         "firstEmailPendingOrder":pending["orderId"]}
                child=subprocess.run([str(args.node),str(ROOT/"tests/events-panel/transport.cjs")],input=json.dumps(subject),
                                     text=True,encoding="utf8",errors="replace",env=child_env,cwd=ROOT,capture_output=True,timeout=95)
                if child.returncode:
                    # The JS test emits assertion names and status codes only on failure.
                    raise RuntimeError("Panel transport failed: "+child.stderr[-1500:])
                lines=[r.removeprefix("PANEL_RESULT ") for r in child.stdout.splitlines() if r.startswith("PANEL_RESULT ")]
                assert len(lines)==1
                result=json.loads(lines[0])
                # The application logs must not contain sensitive search terms, test contacts, or credential material.
                assert all(v not in child.stdout for v in ("001234","=1+1","panel@example.invalid",child_env["SUPABASE_SERVICE_ROLE"]))
            finally:
                if rest.poll() is None:rest.terminate()
                rest.wait(timeout=10)
    result.update(postgrest="13.0.7",pg="17.6",synthetic=True,cluster_stopped=True,postgrest_stopped=True)
    (output/"result.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")
    return result


if __name__=="__main__":
    p=ArgumentParser(description=__doc__)
    for arg in ("--pg-bin","--postgrest","--node","--work-dir"):
        p.add_argument(arg,type=Path,required=True)
    print(json.dumps(exercise(p.parse_args()),indent=2))
