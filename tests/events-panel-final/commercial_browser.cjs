"use strict";
// Exercise the organizer on the reusable synthetic edition. Only the ACK to the browser
// and its first readback are withheld. PostgreSQL, HTTP authorization, 059 and the worker run normally.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const { chromium } = require(process.env.EV_PW || "playwright");
const apiRequire = createRequire(path.resolve(__dirname, "../../functions/api/package.json"));
const XLSX = apiRequire("xlsx");

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}

async function bounded(signal, ms, message) {
  let timer;
  try {
    return await Promise.race([signal.promise,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error(message)),ms);
    })]);
  } finally { clearTimeout(timer); }
}

async function main() {
  const origin = new URL(process.env.EV_COMMERCE_ORIGIN || "http://127.0.0.1:43780");
  assert.equal(origin.hostname, "127.0.0.1");
  const out = process.env.EV_COMMERCE_OUTPUT;
  fs.mkdirSync(out, { recursive: true });
  const receipt = path.join(out, "commercial-browser-result.json");
  if (fs.existsSync(receipt)) throw Error("Este directorio ya contiene un intento. Comprobá primero su estado.");
  const result = { version: 1, origin: origin.origin, fixture: "synthetic reserved mixed purchase",
    outcome: "RUNNING", checks: [], commandPosts: 0, contactInUrl: false, externalRequests: 0, pageErrors: 0 };
  const save = () => fs.writeFileSync(receipt, JSON.stringify(result, null, 2) + "\n");
  const mark = key => { result.checks.push(key); save(); };
  save();
  const browser = await chromium.launch({ headless: true, executablePath: process.env.EV_CHROME || undefined,
    args: ["--disable-background-networking","--disable-component-update","--no-first-run"] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const releaseRead = deferred();
  const page = await ctx.newPage();
  let withholdRead = false, loseFirstAck = false, endpoint = "", auth;
  const commands = [], responseCodes = [];
  try {
    page.setDefaultTimeout(20000);
    await ctx.route(/^https?:/, route => {
      const url = new URL(route.request().url());
      if (!["localhost","127.0.0.1","[::1]"].includes(url.hostname)) {
        result.externalRequests++; return route.abort();
      }
      return route.continue();
    });
    page.on("pageerror", () => result.pageErrors++);
    page.on("request", req => {
      const url = new URL(req.url());
      if (/alba|00042001|0981000001|example\.test/i.test(url.search)) result.contactInUrl = true;
      if (url.pathname.endsWith("/canonical/sales/search") && req.method() === "POST"
          && url.hostname === "127.0.0.1" && req.headers().authorization) {
        endpoint = req.url().slice(0, -"/sales/search".length);
        auth = req.headers().authorization;
      }
    });
    await page.goto(new URL("/panel/login",origin).href);
    await page.locator("#email").fill("owner@events.test");
    await page.locator("#password").fill("Owner-Panel-Local1!");
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL("**/summary");
    const salesUrl = page.url().replace(/\/summary$/, "/sales");
    await page.getByRole("link",{name:"Ventas",exact:true}).click();
    await page.waitForURL(salesUrl);
    await page.getByRole("searchbox",{name:"Buscar compras"}).fill("Alba");
    const openSale = () => page.getByRole("button",{name:/^Ver compra acc_/});
    await openSale().waitFor();
    await page.getByRole("button",{name:"Filtros",exact:true}).click();
    await page.getByRole("combobox",{name:"Producto",exact:true}).selectOption("MIRADOR");
    const batch = page.getByRole("combobox",{name:"Tanda",exact:true});
    await batch.selectOption({label:"PRIMERA · Mirador (MIRADOR)"});
    await page.locator(".ledger-gross").getByText(/14\.000/).waitFor();
    assert.match(await page.locator(".sales-table tbody").innerText(), /19\.000/);
    assert.equal(await openSale().count(),1);
    const [download] = await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Exportar Excel"}).click()]);
    const bytes = fs.readFileSync(await download.path());
    const book = XLSX.read(bytes,{type:"buffer"});
    const records = sheet => XLSX.utils.sheet_to_json(book.Sheets[sheet]);
    const orders = records("Órdenes"), items = records("Ítems"), totals = records("Totales");
    assert.equal(orders.length,1);assert.equal(orders[0]["Total de la compra"],19000);
    assert.equal(orders[0]["Subtotal de ítems filtrados"],14000);
    assert.equal(orders[0]["Documento comprador"],"00042001");
    assert.equal(items.length,1);assert.equal(items[0].Producto,"MIRADOR");
    assert.equal(items[0]["Precio unitario PYG"],7000);assert.equal(totals[0]["Bruto reconocido PYG"],14000);
    assert(!Object.keys(orders[0]).some(k=>/intento de pago|revisión financiera|reembolso|bancard/i.test(k)));
    result.workbook = {sheets:book.SheetNames, orders:1, items:1, originalTotal:19000, matchedSubtotal:14000,
      originalUnitPrice:7000, leadingZeroDocument:true, sha256:createHash("sha256").update(bytes).digest("hex")};
    mark("recognized_filtered_sales_and_reopened_workbook");
    assert(auth && new URL(endpoint).hostname==="127.0.0.1");
    const rpc = (tail,data) => ctx.request.post(endpoint+"/"+tail,{
      headers:{authorization:auth,"content-type":"application/json"},data,maxRedirects:0
    });
    for (const tail of ["sales/search","sales/export"]) {
      const rejected = await rpc(tail,{filters:{paymentClass:"all"}});
      assert.equal(rejected.status(),400);
    }
    mark("organizer_rejects_arbitrary_payment_class_list_and_workbook");
    const firstStatus = page.waitForResponse(r=>r.url().endsWith("/email-resends/status") && r.status()===200);
    await openSale().click();
    const initial = await (await firstStatus).json();
    const order = new URL(page.url()).searchParams.get("order");
    assert.match(order,/^[0-9a-f-]{36}$/);
    assert.equal(initial.latest,null,"Reserved Alba fixture already has a resend; do not silently create another");
    assert.equal(initial.allowed,true);assert.equal(initial.firstDeliveryStatus,"sent");
    assert.equal(initial.entries.length,4);
    const status = async (requestId) => {
      const read = await rpc("orders/"+order+"/email-resends/status",requestId?{requestId}:{});
      assert.equal(read.status(),200);return read.json();
    };
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button",{name:"Solicitar reenvío"}).click();
    await dialog.getByRole("button",{name:"Confirmar solicitud"}).waitFor();
    assert.equal(await dialog.getByRole("textbox").inputValue(),"alba.entradas@example.test");
    await page.screenshot({path:path.join(out,"resend-desktop.png"),mask:[dialog.getByRole("textbox")]});
    await page.setViewportSize({width:390,height:844});
    assert(await dialog.evaluate(el=>el.getBoundingClientRect().right<=innerWidth+1));
    await page.screenshot({path:path.join(out,"resend-mobile.png"),mask:[dialog.getByRole("textbox")]});
    await page.setViewportSize({width:1440,height:900});
    mark("resend_preview_original_recipient_and_existing_entries");
    const firstCommitted = deferred(), ackDropped = deferred();
    // Hold only correlated status responses until after the tab has reloaded. No payment or mail data is replaced.
    await page.route("**/email-resends/status",async route=>{
      if (withholdRead && route.request().postDataJSON()?.requestId) {
        await releaseRead.promise;
      }
      try { await route.continue(); } catch { /* Old document's fetch was cancelled by reload. */ }
    });
    await page.route("**/email-resends",async route=>{
      const request = route.request();
      assert.equal(request.method(),"POST");
      const id = request.postDataJSON().requestId;
      commands.push(id); result.commandPosts=commands.length; save();
      const actual = await route.fetch({maxRedirects:0,maxRetries:0});
      responseCodes.push(actual.status());
      if (loseFirstAck && commands.length===1) {
        firstCommitted.resolve();
        await route.abort("connectionreset"); ackDropped.resolve();
      } else await route.fulfill({response:actual});
    });
    withholdRead=true;loseFirstAck=true;
    const button = dialog.getByRole("button",{name:"Confirmar solicitud"});
    await button.evaluate(el=>{el.click();el.click();});
    await bounded(firstCommitted,20000,"No se acreditó el primer acuse real");
    await bounded(ackDropped,10000,"No se completó la pérdida local del acuse");
    await dialog.getByText(/Consultá el estado de esta solicitud antes/).waitFor();
    assert.equal(commands.length,1);assert.equal(responseCodes[0],202);
    const kept = (p,id) => p.evaluate(v=>Object.entries(sessionStorage).some(([k,val])=>k.startsWith("tairet.events.request.") && val===v),id);
    assert(await kept(page,commands[0]));
    const registered=await status(commands[0]);
    assert.equal(registered.decision.requestId,commands[0]);assert.equal(registered.latest.requestId,commands[0]);
    mark("double_click_one_post_true_059_commit_with_lost_browser_ack");
    // A deliberate retry of that *same* identifier also exercises 059 replay.
    const [retry] = await Promise.all([
      page.waitForResponse(r=>r.url().endsWith("/email-resends") && r.status()===202),
      dialog.getByRole("button",{name:"Reintentar la misma solicitud"}).click()
    ]);
    assert.equal((await retry.json()).requestId,commands[0]);assert.equal(commands.length,2);
    assert.equal(commands[1],commands[0]);assert(await kept(page,commands[0]));
    await page.reload({waitUntil:"domcontentloaded"});
    assert(await kept(page,commands[0]));
    withholdRead=false;releaseRead.resolve();
    await page.waitForFunction(id=>!Object.entries(sessionStorage).some(([k,v])=>k.startsWith("tairet.events.request.")&&v===id),commands[0]);
    const reread=await status(commands[0]);
    assert.equal(reread.decision.requestId,commands[0]);assert.equal(reread.latest.generation,registered.latest.generation);
    assert.equal(commands.length,2);mark("same_request_id_deliberate_retry_and_durable_readback_after_refresh");
    const cutoff=Date.now()+60000;
    let final=await status(commands[0]);
    while(final.latest.state!=="accepted" && Date.now()<cutoff && ["requested","leased","claimed","admitted"].includes(final.latest.state)){
      await new Promise(resolve=>setTimeout(resolve,750));final=await status(commands[0]);
    }
    assert.equal(final.latest.state,"accepted");assert.equal(final.latest.providerOutcome,"accepted");assert.equal(final.allowed,true);
    assert.equal(final.firstDeliveryStatus,"sent");assert.equal(final.eligibleCount,initial.eligibleCount);
    await page.goto(salesUrl+"?order="+order+"&resend=1");
    await dialog.getByRole("button",{name:"Confirmar solicitud"}).waitFor();
    assert(await dialog.getByRole("button",{name:"Confirmar solicitud"}).isEnabled());
    assert.equal(commands.length,2);
    const [newResponse]=await Promise.all([
      page.waitForResponse(r=>r.url().endsWith("/email-resends")&&r.status()===202),
      dialog.getByRole("button",{name:"Confirmar solicitud"}).click()
    ]);
    const fresh = (await newResponse.json()).requestId;
    assert.equal(commands.length,3);assert.equal(fresh,commands[2]);assert.notEqual(fresh,commands[0]);
    const newStatus=await status(fresh);
    assert.equal(newStatus.latest.generation,final.latest.generation+1);
    assert.equal(newStatus.eligibleCount,initial.eligibleCount);
    mark("later_gesture_new_id_only_after_definitive_local_provider_acceptance");
    await page.goto(salesUrl);
    await page.getByRole("searchbox",{name:"Buscar compras"}).fill("Paz");
    await openSale().waitFor();await openSale().click();
    const blocked=dialog.getByRole("button",{name:"Solicitar reenvío"});
    await blocked.waitFor();assert(await blocked.isDisabled());
    await dialog.getByText(/Resultado incierto/).waitFor();
    await dialog.getByText("La obligación anterior sigue pendiente de resolución.").waitFor();
    assert.equal(commands.length,3);
    mark("ambiguous_existing_provider_outcome_blocks_new_resend");
    Object.assign(result,{outcome:"PASS",distinctRequestIds:new Set(commands).size,realCommandHttp:responseCodes,
      actualGenerations:2,firstDeliveryConserved:true,firstOriginalEligibleCount:initial.eligibleCount,
      browserLostAcks:1,heldStatusRead:true,realEmail:0,bankHttp:0});
    assert.equal(result.contactInUrl,false);assert.equal(result.externalRequests,0);assert.equal(result.pageErrors,0);
  } catch(error) {
    result.outcome="FAILED";
    result.lastCompleted=result.checks.at(-1)??null;
    result.failureLocation=String(error.stack).match(/commercial_browser\.cjs:\d+:\d+/)?.[0]??null;
    result.failureClass=error.name;
    throw Error("Prueba comercial detenida en "+result.failureLocation+" después de "+result.lastCompleted);
  } finally {
    releaseRead.resolve();await ctx.close();await browser.close();result.browserClosed=true;save();
  }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
