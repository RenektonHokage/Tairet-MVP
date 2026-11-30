import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readCanonicalEventActivity } from "./eventsCanonicalActivityRead";
import { eventsCanonicalActivityQuerySchema, eventsOrganizerActivitySearchSchema } from "../schemas/eventsCanonicalActivity";

const eventId="11111111-1111-4111-8111-111111111111", actor="22222222-2222-4222-8222-222222222222", entry="33333333-3333-4333-8333-333333333333";
const owner={eventId,authUserId:actor,role:"owner"} as const,staff={...owner,role:"staff"} as const;
const row={id:entry,eventId,created_at:"2026-11-30T10:00:00Z",category:"gate",action:"FIRST_CHECKIN",source:"ACCESS_ENTRY",entity_type:"ENTRY",message:"Ingreso confirmado",
  publicRef:"acc_"+"a".repeat(32),entryId:entry,method:"qr",metadata:{},actor:{type:"event_panel_user",role:"staff",label:"Puerta",nameSource:"current_membership"}};
const page={items:[row],filters:{categories:["issuance","gate"],actions:["SYSTEM_ISSUANCE_COMPLETED","SYSTEM_REPAIR_COMPLETED","FIRST_CHECKIN"],sources:["M053_CORE","ACCESS_ENTRY"]},
 pagination:{page:1,page_size:12,total:1,total_pages:1}};
const query=eventsOrganizerActivitySearchSchema.parse({});
function mock(data:unknown,errorCode?:string) {
  const calls:Array<{name:string;args:Record<string,unknown>}>=[];
  const client={rpc:async(name:string,args:Record<string,unknown>)=>{calls.push({name,args});return {data,error:errorCode?{code:errorCode,message:"internal-only"}:null};}} as unknown as Pick<SupabaseClient,"rpc">;
  return {client,calls};
}
test("binds actor, role, event, scope and inclusive dates to a single filtered read",async()=>{
  const {client,calls}=mock(page);
  const result=await readCanonicalEventActivity(client,staff,{...query,search:"Puerta",category:"gate",from:"2026-11-30",to:"2026-11-30"});
  assert(result.ok);assert.equal(calls.length,1);assert.equal(calls[0].name,"read_events_organizer_activity");
  assert.deepEqual([calls[0].args.p_event_id,calls[0].args.p_actor_id,calls[0].args.p_expected_role],[eventId,actor,"staff"]);
  assert.deepEqual(result.page.items[0].metadata,{});assert.equal(result.page.items[0].method,"qr");
});
test("Staff cannot search commercial or delivery facts before their count",async()=>{
  const {client,calls}=mock(page);
  for(const inp of [{category:"sale"},{action:"EMAIL_RESEND_REQUESTED"},{source:"ACCESS_ORDER"}]) {
    const result=await readCanonicalEventActivity(client,staff,eventsOrganizerActivitySearchSchema.parse(inp));
    assert(!result.ok && result.status===403);
  }
  assert.equal(calls.length,0);
});
test("rejects cross-event responses, commercial options for Staff and private fields",async()=>{
  const variants=[{...page,items:[{...row,eventId:actor}]},{...page,filters:{...page.filters,categories:["sale"]}},
    {...page,items:[{...row,metadata:{token:"must-not-be-returned"}}]},{...page,items:[row,row]},
    {...page,items:[{...row,actor:{...row.actor,authUserId:actor}}]},{...page,items:[{...row,method:null}]}];
  for(const variant of variants) assert.equal((await readCanonicalEventActivity(mock(variant).client,staff,query)).ok,false);
});
test("history reads fail closed, keep an empty response honest and suppress database diagnostics",async()=>{
  assert((await readCanonicalEventActivity(mock({...page,items:[],pagination:{page:1,page_size:12,total:0,total_pages:0}}).client,owner,query)).ok);
  for(const [code,http] of [["42501",403],["22023",400],["XX000",503]] as const){
    const v=await readCanonicalEventActivity(mock(null,code).client,owner,query);assert(!v.ok && v.status===http);assert(!JSON.stringify(v).includes("internal-only"));
  }
});
test("GET excludes sensitive search; POST rejects arbitrary scope, reversed dates and administrative diagnostics",()=>{
  assert(!eventsCanonicalActivityQuerySchema.safeParse({search:"anything"}).success);
  for(const arg of [{eventId},{actor_id:actor},{from:"2026-12-12",to:"2026-12-01"},{sort:"invalid"},{action:"SYSTEM_PAYMENT_REVIEW_OPENED"},{page_size:9999}])
    assert(!eventsOrganizerActivitySearchSchema.safeParse(arg).success);
});
