// Real Express payments router and compiled product code. All network destinations are loopback.
const { once } = require("node:events");
const path = require("node:path");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const express = require("express");
const originalFetch = globalThis.fetch;
let blockedExternal = 0;
globalThis.fetch = (input, options) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (url.hostname !== "127.0.0.1") {
    blockedExternal++;
    return Promise.reject(new Error("External transport is disabled"));
  }
  return originalFetch(input, options);
};
const { paymentsRouter } = require(path.join(process.env.EV15_DIST, "routes", "payments.js"));
const reqs = JSON.parse(fs.readFileSync(0, "utf8"));
async function main() {
  const app = express();
  app.use(express.json());
  app.use("/payments", paymentsRouter);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const results = [];
  try {
    for (const item of reqs) {
      let endpoint = "/payments/bancard/confirm";
      let payload;
      if (item.checkout) {
        endpoint = "/payments/access/bancard/single-buy";
        payload = item.checkout;
      } else {
        const key = item.signAs === "historical" ? "fixture-verifier-legacy" : "fixture-verifier-commercial";
        const token = createHash("md5").update(key + (item.signRef ?? item.ref) + "confirm" + item.amount + "PYG").digest("hex");
        payload = { operation: { shop_process_id: item.ref, amount: item.amount, currency: "PYG",
          token, response: "S", response_code: "00", response_details: item.detail ?? "synthetic",
          response_description: "synthetic", authorization_number: "LAB-A-" + item.suffix, ticket_number: "LAB-T-" + item.suffix } };
      }
      const response = await fetch(origin + endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const body = await response.json();
      results.push({ name: item.name, http: response.status, status: body.status || body.error?.code || (body.ok ? "success" : null),
        exposesCheckout: Boolean(body.iframe || body.process_id) });
    }
    console.log("EV15_RESULT=" + JSON.stringify({ results, blockedExternal }));
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(() => { console.error("Local router invocation failed"); process.exitCode = 1; });
