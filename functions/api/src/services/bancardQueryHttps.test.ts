import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import https from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import tls from "node:tls";
import { bancardQueryHttps } from "./bancardQueryHttps";
import { queryExistingBancardPayment, type QueryTarget } from "./bancardPaymentQuery";

const host = "vpos.infonet.com.py";
const endpoint = `https://${host}:8888/vpos/api/0.3/single_buy/confirmations`;
const payload = JSON.stringify({ operation: { test: "synthetic" } });

function testCertificates(dir: string) {
  const bundled = join(process.env.ProgramFiles ?? "C:/Program Files", "Git", "usr", "bin", "openssl.exe");
  const binary = process.platform === "win32" && existsSync(bundled) ? bundled : "openssl";
  const run = (...args: string[]) => execFileSync(binary, args, {
    cwd: dir, stdio: ["ignore", "pipe", "pipe"], timeout: 15000, windowsHide: true,
  });
  const key = ["-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes"];
  run("req", "-new", "-x509", ...key, "-subj", "/CN=Ephemeral loopback test authority",
    "-days", "1", "-addext", "basicConstraints=critical,CA:TRUE", "-addext", "keyUsage=critical,keyCertSign",
    "-keyout", "ca.key", "-out", "ca.pem");
  const leaf = (name: string, dnsName: string, serial: string) => {
    run("req", "-new", ...key, "-subj", "/CN=Loopback test", "-keyout", name + ".key", "-out", name + ".csr");
    writeFileSync(join(dir, name + ".ext"),
      `basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:${dnsName}\n`);
    run("x509", "-req", "-in", name + ".csr", "-CA", "ca.pem", "-CAkey", "ca.key", "-set_serial", serial,
      "-days", "1", "-extfile", name + ".ext", "-out", name + ".pem");
    return { key: readFileSync(join(dir, name + ".key")), cert: readFileSync(join(dir, name + ".pem")) };
  };
  return { ca: readFileSync(join(dir, "ca.pem")), good: leaf("right", host, "2"), wrong: leaf("wrong", "other.invalid", "3") };
}

test("the query verifies the TLS peer and sends only one POST to the canonical endpoint", async t => {
  const dir = mkdtempSync(join(tmpdir(), "bancard-query-tls-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const certs = testCertificates(dir);
  let calls = 0;
  let expectedPayload = payload;
  let responseBody = JSON.stringify({status:"synthetic"});
  let mode: "ok" | "redirect" | "too_large" | "stall" = "ok";
  const server = https.createServer(certs.good, async (req, res) => {
    calls++;
    assert.equal(req.method, "POST");
    assert.equal(req.url, "/vpos/api/0.3/single_buy/confirmations");
    assert.equal(req.headers.host, `${host}:8888`);
    assert.equal(req.headers.cookie, undefined);
    let text = "";
    for await (const chunk of req) text += chunk.toString();
    assert.equal(text, expectedPayload);
    switch (mode) {
      case "redirect": res.writeHead(302, { Location: "https://redirect.invalid/never" }); res.end(); break;
      case "too_large": res.write("a".repeat(65536)); res.end("b"); break;
      case "stall": res.writeHead(200); res.write("{"); break;
      default: res.end(responseBody); break;
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });

  const address = server.address();
  assert.ok(address && typeof address === "object");
  const native = https.request;
  let trustCA = true;
  let handshakesAttempted = 0;
  // This shim substitutes only the TCP peer and the test trust root. The production TLS options
  // and the handshake, hostname check, timeouts, stream and on-the-wire HTTP are left intact.
  t.mock.method(globalThis, "fetch", () => { throw Error("Unexpected global fetch"); });
  t.mock.method(https, "request", (url: string, options: https.RequestOptions, cb: (res: IncomingMessage) => void) => {
    assert.equal(url, endpoint);
    assert.equal(options.agent, false);
    assert.equal(options.rejectUnauthorized, true);
    assert.equal(options.servername, host);
    assert.equal(options.checkServerIdentity, tls.checkServerIdentity);
    handshakesAttempted++;
    return native(url, { ...options, hostname: "127.0.0.1", port: address.port, ca: trustCA ? certs.ca : [],
      headers: { ...options.headers, host: new URL(url).host } }, cb);
  });
  const input = (signal: AbortSignal = AbortSignal.timeout(5000)): NonNullable<Parameters<typeof fetch>[1]> =>
    ({ method: "POST", redirect: "error", credentials: "omit", headers: { Cookie: "should-never-be-forwarded" }, body: payload, signal });

  const ok = await bancardQueryHttps(endpoint, input());
  assert.equal(await ok.text(), '{"status":"synthetic"}');
  assert.equal(calls, 1);

  trustCA = false;
  await assert.rejects(bancardQueryHttps(endpoint, input()), (e: NodeJS.ErrnoException) =>
    ["UNABLE_TO_VERIFY_LEAF_SIGNATURE","UNABLE_TO_GET_ISSUER_CERT_LOCALLY","SELF_SIGNED_CERT_IN_CHAIN"].includes(e.code ?? ""));
  trustCA = true;
  server.setSecureContext(certs.wrong);
  await assert.rejects(bancardQueryHttps(endpoint, input()), { code: "ERR_TLS_CERT_ALTNAME_INVALID" });
  assert.equal(calls, 1);
  server.setSecureContext(certs.good);

  mode = "redirect";
  const redirected = await bancardQueryHttps(endpoint, input());
  assert.equal(redirected.status, 302);
  assert.equal(calls, 2);
  mode = "too_large";
  const large = await bancardQueryHttps(endpoint, input());
  await assert.rejects(large.text(), /response_too_large/);
  mode = "stall";
  const controller = new AbortController();
  const stalled = await bancardQueryHttps(endpoint, input(controller.signal));
  controller.abort();
  await assert.rejects(stalled.text());
  assert.equal(calls, 4);

  const count = handshakesAttempted;
  for (const invalid of [endpoint + "?", endpoint + "/", endpoint.replace("https:", "http:"),
    endpoint.replace(host, "wrong.invalid"), endpoint.replace(":8888", ":8443"), endpoint.replace(host, "user@" + host)]) {
    await assert.rejects(bancardQueryHttps(invalid, input()), /invalid_query_transport/);
  }
  await assert.rejects(bancardQueryHttps(endpoint, { ...input(), method: "GET" }), /invalid_query_transport/);
  await assert.rejects(bancardQueryHttps(endpoint, { ...input(), redirect: "follow" }), /invalid_query_transport/);
  assert.equal(handshakesAttempted, count);

  // Run the query parser and its real TLS transport together against a synthetic merchant.
  mode = "ok";
  const env = {BANCARD_ENVIRONMENT:"staging", BANCARD_BASE_URL:"https://vpos.infonet.com.py:8888",
    BANCARD_PUBLIC_KEY:"loopback-merchant", BANCARD_PRIVATE_KEY:"loopback-private"};
  const target: QueryTarget = {environment:"staging", order_id:randomUUID(), payment_attempt_id:randomUUID(),
    shop_process_id:"480008", amount:"5000.00", currency:"PYG",
    merchant_sha256:createHash("sha256").update(env.BANCARD_PUBLIC_KEY).digest("hex")};
  const signed = createHash("md5").update(env.BANCARD_PRIVATE_KEY+target.shop_process_id+"get_confirmation").digest("hex");
  expectedPayload = JSON.stringify({public_key:env.BANCARD_PUBLIC_KEY,operation:{token:signed,shop_process_id:target.shop_process_id}});
  const unrelated = "cd".repeat(16);
  assert.notEqual(signed, unrelated);
  responseBody = JSON.stringify({status:"success",confirmation:{token:unrelated,shop_process_id:target.shop_process_id,
    amount:target.amount,currency:target.currency,response:"S",response_code:"00",authorization_number:"S111",ticket_number:"12345"}});
  const before = calls;
  assert.equal((await queryExistingBancardPayment(target,env,bancardQueryHttps)).kind,"approval");
  server.setSecureContext(certs.wrong);
  assert.deepEqual(await queryExistingBancardPayment(target,env,bancardQueryHttps),{kind:"network_error",http:null});
  assert.equal(calls,before+1);
});
