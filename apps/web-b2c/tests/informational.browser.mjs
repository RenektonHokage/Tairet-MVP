import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createServer } from "vite";

// Pass the evidence directory from B01 --informational --serve and the installed
// playwright-core module / Chrome executable. No browser download is needed.
const [dir, playwrightModule, executablePath] = process.argv.slice(2);
const { api } = JSON.parse(readFileSync(path.join(dir, "local-runtime.json"), "utf8"));
const fixtures = JSON.parse(readFileSync(path.join(dir, "informational-fixtures.json"), "utf8"));
assert.equal(new URL(api).hostname, "127.0.0.1");
const { chromium } = await import(pathToFileURL(playwrightModule).href);
const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
const envDir = path.join(dir, "empty-env");
mkdirSync(envDir, {recursive:true});
const vite = await createServer({ root, envDir, mode:"test", cacheDir:path.join(dir,"vite-cache"), logLevel:"error",
  define: { "import.meta.env.VITE_API_URL": JSON.stringify("/api"), "import.meta.env.VITE_MAPBOX_TOKEN": JSON.stringify("") },
  server:{ host:"127.0.0.1", port:0, hmr:false, watch:null,
    proxy:{ "/api":{ target:api, rewrite:url=>url.slice(4) } } } });
let browser;
const evidence = [];
try {
  await vite.listen();
  const origin = "http://127.0.0.1:" + vite.httpServer.address().port;
  browser = await chromium.launch({executablePath, headless:true,args:["--disable-background-networking","--disable-component-update",
    "--disable-extensions","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"]});
  for (const [device,viewport] of [["desktop",{width:1440,height:900}],["mobile",{width:390,height:844}]]) {
    const context = await browser.newContext({viewport,serviceWorkers:"block",reducedMotion:"reduce"});
    await context.route("**/*", route=>{
      const url = new URL(route.request().url());
      if (url.origin === "http://127.0.0.1:5179" && url.pathname === "/placeholder.svg") {
        return route.fulfill({ path:path.join(root,"public/placeholder.svg"), contentType:"image/svg+xml" });
      }
      if (url.origin === origin || (url.origin === api && url.pathname.startsWith("/fixture-media/"))) return route.continue();
      return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const errors = [], requests = [], diagnostics = new Set();
    page.on("pageerror",e=>errors.push(e.message));
    page.on("requestfailed", r => diagnostics.add("Recurso omitido: " + new URL(r.url()).host + new URL(r.url()).pathname));
    page.on("console",m=>{ if (["warning","error"].includes(m.type())) diagnostics.add(m.text()); });
    page.on("request",r=>requests.push(new URL(r.url()).pathname));
    for (const [type,slug,name,catalog] of [
      ["bar",fixtures.bar,"Bar de prueba Centro","bares"],["club",fixtures.club,"Club de prueba Centro","discotecas"]
    ]) {
      await page.goto(origin + "/#/" + catalog);
      const card = page.locator('a[href="#/' + type + '/' + slug + '"]').first();
      await card.waitFor();
      assert.equal(await card.locator('[aria-label="Valoración"], .lucide-star').count(),0);
      await card.click();
      await page.getByRole("heading",{name,exact:true}).first().waitFor();
      assert.equal(new URL(page.url()).hash,"#/" + type + "/" + slug);
      await page.getByText(/Patio cubierto\./).waitFor();
      assert.equal(await page.title(), name + " | Tairet");
      assert.equal(await page.locator("vite-error-overlay").count(),0);
      assert.equal(await page.locator("form input[name=rating], [aria-label=Valoración], .lucide-star").count(),0);
      const body = await page.locator("body").innerText();
      assert.doesNotMatch(body,/reseñ|solicitar reserva|reservar mesa|comprar entrada|free pass|catálogo de entradas|local adherido|actualizadas hoy|no hay promociones/i);
      assert.equal(await page.getByRole("link",{name:"Contactar por WhatsApp"}).count(),type==="bar"?1:0);
      if (type==="bar") {
        assert.doesNotMatch(body,/Contacto no disponible/);
        assert.match(await page.getByRole("link",{name:"Contactar por WhatsApp"}).getAttribute("href"),/^https:\/\/wa\.me\/12025550126/);
        await page.getByText("Promoción vigente de prueba",{exact:true}).first().waitFor({state:"attached"});
        assert.doesNotMatch(body,/Promo futura|Oferta pasada|Promo desactivada/i);
      } else assert.doesNotMatch(body,/Promos del local|Promoción vigente/i);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
      await page.evaluate(() => {
        window.open = url => { window.__fixtureDirections = String(url); return null; };
      });
      await page.getByRole("button",{ name: "Cómo llegar" }).click();
      const directions = new URL(await page.evaluate(() => window.__fixtureDirections));
      assert.equal(directions.hostname, "www.google.com");
      assert.equal(directions.searchParams.get("destination"), "-25.29,-57.63");
      await page.evaluate(()=>window.scrollTo(0,0));
      const shot = type+"-"+device+".png";
      await page.screenshot({path:path.join(dir,shot),fullPage:true,animations:"disabled"});
      if (type === "bar" || device === "desktop") {
        const galleryButton = device === "desktop" && type === "bar"
          ? page.getByRole("button", { name: /Tragos$/ })
          : page.getByRole("button", { name: "Ver galería", exact: true });
        await galleryButton.click();
        await page.getByRole("dialog").waitFor();
        await page.keyboard.press("Escape");
      }
      evidence.push({device,viewport,type,slug,catalog,shot,overflow:false,whatsapp:type==="bar",promotions:type==="bar"});
    }
    await page.goto(origin + "/#/reservar/" + fixtures.bar);
    await page.waitForURL("**/#/bar/" + fixtures.bar);
    await page.getByRole("heading",{name:"Bar de prueba Centro",exact:true}).waitFor();
    assert.equal(await page.locator("form input[name=firstName]").count(),0);
    await page.goto(origin + "/#/explorar?type=club");
    await page.locator('a[href="#/club/' + fixtures.club + '"]').first().waitFor();
    if (device === "desktop") {
      const zoneSlugs = await page.evaluate(async () => {
        const { getPublicClubSelection } = await import("/src/lib/venueSelectors.ts");
        return (await getPublicClubSelection({ scope: "zone", city: "asuncion" })).clubs.map(club => club.slug);
      });
      assert.ok(zoneSlugs.includes(fixtures.club));
      const search = page.locator('input[aria-label="Buscar"]:visible').first();
      await search.fill("Club de prueba Centro");
      const suggestion = page.getByRole("button", { name: /Club de prueba Centro.*Discoteca/i });
      await suggestion.first().click();
      await page.waitForURL("**/#/club/" + fixtures.club);

      // Regression: discovering every historical MVP on page one must still allow
      // a classified club with a different name and slug to appear on page two.
      const historical = await page.evaluate(async () => (await import("/src/lib/mvpSlugs.ts")).MVP_CLUB_SLUGS);
      const live = await (await fetch(api + "/public/locals?type=club")).json();
      const info = live.find(l => l.slug === fixtures.club);
      const firstPage = Array.from({ length:100 }, (_,i) => ({ ...info, id:"page-" + i,
        slug:historical[i] ?? "unclassified-" + i, name:"Control " + i, commercial_mode:null }));
      await page.route("**/api/public/locals?*", route => {
        const query = new URL(route.request().url()).searchParams;
        if (query.get("type") !== "club") return route.fallback();
        return route.fulfill({ json: Number(query.get("offset")) ? [info] : firstPage });
      });
      await page.goto(origin + "/#/discotecas");
      await page.locator('a[href="#/club/' + fixtures.club + '"]').first().waitFor();
      assert.equal(await page.locator('a[href="#/club/unclassified-99"]').count(), 0);
      console.log("PASS real navbar search and Asunción zone selector; classified club after 100 fixture rows");
    }
    const forbidden = requests.filter(p => /\/api\/(reviews|reservations|orders|payments)(\/|$)|\/(access-catalog|catalog)$/.test(p));
    assert.deepEqual(forbidden,[]);
    assert.deepEqual(errors,[]);
    // The existing NotFound page logs a diagnostic for the expected 404.
    await page.goto(origin + "/#/club/" + fixtures.hidden);
    await page.getByRole("heading", { name: "404", exact: true }).waitFor();
    assert.equal(new URL(page.url()).hash, "#/404");
    writeFileSync(path.join(dir,"console-"+device+".json"),JSON.stringify([...diagnostics],null,2));
    await context.close();
    console.log("PASS "+device+" catalog, canonical links, editorial profiles, gallery, contact, optional promotions, direct reservation URL, no commercial requests");
  }
  writeFileSync(path.join(dir,"browser-results.json"),JSON.stringify(evidence,null,2));
} finally { await browser?.close(); await vite.close(); }
