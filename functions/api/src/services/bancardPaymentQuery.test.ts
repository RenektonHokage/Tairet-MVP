import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { queryExistingBancardPayment, reconcileExistingBancardPayment, type QueryTarget } from "./bancardPaymentQuery";

const env = { BANCARD_ENVIRONMENT: "staging", BANCARD_BASE_URL: "https://vpos.infonet.com.py:8888",
  BANCARD_PUBLIC_KEY: "synthetic-query-merchant", BANCARD_PRIVATE_KEY: "synthetic-query-only", BANCARD_HTTP_TIMEOUT_MS: "2000" };
const t: QueryTarget = { order_id: randomUUID(), payment_attempt_id: randomUUID(), shop_process_id: "480001",
  environment: "staging", merchant_sha256: createHash("sha256").update(env.BANCARD_PUBLIC_KEY).digest("hex"), amount: "5000.00", currency:"PYG" };
const token = createHash("md5").update(env.BANCARD_PRIVATE_KEY+t.shop_process_id+"get_confirmation").digest("hex");
const responseToken = "ba".repeat(16);
assert.notEqual(responseToken, token);
const fields = { token:responseToken, shop_process_id:t.shop_process_id, amount:t.amount, currency:"PYG", response:"S", response_code:"00",
  ticket_number:"100000000000001", authorization_number:"S12345" };
function transport(body: string, status=200): typeof fetch {
  return async (url,init) => {
    assert.equal(String(url),"https://vpos.infonet.com.py:8888/vpos/api/0.3/single_buy/confirmations");
    assert.equal(init?.method,"POST");assert.equal(init?.redirect,"error");assert.ok(init?.signal);
    assert.deepEqual(JSON.parse(String(init?.body)),{public_key:env.BANCARD_PUBLIC_KEY,operation:{token,shop_process_id:t.shop_process_id}});
    return new Response(body,{status});
  };
}
function lookup(confirmation: unknown,extra:Record<string,unknown>={}) {
  return queryExistingBancardPayment(t,env,transport(JSON.stringify({status:"success",confirmation,...extra})));
}
test("authenticated query uses only its own signer, fixed origin and the minimal projection",async()=>{
  const r=await lookup({...fields,security_information:{customer_ip:"do-not-store"},extra_attributes:{private:"not-exported"}});
  assert.deepEqual(r,{kind:"approval",http:200,shop:"480001",amount:"5000.00",currency:"PYG",response:"S",code:"00",
    ticket:fields.ticket_number,authorization:fields.authorization_number});
  for(const k of ["token","private","ip"])assert.ok(!JSON.stringify(r).includes(k));
});
test("technical success, absent confirmation, conflicts and unreliable bank results stay distinguishable",async()=>{
  for(const [payload,kind] of [
    [null,"no_confirmation"],[{},"unverified_token"],
    [{...fields,shop_process_id:"480002"},"reference_mismatch"],[{...fields,amount:"4999.99"},"financial_mismatch"],
    [{...fields,currency:"USD"},"financial_mismatch"],[{...fields,response:"N"},"inconclusive"],
    [{...fields,response_code:"99"},"inconclusive"],[{...fields,ticket_number:undefined},"inconclusive"],
    [{...fields,amount:undefined},"invalid_response"],[{...fields,amount:"5000.001"},"invalid_response"],
  ] as const)assert.equal((await lookup(payload)).kind,kind);
  for(const response of ["S","N"])for(const code of ["05","12","15","51"])
    assert.equal((await lookup({...fields,response,response_code:code,authorization_number:null})).kind,"decline");
  assert.equal((await lookup(fields,{messages:[{key:"InvalidTokenError",level:"error"}]})).kind,"inconclusive");
});
test("all manual error keys retain a safe classification without disclosure or rollback",async()=>{
  for(const key of ["BuyNotFoundError","PaymentNotFoundError","AlreadyRollbackedError","InvalidJsonError","UnauthorizedOperationError",
    "ApplicationNotFoundError","InvalidPublicKeyError","InvalidTokenError","InvalidOperationError","private-unexpected-message"]){
    const r=await queryExistingBancardPayment(t,env,transport(JSON.stringify({status:"error",messages:[{key,level:"error",dsc:"private-body"}]})));
    assert.equal(r.kind,key==="AlreadyRollbackedError"?"rollback_reported":key==="BuyNotFoundError"||key==="PaymentNotFoundError"?"no_confirmation":"provider_error");
    assert.ok(!JSON.stringify(r).includes("private"));
  }
});
test("amount and reference use JSON lexical forms, reject precision loss, duplicates and oversize bodies",async()=>{
  const txt=JSON.stringify({status:"success",confirmation:fields});
  for(const [replacement,kind] of [["5000.00","approval"],["5000.00000000000001","invalid_response"],["5e3","invalid_response"]] as const){
    const r=await queryExistingBancardPayment(t,env,transport(txt.replace('"5000.00"',replacement)));assert.equal(r.kind,kind);
  }
  assert.equal((await queryExistingBancardPayment(t,env,transport(txt.replace('"5000.00"','"4999.00","amount":"5000.00"')))).kind,"invalid_response");
  assert.equal((await queryExistingBancardPayment(t,env,transport(" ".repeat(65537)))).kind,"invalid_response");
  assert.equal((await queryExistingBancardPayment(t,env,transport("bad"))).kind,"invalid_response");
  assert.equal((await queryExistingBancardPayment(t,env,transport("",503))).kind,"http_error");
});
test("environment, merchant, verified TLS and endpoint drift prevent any provider call",async()=>{
  let calls=0;const none:typeof fetch=async()=>{calls++;throw Error("no");};
  for(const extra of [{BANCARD_ENVIRONMENT:"production"},{BANCARD_PUBLIC_KEY:"different"},{BANCARD_BASE_URL:"https://other.invalid"},
    {BANCARD_PRIVATE_KEY:""},{NODE_TLS_REJECT_UNAUTHORIZED:"0"}]){
    assert.equal((await queryExistingBancardPayment(t,{...env,...extra},none)).kind,"binding_mismatch");
  }assert.equal(calls,0);
});
test("network error and timeout are never retried",async()=>{
  let calls=0;const failed=await queryExistingBancardPayment(t,env,async()=>{calls++;throw Error("private");});
  const timed=await queryExistingBancardPayment(t,{...env,BANCARD_HTTP_TIMEOUT_MS:"5"},async(_url,init)=>{calls++;
    return new Promise<Response>((_,reject)=>{const timer=setTimeout(()=>reject(Error("late")),100);
      init?.signal?.addEventListener("abort",()=>{clearTimeout(timer);reject(Error("abort"));},{once:true});});});
  assert.equal(failed.kind,"network_error");assert.equal(timed.kind,"timeout");assert.equal(calls,2);
});
test("unknown commit uses only an identity-bound readback, or returns uncertainty",async()=>{
  for(const lost of [true,false]){
    let calls=0,writes=0,reads=0;let stored:unknown;
    const traces: unknown[] = [];
    const observationId=randomUUID(),dispatchId=randomUUID();
    const result=await reconcileExistingBancardPayment(t.order_id,t.payment_attempt_id,{env,observationId,dispatchId,
      fetch:async(...args)=>{calls++;return transport(JSON.stringify({status:"success",confirmation:fields}))(...args);},
      onClassified: event => {
        traces.push(event);
        if (lost) throw Error("telemetry unavailable");
      },
      rpc:async(name,args)=>{
        if(name==="read_access_bancard_query_dispatch_ready")return {data:{state:"available",observation_id:observationId},error:null};
        if(name==="consume_access_bancard_query_dispatch")return {data:{state:"consumed",target:t,observation_id:observationId,
          dispatch_id:dispatchId,handoff:randomUUID(),start_before:new Date(Date.now()+60000).toISOString()},error:null};
        if(name==="begin_access_bancard_query_http")return {data:{state:"sender_entered",observation_id:observationId,dispatch_id:dispatchId,target:t},error:null};
        if(name==="record_access_bancard_query_observation"){writes++;stored={source:"query",observation_id:args.p_observation_id,
          target:t,observation:args.p_observation,financial:"approved",replay:true};throw Error("lost ack");}
        reads++;return {data:lost?null:stored,error:null};
      }});
    assert.deepEqual(traces,[{observationId, criterion:"https_correlated_v1", observed:"approval"}]);
    assert.deepEqual([calls,writes,reads],[1,1,1]);assert.equal(result.status,lost?"unknown_after_write":"recorded");
  }
});

test("token diagnostic uses the same response and returns only one safe label",async()=>{
  for(const [value,diagnostic] of [[undefined,"missing"],[null,"invalid_format"],["","invalid_format"],["not-hex","invalid_format"],
    [123,"invalid_format"],["a".repeat(31),"invalid_format"]] as const){
    let calls=0;const body=JSON.stringify({status:"success",confirmation:{...fields,token:value,security_information:{secret:"excluded-test-data"}}});
    const r=await queryExistingBancardPayment(t,env,async(...args)=>{calls++;return transport(body)(...args);});
    assert.equal(calls,1);assert.deepEqual(r,{kind:"unverified_token",http:200,token_diagnostic:diagnostic});
  }
  const projected=await lookup(fields);
  assert.equal(projected.kind, "approval");
  for (const value of [token, token.toUpperCase(), "0".repeat(32), responseToken.toUpperCase()]) {
    assert.deepEqual(await lookup({...fields,token:value}), projected);
  }
  assert.equal(JSON.stringify(projected).includes(responseToken), false);
});
test("an absent UUID observation, missing dispatch and an uncertain claim cannot launch the sender",async()=>{
  let http=0,started=0;const names:string[]=[];const observationId=randomUUID(),dispatchId=randomUUID();
  const deps={observationId,env,fetch:async()=>{http++;throw Error("forbidden");},
    rpc:async(name:string)=>{names.push(name);if(name==="read_access_bancard_query_dispatch_ready")return {data:{state:"available",observation_id:observationId},error:null};
      if(name==="consume_access_bancard_query_dispatch")throw Error("lost claim acknowledgement");
      return {data:null,error:null};}};
  const plain=await reconcileExistingBancardPayment(t.order_id,t.payment_attempt_id,deps);
  const uncertain=await reconcileExistingBancardPayment(t.order_id,t.payment_attempt_id,{...deps,dispatchId},async()=>{started++;throw Error("forbidden");});
  assert.equal(plain.status,"observation_not_persisted");assert.equal(uncertain.status,plain.status);
  assert.deepEqual(names,["read_access_bancard_query_observation","read_access_bancard_query_dispatch_ready","consume_access_bancard_query_dispatch","read_access_bancard_query_observation"]);
  assert.deepEqual([started,http],[0,0]);
});

test("historical mismatch is read verbatim without a new classification or provider request", async () => {
  const observationId=randomUUID();
  const names: string[]=[];
  const oldReceipt={source:"query",observation_id:observationId,target:t,
    observation:{kind:"unverified_token",http:200,token_diagnostic:"mismatch"},financial:"unchanged",replay:true};
  const read=await reconcileExistingBancardPayment(t.order_id,t.payment_attempt_id,{
    observationId,
    onClassified: () => assert.fail("historical read emitted a fresh classification"),
    fetch: async () => assert.fail("historical read attempted transport"),
    rpc: async (name) => { names.push(name);return {data:oldReceipt,error:null}; },
  });
  assert.deepEqual(names,["read_access_bancard_query_observation"]);
  assert.deepEqual(read,{status:"recorded",observationId,observed:"unverified_token",financial:"unchanged",replay:true,tokenDiagnostic:"mismatch"});
});
