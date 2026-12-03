// Exercise the production worker and message builder. The DB transport is local libpq/psql;
// the only provider implementation is an in-memory counter. Never emit a message or QR.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { createRequire } = require("node:module");
const path = require("node:path");
const api = createRequire(path.resolve(__dirname, "../../functions/api/package.json"));
api("tsx/cjs");
const { createAccessFulfillmentClient, parseFulfillmentBatchResponse, ACCESS_FULFILLMENT_RPC } = api("./src/services/accessFulfillment.ts");
const { createAccessEmailMessageDataSupabaseReader, ACCESS_EMAIL_MESSAGE_DATA_SELECT } = api("./src/services/accessEmailMessageDataSupabase.ts");
const { loadAccessEmailMessageData } = api("./src/services/accessEmailMessageData.ts");
const { buildAccessEntriesEmailMessage } = api("./src/services/accessEmailMessage.ts");
const { createAccessFulfillmentWorker } = api("./src/workers/accessFulfillmentWorker.ts");
assert.equal(process.env.PGHOST, "127.0.0.1");
assert.match(process.env.PGDATABASE, /^ev15_[a-z0-9_]+$/);
const permittedTables = { access_orders: "order", access_order_fulfillment_authorizations: "authorization",
  access_order_items: "orderItems", access_entries: "entries", locals: "local", events: "event" };
function query(sql) {
  const r = spawnSync(process.env.EVENTS_LAB_PSQL, ["-X", "-qAt", "-w", "-v", "ON_ERROR_STOP=1"], {
    env: process.env, encoding: "utf8", input: "SET ROLE service_role; SET search_path=public,extensions;\n"+sql+";\n", timeout: 8000,
  });
  if (r.status !== 0) throw new Error("Synthetic PostgreSQL rejected the worker call: " +
    String(r.stderr).split("\n").find(l => l.startsWith("ERROR:"))?.replace(/['"][^'"]*['"]/g, "<value>").slice(0,125));
  return JSON.parse(r.stdout);
}
function val(x) {
  if (x === null) return "NULL";
  if (Array.isArray(x)) return "ARRAY["+x.map(val).join(",")+"]::uuid[]";
  if (typeof x === "boolean") return x ? "TRUE" : "FALSE";
  if (typeof x === "number") { assert(Number.isSafeInteger(x)); return String(x); }
  return "'"+String(x).replaceAll("'","''")+"'";
}
const identity=query("SELECT json_build_array(current_setting('cluster_name'),current_setting('server_version_num'),host(inet_server_addr()))");
assert.deepEqual(identity,["events_transition_046bb7c519","170006","127.0.0.1"]);
const metrics={providerCalls:0, attachments:[], logs:[], claimSizes:[], accepted:false, lookupErrors:[]};
const seen=new Set();
const bad=process.argv[2]==="ambiguous";
const hook=process.argv[3] ? JSON.parse(process.argv[3]) : {};
function scanSelected() {
  const result=query("SELECT public.check_in_access_event_manually("+[hook.event,hook.actor,hook.entry].map(val).join(",")+")");
  assert.equal(result?.result?.outcome, "checked_in");
}
function lazy(fn){
  const req={abortSignal(){return this;},then(resolve,reject){
    return Promise.resolve().then(fn).then(resolve,reject);
  }};return req;
}
const transport={
  rpc(name, args) {
    assert(Object.values(ACCESS_FULFILLMENT_RPC).includes(name));
    return lazy(() => {
      try {
        if (hook.when==="beforeAdmission" && name==="admit_access_email_delivery" && args.p_resend_request_id) scanSelected();
        const params=Object.entries(args).map(([key,value])=>{
          assert.match(key,/^p_[a-z_]+$/);return key+" => "+val(value);
        });
        const data=query("SELECT public."+name+"("+params.join(",")+")");
        if (name === "claim_access_fulfillment_batch" && data.items?.some(item => item.resend)) {
          assert.equal(parseFulfillmentBatchResponse(data).kind, "malformed_response");
          assert.equal(parseFulfillmentBatchResponse(data, true).kind, "success");
        }
        if(name==="claim_access_email_delivery"&&data.ok)metrics.claimSizes.push(data.entry_count);
        return {data,error:null};
      } catch(e){ metrics.lookupErrors.push([name,e.message]); throw e; }
    });
  },
  from(table){
    assert(Object.hasOwn(permittedTables, table));
    return {select(cols){
      assert.equal(cols,ACCESS_EMAIL_MESSAGE_DATA_SELECT[permittedTables[table]]);
      const filters=[];let single=false;
      const req=lazy(()=>{
        const sql="SELECT "+cols+" FROM public."+table+" WHERE "+filters.join(" AND ");
        const data=query("SELECT coalesce(json_agg(t), '[]'::json) FROM ("+sql+") t");
        return {error:null,data:single?(data[0]??null):data};
      });
      return Object.assign(req,{eq(k,v){assert.match(k,/^(id|order_id|authorization_id)$/);filters.push(k+"="+val(v));return this;},
        maybeSingle(){single=true;return this;}});
    }};
  },
};
const reader=createAccessEmailMessageDataSupabaseReader(transport);
const { createEventResendReader }=api("./src/services/accessEventResendMessage.ts");
const worker=createAccessFulfillmentWorker({client:createAccessFulfillmentClient(transport,{includeEventResends:true}),
 config:{batchSize:10,pollIntervalMs:1000,leaseSeconds:300,concurrency:1,rpcTimeoutMs:8000,emailProviderTimeoutMs:4000,durableEmailDeliveryEnabled:true},
 generateToken:randomUUID,now:()=>performance.now(),sleep:async()=>{},
 logger:Object.fromEntries(["info","warn","error"].map(level=>[level,(event,meta)=>metrics.logs.push([event,meta?.errorCode||null])])),
 emailCapability:{
   loadResend:createEventResendReader(transport),
   load:(order,options)=>loadAccessEmailMessageData(reader,order,options),
   build:data=>buildAccessEntriesEmailMessage({...data, from:"QA <robot@example.invalid>",qrBaseUrl:"https://example.invalid"}),
   provider:{async send(req){
     if(hook.when==="afterAdmission")scanSelected();
     assert(!seen.has(req.idempotencyKey));seen.add(req.idempotencyKey);
     metrics.providerCalls++;metrics.attachments.push(req.message.attachments.length);
     return bad?{kind:"ambiguous",errorCode:"provider_timeout"}:{kind:"accepted",providerMessageId:"lab-"+randomUUID()};
   }}
 }});
worker.runOnce(new AbortController().signal).then(result=>{
  console.log(JSON.stringify({kind:result.kind,summary:result.summary,stop:result.stopReason,...metrics}));
}).catch(error=>{console.error(error.name);process.exitCode=1;});
