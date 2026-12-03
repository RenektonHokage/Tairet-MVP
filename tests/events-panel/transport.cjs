"use strict";
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createServer } = require("node:http");
const { createRequire } = require("node:module");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const src = path.resolve(__dirname,"../../functions/api");
const apiRequire = createRequire(path.join(src,"package.json"));
const XLSX = apiRequire("xlsx");

async function run() {
  let input = "";
  for await (const chunk of process.stdin) input += chunk;
  const s = JSON.parse(input);
  const rest = new URL(process.env.SUPABASE_URL);
  assert(rest.hostname === "127.0.0.1" && rest.protocol === "http:");
  const realFetch = global.fetch;
  const users = { "lab-owner": s.ownerId, "lab-staff": s.staffId, "lab-other": s.otherOwnerId };
  // Substitute only the external identity service and Supabase's /rest/v1 mount.
  // Role resolution, RLS/SQL privileges, the SDK and application routers all run normally.
  global.fetch = async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    assert.equal(url.origin,rest.origin,"unexpected outbound destination");
    if (url.pathname === "/auth/v1/user") {
      const user = users[(req.headers.get("authorization") || "").replace(/^Bearer /,"")];
      return Response.json(user ? { id:user, aud:"authenticated", role:"authenticated" } : { error:"invalid session" },
        { status:user ? 200 : 401 });
    }
    assert(url.pathname.startsWith("/rest/v1/"),"unexpected outbound path");
    url.pathname = url.pathname.slice("/rest/v1".length);
    const options = { method:req.method, headers:req.headers, redirect:"error" };
    if (!["GET","HEAD"].includes(req.method)) options.body=await req.arrayBuffer();
    return realFetch(url,options);
  };
  const { app } = require(path.join(src,"dist/server.js"));
  const server = createServer(app).listen(0,"127.0.0.1");
  await once(server,"listening");
  const base = "http://127.0.0.1:"+server.address().port+"/panel/events/"+s.eventId;
  const scope = base+"/canonical";
  const results = {};
  async function request(route,role,body,status=200,baseURL=scope) {
    const headers = role ? { Authorization:"Bearer lab-"+role } : {};
    if (body !== undefined) headers["Content-Type"]="application/json";
    const res=await realFetch(baseURL+route,{method:body===undefined?"GET":"POST",headers,
      ...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:"error"});
    if (res.status!==status) {
      let code="";
      try { const e=await res.json(); if(typeof e.error==="string" && /^[a-z_]+$/.test(e.error)) code=e.error; } catch {}
      throw new Error("Unexpected "+res.status+" for "+route.split("?")[0]+"; expected "+status+" "+code);
    }
    return res;
  }
  try {
    await request("/summary",null,{},401);
    await request("/summary","other",{},403);
    for (const r of ["/summary","/sales/search","/sales/export","/sales/"+s.orderId+"/detail","/entries/export","/orders/"+s.orderId+"/email-resends"])
      await request(r,"staff",{},403);
    for(const r of ["/summary","/entries","/ticket-types","/activity"]) await request(r,"staff",undefined,403,base);
    await request("/entries/"+randomUUID()+"/send-email","staff",{},403,base);
    await request("/summary","owner",{eventId:s.eventId},400);
    await request("/sales/search?search=001234","owner",{},400);
    results.owner_staff_and_event_scope=true;

    const saleFilters={batchCode:"B",search:"001234"};
    const salePage=await (await request("/sales/search","owner",{filters:saleFilters})).json();
    assert.equal(salePage.orders.length,1);const row=salePage.orders[0];
    assert.equal(row.orderTotalGs,"12000");assert.equal(row.filteredSubtotalGs,"7000");
    assert.equal(row.recognizedGrossGs,"7000");assert.equal(row.items.length,1);
    assert.equal(row.paymentClass,"recognized");
    assert(!Object.hasOwn(row,"latestAttemptStatus"));
    const order=await (await request("/sales/"+s.orderId+"/detail","owner",{filters:saleFilters})).json();
    assert.equal(order.order.orderId,s.orderId);
    await request("/sales/"+randomUUID()+"/detail","owner",{},404);
    const summary=await (await request("/summary","owner",{filters:saleFilters})).json();
    assert.equal(summary.metrics.grossGs,salePage.totals.grossGs);
    assert.equal(summary.metrics.soldAccesses,"1");assert.equal(summary.distribution.length,1);
    const page1=await (await request("/sales/search","owner",{limit:1})).json();
    assert.equal(page1.orders.length,1);assert(page1.nextCursor);assert.equal(page1.totals.paidOrders,"2");
    const page2=await (await request("/sales/search","owner",{limit:1,cursor:page1.nextCursor})).json();
    assert.notEqual(page1.orders[0].orderId,page2.orders[0].orderId);assert.equal(page2.nextCursor,null);
    await request("/sales/search","owner",{filters:saleFilters,cursor:page1.nextCursor},400);
    results.sales_summary_filters_and_cursor=true;

    const salesFile=await request("/sales/export","owner",{filters:saleFilters});
    assert(salesFile.headers.get("content-type").includes("spreadsheetml"));
    const book=XLSX.read(Buffer.from(await salesFile.arrayBuffer()),{type:"buffer"});
    assert.deepEqual(book.SheetNames,["Órdenes","Ítems","Totales"]);
    const rows=ws=>XLSX.utils.sheet_to_json(ws,{header:1});
    const orders=rows(book.Sheets["Órdenes"]),items=rows(book.Sheets["Ítems"]),totals=rows(book.Sheets.Totales);
    assert.equal(orders[1][orders[0].indexOf("Total de la compra")],12000);
    assert.equal(orders[1][orders[0].indexOf("Subtotal de ítems filtrados")],7000);
    assert.equal(items.length,2);assert.equal(items[1][0],row.publicRef);
    assert.equal(totals[1][1],Number(summary.metrics.grossGs));
    assert.equal(book.Sheets["Órdenes"].D2.t,"s");assert.equal(book.Sheets["Órdenes"].D2.f,undefined);
    assert.equal(book.Sheets["Órdenes"].F2.t,"s");assert.equal(book.Sheets["Órdenes"].F2.v,"001234");
    const full=XLSX.read(Buffer.from(await (await request("/sales/export","owner",{})).arrayBuffer()),{type:"buffer"});
    assert.equal(rows(full.Sheets["Órdenes"]).length,3);assert.equal(rows(full.Sheets["Ítems"]).length,4);
    results.excel_complete_reconciled_and_literal=true;

    const entries=await (await request("/entries/search","staff",{document:"001234",limit:20})).json();
    assert.equal(entries.items.length,5);assert(entries.items.every(i=>i.buyer===null && !("document" in i.registered)));
    assert(!JSON.stringify(entries).includes("001234"));assert(!JSON.stringify(entries).includes("panel@example.invalid"));
    const entryBook=XLSX.read(Buffer.from(await (await request("/entries/export","owner",{document:"001234"})).arrayBuffer()),{type:"buffer"});
    const erows=rows(entryBook.Sheets.Entradas);assert.equal(erows.length,6);
    assert.equal(entryBook.Sheets.Entradas.I2.t,"s");assert.equal(entryBook.Sheets.Entradas.I2.v,"001234");
    const before=await (await request("/checkin/count","staff")).json();assert.equal(before.usedCount,"0");
    const chosen = entries.items.find(i => i.orderPublicRef === s.publicRef).entryId;
    const first=await (await request("/checkin/manual","staff",{entryId:chosen})).json();
    const second=await (await request("/checkin/manual","staff",{entryId:chosen})).json();
    assert.equal(first.result.outcome,"checked_in");assert.equal(second.result.outcome,"already_used");
    assert.equal(first.result.checkedInAt,second.result.checkedInAt);assert.equal(first.firstUseMethod,"manual");
    const after=await (await request("/checkin/count","owner")).json();assert.equal(after.usedCount,"1");
    results.explicit_entry_selection_and_single_consumption=true;

    const staff=await (await request("/activity","staff")).json();
    assert.deepEqual(new Set(staff.filters.categories),new Set(["issuance","gate"]));
    assert.deepEqual(new Set(staff.filters.sources),new Set(["M053_CORE","ACCESS_ENTRY"]));
    assert(staff.items.length>0 && staff.items.every(i=>["SYSTEM_ISSUANCE_COMPLETED","SYSTEM_REPAIR_COMPLETED","FIRST_CHECKIN"].includes(i.action)));
    await request("/activity?action=SYSTEM_PAYMENT_APPROVED","staff",undefined,403);
    const owner=await (await request("/activity?action=SYSTEM_PAYMENT_APPROVED","owner")).json();
    assert.equal(owner.pagination.total,2);
    const beforeEmail=await (await request("/orders/"+s.firstEmailPendingOrder+"/email-resends","owner",{requestId:randomUUID()},409)).json();
    assert.equal(beforeEmail.error,"first_delivery_unavailable");
    await request("/orders/"+s.orderId+"/email-resends","owner",{requestId:randomUUID(),recipient:"invalid@example.invalid"},400);
    const requestId=randomUUID(), resendRoute="/orders/"+s.orderId+"/email-resends";
    const accepted=await (await request(resendRoute,"owner",{requestId},202)).json();
    assert.deepEqual(accepted,{status:"requested",requestId,eligibleCount:2});
    assert.deepEqual(await (await request(resendRoute,"owner",{requestId},202)).json(),accepted);
    const history=await (await request("/activity?action=EMAIL_RESEND_REQUESTED","owner")).json();
    assert.equal(history.pagination.total,1);
    assert.equal(history.items[0].source,"EVENTS_PANEL_RESEND");
    assert.deepEqual(history.items[0].metadata,{});
    await request("/activity?action=EMAIL_RESEND_REQUESTED","staff",undefined,403);
    results.activity_role_and_resend_boundary=true;
  } finally {
    server.close();server.closeAllConnections();await once(server,"close");
    global.fetch=realFetch;
  }
  process.stdout.write("PANEL_RESULT "+JSON.stringify(results)+"\n");
}
run().catch(err=>{console.error(err.stack);process.exitCode=1;});
