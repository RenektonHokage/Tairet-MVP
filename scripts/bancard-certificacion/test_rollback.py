"""Only synthetic credentials, temporary custody and inert transports."""
import hashlib
import json
import multiprocessing
import ssl
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import Mock, patch
from uuid import uuid4

import rollback as rb


NOW = datetime.fromisoformat("2099-07-11T10:15:00-03:00")
PUBLIC = "SYNTHETIC-PUBLIC-ONLY"
PRIVATE = "SYNTHETIC-PRIVATE-ONLY"
REF = "990711000000001"


def synthetic_credentials():
    return PUBLIC, PRIVATE


def provider_reply(status="success", key="RollbackSuccessful", level="info"):
    # A processor can echo sensitive/free text. Nothing from dsc is allowed in receipts.
    return json.dumps({"status": status, "messages": [
        {"key": key, "level": level, "dsc": "MUST-NOT-BE-LOGGED " + PRIVATE}
    ]}).encode()


def make_case(root, change_go=None, change_proof=None, subject=None):
    subject = subject or dict(merchant="TAIRET (2)", environment="staging", event_id=str(uuid4()),
                              order_id=str(uuid4()), attempt_id=str(uuid4()), shop_process_id=REF,
                              amount="5000.00", currency="PYG")
    proof = dict(subject, response="S", response_code="00", canonical_approved=True,
                 before_coupon_verified=True, paid_at=(NOW-timedelta(minutes=4)).isoformat(),
                 verified_at=(NOW-timedelta(minutes=1)).isoformat())
    proof.update(change_proof or {})
    data = json.dumps(proof).encode()
    (root / "pago.json").write_bytes(data)
    go = dict(subject, authorization_id=str(uuid4()), action="single_buy/rollback",
              window_start=(NOW-timedelta(minutes=10)).isoformat(),
              dispatch_until=(NOW+timedelta(minutes=30)).isoformat(),
              proof_sha256=rb.sha(data), public_key_sha256=rb.sha(PUBLIC.encode()))
    go.update(change_go or {})
    data = json.dumps(go).encode()
    (root / "autorizacion.json").write_bytes(data)
    return go, rb.sha(data)


def competitor(root, pin, ready, start, results):
    def count_one(body, deadline):
        with (root / "inert-provider-count").open("ab") as f:
            f.write(b"1\n")
        return 200, provider_reply()

    ready.put(True)
    if not start.wait(15):
        raise RuntimeError("lab barrier")
    try:
        with patch("socket.create_connection", side_effect=AssertionError("network forbidden")) as net:
            receipt = rb.execute(root, pin, synthetic_credentials, count_one, lambda: NOW)
            net.assert_not_called()
        results.put(receipt["resultado"]["estado"])
    except rb.Stop as stop:
        results.put(stop.args[0])


class RollbackTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name) / "synthetic"
        rb.initialize(self.root)
        self.go, self.pin = make_case(self.root)
        self.post = Mock(return_value=(200, provider_reply()))
        for target in ("socket.getaddrinfo", "socket.socket.connect", "socket.socket.connect_ex"):
            blocker = self.enterContext(patch(target, side_effect=AssertionError("network forbidden")))
            self.addCleanup(blocker.assert_not_called)

    def dispatch(self, pin=None, now=NOW):
        return rb.execute(self.root, pin or self.pin, synthetic_credentials, self.post, lambda: now)

    def test_default_cli_inert_and_private_input_unavailable(self):
        cmd = [sys.executable, "-B", str(Path(rb.__file__))]
        run = subprocess.run(cmd, capture_output=True, text=True, check=True)
        self.assertEqual(json.loads(run.stdout), {"modo": "inerte", "despachos": 0})
        invalid = subprocess.run(cmd + [PRIVATE], capture_output=True, text=True)
        self.assertNotEqual(invalid.returncode, 0)
        self.assertNotIn(PRIVATE, invalid.stdout + invalid.stderr)
        with patch.object(sys.stdin, "isatty", return_value=False), self.assertRaises(rb.Stop):
            rb.private_input()

    def test_wire_format_and_receipt(self):
        receipt = self.dispatch()
        self.assertEqual(receipt["resultado"]["estado"], "pedido_de_cancelacion_acusado")
        self.post.assert_called_once()
        body = json.loads(self.post.call_args.args[0])
        self.assertEqual(set(body), {"public_key", "operation", "elements"})
        self.assertEqual(body["public_key"], PUBLIC)
        self.assertEqual(body["elements"], {})
        self.assertEqual(set(body["operation"]), {"token", "shop_process_id"})
        self.assertEqual(body["operation"]["shop_process_id"], REF)
        # Independent fixed vector: SHA256(hex MD5 of the synthetic wire components).
        self.assertEqual(hashlib.sha256(body["operation"]["token"].encode()).hexdigest(),
                         "2be05e4bb9acf1560c32a700f7688f1d0a71f979eda83cce0d31a407e261bace")
        seen = (json.dumps(receipt).encode() + (self.root / "despachos.sqlite3").read_bytes())
        for sensitive in (PUBLIC, PRIVATE, body["operation"]["token"], "MUST-NOT-BE-LOGGED"):
            self.assertNotIn(sensitive.encode(), seen)
        self.assertEqual(self.go["order_id"], receipt["sujeto"]["order_id"])

    def test_fixed_tls_target_and_no_redirect(self):
        with patch("http.client.HTTPSConnection") as client:
            conn = client.return_value
            conn.getresponse.return_value.status = 307
            conn.getresponse.return_value.read.return_value = b""
            receipt = rb.execute(self.root, self.pin, synthetic_credentials, rb.bank_post, lambda: NOW)
            self.assertEqual(receipt["resultado"], {"http": 307, "estado": "incierto"})
            client.assert_called_once()
            self.assertEqual(client.call_args.args, ("vpos.infonet.com.py", 8888))
            ctx = client.call_args.kwargs["context"]
            self.assertTrue(ctx.check_hostname)
            self.assertEqual(ctx.verify_mode, ssl.CERT_REQUIRED)
            self.assertGreaterEqual(ctx.minimum_version, ssl.TLSVersion.TLSv1_2)
            conn.request.assert_called_once()
            self.assertEqual(conn.request.call_args.args[:2], ("POST", "/vpos/api/0.3/single_buy/rollback"))

    def test_deadline_after_tls_prevents_http(self):
        deadline = rb.instant(self.go["dispatch_until"])
        with patch("http.client.HTTPSConnection") as client, patch.object(rb, "utc_now", return_value=deadline):
            receipt = rb.execute(self.root, self.pin, synthetic_credentials, rb.bank_post, lambda: NOW)
            client.return_value.connect.assert_called_once()
            client.return_value.request.assert_not_called()
            self.assertEqual(receipt["resultado"]["estado"], "consumido_sin_envio_por_vencimiento")

    def test_subject_freshness_and_authority(self):
        for g, p in [
            ({"environment": "production"}, {}), ({"merchant": "otro"}, {}),
            ({"attempt_id": self.go["order_id"], "order_id": self.go["order_id"]}, {}),
            ({}, {"order_id": str(uuid4())}), ({}, {"attempt_id": str(uuid4())}),
            ({}, {"event_id": str(uuid4())}), ({}, {"shop_process_id": "990711000000002"}),
            ({"amount": "100.00"}, {}), ({}, {"currency": "USD"}),
            ({}, {"paid_at": (NOW-timedelta(days=1)).isoformat()}),
            ({"shop_process_id":"971124000000991"}, {"shop_process_id":"971124000000991"}),
            ({}, {"response_code": "01"}), ({}, {"canonical_approved": False}),
            ({}, {"before_coupon_verified": False}), ({"dispatch_until": NOW.isoformat()}, {}),
            ({"dispatch_until": (NOW+timedelta(hours=1)).isoformat()}, {}),
            ({"public_key_sha256": "f"*64}, {}),
        ]:
            with self.subTest(fields=list(g) + list(p)):
                _, pin = make_case(self.root, g, p)
                with self.assertRaises(rb.Stop):
                    self.dispatch(pin)
        self.post.assert_not_called()

    def test_independent_pin_and_proof_bytes(self):
        with self.assertRaises(rb.Stop):
            self.dispatch("0"*64)
        f = self.root / "pago.json"
        f.write_bytes(f.read_bytes() + b"\n")
        with self.assertRaises(rb.Stop):
            self.dispatch()
        self.post.assert_not_called()

    def test_timeout_only_read_same_subject(self):
        self.post.side_effect = TimeoutError("DO-NOT-STORE " + PRIVATE)
        self.assertEqual(self.dispatch()["resultado"], {"http": None, "estado": "incierto"})
        with self.assertRaises(rb.Stop):
            self.dispatch()
        # A new UUID must not renew a consumed order, attempt or merchant reference.
        subject = {k: self.go[k] for k in rb.SUBJECT}
        for changes in ({}, {"order_id": str(uuid4()), "attempt_id": str(uuid4())},
                        {"shop_process_id":"990711000000009"}):
            with self.subTest(changes=list(changes)):
                _, pin = make_case(self.root, subject=subject | changes)
                with self.assertRaises(rb.Stop):
                    self.dispatch(pin)
        receipt = rb.inspect(self.root, self.go["authorization_id"])
        self.assertEqual(receipt["resultado"]["estado"], "incierto")
        self.assertEqual(self.post.call_count, 1)
        self.assertNotIn(PRIVATE.encode(), (self.root / "despachos.sqlite3").read_bytes())

    def test_process_lost_after_claim(self):
        self.post.side_effect = SystemExit(25)
        with self.assertRaises(SystemExit):
            self.dispatch()
        self.assertEqual(rb.inspect(self.root,self.go["authorization_id"])["resultado"]["estado"],
                         "incierto_sin_observacion")
        with self.assertRaises(rb.Stop):
            self.dispatch()
        self.post.assert_called_once()

    def test_window_expires_after_private_input_or_claim(self):
        end = rb.instant(self.go["dispatch_until"])
        times = iter((NOW, end))
        with self.assertRaises(rb.Stop):
            rb.execute(self.root, self.pin, synthetic_credentials, self.post, lambda: next(times))
        self.assertEqual(rb.inspect(self.root,self.go["authorization_id"])["estado"], "sin_registro")
        times = iter((NOW, NOW, end, end))
        receipt = rb.execute(self.root, self.pin, synthetic_credentials, self.post, lambda: next(times))
        self.assertEqual(receipt["resultado"]["estado"], "consumido_sin_envio_por_vencimiento")
        self.post.assert_not_called()

    def test_provider_observations(self):
        for key in ("PaymentNotFoundError", "AlreadyRollbackedError", "TransactionAlreadyConfirmed",
                    "InvalidTokenError", "PosCommunicationError"):
            obs = rb.classify(200, provider_reply("error",key,"error"))
            self.assertEqual(obs["claves"], [key])
            self.assertEqual(obs["estado"], "incierto" if key=="PosCommunicationError" else "error_del_proveedor")
        for code,data in [(200,b'{"status":"success"}'),(200,b'{"status":"error","status":"success"}'),
                          (200,b'x'*(rb.MAX_RESPONSE+1)),(503,provider_reply()),(408,provider_reply()),
                          (200,provider_reply("success","AlreadyRollbackedError","error")),
                          (200,provider_reply("error",PRIVATE,"error"))]:
            self.assertEqual(rb.classify(code,data)["estado"],"incierto")
            self.assertNotIn(PRIVATE,json.dumps(rb.classify(code,data)))

    def test_custody_never_recreated_on_dispatch(self):
        (self.root / "despachos.sqlite3").unlink()
        with self.assertRaises(FileExistsError):
            rb.initialize(self.root)
        with self.assertRaises(rb.sqlite3.OperationalError):
            self.dispatch()
        self.post.assert_not_called()
        self.assertFalse((self.root / "despachos.sqlite3").exists())

    def test_two_independent_processes_one_dispatch(self):
        ctx=multiprocessing.get_context("spawn")
        start,ready,results=ctx.Event(),ctx.Queue(),ctx.Queue()
        ps=[ctx.Process(target=competitor,args=(self.root,self.pin,ready,start,results)) for _ in range(2)]
        try:
            for p in ps: p.start()
            for p in ps: self.assertTrue(ready.get(timeout=15))
            start.set()
            self.assertCountEqual([results.get(timeout=15) for _ in ps],
                                  ["pedido_de_cancelacion_acusado","despacho_ya_consumido_solo_lectura"])
            for p in ps:
                p.join(15)
                self.assertEqual(p.exitcode,0)
            self.assertEqual((self.root / "inert-provider-count").read_bytes(), b"1\n")
        finally:
            for p in ps:
                if p.is_alive():
                    p.terminate()
                    p.join(5)
            ready.close()
            results.close()


if __name__ == "__main__":
    unittest.main()
