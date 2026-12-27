// node tests/site-seo.browser.cjs <dist> <playwright-core> <chrome> [--closed]
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { harness, QA } = require("./measurement-harness.cjs");
const [dist, playwrightModule, executablePath, flag] = process.argv.slice(2);
const { chromium } = require(playwrightModule);
const closed = flag === "--closed";
const read = route => fs.readFileSync(path.join(dist, route.slice(1), "index.html"), "utf8");

async function scenario(browser, width) {
  const { context, page, errors, unexpected, records, own } = await harness(browser, {
    dist, assets: dist,
    choice: { version: 3, savedAt: Date.now(), external: false, analytics: false, advertising: false },
  });
  try {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.clock.setFixedTime(new Date("2026-12-27T21:00:00-03:00"));
    const fixture = {
      title: "Fecha de prueba", slug: "prueba", location_name: "Sede de prueba",
      starts_at: "2027-01-01T03:30:00Z", timezone: "America/Asuncion",
    };
    let items = [fixture, { ...fixture, slug: "sin-hora", starts_at: "sin confirmar" }];
    await context.route("**/events/catalog", request => request.fulfill({ json: { items } }));
    await context.route(QA + "/eventos", request => request.fulfill({ contentType: "text/html", body: read("/eventos") }));
    async function verify(route) {
      // The static h1 is present before React mounts the interactive route.
      await page.locator(route === "/" ? ".cinema-copy h1" : ".dis-events h1").waitFor();
      const [initial, rendered] = await page.evaluate(html => {
        const extract = doc => [
          doc.title, ...Array.from(doc.querySelectorAll("h1"), h => h.textContent),
          ...Array.from(doc.querySelectorAll('link[rel="canonical"]'), el => el.href),
          ...Array.from(doc.querySelectorAll('meta[property="og:site_name"]'), el => el.content),
          ...Array.from(doc.querySelectorAll('script[type="application/ld+json"]'), el => JSON.parse(el.textContent)),
        ];
        return [extract(new DOMParser().parseFromString(html, "text/html")), extract(document)];
      }, read(route));
      assert.deepEqual(rendered, initial);
      assert.equal(await page.locator("h1").count(), 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    }
    await page.goto(QA + "/?utm_source=instagram");
    await verify("/");
    const events = page.locator("a.night-door").filter({ hasText: "Eventos" });
    assert.equal(await events.getAttribute("href"), "/eventos");
    await events.click();
    await page.locator(".dis-events time").waitFor();
    await verify("/eventos");
    assert.equal(await page.locator(".dis-events .nycta-design").count(), closed ? 0 : 1);
    assert.equal(await page.locator(".dis-events time").count(), 1);
    assert.equal(await page.locator(".dis-events time").getAttribute("datetime"), fixture.starts_at);
    assert.match(await page.locator(".dis-events time").innerText(), /01\/01\/2027 · 00:30/);
    assert.match(await page.locator(".dis-events li").last().innerText(), /Fecha y hora no disponibles/);
    assert.equal(await page.locator(".dis-events li a").first().getAttribute("href"), "#/evento/prueba");
    await page.goBack();
    await page.locator(".cinema-copy").waitFor();
    await verify("/");
    assert.equal(new URL(page.url()).searchParams.get("utm_source"), "instagram");

    items = [];
    await page.goto(QA + "/eventos");
    await page.locator(".dis-events").waitFor();
    await page.locator(".dis-event-loading").waitFor({ state: "hidden" });
    await verify("/eventos");
    assert.equal(await page.locator(".dis-events .nycta-design").count(), closed ? 0 : 1);
    assert.equal(await page.getByText("No hay eventos publicados.").count(), closed ? 1 : 0);
    await page.clock.setFixedTime(new Date("2027-01-02T12:00:00-03:00"));
    await page.reload();
    await page.getByText("No hay eventos publicados.").waitFor();
    assert.equal(await page.locator(".dis-events .nycta-design").count(), 0);
    await page.goto(QA + "/?unknown=qa");
    await verify("/");
    assert.equal(await events.getAttribute("href"), "#/eventos");
    assert.deepEqual([errors, unexpected, records, own], [[], [], [], []]);
    console.log("PASS", width, closed ? "archived" : "active", "home, campaign links, Events, dates, back, empty states");
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath, headless: true, args: ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"],
  });
  try {
    for (const width of [390, 768, 1440]) await scenario(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
