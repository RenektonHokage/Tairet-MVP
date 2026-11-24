import assert from "node:assert/strict";
import { EventsCheckoutSession, type EventCheckoutRequest, type EventCheckoutSessionDependencies } from "../../../apps/web-b2c/src/lib/eventsCheckoutSession";
import type { AccessPublicStatusFetchResult, AccessPublicStatusOrder } from "../../../apps/web-b2c/src/lib/accessPublicStatus";
import type { AccessBancardSingleBuySuccess } from "../../../apps/web-b2c/src/lib/accessPayments";

const eventId="11111111-1111-4111-8111-111111111111";
const ref="acc_"+"a".repeat(32), nextRef="acc_"+"b".repeat(32);
const request:EventCheckoutRequest={source_type:"event",event_id:eventId,local_id:null,access_date:"2026-11-01",
 buyer:{name:"Synthetic",last_name:"Test",email:"synthetic@example.test",phone:"000",document:"TEST"},
 items:[{access_ticket_type_id:"22222222-2222-4222-8222-222222222222",quantity:1}],idempotency_key:"original-key-0001"};
const success=(public_ref=ref):AccessBancardSingleBuySuccess=>({ok:true,public_ref,expires_at:"2099-01-01T00:00:00Z",amount_gs:5000,currency:"PYG",provider_amount_text:"5000.00",provider:"bancard",provider_operation:"single_buy",shop_process_id:"1",process_id:"synthetic",iframe:{public_key:"synthetic",process_id:"synthetic"}});
const order=(status:AccessPublicStatusOrder["status"]="paid",issuance:AccessPublicStatusOrder["fulfillment"]["status"]="issued",email:AccessPublicStatusOrder["email"]["status"]="sent"):AccessPublicStatusOrder=>({
 ref,status,source_type:"event",access_date:request.access_date,amount_gs:5000,currency:"PYG",expires_at:null,
 fulfillment:{status:issuance},email:{status:email},venue_name:"Synthetic",
});
function storage(initial?:unknown){
 const map=new Map<string,string>();if(initial!==undefined)map.set("events-checkout-v1:"+eventId,JSON.stringify(initial));
 return {getItem:(key:string)=>map.get(key)??null,setItem:(key:string,value:string)=>{map.set(key,value);},map};
}
function defer<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(r=>{resolve=r;});return {promise,resolve};}
const checks:{name:string;status:"PASS"}[]=[];
async function check(name:string,run:()=>Promise<void>|void){await run();checks.push({name,status:"PASS"});}
async function main(){
 await check("R1 request/key/date preserved with no automatic HTTP",()=>{
  let calls=0;const store=storage({request,response:success()});
  const session=new EventsCheckoutSession(eventId,store,{create:async()=>{calls++;return success();},readStatus:async()=>({kind:"not_found"}),describeError:()=>({message:"uncertain",definitiveNoDispatch:false})});
  assert.deepEqual(session.getSnapshot().attempt,{request,response:success()});assert.equal(calls,0);assert.equal(session.beginNewSelection(),false);
 });
 await check("timeout preserves same request and denies reset",async()=>{
  const store=storage();let calls=0;
  const session=new EventsCheckoutSession(eventId,store,{create:async()=>{calls++;throw Error("timeout");},readStatus:async()=>({kind:"not_found"}),describeError:()=>({message:"timeout",definitiveNoDispatch:false})});
  await session.start(request);assert.equal(calls,1);assert.equal(session.beginNewSelection(),false);
  const loaded=new EventsCheckoutSession(eventId,store,{create:async()=>success(),readStatus:async()=>({kind:"not_found"}),describeError:()=>({message:"error",definitiveNoDispatch:false})});
  assert.deepEqual(loaded.getSnapshot().attempt?.request,request);
 });
 await check("negative/uncertain public states do not authorize a new attempt",async()=>{
  let result:AccessPublicStatusFetchResult={kind:"not_found"};
  const session=new EventsCheckoutSession(eventId,storage({request,response:success()}),{create:async()=>success(),readStatus:async()=>result,describeError:()=>({message:"error",definitiveNoDispatch:false})});
  const states:AccessPublicStatusFetchResult[]=[{kind:"not_found"},
   ...(["pending_payment","cancelled","expired","manual_review"] as const).map(s=>({kind:"found" as const,order:order(s,"not_started","not_started")})),
   {kind:"found",order:order("paid","pending","not_started")},{kind:"found",order:order("paid","issued","pending")},
   {kind:"found",order:order("paid","issued","retry_scheduled")},{kind:"found",order:order("paid","manual_review","manual_review")}];
  for(const value of states){result=value;await session.checkStatus();assert.equal(session.getSnapshot().closure,null);assert.equal(session.beginNewSelection(),false);assert.equal(session.getSnapshot().attempt?.request.idempotency_key,request.idempotency_key);}
 });
 await check("failed status query preserves recovery",async()=>{
  const session=new EventsCheckoutSession(eventId,storage({request,response:success()}),{create:async()=>success(),readStatus:async()=>{throw Error("HTTP500");},describeError:()=>({message:"error",definitiveNoDispatch:false})});
  await session.checkStatus();assert.equal(session.beginNewSelection(),false);assert.equal(session.getSnapshot().attempt?.response?.public_ref,ref);
 });
 await check("delivered result permits only explicit new selection and preserves prior ref",async()=>{
  const store=storage({request,response:success()});let calls=0;
  const session=new EventsCheckoutSession(eventId,store,{create:async()=>{calls++;return success(nextRef);},readStatus:async()=>({kind:"found",order:order()}),describeError:()=>({message:"error",definitiveNoDispatch:false})});
  await session.checkStatus();assert.equal(session.getSnapshot().closure,"delivered");assert.equal(calls,0);
  assert.equal(session.beginNewSelection(),true);assert.equal(calls,0);assert.equal(session.getSnapshot().previousRef,ref);
  assert(!store.getItem(session.key)?.includes("synthetic@example.test"));
  await session.start({...request,idempotency_key:"new-user-submit-key"});
  assert.equal(calls,1);assert.equal(session.getSnapshot().previousRef,ref);assert.equal(session.getSnapshot().attempt?.response?.public_ref,nextRef);
 });
 await check("late old status cannot replace a new attempt",async()=>{
  const old=defer<AccessPublicStatusFetchResult>(),latest=defer<AccessPublicStatusFetchResult>();let reads=0;
  const session=new EventsCheckoutSession(eventId,storage({request,response:success()}),{create:async()=>success(nextRef),readStatus:()=>++reads===1?old.promise:latest.promise,describeError:()=>({message:"error",definitiveNoDispatch:false})});
  const first=session.checkStatus(),second=session.checkStatus();latest.resolve({kind:"found",order:order()});await second;
  assert.equal(session.beginNewSelection(),true);await session.start({...request,idempotency_key:"new-user-submit-key"});
  const before=session.getSnapshot();old.resolve({kind:"found",order:order("manual_review","not_started","not_started")});await first;
  assert.deepEqual(session.getSnapshot(),before);
 });
 await check("exact no-dispatch proof permits an explicit exit without inventing a ref",async()=>{
  const session=new EventsCheckoutSession(eventId,storage(),{create:async()=>{throw Error("conclusive");},readStatus:async()=>({kind:"not_found"}),describeError:()=>({message:"expired before dispatch",definitiveNoDispatch:true})});
  await session.start(request);assert.equal(session.getSnapshot().closure,"never_dispatched");assert.equal(session.beginNewSelection(),true);assert.equal(session.getSnapshot().previousRef,null);
 });
 await check("storage failure and corrupt saved attempt never cause a new HTTP",async()=>{
  let calls=0;const dependencies:EventCheckoutSessionDependencies={create:async()=>{calls++;return success();},readStatus:async()=>({kind:"not_found"}),describeError:()=>({message:"error",definitiveNoDispatch:false})};
  const session=new EventsCheckoutSession(eventId,{getItem:()=>null,setItem:()=>{throw Error("storage unavailable");}},dependencies);
  await session.start(request);assert.equal(calls,0);
  const corrupt=new EventsCheckoutSession(eventId,{getItem:()=>"{broken",setItem:()=>{}},dependencies);
  await corrupt.start(request);assert.equal(calls,0);assert.equal(corrupt.getSnapshot().blocked,true);
 });
 console.log(JSON.stringify({suite:"eventsCheckoutSession",checks}));
}
void main().catch(error=>{console.error(error);process.exitCode=1;});
