"""Single Buy Rollback for one approved TAIRET (2) Staging subject. Python 3.11+."""
import argparse
import getpass
import hashlib
import hmac
import http.client
import json
import re
import sqlite3
import ssl
import sys
import warnings
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import UUID

CUSTODY = Path.home() / ".tairet-bancard-rollback-r1"
HOST = "vpos.infonet.com.py"
PORT = 8888
ROUTE = "/vpos/api/0.3/single_buy/rollback"
MAX_RESPONSE = 32768
ASUNCION = timezone(-timedelta(hours=3))  # Offset of the proposed certification window.
SUBJECT = ("merchant", "environment", "event_id", "order_id", "attempt_id",
           "shop_process_id", "amount", "currency")
GO_FIELDS = {"action", "authorization_id", "window_start", "dispatch_until",
             "public_key_sha256", "proof_sha256", *SUBJECT}
PROOF_FIELDS = {"paid_at", "verified_at", "response", "response_code",
                "canonical_approved", "before_coupon_verified", *SUBJECT}
ERROR_KEYS = {"InvalidJsonError", "UnauthorizedOperationError", "ApplicationNotFoundError",
              "InvalidPublicKeyError", "InvalidTokenError", "InvalidOperationError",
              "BuyNotFoundError", "PaymentNotFoundError", "AlreadyRollbackedError",
              "TransactionAlreadyConfirmed", "PosCommunicationError"}


class Stop(Exception):
    """Only constant, non-sensitive codes may be passed to this exception."""


def require(condition, code):
    if not condition:
        raise Stop(code)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def unique_object(pairs):
    result = dict(pairs)
    require(len(result) == len(pairs), "json_duplicado")
    return result


def read_object(data):
    require(len(data) <= MAX_RESPONSE, "tamano_invalido")
    value = json.loads(data.decode("utf-8"), object_pairs_hook=unique_object)
    require(isinstance(value, dict), "json_invalido")
    return value


def check_uuid(value):
    try:
        valid = isinstance(value, str) and str(UUID(value)) == value and UUID(value).int != 0
    except ValueError:
        valid = False
    require(valid, "uuid_invalido")


def instant(value):
    require(isinstance(value, str), "fecha_invalida")
    t = datetime.fromisoformat(value)
    require(t.utcoffset() is not None, "falta_zona_horaria")
    return t.astimezone(ASUNCION)


def approved_case(root, pin, now):
    # The pin comes from the owner's separate approval, not a self-hash read from the GO.
    require(re.fullmatch(r"[a-f0-9]{64}", pin or ""), "falta_identidad_aprobada")
    raw = (root / "autorizacion.json").read_bytes()
    require(hmac.compare_digest(sha(raw), pin), "autorizacion_distinta")
    go = read_object(raw)
    require(go.keys() == GO_FIELDS and go["action"] == "single_buy/rollback", "go_invalido")
    require((go["merchant"], go["environment"], go["amount"], go["currency"]) ==
            ("TAIRET (2)", "staging", "5000.00", "PYG"), "fuera_de_alcance")
    for key in ("authorization_id", "event_id", "order_id", "attempt_id"):
        check_uuid(go[key])
    require(len({go[k] for k in ("authorization_id", "event_id", "order_id", "attempt_id")}) == 4,
            "identidades_repetidas")
    require(isinstance(go["shop_process_id"], str) and
            re.fullmatch(r"[0-9]{15}", go["shop_process_id"]), "referencia_invalida")
    require(re.fullmatch(r"[a-f0-9]{64}", go["public_key_sha256"]), "comercio_sin_vinculo")
    evidence = (root / "pago.json").read_bytes()
    require(hmac.compare_digest(sha(evidence), go["proof_sha256"]), "evidencia_distinta")
    proof = read_object(evidence)
    require(proof.keys() == PROOF_FIELDS and all(proof[k] == go[k] for k in SUBJECT),
            "sujeto_no_coincide")
    require((proof["response"], proof["response_code"]) == ("S", "00")
            and proof["canonical_approved"] is True and proof["before_coupon_verified"] is True,
            "pago_no_elegible")
    start, end = instant(go["window_start"]), instant(go["dispatch_until"])
    paid, verified = instant(proof["paid_at"]), instant(proof["verified_at"])
    now = now.astimezone(ASUNCION)
    require(start.date() == paid.date() == now.date() == end.date()
            and go["shop_process_id"].startswith(start.strftime("%y%m%d"))
            and start <= paid <= verified <= now < end <= start + timedelta(minutes=45),
            "fuera_de_ventana")
    return go


def initialize(root):
    # A missing/damaged journal in existing custody must NEVER become a fresh journal.
    root.mkdir(mode=0o700, exist_ok=False)
    with closing(sqlite3.connect(root / "despachos.sqlite3")) as db, db:
        db.execute("PRAGMA synchronous=FULL")
        db.execute("""CREATE TABLE despacho (
            go TEXT PRIMARY KEY, ref TEXT NOT NULL UNIQUE, intento TEXT NOT NULL UNIQUE,
            orden TEXT NOT NULL UNIQUE, sujeto TEXT NOT NULL, pin TEXT NOT NULL,
            consumido TEXT NOT NULL, resultado TEXT, finalizado TEXT
        )""")


def journal(root, mode):
    uri = (root / "despachos.sqlite3").resolve().as_uri() + "?mode=" + mode
    return sqlite3.connect(uri, uri=True, timeout=4)


def inspect(root, authorization):
    check_uuid(authorization)
    with closing(journal(root, "ro")) as db:
        row = db.execute("SELECT sujeto,consumido,resultado,finalizado FROM despacho WHERE go=?",
                         (authorization,)).fetchone()
    if row is None:
        return {"estado": "sin_registro", "authorization_id": authorization}
    subject, claimed, result, finished = row
    return {"authorization_id": authorization, "sujeto": json.loads(subject), "consumido": claimed,
            "resultado": json.loads(result) if result else {"estado": "incierto_sin_observacion"},
            "finalizado": finished}


def reserve(root, go, pin, now):
    with closing(journal(root, "rw")) as db, db:
        db.execute("PRAGMA synchronous=FULL")
        try:
            db.execute("INSERT INTO despacho(go,ref,intento,orden,sujeto,pin,consumido) "
                       "VALUES(?,?,?,?,?,?,?)",
                       (go["authorization_id"], go["shop_process_id"], go["attempt_id"],
                        go["order_id"], json.dumps({k: go[k] for k in SUBJECT}), pin, now.isoformat()))
        except sqlite3.IntegrityError:
            raise Stop("despacho_ya_consumido_solo_lectura") from None
    # Commit acknowledged here, before creating a connection to the provider.


def record(root, authorization, result, now):
    with closing(journal(root, "rw")) as db, db:
        db.execute("PRAGMA synchronous=FULL")
        updated = db.execute("UPDATE despacho SET resultado=?,finalizado=? "
                             "WHERE go=? AND resultado IS NULL",
                             (json.dumps(result), now.isoformat(), authorization))
        require(updated.rowcount == 1, "resultado_ya_registrado")


def request_body(go, public, private):
    require(public and private and public == public.strip() and private == private.strip()
            and public != private and
            hmac.compare_digest(sha(public.encode("utf-8")), go["public_key_sha256"]),
            "credenciales_no_corresponden")
    reference = go["shop_process_id"]
    signer = hashlib.md5(usedforsecurity=False)  # Required wire format, v1.25.1 p. 51.
    for part in (private, reference, "rollback", "0.00"):
        signer.update(part.encode("utf-8"))
    return json.dumps({"public_key": public, "elements": {}, "operation": {
        "token": signer.hexdigest(), "shop_process_id": reference
    }}, separators=(",", ":")).encode("utf-8")


def bank_post(body, deadline):
    context = ssl.create_default_context()
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    # http.client sends one request; it neither follows Location nor retries a POST.
    with closing(http.client.HTTPSConnection(HOST, PORT, timeout=12, context=context)) as conn:
        conn.connect()
        remaining = (deadline - utc_now()).total_seconds()
        require(remaining > 0, "vencido_antes_del_post")
        conn.sock.settimeout(min(12, remaining))
        conn.request("POST", ROUTE, body, {"Content-Type": "application/json",
                                          "Accept": "application/json"})
        reply = conn.getresponse()
        return reply.status, reply.read(MAX_RESPONSE + 1)


def classify(http, body):
    result = {"http": http, "estado": "incierto"}
    if http != 200 and not 400 <= http < 500:
        return result
    try:
        obj = read_object(body)
    except (Stop, ValueError, RecursionError):
        return result
    if obj.get("status") in ("error", "success"):
        result["status_declarado"] = obj["status"]
    if http == 408:
        return result
    messages = obj.get("messages")
    if not isinstance(messages, list) or not messages or not all(isinstance(m, dict) for m in messages):
        return result
    if http == 200 and obj.get("status") == "success" and all(
            m.get("key") == "RollbackSuccessful" and m.get("level") == "info" for m in messages):
        return {"http": http, "estado": "pedido_de_cancelacion_acusado", "clave": "RollbackSuccessful"}
    if obj.get("status") == "error" and all(isinstance(m.get("key"), str)
            and m["key"] in ERROR_KEYS and m.get("level") == "error" for m in messages):
        keys = sorted({m["key"] for m in messages})
        return {"http": http, "estado": "incierto" if "PosCommunicationError" in keys else "error_del_proveedor",
                "claves": keys}
    return result


def utc_now():
    return datetime.now(timezone.utc)


def execute(root, pin, credentials, transport, clock=utc_now):
    go = approved_case(root, pin, clock())
    if inspect(root, go["authorization_id"]).get("consumido"):
        raise Stop("despacho_ya_consumido_solo_lectura")
    public, private = credentials()
    body = request_body(go, public, private)
    now = clock()
    go = approved_case(root, pin, now)  # Recheck after the human gesture.
    reserve(root, go, pin, now)
    deadline = instant(go["dispatch_until"])
    try:
        require(clock() < deadline, "vencido_antes_del_post")
        result = classify(*transport(body, deadline))
    except Stop as err:
        state = "consumido_sin_envio_por_vencimiento" if err.args == ("vencido_antes_del_post",) else "incierto"
        result = {"http": None, "estado": state}
    except Exception:
        # No exception text, response excerpt, request hash, or headers enter any receipt.
        result = {"http": None, "estado": "incierto"}
    record(root, go["authorization_id"], result, clock())
    return inspect(root, go["authorization_id"])


def private_input():
    require(sys.stdin.isatty() and sys.stderr.isatty(), "se_requiere_terminal_privada")
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        return (getpass.getpass("Clave PUBLICA del perfil aprobado (oculta): "),
                getpass.getpass("Clave PRIVADA del mismo perfil (oculta): "))


class PrivateParser(argparse.ArgumentParser):
    def error(self, message):
        # argparse's default includes offending argument values in stderr.
        raise Stop("argumentos_invalidos_consultar_help")


def cli():
    parser = PrivateParser(description=__doc__)
    sub = parser.add_subparsers(dest="action")
    sub.add_parser("inicializar-custodia")
    sub.add_parser("leer").add_argument("authorization_id")
    sub.add_parser("despachar").add_argument("--sha-aprobado", required=True, dest="pin")
    args = parser.parse_args()
    if args.action is None:
        return {"modo": "inerte", "despachos": 0}
    if args.action == "inicializar-custodia":
        initialize(CUSTODY)
        return {"estado": "custodia_local_creada", "despachos": 0}
    if args.action == "leer":
        return inspect(CUSTODY, args.authorization_id)
    return execute(CUSTODY, args.pin, private_input, bank_post)


if __name__ == "__main__":
    try:
        print(json.dumps(cli(), ensure_ascii=False))
    except Stop as err:
        print(json.dumps({"detenido": err.args[0]}))
        sys.exit(2)
    except Exception:
        print('{"detenido":"fallo_local_verificar_diario_sin_reenvio"}')
        sys.exit(2)
