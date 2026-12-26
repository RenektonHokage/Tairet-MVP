// Run against a local measurement-qa build and an on-disk copy of the hosted Insights script.
const assert = require("node:assert/strict");
const { setTimeout: delay } = require("node:timers/promises");
const { harness, QA, KEY } = require("./measurement-harness.cjs");
const [dist, assets, insightsScript, playwrightModule, isolatedChrome] = process.argv.slice(2);
const { chromium } = require(playwrightModule);
const stats = { version: 3, statisticsNotice: 2, savedAt: Date.now(), analytics: true, advertising: false, external: false };
const marker = "QA_PRIVATE";
const frame = 'iframe[title="Vercel Web Analytics"]';
const prefix = "/_vercel/insights/";

async function until(check, name, timeout = 6500) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await check()) return;
    await delay(65);
  }
  assert.fail(name);
}

async function suite(browser, name, options, run) {
  const h = await harness(browser, { dist, assets, ...options });
  const views = [];
  const events = [];
  let loads = 0;
  try {
    await h.context.addCookies([{ name: "private_qa", value: marker, url: QA, httpOnly: true }]);
    await h.context.route("**/_vercel/insights/**", async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (path === prefix + "script.js") {
        loads++;
        if (options.scriptGate) await options.scriptGate;
        if (options.slow) await delay(1000);
        if (options.blockScript) return route.abort();
        if (options.brokenScript) return route.fulfill({ body: "window.va = () => { throw Error('disabled') }", contentType: "text/javascript" });
        return route.fulfill({ path: insightsScript, contentType: "text/javascript" });
      }
      const event = path === prefix + "event";
      assert(path === prefix + "view" || (event && options.party));
      assert.equal(req.method(), "POST");
      const headers = await req.allHeaders();
      assert(!headers.referer && !headers.cookie, "No browser referrer or cookies on a view");
      const body = req.postDataJSON();
      assert.deepEqual(Object.keys(body).sort(), event ? ["dp", "ed", "en", "o", "sv"] : ["dp", "o", "sv"]);
      assert.equal(body.o, QA + body.dp);
      assert(!JSON.stringify(body).includes(marker));
      assert(!body.r && !body.props && !body.userId && !body.groupId);
      if (event) {
        assert.deepEqual(Object.keys(body.ed), ["party_slug"]);
        assert.match(body.ed.party_slug, /^[a-z0-9-]+$/);
        events.push([body.en, body.ed.party_slug, body.dp]);
      } else views.push(body.dp);
      return route.fulfill({ status: 204, body: "" });
    });
    const setChoice = async (allow) => {
      await h.page.locator("[data-r4-preferences]:visible").first().click();
      await h.page.locator("#r4-analytics-toggle").setChecked(allow);
      await h.page.locator("[data-r4-cookie-save]").click();
    };
    const expectViews = async (expected) => {
      if (expected.length) await until(() => views.length >= expected.length, "Missing view in " + name + " " + views.join(","));
      await delay(150);
      assert.deepEqual(views, expected);
    };
    await run({ ...h, views, events, expectViews, loads: () => loads, setChoice });
    assert.deepEqual(h.errors, []);
    console.log("PASS", name, "loads", loads, "views", JSON.stringify(views));
  } catch (error) {
    console.error(name, { loads, views, events, errors: h.errors, missing: h.missing });
    throw error;
  } finally {
    await h.context.close();
  }
}

(async () => {
  // Attach to a dedicated, proxy-isolated Chrome. The vendor excludes automated and
  // headless user agents. No browser identity override is used. All site traffic is fulfilled locally.
  assert.match(isolatedChrome, /^http:\/\/127\.0\.0\.1:\d+$/);
  const browser = await chromium.connectOverCDP(isolatedChrome);
  try {
    await require("./party-measurement.cjs")({ browser, suite, stats, delay, until, QA, marker });
    if (process.argv[7] === "parties") return;
    for (const target of ["/asuncion/bares", "/payments/access/status", "/asuncion/bares?code=" + marker]) {
      let release;
      const scriptGate = new Promise(resolve => { release = resolve; });
      await suite(browser, "Delayed venue departure to " + target, { choice: stats, scriptGate }, async h => {
        const profile = "/bar/kilkenny";
        await h.context.route("**/public/locals/by-slug/kilkenny", r => r.fulfill({ json: {
          ...require("./measurement-harness.cjs").venues[0], slug: "kilkenny", name: "Kilkenny Irish Pub",
          id: require("../src/content/venueDetails.public.json")[profile].id,
        } }));
        try {
          await h.visit(QA + profile);
          const back = h.page.getByRole("link", { name: "Volver a explorar", exact: true });
          await back.waitFor();
          await until(() => h.loads() === 1, "Insights pending on the physical profile");
          if (target === "/asuncion/bares") {
            await back.click();
            await h.page.waitForURL(QA + "/#" + target);
          } else {
            await h.page.evaluate(hash => { location.hash = hash; }, target);
            await h.page.locator(frame).waitFor({ state: "detached" });
          }
        } finally {
          release();
        }
        await h.expectViews(target === "/asuncion/bares" ? [profile, target] : []);
        assert.equal(h.loads(), 1);
      });
    }
    await suite(browser, "Consent, public navigation, exclusions and revocation", { choice: null }, async (h) => {
      await h.visit(QA + "/#/asuncion?q=" + marker + "&utm_campaign=" + marker);
      await h.page.locator("[data-r4-cookie-reject]").click();
      await delay(250);
      assert.equal(h.loads(), 0);
      await h.setChoice(true);
      await h.expectViews(["/asuncion"]);
      await h.go("/asuncion?q=another");
      await h.expectViews(["/asuncion"]);
      await h.go("/bar/bar-uno");
      await h.expectViews(["/asuncion", "/bar/bar-uno"]);
      await h.page.goBack();
      await h.expectViews(["/asuncion", "/bar/bar-uno", "/asuncion"]);
      assert.equal(h.loads(), 1);
      for (const path of ["/access", "/payments/access", "/auth/login", "/panel", "/eventos", "/asuncion?token=" + marker, "/bar/unknown-place"]) {
        await h.page.evaluate((value) => { location.hash = value; }, path);
        await h.page.locator(frame).waitFor({ state: "detached" });
        await delay(90);
      }
      await h.expectViews(["/asuncion", "/bar/bar-uno", "/asuncion"]);
      await h.go("/fin-de-ano");
      await h.expectViews(["/asuncion", "/bar/bar-uno", "/asuncion", "/fin-de-ano"]);
      await h.go("/legal/cookies");
      await h.expectViews(["/asuncion", "/bar/bar-uno", "/asuncion", "/fin-de-ano", "/legal/cookies"]);
      await h.setChoice(false);
      await h.page.locator(frame).waitFor({ state: "detached" });
      await h.go("/bares");
      await h.expectViews(["/asuncion", "/bar/bar-uno", "/asuncion", "/fin-de-ano", "/legal/cookies"]);
      assert.equal(h.loads(), 2);
    });
    for (const [name, choice] of [
      ["Earlier statistics notice", { ...stats, statisticsNotice: undefined }],
      ["Advertising only", { ...stats, analytics: false, advertising: true }],
      ["Expired statistics", { ...stats, savedAt: Date.now() - 181 * 86400000 }],
    ]) {
      await suite(browser, name, { choice }, async (h) => {
        await h.go("/inicio");
        await delay(320);
        assert.equal(h.loads(), 0);
        await h.expectViews([]);
      });
    }
    await suite(browser, "Physical entry, private referrer and saved identifiers", {
      choice: stats, referrer: "https://www.partner.com/path/" + marker,
    }, async (h) => {
      await h.context.addInitScript((value) => {
        if (window === top) localStorage.setItem("__va_attribution", JSON.stringify({ userId: value, traits: { note: value } }));
      }, marker);
      await h.visit(QA + "/asuncion?utm_source=" + marker + "&q=" + marker);
      await h.expectViews(["/asuncion"]);
    });
    await suite(browser, "Public views while the script loads", { choice: stats, slow: true }, async (h) => {
      await h.go("/inicio");
      await until(() => h.loads() === 1, "Requested Insights");
      await h.go("/asuncion");
      await h.page.locator("#city-featured-cards a").first().waitFor();
      await h.go("/fin-de-ano");
      await h.page.locator("button.ny-primary").first().waitFor();
      await h.expectViews(["/inicio", "/asuncion", "/fin-de-ano"]);
      assert.equal(h.loads(), 1);
    });
    await suite(browser, "Revocation in another tab during script load", { choice: stats, slow: true }, async (h) => {
      await h.go("/asuncion");
      await until(() => h.loads() === 1, "Pending Insights");
      const tab = await h.context.newPage();
      await tab.goto(QA + "/tairet-measurement.html");
      await tab.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), { key: KEY, value: { ...stats, analytics: false } });
      await h.page.locator(frame).waitFor({ state: "detached" });
      await delay(1150);
      await h.expectViews([]);
    });
    await suite(browser, "Blocked script", { choice: stats, blockScript: true }, async (h) => {
      await h.go("/asuncion");
      await until(() => h.loads() === 1, "Blocked Insights");
      await h.go("/bar/bar-uno");
      await h.page.getByRole("heading", { name: "Bar Uno", exact: true }).waitFor();
      await h.expectViews([]);
    });
    await suite(browser, "Broken provider replacement", { choice: stats, brokenScript: true }, async (h) => {
      await h.go("/inicio");
      await until(() => h.loads() === 1, "Replaced Insights");
      await h.go("/bar/bar-uno");
      await h.page.getByRole("heading", { name: "Bar Uno", exact: true }).waitFor();
      await h.expectViews([]);
    });
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
