"use strict";
// Run against the reusable loopback lab. The QR, its PNG and the local session stay in memory.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { chromium } = require(process.env.EV_PW || "playwright");

async function run() {
  const origin = new URL(process.env.EV_GATE_ORIGIN || "http://127.0.0.1:43780");
  assert.equal(origin.hostname, "127.0.0.1");
  const sample = JSON.parse(fs.readFileSync(process.env.EV_GATE_SAMPLE, "utf8"));
  const out = process.env.EV_GATE_OUTPUT;
  fs.mkdirSync(out, {recursive:true});
  const receipt = path.join(out,"gate-browser-result.json");
  if(fs.existsSync(receipt))throw Error("Use a new output directory and check the previous local fixture result before running");
  const evidence={version:1,fixture:"synthetic reserved door entry",role:"staff",viewport:"390x844",
    auth:"local password session with real API membership",checks:[],outcome:"RUNNING"};
  const save=()=>fs.writeFileSync(receipt,JSON.stringify(evidence,null,2)+"\n");
  const mark=key=>{evidence.checks.push(key);save();};
  const browser=await chromium.launch({headless:true,executablePath:process.env.EV_CHROME||undefined,
    args:["--disable-background-networking","--disable-component-update","--no-first-run","--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream"]});
  const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,
    permissions:["camera","clipboard-read","clipboard-write"]});
  let blocked=0, mutations=0, isIntercepted=false, mocked=0, sentSensitiveUrl=false, consoleErrors=0;
  try {
    await ctx.route(/^https?:/,route=>{
      const u=new URL(route.request().url());
      if(!["localhost","127.0.0.1","[::1]"].includes(u.hostname)){blocked++; return route.abort();}
      return route.continue();
    });
    await ctx.addInitScript(()=>{
      const devices=navigator.mediaDevices;
      if(!devices)return;
      const original=devices.getUserMedia.bind(devices);
      const tracks=[];
      window.__doorTrackStates=()=>tracks.map(t=>t.readyState);
      devices.getUserMedia=async(...args)=>{const stream=await original(...args);tracks.push(...stream.getTracks());return stream;};
    });
    const page=await ctx.newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror",()=>consoleErrors++);
    page.on("request",req=>{
      const url=new URL(req.url());
      if(req.method()==="POST" && /\/checkin\/(qr|manual)$/.test(url.pathname)){
        if(isIntercepted)mocked++;else mutations++;
      }
      if([sample.search.document,sample.search.email,sample.search.phone].some(v=>url.search.includes(v)))sentSensitiveUrl=true;
    });
    const prefix="/panel/events/"+sample.eventId;
    await page.goto(new URL("/panel/login",origin).href,{waitUntil:"networkidle"});
    await page.locator("#email").fill("staff@events.test");
    await page.locator("#password").fill("Staff-Panel-Local1!");
    await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname==="/auth/v1/token" && r.status()===200),
      page.locator('form button[type="submit"]').click()]);
    await page.waitForURL(u=>u.pathname===prefix+"/checkin");
    await page.getByRole("heading",{name:"Validación de accesos"}).waitFor();
    mark("staff_login_to_checkin");
    await page.getByRole("button",{name:"Buscar entradas",exact:true}).click();
    const search=page.getByRole("searchbox");
    const row=page.locator("article.gate-match").filter({hasText:sample.entryId.slice(0,8)});
    for(const value of [sample.search.name,sample.search.lastName,sample.search.document,sample.search.email,sample.search.phone,sample.publicRef]) {
      await search.fill(value);
      await Promise.all([page.waitForResponse(r=>r.url().endsWith("/canonical/entries/search") && r.status()===200),
        page.getByRole("button",{name:"Buscar",exact:true}).click()]);
      await row.waitFor();
      const text=await row.innerText();
      assert(!text.toLowerCase().includes(sample.search.email.toLowerCase()) && !text.includes(sample.search.document) && !text.includes(sample.search.phone));
    }
    assert.equal(mutations,0);mark("six_staff_searches_without_contact_leak_or_consumption");
    await row.getByRole("button",{name:"Validar ingreso",exact:true}).click();
    const selection=page.getByRole("dialog",{name:"Confirmar ingreso manual"});
    await selection.locator("[aria-label='Entrada "+sample.entryId+"']").waitFor();
    await selection.getByRole("button",{name:"Cancelar",exact:true}).click();
    assert.equal(mutations,0);mark("manual_selection_requires_confirmation_cancel_has_no_effect");
    const [qr]=await Promise.all([
      page.waitForResponse(r=>r.url().endsWith("/entries/"+sample.entryId+"/qr")&&r.status()===200),
      row.getByRole("button",{name:"Consultar código"}).click()
    ]);
    const png=await qr.body(),dialog=page.getByRole("dialog");
    const token=await dialog.getByLabel("Código existente").inputValue();
    assert(/^[0-9a-f-]{36}$/i.test(token) && png.length>100);
    await dialog.getByRole("button",{name:"Copiar código"}).click();
    await dialog.getByText("Código copiado.",{exact:true}).waitFor();
    assert.equal(await page.evaluate(async t=>(await navigator.clipboard.readText())===t,token),true);
    assert.equal(mutations,0);
    await page.keyboard.press("Escape");mark("private_code_and_real_png_by_demand_copy_zero_uses");
    await page.getByRole("button",{name:"Cámara",exact:true}).click();
    await page.getByRole("button",{name:"Activar cámara"}).click();
    await page.getByText("Centrá el QR en el marco",{exact:true}).waitFor();
    await page.waitForFunction(()=>window.__doorTrackStates?.().some(s=>s==="live"));
    await page.getByRole("button",{name:"Imagen",exact:true}).click();
    await page.waitForFunction(()=>window.__doorTrackStates().length>0&&window.__doorTrackStates().every(s=>s==="ended"));
    assert.equal(mutations,0);mark("simulated_camera_tracks_stopped_on_method_change");
    const read=()=>page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/checkin/qr")&&r.status()===200);
    mark("single_image_gesture_started");
    const [firstResponse]=await Promise.all([read(),page.getByLabel("Leer QR desde una imagen").setInputFiles({name:"synthetic.png",mimeType:"image/png",buffer:png})]);
    const first=await firstResponse.json();
    assert(first.result?.outcome==="checked_in" && first.entryId===sample.entryId);
    await page.getByRole("heading",{name:"Ingreso confirmado",exact:true}).waitFor();
    await page.waitForFunction(()=>{const el=document.querySelector(".ev-verdict");if(!el)return false;
      const b=el.getBoundingClientRect();return b.top>=0 && b.bottom<=innerHeight+1;});
    assert.equal(mutations,1);
    await page.screenshot({path:path.join(out,"gate-mobile-first.png")});mark("image_decoded_by_zxing_one_post_first_use_result_visible");
    await page.getByRole("button",{name:"Código manual",exact:true}).click();
    await page.getByLabel("Código de ingreso o enlace").fill(token);
    const [secondResponse]=await Promise.all([read(),page.getByRole("button",{name:"Validar código",exact:true}).click()]);
    const second=await secondResponse.json();
    assert(second.result?.outcome==="already_used" && second.entryId===sample.entryId && second.result.checkedInAt===first.result.checkedInAt);
    await page.getByRole("heading",{name:"Entrada ya utilizada",exact:true}).waitFor();
    assert.equal(mutations,2);
    assert.equal(await page.getByLabel("Código de ingreso o enlace").inputValue(),"");
    await page.screenshot({path:path.join(out,"gate-mobile-duplicate.png")});mark("manual_code_duplicate_preserves_first_use_and_clears_input");
    await page.route("**/canonical/checkin/qr",route=>route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"test_unknown"})}));
    isIntercepted=true;
    await page.getByLabel("Código de ingreso o enlace").fill(randomUUID());
    await page.getByRole("button",{name:"Validar código",exact:true}).click();
    await page.getByRole("heading",{name:"Resultado sin confirmar"}).waitFor();
    await page.waitForTimeout(450);
    assert.equal(mocked,1);assert.equal(mutations,2);
    mark("inert_503_kept_uncertain_and_not_retried");
    assert.equal(blocked,0);assert.equal(sentSensitiveUrl,false);assert.equal(consoleErrors,0);
    Object.assign(evidence,{outcome:"PASS",realLoopbackConsumptionPosts:mutations,firstUses:1,duplicateAdditionalUses:0,
      preservedFirstTime:true,inertFailedRequests:mocked,externalBrowserRequests:blocked,pageErrors:consoleErrors});
  } catch(err) {
    evidence.outcome="FAILED";evidence.lastCompleted=evidence.checks.at(-1)??null;
    evidence.errorClass=err.name;evidence.realLoopbackConsumptionPosts=mutations;
    // These locations avoid persisting browser snapshots, query terms or the code.
    const line=String(err.stack||"").split("\n").find(v=>v.includes("operational_browser.cjs:"));
    evidence.failureLocation=line?.match(/operational_browser\.cjs:\d+:\d+/)?.[0]||null;
    throw Error("Door browser check failed after "+evidence.lastCompleted+" at "+evidence.failureLocation);
  } finally {await ctx.close();await browser.close();evidence.browserClosed=true;save();}
}
run().catch(e=>{console.error(e.message);process.exitCode=1;});
