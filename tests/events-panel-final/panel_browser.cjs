"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require(process.env.EVENTS_PANEL_PLAYWRIGHT || "playwright");

// This runner is read-only in Events. Role changes use actual logins. The Local
// comparison and the single transport failure are explicitly controlled cases.
const base = new URL(process.env.EVENTS_PANEL_LAB_URL || "http://127.0.0.1:43780").origin;
assert.equal(new URL(base).hostname, "127.0.0.1");
const out = path.resolve(process.argv[2] || "panel-browser-evidence");
const sections = {
  summary: ["Resumen", ".ev-hero"],
  sales: ["Ventas", ".sales-table tbody tr"],
  entries: ["Entradas", ".entry-row"],
  checkin: ["Check-in", ".events-workspace button"],
  activity: ["Actividad", ".activity-timeline li"],
};
const result = { screens: [], checks: [], pageErrors: [], consoleErrors: [], outsideRequests: 0 };
const routes = [];
let step, pageInUse;
async function shot(page, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path:path.join(out, name + ".png"), animations:"disabled", timeout:15000});
  result.screens.push(name);
}
async function present(page, slug) {
  if (slug === "checkin") await page.getByRole("button", {name:"Activar cámara"}).waitFor();
  else await page.locator(sections[slug][1]).first().waitFor();
  if (slug === "summary") await page.locator(".analysis-chart svg[role=group][aria-label]").first().waitFor();
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  assert(fits, "Horizontal page overflow in " + slug);
}
async function clickNav(page, slug) {
  const menu = page.getByRole("button", {name:"Abrir menú"});
  if (await menu.isVisible()) await menu.click();
  await page.locator("aside nav").getByRole("link", { name:sections[slug][0], exact:true }).click();
  await page.waitForURL(u => u.pathname.endsWith("/" + slug));
  await present(page, slug);
}
async function login(page, role, requested="") {
  await page.goto(base + "/panel/login" + (requested ? "?next=" + encodeURIComponent(requested) : ""), {waitUntil:"networkidle"});
  await page.locator("input[type=email]").fill(role + "@events.test");
  await page.locator("input[type=password]").fill((role === "owner" ? "Owner" : "Staff") + "-Panel-Local1!");
  await page.locator("button[type=submit]").click();
}
async function logout(page) {
  const menu = page.getByRole("button", {name:"Abrir menú"});
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("button", {name:/^Cuenta de /}).click();
  await page.getByRole("button", {name:"Cerrar sesión"}).click();
  await page.waitForURL(u => u.pathname === "/panel/login");
}
async function run() {
  fs.mkdirSync(out, {recursive:true});
  const browser = await chromium.launch({headless:true, executablePath:process.env.EVENTS_PANEL_CHROME,
    args:["--disable-background-networking","--disable-component-update"]});
  try {
    const context = await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1});
    await context.route(/^https?:/, route => {
      if (new URL(route.request().url()).origin === base) return route.continue();
      result.outsideRequests++;
      return route.abort();
    });
    const page = await context.newPage();
    pageInUse = page;
    page.on("requestfailed", req => {
      const u=new URL(req.url());
      if (req.failure()?.errorText !== "net::ERR_ABORTED") (result.failedResources ||= []).push({path:u.pathname,port:u.port,reason:req.failure()?.errorText});
    });
    page.setDefaultTimeout(13000);
    page.on("pageerror", e => result.pageErrors.push(e.name + ": " + e.message.slice(0,150)));
    page.on("console", msg => {
      if (msg.type() === "error" && !/^Failed to load resource: the server responded with a status of (401|403|503)/.test(msg.text()))
        result.consoleErrors.push(msg.text().slice(0,150));
    });
    page.on("request", req => {
      const u = new URL(req.url());
      if (u.pathname.startsWith("/api/")) routes.push({path:u.pathname,query:Boolean(u.search),method:req.method()});
    });
    step="Owner and five desktop sections";
    await login(page, "owner");
    await page.waitForURL("**/summary");
    await present(page, "summary");
    const prefix = new URL(page.url()).pathname.replace(/\/summary$/, "");
    assert.deepEqual(await page.locator("aside nav a").allTextContents(), Object.values(sections).map(v=>v[0]));
    for (const slug of Object.keys(sections)) {
      if (slug !== "summary") await clickNav(page, slug);
      await shot(page, slug + "-dark-1440");
    }
    step="Owner refresh";
    await page.reload();
    await present(page, "activity");
    step="Owner back";
    await page.goBack();
    await present(page, "checkin");
    step="Owner forward";
    await page.goForward();
    await present(page, "activity");
    result.checks.push("Five Owner pages, real authenticated navigation, reload, back, forward");

    step="Activity loading, empty, controlled failure, recovery";
    const q = page.getByRole("searchbox", {name:"Buscar en actividad"});
    // Hold one genuine read to verify the loading state before releasing it to the API.
    const activity = "**/canonical/activity/search";
    let release, entered;
    const wait = new Promise(resolve => {release=resolve;});
    const reached = new Promise(resolve => {entered=resolve;});
    const delay = async route => {entered();await wait;await route.continue();};
    await page.route(activity, delay);
    await q.fill("inexistente-solo-para-verificacion");
    await Promise.race([reached,page.waitForTimeout(8000).then(()=>{throw new Error("Activity read was not issued");})]);
    await page.getByText("Cargando actividad…", {exact:true}).waitFor();
    release();
    await page.getByRole("heading", {name:"Sin actividad para estos filtros"}).waitFor();
    await page.unroute(activity, delay);
    await page.route(activity, route => route.fulfill({status:503, contentType:"application/json", body:'{"error":"lab_unavailable"}'}), {times:1});
    await page.getByRole("button", {name:"Limpiar filtros"}).click();
    await page.getByRole("alert").filter({hasText:"No se pudo cargar la actividad."}).waitFor();
    assert.equal(await page.locator(".activity-timeline li").count(),0);
    await page.getByRole("button", {name:"Reintentar"}).click();
    await present(page, "activity");
    assert(routes.filter(r=>r.path.endsWith("/activity/search")).every(r=>r.method==="POST" && !r.query));
    result.checks.push("Activity loading, real empty search, isolated 503 with no fallback, successful retry");

    step="Intermediate and mobile view, navigation focus, modal";
    await page.setViewportSize({width:960,height:900});
    await clickNav(page,"sales");
    await shot(page,"sales-dark-960");
    await page.setViewportSize({width:390,height:844});
    await page.getByRole("button", {name:"Cambiar a tema claro"}).click();
    await page.reload();
    await present(page,"sales");
    assert.equal(await page.locator(".events-workspace").getAttribute("data-theme"),"light");
    await shot(page,"sales-light-390");
    const menu = page.getByRole("button",{name:"Abrir menú"});
    await menu.click();
    await page.waitForFunction(()=>document.activeElement?.getAttribute("aria-label")==="Cerrar menú");
    assert(await page.locator(".t-mainwrap").evaluate(e=>e.inert));
    await shot(page,"navegacion-light-390");
    await page.keyboard.press("Escape");
    await page.waitForFunction(()=>document.activeElement?.getAttribute("aria-label")==="Abrir menú");
    await clickNav(page,"entries");
    await shot(page,"entries-light-390");
    const open = page.getByRole("button",{name:/^Ver ficha de /}).first();
    await open.click();
    const dialog = page.getByRole("dialog");
    await dialog.locator(".sheet-paper").waitFor();
    const footer = dialog.locator("footer");
    const actions = await footer.locator("button,a").evaluateAll(nodes => nodes.map(el => {
      const box=el.getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth + 1 && box.top >= 0 && box.bottom <= innerHeight + 1;
    }));
    assert(actions.length === 2 && actions.every(Boolean), "Closing and the recognized sale's resend control fit in the mobile footer");
    const credentialAction = dialog.getByRole("button", {name:"Ver QR y código"});
    assert.equal(await credentialAction.count(),1, "The individual QR action remains in the drawer body");
    assert.equal(await credentialAction.isEnabled(),true);
    await shot(page,"ficha-light-390");
    const close = dialog.getByRole("button",{name:"Cerrar ficha"});
    await close.focus();
    await page.keyboard.press("Tab");
    assert(await dialog.evaluate(el=>el.contains(document.activeElement)));
    await page.keyboard.press("Escape");
    assert.equal(await page.getByRole("dialog").count(),0);
    assert(await open.evaluate(el=>document.activeElement===el));
    await open.click();
    await credentialAction.scrollIntoViewIfNeeded();
    await credentialAction.click();
    const credential = page.getByRole("dialog",{name:"Código de ingreso"});
    await credential.getByRole("img",{name:"QR de esta entrada"}).waitFor();
    await page.keyboard.press("Escape");
    await dialog.locator(".sheet-paper").waitFor();
    await page.keyboard.press("Escape");
    await clickNav(page,"checkin"); await shot(page,"checkin-light-390");
    await clickNav(page,"activity"); await shot(page,"activity-light-390");
    result.checks.push("960px and 390px, table containment, light persists, modal and mobile navigation keyboard focus");

    step="Staff login, scoped deep links and filtered activity";
    await logout(page);
    await login(page,"staff",prefix + "/sales");
    await page.waitForURL("**/checkin");
    await page.setViewportSize({width:1440,height:900});
    await present(page,"checkin");
    assert.deepEqual(await page.locator("aside nav a").allTextContents(),["Entradas","Check-in","Actividad"]);
    for (const slug of ["sales","summary"]) {
      const start=routes.length;
      await page.goto(base+prefix+"/"+slug);
      await page.getByRole("heading",{name:"Acceso reservado al Owner"}).waitFor();
      assert(!routes.slice(start).some(r=>/\/canonical\/(?:summary|sales|orders\/.+\/email-resends)/.test(r.path)));
    }
    await clickNav(page,"activity");
    assert.deepEqual(await page.getByRole("combobox").locator("option").allTextContents(),["Todas","Emisión","Puerta"]);
    await shot(page,"staff-activity-light-1440");
    await clickNav(page,"entries");
    await page.getByRole("searchbox",{name:"Buscar entradas"}).fill("alba.entradas@example.test");
    const r = await page.waitForResponse(resp => resp.url().endsWith("/canonical/entries/search") && resp.request().postData()?.includes("alba.entradas"));
    assert.equal(r.status(),200);
    const rows=await r.json();
    assert(rows.items.length>0 && !JSON.stringify(rows).includes("alba.entradas@example.test"));
    assert.equal(await page.getByRole("button",{name:/Excel/}).count(),0);
    assert(!routes.filter(v=>v.path.endsWith("/entries/search")).some(v=>v.query));
    result.checks.push("Staff receives three sections, six-criterion server search with minimum projection; protected deep links do not load commercial data");

    step="Representative Local page, controlled membership and support read";
    const local={id:"6dc4bac4-23d1-4eb6-aea7-a640bbe87367",name:"Local de control",slug:"local-control",type:"bar"};
    await page.route("**/api/panel/me",route=>route.fulfill({json:{role:"staff",email:"control@example.test",local}}));
    await page.route("**/api/panel/support/status",route=>route.fulfill({json:{ok:true,now:"2026-11-30T12:00:00Z",tenant:{local_id:local.id,local_name:local.name,local_slug:local.slug,local_type:"bar"},email:{enabled:false},rateLimit:{panelEnabled:false,trustProxyHops:0}}}));
    await page.goto(base+"/panel/settings");
    await page.locator(".panel-theme-root.panel-theme-dark").waitFor();
    assert.equal(await page.locator(".events-workspace").count(),0);
    assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue("--railw").trim()),"");
    await shot(page,"control-local-dark-1440");
    result.checks.push("Local settings retains its own dark stylesheet while Events is light; controlled Local read only");

    step="Logout and authorized deep return";
    await page.goto(base+prefix+"/entries");
    await present(page,"entries");
    await logout(page);
    await page.goto(base+prefix+"/entries");
    await page.waitForURL(u=>u.pathname==="/panel/login" && u.searchParams.get("next")===prefix+"/entries");
    assert.equal(await page.locator(".entry-row").count(),0);
    await login(page,"owner",prefix+"/activity");
    await page.waitForURL("**/activity"); await present(page,"activity");
    await logout(page);
    result.checks.push("Ended sessions cannot reopen scoped entries; authorized deep return after sign-in");
    assert.equal(result.outsideRequests,0); assert.deepEqual(result.pageErrors,[]); assert.deepEqual(result.consoleErrors,[]);
    result.pass=true;
  } finally {
    if (!result.pass && pageInUse) result.lastPath = new URL(pageInUse.url()).pathname;
    fs.writeFileSync(path.join(out,"browser.json"),JSON.stringify({...result, lastStep:step},null,2)+"\n");
    await browser.close();
  }
}
run().catch(err=>{console.error(step,err.message);process.exitCode=1;});
