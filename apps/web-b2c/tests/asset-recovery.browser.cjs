// Run: node tests/asset-recovery.browser.cjs <build-A> <build-B> <playwright-core> <chromium>
// Use VITE_API_URL=/api and a dummy VITE_MAPBOX_TOKEN for both local Vite builds. To
// simulate a new release of these same sources, build B with rollupOptions.output
// entryFileNames and chunkFileNames set to "assets/[name]-next-[hash].js".
// Every browser request is intercepted locally.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { harness, QA, venues } = require("./measurement-harness.cjs");
const [oldDir, nextDir, playwright, executablePath] = process.argv.slice(2);
const { chromium } = require(playwright);
const notification = /\/assets\/sonner-[\w-]+\.js$/;
const eventId = "00000000-0000-4000-a000-000000000011";
const productId = "00000000-0000-4000-a000-000000000012";
const event = {
  id: eventId, slug: "fiesta-qa", title: "Fiesta QA", lifecycle: "published", organizerName: "Organización QA",
  venueName: "Local QA", locationLabel: "Centro", startAt: "2026-12-31T23:00:00-03:00", timeZone: "America/Asuncion",
  description: null, imageUrl: null, policy: { agePolicyLabel: null },
  products: [{ id: productId, eventProductCode: "QA", commercialBatchCode: "General", displayName: "Entrada QA",
    price: { amountMinor: 10000, currency: "PYG" }, entriesPerUnit: 1, availability: "available" }],
};

async function until(check, message) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await delay(70);
  }
  assert.fail(message);
}

async function scenario(browser, name, run) {
  const h = await harness(browser, {
    dist: oldDir, assets: oldDir,
    choice: { version: 3, savedAt: Date.now(), external: false, analytics: false, advertising: false },
  });
  const { context, page } = h;
  const state = { release: oldDir, probeDir: null, documents: 0, probes: 0, writes: 0, missing: [] };
  await page.setViewportSize({ width: 390, height: 844 });
  try {
    await context.route(QA + "/**", async (route) => {
      const req = route.request(), url = new URL(req.url());
      if (req.method() !== "GET") { state.writes++; return route.abort(); }
      if (url.pathname === "/api/events/catalog") return route.fulfill({ json: { items: [{
        slug: event.slug, title: event.title, starts_at: event.startAt, timezone: event.timeZone, location_name: event.venueName,
      }] } });
      if (url.pathname === "/api/events/catalog/fiesta-qa") {
        return route.fulfill({ json: { result: { kind: "found", value: event }, accessDate: "2026-12-31" } });
      }
      if (state.outsideMap && url.pathname === "/api/public/locals") {
        return route.fulfill({ json: venues.map(v => ({ ...v, latitude: -27.33, longitude: -55.86 })) });
      }
      if (state.club && url.pathname.startsWith("/api/public/locals/by-slug/club-uno")) {
        if (url.pathname.endsWith("/access-catalog")) return route.fulfill({ json: { tickets: [] } });
        if (url.pathname.endsWith("/catalog")) return route.fulfill({ json: {
          tickets: [], tables: [{ id: productId, name: "Mesa QA", price: 10000, capacity: 4, includes: null }],
        } });
        return route.fulfill({ json: { ...venues.find(v => v.slug === "club-uno"), commercial_mode: "affiliated_active" } });
      }
      if (url.pathname.startsWith("/api/")) return route.fallback();
      if (req.isNavigationRequest()) {
        state.documents++;
        assert(state.documents < 5, "reload loop");
        return route.fulfill({ path: path.join(state.release, "index.html") });
      }
      if (url.pathname === "/") {
        state.probes++;
        assert.equal(url.search, "");
        assert(!await req.headerValue("referer") && !await req.headerValue("cookie"), "private request headers");
        if (state.beforeProbe) await state.beforeProbe();
        return route.fulfill({ path: path.join(state.probeDir || state.release, "index.html"), contentType: "text/html" });
      }
      if (state.beforeAsset) await state.beforeAsset(url.pathname);
      const file = path.resolve(state.release, "." + url.pathname);
      assert(file.startsWith(path.resolve(state.release) + path.sep));
      if (state.block?.(url.pathname) || !fs.existsSync(file)) {
        state.missing.push(url.pathname);
        return route.fulfill({ status: 404, body: "" });
      }
      return route.fulfill({ path: file });
    });
    await context.addCookies([{ name: "fixture", value: "not-for-release-probe", url: QA }]);
    const heading = (text) => page.getByRole("heading", { name: text, exact: true }).first().waitFor();
    const toEvents = () => page.locator('.tairet-dock').getByRole('link', { name: 'Eventos', exact: true }).click();
    const signal = () => page.evaluate(() => window.dispatchEvent(new Event("vite:preloadError")));
    await run({ ...h, heading, state, toEvents, signal });
    assert.equal(state.writes, 0);
    assert.deepEqual(h.errors, []);
    assert.deepEqual(h.unexpected, []);
    console.log("PASS", name, "(document loads:", state.documents + ", version checks:", state.probes + ")");
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath, headless: true, args: ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"] });
  try {
    await scenario(browser, "normal profile → Eventos → Back", async ({ go, heading, toEvents, page, state }) => {
      await go("/bar/bar-uno"); await heading("Bar Uno"); await toEvents(); await heading("Eventos");
      await page.goBack(); await heading("Bar Uno");
      assert.equal(state.documents, 1); assert.equal(state.probes, 0);
    });
    await scenario(browser, "retired release recovers once on the requested URL", async ({ visit, heading, toEvents, page, state }) => {
      await visit(QA + "/?utm_source=qr#/bar/bar-uno"); await heading("Bar Uno");
      state.release = nextDir; await toEvents();
      await heading("Eventos"); await until(() => state.documents === 2, "new document");
      assert.equal(page.url(), QA + "/?utm_source=qr#/eventos");
      assert(state.missing.some(p => /\/Eventos-/.test(p)) && state.missing.some(p => notification.test(p)));
      await page.goBack(); await heading("Bar Uno");
      assert.equal(state.documents, 2);
    });
    await scenario(browser, "isolated notifier on the current release", async ({ go, heading, toEvents, page, state }) => {
      state.block = (p) => notification.test(p);
      await go("/bar/bar-uno"); await heading("Bar Uno"); await toEvents(); await heading("Eventos");
      await until(() => state.probes > 0 && state.missing.some(p => notification.test(p)), "failed notification");
      await page.goBack(); await heading("Bar Uno"); assert.equal(state.documents, 1);
    });
    await scenario(browser, "stale HTML still served after reload", async ({ go, heading, toEvents, page, state, signal }) => {
      await go("/bar/bar-uno"); await heading("Bar Uno");
      // Serve the original modules needed for boot on the reloaded stale document.
      state.probeDir = nextDir; state.block = p => /\/(?:Eventos|sonner)-/.test(p);
      await toEvents(); await until(() => state.documents === 2, "first reload");
      await page.getByText("No pudimos abrir esta página.", { exact: true }).waitFor();
      await signal(); await signal(); await delay(350);
      assert.equal(state.documents, 2);
    });
    await scenario(browser, "no reload when the tab cannot store its guard", async ({ context, go, heading, toEvents, state, page }) => {
      await context.addInitScript(() => {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
          if (this === sessionStorage) throw new DOMException("Blocked", "SecurityError");
          return set.call(this, key, value);
        };
      });
      await go("/bar/bar-uno"); await heading("Bar Uno"); state.release = nextDir;
      await toEvents(); await until(() => state.probes > 0, "version probe");
      await page.getByText("No pudimos abrir esta página.", { exact: true }).waitFor();
      await delay(250); assert.equal(state.documents, 1);
      await page.getByRole("button", {name:"Reintentar"}).click(); await heading("Eventos");
      assert.equal(state.documents, 2);
    });
    await scenario(browser, "second notifier fails without losing an in-memory login", async ({ page, go, heading, state, signal }) => {
      state.block = p => /\/toaster-/.test(p);
      state.probeDir = nextDir;
      await page.goto(QA + "/#/auth/login");
      await page.locator('input[type="email"]').fill("fixture@example.test");
      await page.locator('input[type="password"]').fill("fixture");
      await page.evaluate(() => localStorage.setItem("post-login-redirect", "/eventos"));
      await page.locator('button[type="submit"]').click();
      await until(() => state.missing.some(p => /\/toaster-/.test(p)), "second notifier 404");
      await go("/eventos"); await heading("Eventos");
      await page.locator("[data-app-page][data-preserve-session]").waitFor({ state: "attached" });
      await signal(); await delay(180);
      assert.equal(state.documents, 1); assert.equal(state.probes, 0);
    });
    await scenario(browser, "optional reviews and purchase selector stay inside their venue", async ({ go, heading, page, state }) => {
      state.club = true; state.probeDir = nextDir;
      state.block = p => /\/(?:BarReviews|ReviewsSection|PurchaseSelector)-/.test(p);
      await go("/bar/bar-dos"); await heading("Bar Dos");
      await page.getByText("No pudimos cargar las reseñas.").waitFor();
      await go("/club/club-uno"); await heading("Club Uno");
      await page.getByText("No pudimos cargar las opciones de entradas y mesas.").waitFor();
      await page.getByText("No pudimos cargar las reseñas.").waitFor();
      assert.equal(state.documents, 1); assert.equal(state.probes, 0);
    });
    await scenario(browser, "late notification failure preserves the open Events checkout", async ({ go, heading, page, state }) => {
      const gate = Promise.withResolvers();
      state.beforeAsset = p => notification.test(p) ? gate.promise : undefined;
      await go("/evento/fiesta-qa"); await heading("Fiesta QA");
      await page.getByRole("button", { name: "Continuar con entradas" }).click();
      const name = page.locator(".ep-checkout-form input[name=name]");
      await name.fill("Borrador QA"); await name.blur();
      state.release = nextDir; gate.resolve();
      await until(() => state.missing.some(p => notification.test(p)), "late notifier 404");
      await delay(200);
      assert.equal(await name.inputValue(), "Borrador QA");
      assert(await name.isVisible()); assert.equal(state.documents, 1); assert.equal(state.probes, 0);
      await page.getByRole("button", { name: "Cerrar checkout" }).click();
      await page.locator('.tairet-dock').getByRole('link', { name: 'Eventos', exact: true }).click();
      await heading("Eventos"); await until(() => state.documents === 2, "recovery after leaving checkout");
    });
    await scenario(browser, "unavailable external map preserves the local map controls", async ({ go, page, state }) => {
      state.outsideMap = true;
      state.block = p => /\/CatalogGeoCanvas-/.test(p);
      await go("/mapa");
      await page.getByRole("button", {name:"Preferencias de mapas externos"}).click();
      await page.locator("#r4-external-toggle").check();
      await page.locator("[data-r4-cookie-save]").click();
      await page.getByRole("button", {name:"Usar mapa externo"}).click();
      await page.getByText("No pudimos cargar el mapa externo.").waitFor();
      await page.getByRole("button", {name:"Volver al plano local"}).click();
      await page.getByRole("button", {name:"Usar mapa externo"}).waitFor();
      assert.equal(state.documents, 1);
    });
    await scenario(browser, "version probe finishing during a campaign draft", async ({ go, page, state }) => {
      const gate = Promise.withResolvers();
      state.beforeProbe = () => gate.promise; state.block = p => notification.test(p);
      await go("/eventos"); await until(() => state.probes > 0, "pending version probe");
      await go("/fin-de-ano"); await page.locator("button.ny-primary").click();
      const input = page.locator("#party-form input[name=event]");
      await input.fill("Borrador QA"); await input.blur();
      state.release = nextDir; gate.resolve(); await delay(300);
      assert.equal(await input.inputValue(), "Borrador QA"); assert(await input.isVisible());
      assert.equal(state.documents, 1);
    });
    await scenario(browser, "operational URLs and public callbacks exclude automatic recovery", async ({ page, state, signal }) => {
      for (const suffix of ["/#/auth/login", "/#/reservar/bar-dos", "/#/payments/access/status", "/#/access/checkin/prueba",
        "/#/para-locales/solicitud", "/?token=prueba#/eventos", "/payments/access/status#/eventos"]) {
        await page.goto(QA + suffix); await page.locator("[data-app-page]").waitFor({state:"attached"}); await signal();
        await delay(70);
      }
      assert.equal(state.probes, 0);
    });
    await scenario(browser, "entry failure provides manual retry before React mounts", async ({ page, heading, state }) => {
      state.block = p => /^\/assets\/index-[\w-]+\.js$/.test(p);
      await page.goto(QA + "/#/eventos");
      await page.locator("#app-startup").getByRole("button", {name:"Reintentar"}).waitFor();
      assert.equal(state.documents, 1);
      state.block = null;
      await page.getByRole("button", {name:"Reintentar"}).click(); await heading("Eventos");
      assert.equal(state.documents, 2);
    });
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
