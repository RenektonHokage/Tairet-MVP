"use strict";
// The real API is the upstream. This laboratory exposes only the actual panel subtree.
const http = require("node:http");
const path = require("node:path");
const gateway = new URL(process.env.SUPABASE_URL);
if (gateway.protocol !== "http:" || gateway.hostname !== "127.0.0.1") throw new Error("Expected local gateway");
const send = globalThis.fetch;
globalThis.fetch = (input, options) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (url.origin !== gateway.origin) throw new Error("Outbound transport is disabled in this laboratory");
  return send(input, { ...options, redirect: "error" });
};
const { app } = require(path.resolve(__dirname, "../../../functions/api/dist/server.js"));
const allowed = /^\/panel\/events\/[\da-f-]{36}\/(?:me$|canonical(?:\/|$))/i;
const requestedPort = Number(process.env.EVENTS_LAB_API_PORT);
if (!Number.isInteger(requestedPort) || requestedPort<1) throw new Error("Expected laboratory port");
http.createServer((req,res)=>{
  // Legacy mutation routes, provider callbacks and checkout are outside the lab.
  const url = new URL(req.url, "http://127.0.0.1");
  if (!["GET","POST","OPTIONS","HEAD"].includes(req.method) || !(
      url.pathname === "/health" || url.pathname === "/panel/login-destination" || allowed.test(url.pathname))) {
    res.writeHead(404,{"Cache-Control":"no-store"});res.end();return;
  }
  app(req,res);
}).listen(requestedPort,"127.0.0.1");
