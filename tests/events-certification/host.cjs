// Loopback-only host for the compiled B2C and the actual Express application.
"use strict";
const path = require("node:path");
const fs = require("node:fs");
const {randomUUID, randomBytes} = require("node:crypto");
const api = path.resolve(__dirname, "../../functions/api");
const express = require(require.resolve("express", {paths:[api]}));
const rest = new URL(process.env.SUPABASE_URL);
const origin = process.env.B2C_BASE_URL;
const cfg = JSON.parse(fs.readFileSync(process.env.CERT_LAB_CONFIG));
if (rest.hostname !== "127.0.0.1" || rest.protocol !== "http:" ||
    origin !== "http://127.0.0.1:" + cfg.port || process.env.NODE_ENV !== "test" ||
    process.env.ACCESS_FULFILLMENT_WORKER_ENABLED !== "false" || process.env.EMAIL_ENABLED !== "false") throw Error("Invalid lab");
const sessions = new Map();
const native = global.fetch;
const stats = { provider:0, committedPrepareRepliesDropped:0, proofsWithheld:0, verifiedUsers:0, deniedOutbound:0, filteredBeforeLimit:false };
global.fetch = async (input, options = {}) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const headers = new Headers(options.headers ?? (input instanceof Request ? input.headers : undefined));
  if (url.origin === rest.origin && url.pathname === "/auth/v1/user") {
    const user = sessions.get(headers.get("authorization"));
    if (!user) return Response.json({message:"invalid session"}, {status:401});
    stats.verifiedUsers++;
    return Response.json({id:user.id,email:user.email,role:"authenticated",aud:"authenticated",
      app_metadata:{provider:"email"},user_metadata:{},created_at:"2026-01-01T00:00:00Z"});
  }
  if (url.origin === rest.origin && url.pathname.startsWith("/rest/v1/")) {
    const to = new URL(url.pathname.slice(8)+url.search, rest);
    if (to.pathname==="/events" && to.searchParams.get("limit")==="100")
      stats.filteredBeforeLimit = to.searchParams.get("slug")==="neq.certificacion-pago-ocasional";
    const response = await native(input instanceof Request ? new Request(to,input) : to, {...options, redirect:"error"});
    if (!response.ok && to.pathname.startsWith("/rpc/")) {
      const err = await response.clone().json().catch(()=>({}));
      console.warn("lab-rpc", to.pathname, response.status, String(err.code).slice(0,12));
    }
    const fault = cfg.fault;
    if (response.ok && fs.existsSync(fault)) {
      const mode = fs.readFileSync(fault,"utf8");
      if (mode === "lost-prepare" && to.pathname.endsWith("/prepare_event_certification_dispatch")) {
        fs.unlinkSync(fault); stats.committedPrepareRepliesDropped++;
        throw Error("Synthetic reply loss after commit");
      }
      if (mode === "missing-proof" && to.pathname.endsWith("/read_event_certification_origin")) {
        stats.proofsWithheld++;
        return Response.json(null);
      }
    }
    return response;
  }
  if (url.href === "https://vpos.infonet.com.py:8888/vpos/api/0.3/single_buy" && options.method === "POST") {
    const wire = JSON.parse(options.body);
    if (wire.public_key !== process.env.BANCARD_PUBLIC_KEY || wire.operation?.amount !== "5000.00" ||
        wire.operation.currency !== "PYG" || /test_client/.test(options.body)) throw Error("Wrong synthetic purchase");
    stats.provider++;
    return Response.json({status:"success",process_id:"synthetic-"+randomUUID()});
  }
  stats.deniedOutbound++;
  throw Error("Network disabled");
};
const {app} = require(path.join(api,"dist/server.js"));
const host = express();
host.disable("x-powered-by");
host.use((req,res,next)=>{
  if (req.get("host") !== "127.0.0.1:"+cfg.port || (req.get("origin") && req.get("origin") !== origin))
    return res.sendStatus(403);
  res.set("Content-Security-Policy","default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; frame-src 'self'; object-src 'none'; form-action 'self'; base-uri 'self'");
  next();
});
host.post("/auth/v1/token", express.json(), (req,res)=>{
  const user = cfg.users.find(x=>x.email===req.body?.email);
  res.set("Cache-Control","no-store");
  if (!user || req.body?.password!==cfg.password || req.query.grant_type!=="password" ||
      req.get("apikey")!=="sb_publishable_synthetic_only") return res.sendStatus(401);
  const token = randomBytes(32).toString("hex"); sessions.set("Bearer "+token,user);
  res.json({access_token:token,token_type:"bearer",expires_in:3600});
});
host.get("/__lab/stats", (_req,res)=>res.json(stats));
host.get("/__lab/sdk.js", (_req,res)=>res.type("application/javascript").send(
  "window.Bancard={Checkout:{createForm:function(id){document.getElementById(id).textContent='Formulario de pago inerte. Laboratorio local.'}}};"));
host.use("/api", (req,res,next)=>{
  const allowed = req.method==="GET" && (req.path==="/health" || /^\/events\/catalog(?:\/[a-z0-9-]+)?$/.test(req.path) || req.path==="/payments/access/status")
    || req.method==="POST" && ["/payments/access/bancard/single-buy","/payments/bancard/confirm"].includes(req.path);
  if (!allowed) return res.sendStatus(404);
  next();
}, app);
host.use(express.static(cfg.dist));
host.listen(cfg.port,"127.0.0.1");
