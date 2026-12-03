import assert from "node:assert/strict";
import { test } from "node:test";
process.env.NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:1";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY="local-inert-client-key";
process.env.NEXT_PUBLIC_API_URL="http://127.0.0.1:1";
test("organizer activity sends sensitive filters in JSON and keeps permitted categories typed",async()=>{
  const {getEventActivity,ACTIVITY_CATEGORIES}=await import("../../apps/web-next/lib/eventActivity");
  const {supabase}=await import("../../apps/web-next/lib/supabase");
  const session=supabase.auth.getSession,fetcher=globalThis.fetch;
  const calls:Array<{url:string;method?:string;body?:unknown}>=[];
  try {
    supabase.auth.getSession=(async()=>({data:{session:{access_token:"inert-local-token"}},error:null})) as typeof session;
    globalThis.fetch=async(input,opts)=>{calls.push({url:String(input),method:opts?.method,body:JSON.parse(String(opts?.body))});
      return Response.json({items:[],pagination:{page:2,page_size:12,total:0,total_pages:0},filters:{categories:["issuance","gate"],actions:[],sources:[]}});};
    const result=await getEventActivity("11111111-1111-4111-8111-111111111111",{category:"gate",search:"Puerta Sur"},2);
    assert.equal(calls.length,1);assert.equal(calls[0].method,"POST");assert(!calls[0].url.includes("?")&&!calls[0].url.includes("Puerta"));
    assert.deepEqual(calls[0].body,{category:"gate",search:"Puerta Sur",page:2,page_size:12,sort:"created_at_desc"});
    assert.equal(ACTIVITY_CATEGORIES.gate,"Puerta");assert.deepEqual(result.filters.categories,["issuance","gate"]);
  } finally {globalThis.fetch=fetcher;supabase.auth.getSession=session;}
});
