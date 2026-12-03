"""Serve compiled B2C assets and proxy only to the real API of this synthetic scenario."""
from functools import partial
from html import escape
from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
from threading import Thread
from urllib.parse import unquote, urlsplit

from gateway import HOP
from profile_seed import SCENARIOS

HERE = Path(__file__).resolve().parent
SDK = b"""window.Bancard={Checkout:{createForm:function(id){
 var el=document.createElement('div');el.setAttribute('role','status');
 el.textContent='Laboratorio local: formulario inerte, sin cobro. No ingreses datos de tarjeta.';
 document.getElementById(id).replaceChildren(el);
}}};"""


class Server(ThreadingHTTPServer):
    # Vite preloads several chunks per tab. Desktop and mobile previews can open together.
    request_queue_size = 64
    daemon_threads = True


def serve_gateway(stack, port, run_id, folders, api_port, scenario, read_counts):
    origin = f"http://127.0.0.1:{port}"
    root = folders.resolve()
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_args):
            pass

        def send(self, code, data, mime="application/json"):
            if not isinstance(data, bytes):
                data = json.dumps(data, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", mime)
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Cache-Control", "no-store")
            # All runtime requests including hosted form scripts and map tiles stay in loopback.
            self.send_header("Content-Security-Policy", "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; "
                "script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; "
                "media-src 'self' blob:; frame-src 'self'; object-src 'none'; form-action 'self'; base-uri 'self'")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            if self.command != "HEAD":
                try:
                    self.wfile.write(data)
                except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                    pass

        def handle_request(self):
            if self.headers.get("Host") != urlsplit(origin).netloc:
                return self.send(400, {"error":"invalid_host"})
            url = urlsplit(self.path)
            if url.netloc or url.scheme or not self.path.startswith("/") or self.path.startswith("//"):
                return self.send(400, {"error":"invalid_target"})
            if self.command == "POST" and self.headers.get("Origin") not in (None, origin):
                return self.send(403, {"error":"invalid_origin"})
            if "Transfer-Encoding" in self.headers:
                return self.send(413, {"error":"unsupported_length"})
            try:
                size = int(self.headers.get("Content-Length",0))
            except ValueError:
                return self.send(400, {"error":"invalid_length"})
            if not 0 <= size <= 32768: return self.send(413, {"error":"invalid_length"})
            raw = self.rfile.read(size) if size else None
            if url.path == "/__events_lab/health" and self.command == "GET":
                return self.send(200, {"run":run_id,"ready":self.server.ready})
            if self.command == "GET" and url.path == "/__profile_lab/counts":
                with_local = read_counts()
                conn = HTTPConnection("127.0.0.1", api_port, timeout=5)
                try:
                    conn.request("GET", "/__profile_count")
                    response = conn.getresponse()
                    calls = json.loads(response.read())
                finally: conn.close()
                return self.send(200, {**with_local, **calls})
            if url.path.startswith("/api/") and self.command in ("GET","POST"):
                if self.command == "POST" and self.headers.get_content_type() != "application/json":
                    return self.send(415, {"error":"json_required"})
                upstream = HTTPConnection("127.0.0.1", api_port, timeout=60)
                try:
                    upstream.request(self.command, self.path[len("/api"):], raw, {
                        "Content-Type":"application/json", "Accept":"application/json"})
                    response = upstream.getresponse()
                    return self.send(response.status,response.read(),response.getheader("Content-Type","application/json"))
                except OSError: return self.send(502, {"error":"local_api_unavailable"})
                finally: upstream.close()
            if self.command not in ("GET","HEAD"):
                return self.send(404, {"error":"not_found"})
            if url.path == "/__profile_lab/checkout-sdk.js":
                return self.send(200, SDK, "text/javascript")
            if url.path == "/__profile_lab/cover.webp":
                return self.send(200, (HERE/"umbral.webp").read_bytes(), "image/webp")
            if url.path == "/__profile_lab/":
                links = "".join(f'<li><a href="/#/evento/{escape(s)}">{escape(s)}</a></li>' for s in SCENARIOS)
                if scenario == "information": links = '<li><a href="/#/eventos">Catálogo de eventos</a></li>'
                html = ('<!doctype html><meta charset=utf-8><title>Laboratorio del perfil de Events</title>'
                  '<h1>Laboratorio local de Events</h1><p>Edición y datos sintéticos sobre un punto real del atlas. '
                  'El SDK de pago sólo muestra un formulario inerte.</p><ul>'+links+'</ul>')
                return self.send(200, html.encode(), "text/html; charset=utf-8")
            target = (root / unquote(url.path).lstrip("/")).resolve()
            if target.is_dir():
                target = target / "index.html"
            if not target.is_relative_to(root) or not target.is_file():
                return self.send(404, {"error":"not_found"})
            return self.send(200,target.read_bytes(), mimetypes.guess_type(str(target))[0] or "application/octet-stream")
        do_GET = do_POST = do_HEAD = handle_request
    server = Server(("127.0.0.1", port), Handler)
    server.ready = False
    stack.callback(server.server_close)
    thread = Thread(target=server.serve_forever, kwargs={"poll_interval":.15}, daemon=True)
    thread.start()
    stack.callback(lambda: (server.shutdown(),thread.join(3)))
    return server
