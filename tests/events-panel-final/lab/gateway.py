"""Local Auth adapter and loopback reverse proxy for the genuine Events API and frontend."""
import base64
from hashlib import sha256
import hmac
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import secrets
import threading
import time
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

from fixtures import OWNER, STAFF


class Sessions:
    """Only synthetic Auth is replaced. Membership and authorization always come from PostgreSQL."""
    def __init__(self, fixture):
        self.users = {OWNER[0]: (OWNER[1], fixture["ownerId"]), STAFF[0]: (STAFF[1], fixture["staffId"])}
        self.signer = secrets.token_bytes(32)
        self.sessions = {}
        self.mutex = threading.Lock()

    @staticmethod
    def user(email, identity):
        return {"id": identity, "email": email, "aud": "authenticated", "role": "authenticated",
                "app_metadata": {"provider": "email", "providers": ["email"]}, "user_metadata": {},
                "identities": [], "created_at": "2026-01-01T00:00:00Z"}

    def issue(self, email, identity, sid=None, refresh_deadline=None):
        expiry = int(time.time()) + 900
        if sid is None:
            sid = str(uuid4())
        def segment(value):
            return base64.urlsafe_b64encode(value).decode("ascii").rstrip("=")
        payload = {"sub": identity, "role": "authenticated", "aud": "authenticated", "session_id": sid, "jti":str(uuid4()),
                   "exp": expiry, "iat": expiry-900, "aal":"aal1", "is_anonymous":False}
        unsigned = segment(b'{"alg":"HS256","typ":"JWT"}') + "." + segment(json.dumps(payload).encode())
        access = unsigned + "." + segment(hmac.new(self.signer, unsigned.encode("ascii"), sha256).digest())
        refresh = secrets.token_urlsafe(40)
        self.sessions[access] = (email, identity, expiry, refresh, refresh_deadline or expiry + 8*3600, sid)
        return {"access_token":access, "refresh_token":refresh, "token_type":"bearer",
                "expires_in":900, "expires_at":expiry, "user":self.user(email, identity)}

    def apply(self, method, path, params, headers, body):
        with self.mutex:
            now = time.time()
            for key in [k for k,v in self.sessions.items() if v[4] <= now]:
                del self.sessions[key]
            access = headers.get("Authorization", "").removeprefix("Bearer ")
            session = self.sessions.get(access)
            if method=="POST" and path=="/auth/v1/token":
                grant = params.get("grant_type", [""])[0]
                if grant=="password":
                    email, password = body.get("email"), body.get("password")
                    if isinstance(email,str) and isinstance(password,str):
                        email = email.strip().lower()
                        row=self.users.get(email)
                        if row and hmac.compare_digest(password.encode(),row[0].encode()):
                            return 200,self.issue(email,row[1])
                if grant=="refresh_token" and isinstance(body.get("refresh_token"),str):
                    refresh = body["refresh_token"]
                    old = next(((k,v) for k,v in self.sessions.items() if hmac.compare_digest(v[3],refresh)),None)
                    if old:
                        del self.sessions[old[0]]
                        return 200,self.issue(old[1][0],old[1][1],sid=old[1][5],refresh_deadline=old[1][4])
                return 400,{"error":"invalid_grant","error_description":"Credenciales locales no válidas"}
            if not session or session[2] <= now:
                return 401,{"message":"La sesión local venció. Ingresá nuevamente."}
            if method=="GET" and path=="/auth/v1/user":
                return 200,self.user(session[0],session[1])
            if method=="POST" and path=="/auth/v1/logout":
                scope=params.get("scope",["global"])[0]
                if scope=="local":
                    del self.sessions[access]
                elif scope in ("global","others"):
                    for k in [k for k,v in self.sessions.items() if v[1]==session[1] and (scope=="global" or k!=access)]:
                        del self.sessions[k]
                else:
                    return 400,{"message":"Alcance de sesión inválido"}
                return 204,None
            return 404,{"error":"not_found"}


HOP={"connection","transfer-encoding","keep-alive","proxy-authenticate","proxy-authorization",
     "te","trailer","upgrade","content-length"}


class LocalGateway(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, port, run_id, fixture, service, api, rest, web):
        self.origin=f"http://127.0.0.1:{port}"
        self.run_id=run_id
        self.sessions=Sessions(fixture)
        self.service=service
        self.api_port,self.rest_port,self.web_port=api,rest,web
        self.ready=False
        super().__init__(("127.0.0.1",port), Handler)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Browser paths, searches, sessions and individual codes must not reach logs.

    def answer(self, code, data=None):
        raw=json.dumps(data,ensure_ascii=False).encode("utf8") if data is not None else b""
        self.send_response(code); self.send_header("Cache-Control","no-store")
        self.send_header("Content-Type","application/json; charset=utf-8")
        self.send_header("Content-Length",str(len(raw)));self.end_headers()
        if self.command!="HEAD":self.wfile.write(raw)

    def pipe(self,port,target,body,platform=False):
        conn=http.client.HTTPConnection("127.0.0.1",port,timeout=35)
        try:
            # Each upstream is fixed to loopback. Do not trust forwarded host/proto from the browser.
            headers={k:v for k,v in self.headers.items() if k.lower() not in HOP|{"host","x-forwarded-host","x-forwarded-proto","forwarded"}}
            headers["Host"]=self.headers["Host"] if platform else f"127.0.0.1:{port}"
            if body:headers["Content-Length"]=str(len(body))
            conn.request(self.command,target,body=body if body else None,headers=headers)
            rsp=conn.getresponse();data=rsp.read()
            self.send_response(rsp.status)
            for k,v in rsp.getheaders():
                if k.lower() not in HOP|{"date","server"}:self.send_header(k,v)
            if self.command=="HEAD":
                self.send_header("Content-Length",rsp.getheader("Content-Length","0"))
            else:self.send_header("Content-Length",str(len(data)))
            self.end_headers()
            if self.command!="HEAD":self.wfile.write(data)
        except (ConnectionError,TimeoutError,OSError):
            self.answer(502,{"error":"local_upstream_unavailable"})
        finally:conn.close()

    def dispatch(self):
        lab=self.server
        if self.headers.get("Host") != urlsplit(lab.origin).netloc:
            return self.answer(400,{"error":"invalid_lab_host"})
        url=urlsplit(self.path)
        if url.scheme or url.netloc or not url.path.startswith("/") or url.path.startswith("//"):
            return self.answer(400,{"error":"invalid_path"})
        if self.command not in ("GET","HEAD") and self.headers.get("Origin") not in (None,lab.origin):
            return self.answer(403,{"error":"invalid_lab_origin"})
        try:size=int(self.headers.get("Content-Length","0"))
        except ValueError:return self.answer(400,{"error":"invalid_length"})
        if size<0 or size>1024*1024 or "Transfer-Encoding" in self.headers:
            return self.answer(413,{"error":"unsupported_length"})
        body=self.rfile.read(size) if size else b""
        if url.path=="/__events_lab/health" and self.command=="GET":
            return self.answer(200,{"run":lab.run_id,"ready":lab.ready})
        if url.path.startswith("/auth/v1/"):
            if self.headers.get("apikey") not in ("local-panel-public-anon",lab.service):
                return self.answer(401,{"error":"lab_key_required"})
            try:parsed=json.loads(body) if body else {}
            except (ValueError,UnicodeDecodeError):return self.answer(400,{"error":"invalid_body"})
            if not isinstance(parsed,dict):return self.answer(400,{"error":"invalid_body"})
            status,data=lab.sessions.apply(self.command,url.path,parse_qs(url.query),self.headers,parsed)
            return self.answer(status,data)
        if url.path.startswith("/rest/v1/"):
            if not hmac.compare_digest(self.headers.get("apikey",""),lab.service) or not hmac.compare_digest(self.headers.get("Authorization",""),"Bearer "+lab.service):
                return self.answer(403,{"error":"api_only"})
            return self.pipe(lab.rest_port,self.path[len("/rest/v1"):],body)
        if url.path.startswith("/api/"):
            return self.pipe(lab.api_port,self.path[len("/api"):],body)
        if self.command in ("GET","HEAD"):
            return self.pipe(lab.web_port,self.path,b"",platform=True)
        return self.answer(404,{"error":"not_found"})

    do_GET=do_HEAD=do_POST=do_OPTIONS=dispatch
