"use strict";
// The application still performs its actual checkout RPCs. Only the provider transport is inert.
const http = require("node:http");
const path = require("node:path");
const {randomUUID} = require("node:crypto");
const api = path.resolve(__dirname, "../../functions/api");
const resolved = name => require.resolve(name, {paths:[api]});
const express = require(resolved("express"));
const rest = new URL(process.env.SUPABASE_URL);
const scenario = process.env.EVENTS_PROFILE_SCENARIO;
const profile = process.env.BANCARD_CALLBACK_PROFILE;
if (rest.protocol !== "http:" || rest.hostname !== "127.0.0.1" ||
    !((scenario === "edition" && profile === "commercial_production")
      || (scenario === "information" && profile === "historical_staging"))) throw Error("Invalid local scenario");
const nativeFetch = globalThis.fetch;
let singleBuys = 0;
globalThis.fetch = (input, options = {}) => {
  const url = new URL(input instanceof Request ? input.url : input);
  // The SDK uses the Supabase HTTP path prefix; the native local PostgREST listens at /.
  if (url.origin === rest.origin && url.pathname.startsWith("/rest/v1/")) {
    const upstream = new URL(url.pathname.slice("/rest/v1".length) + url.search, rest);
    const response = nativeFetch(input instanceof Request ? new Request(upstream, input) : upstream, {...options, redirect:"error"});
    // Diagnostics include the local RPC name and SQLSTATE, never inputs, row contents or order references.
    if (upstream.pathname.startsWith("/rpc/")) {
      return response.then(async result => {
        if (!result.ok) {
          const code = (await result.clone().json().catch(() => ({}))).code;
          console.warn("Local RPC",upstream.pathname,result.status,/^[A-Z0-9_]{3,12}$/.test(code) ? code : "unknown");
        }
        return result;
      });
    }
    return response;
  }
  if (scenario === "edition" && url.href === "https://vpos.infonet.com.py/vpos/api/0.3/single_buy" &&
      options.method === "POST" && typeof options.body === "string") {
    const wire = JSON.parse(options.body);
    if (wire.public_key !== "profile-lab-public-edition" || wire.operation?.currency !== "PYG"
        || !/^\d+\.00$/.test(wire.operation.amount)) throw Error("Unexpected synthetic request");
    singleBuys++;
    return Promise.resolve(Response.json({status:"success",process_id:"lab-form-"+randomUUID()}));
  }
  throw Error("Outbound transport is disabled");
};
const {app} = require(path.join(api,"dist/server.js"));
const outer = express();
outer.disable("x-powered-by");
outer.get("/__profile_count", (_req,res) => res.json({inertSingleBuys:singleBuys}));
outer.use(express.json({limit:"32kb"}));
outer.use((req,res,next) => {
  const read = req.method === "GET" && (req.path === "/health"
    || /^\/events\/catalog(?:\/[a-z0-9-]+)?$/.test(req.path)
    || /^\/public\/locals(?:\/by-slug\/[a-z0-9-]+(?:\/(?:catalog|access-catalog))?)?$/.test(req.path)
    || req.path === "/payments/access/status");
  const buy = req.path === "/payments/access/bancard/single-buy" && req.method === "POST"
    && req.body?.source_type === "event" && req.body.event_id === process.env.EVENTS_PROFILE_SUBJECT;
  if (!read && !buy) return res.status(404).json({error:"outside_profile_lab"});
  next();
});
outer.use(app);
http.createServer(outer).listen(Number(process.env.EVENTS_PROFILE_API_PORT), "127.0.0.1");
