const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { harness, QA, KEY, unsafe, decoded, venues } = require("./measurement-harness.cjs");
const { runPixelChecks } = require("./measurement-meta.cjs");
const [dist, assets, evidence, playwrightModule, executablePath, group] = process.argv.slice(2);
const { chromium } = require(playwrightModule);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const choice = (analytics, advertising, version = 3) => ({
  version,
  savedAt: Date.now(),
  external: false,
  analytics,
  advertising,
});
const result = [];
let browser;
async function until(check, description, timeout = 8500) {
  const limit = Date.now() + timeout;
  do {
    if (await check()) return;
    await wait(80);
  } while (Date.now() < limit);
  assert.fail(description);
}
async function test(label, options, run) {
  const h = await harness(browser, { dist, assets, ...options });
  try {
    const observation = await run(h);
    assert.deepEqual(h.errors, []);
    assert.deepEqual(h.missing, []);
    assert.deepEqual(h.unexpected, []);
    for (const r of h.records) {
      assert(
        !unsafe.test(decoded(r.url + " " + r.body + " " + r.referer)),
        r.vendor + " leaked synthetic data from " + r.path,
      );
      if (
        /\/(?:access|payments|auth|eventos|evento|panel|reservar|confirmacion-compra)(?:\/|\?|$)/i.test(
          r.topUrl,
        )
      )
        assert.fail(r.vendor + " request on excluded page: " + r.path);
    }
    for (const queue of await h.queues()) assert(!unsafe.test(decoded(queue)), "private data in SDK queue");
    const count = (hits, field) =>
      hits.reduce((a, h) => {
        const k = h[field] || "technical";
        a[k] = (a[k] || 0) + 1;
        return a;
      }, {});
    result.push({
      label,
      status: "PASS",
      ga4: count(h.hits("ga4"), "en"),
      pixel: count(h.hits("meta"), "ev"),
      sdkLoads: h.records
        .filter((r) => r.path === "/gtag/js" || r.path === "/en_US/fbevents.js")
        .map((r) => r.vendor),
      own: h.own.map((r) => r.endpoint),
      mode: options.pixelFixture ? "pixel stub + official GA4" : "official SDKs (intercepted)",
      ...(observation ? { observation } : {}),
    });
    console.log("PASS", label);
  } catch (error) {
    result.push({ label, status: "FAIL", reason: String(error) });
    console.error(
      label,
      "hits",
      h.hits("ga4").map((r) => r.en),
      "missing",
      h.missing,
      "unexpected",
      h.unexpected,
    );
    throw error;
  } finally {
    await h.context.close();
  }
}
const loads = (h, provider) =>
  h.records.filter((r) => r.vendor === provider && ["/gtag/js", "/en_US/fbevents.js"].includes(r.path))
    .length;
const views = (h) => h.hits("ga4").filter((r) => r.en === "page_view");
async function pref(h, value) {
  // Change using another same-origin tab; the first tab must receive the real storage event.
  const tab = await h.context.newPage();
  await tab.goto(QA + "/tairet-measurement.html");
  await tab.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
    key: KEY,
    value,
  });
  await tab.close();
  await wait(180);
}

async function consent() {
  for (const [label, p] of [
    ["no choice", null],
    ["necessary only", choice(false, false)],
    ["external only", { ...choice(false, false), external: true }],
    ["v1 media only", { ...choice(true, true, 1), external: true }],
    ["v2 internal statistics", choice(true, true, 2)],
    ["expired", { ...choice(true, true), savedAt: Date.now() - 181 * 86400000 }],
    ["invalid", { ...choice(true, true), advertising: "yes" }],
    ["future", { ...choice(true, true), savedAt: Date.now() + 86400000 }],
  ])
    await test(label, { choice: p }, async (h) => {
      await h.go("/bar/bar-uno");
      await h.page.getByRole("heading", { name: "Bar Uno", exact: true }).waitFor();
      await wait(300);
      assert.equal(h.records.length, 0);
      assert.equal(
        (await h.context.cookies()).filter((c) => /^(?:tairet_b3|_fb[pc])/.test(c.name)).length,
        0,
      );
      assert.equal(
        h.own.filter((x) => x.endpoint === "/events/profile_view").length,
        label === "v2 internal statistics" ? 1 : 0,
      );
      if (p?.version === 2) {
        const old = await h.page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
        assert.equal(old.savedAt, p.savedAt);
        await h.page.locator("#r4-cookie-banner [data-r4-preferences]").click();
        assert(!(await h.page.locator("#r4-analytics-toggle").isChecked()));
        assert(!(await h.page.locator("#r4-advertising-toggle").isChecked()));
        await h.page.locator("#r4-analytics-toggle").check();
        await h.page.locator("[data-r4-cookie-save]").click();
        await until(() => views(h).length === 1, "new explicit stats");
        assert.equal(loads(h, "meta"), 0);
      }
    });
  await test("Meta only; native SDK accepts the pixel", { choice: choice(false, true) }, async (h) => {
    await h.go("/inicio");
    await until(() => loads(h, "meta") === 1, "Pixel load");
    await wait(900);
    const pixel = h.page.frames().find((f) => f !== h.page.mainFrame());
    assert(
      await pixel.evaluate(() => window.fbq?.getState?.()?.pixels?.some((p) => p.id === "943439322075982")),
    );
    assert.equal(loads(h, "ga4"), 0);
  });
  await test("in-memory choice with persistence denied", { choice: null }, async (h) => {
    await h.context.addInitScript((key) => {
      const save = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key) throw new DOMException("Storage unavailable", "SecurityError");
        return save.call(this, name, value);
      };
    }, KEY);
    await h.go("/inicio");
    await h.page.locator("#r4-cookie-banner [data-r4-preferences]").click();
    await h.page.locator("#r4-analytics-toggle").check();
    await h.page.locator("[data-r4-cookie-save]").click();
    await until(() => views(h).length === 1, "consent works for this document");
    assert.equal(await h.page.evaluate((key) => localStorage.getItem(key), KEY), null);
    assert.equal(loads(h, "meta"), 0);
    await h.page.reload();
    await h.page.locator("#r4-cookie-banner").waitFor();
    assert.equal(await h.page.locator('iframe[title^="Medición"]').count(), 0);
  });
  await test("expiry while the public page is open", { choice: choice(true, false) }, async (h) => {
    await h.go("/inicio");
    await until(() => views(h).length === 1, "initial statistics permission");
    await pref(h, {...choice(true, false), savedAt: Date.now() - 180 * 86400000 + 1250});
    await h.page.locator("#r4-cookie-banner").waitFor();
    assert.equal(await h.page.locator('iframe[title^="Medición"]').count(), 0);
    assert(!(await h.context.cookies()).some(c => c.name.startsWith("tairet_b3_ga")));
    await h.go("/asuncion");
    assert.equal(loads(h, "ga4"), 1);
  });
  await test(
    "cross-tab revoke, bounded queue, cookie ownership",
    { choice: choice(true, true) },
    async (h) => {
      await h.go("/inicio");
      await until(() => views(h).length === 1, "initial view");
      await wait(500);
      await h.context.addCookies([
        { url: QA, name: "auth_keep", value: "keep" },
        { url: QA, name: "_ga_other", value: "keep" },
      ]);
      await pref(h, choice(false, true));
      await until(
        async () => (await h.page.locator('iframe[title="Medición ga4"]').count()) === 0,
        "GA stop",
      );
      assert.equal(await h.page.locator('iframe[title="Medición meta"]').count(), 1);
      let cookies = (await h.context.cookies()).map((c) => c.name);
      assert(!cookies.some((n) => n.startsWith("tairet_b3_ga")));
      const n = h.records.filter((r) => r.vendor === "ga4").length;
      await pref(h, choice(false, false));
      await h.go("/asuncion");
      await wait(400);
      assert.equal(h.records.filter((r) => r.vendor === "ga4").length, n);
      assert.equal(h.page.frames().length, 1);
      cookies = (await h.context.cookies()).map((c) => c.name);
      assert(
        !cookies.includes("_fbp") &&
          !cookies.includes("_fbc") &&
          cookies.includes("auth_keep") &&
          cookies.includes("_ga_other"),
      );
      await pref(h, choice(true, false));
      await until(() => views(h).length === 2, "new permission current page");
      assert(views(h)[1].dl.endsWith("/#/asuncion"));
    },
  );
}
async function acquisition() {
  for (const [label, ref, suffix, expected, dr] of [
    ["direct", "", "/#/inicio", {}, ""],
    [
      "Instagram story with share identifiers and public filter",
      "",
      "/asuncion/discotecas?igsh=QA_AD_ID&igshid=QA_PRIVATE&openToday=1&utm_source=instagram&utm_medium=organic_social&utm_content=story_01",
      { cs: "instagram", cm: "organic_social", cc: "story_01" },
      "",
    ],
    [
      "Google click identifiers across document and fragment",
      "",
      "/?gclid=QA_AD_ID&utm_source=google#/san-bernardino/bares?gad_source=1&utm_medium=cpc&utm_campaign=tairet_informativo",
      { cs: "google", cm: "cpc", cn: "tairet_informativo" },
      "",
    ],
    ["click identifier does not imply a campaign", "", "/#/asuncion?igsh=QA_AD_ID&gclid=QA_PRIVATE", {}, ""],
    ["organic", "https://www.google.com/search?q=QA_REF_PRIVATE", "/#/asuncion", {}, "https://google.com/"],
    ["referral", "https://www.partner.com/private/QA_REF", "/#/inicio", {}, "https://partner.com/"],
    ["Flowpage", "https://flow.page/QA_REF?utm_source=QA_PRIVATE", "/#/asuncion", {}, "https://flow.page/"],
    [
      "Visit Paraguay without subdomain or private path",
      "https://www.visitparaguay.travel/QA_REF",
      "/san-bernardino",
      {},
      "https://visitparaguay.travel/",
    ],
    [
      "SENATUR instead of public suffix, with invalid source",
      "https://senatur.gov.py/noticias/QA_REF",
      "/san-bernardino/bares?utm_source=QA_PRIVATE&utm_medium=social&utm_content=bio",
      {},
      "https://senatur.gov.py/",
    ],
    ["unknown government origin", "https://other.gov.py/QA_REF", "/#/inicio", {}, ""],
    ["lookalike origin", "https://notflow.page/QA_REF", "/#/inicio", {}, ""],
    ["nonstandard port", "https://flow.page:8080/QA_REF", "/#/inicio", {}, ""],
    [
      "Instagram shorthand on a shared link",
      "",
      "/?utm_source=ig#/asuncion?utm_medium=social&utm_campaign=tairet_informativo&utm_content=bio",
      { cs: "instagram", cm: "social", cn: "tairet_informativo", cc: "bio" },
      "",
    ],
    [
      "equivalent sources and invalid optional field",
      "",
      "/?utm_source=ig#/inicio?utm_source=instagram&utm_medium=social&utm_content=QA_PRIVATE",
      { cs: "instagram", cm: "social" },
      "",
    ],
    [
      "ambiguous medium preserves the referral only",
      "https://www.abc.com.py/QA_REF",
      "/?utm_medium=paid_social#/inicio?utm_source=ig&utm_medium=social&utm_campaign=tairet_informativo",
      {},
      "https://abc.com.py/",
    ],
    ["incomplete source", "", "/#/inicio?utm_medium=social&utm_content=bio", {}, ""],
    ["incomplete medium", "", "/#/inicio?utm_source=instagram&utm_campaign=tairet_informativo", {}, ""],
    [
      "UTM across physical and hash",
      "https://www.instagram.com/path/QA_REF",
      "/?utm_source=instagram&utm_medium=paid_social#/fin-de-ano?utm_campaign=fin_de_ano_2026&utm_content=bio",
      { cs: "instagram", cm: "paid_social", cn: "fin_de_ano_2026", cc: "bio" },
      "https://instagram.com/",
    ],
    [
      "entry normalized",
      "",
      "/asuncion?utm_source=qr&utm_medium=offline&utm_campaign=tairet_informativo",
      { cs: "qr", cm: "offline", cn: "tairet_informativo" },
      "",
    ],
    [
      "conflicting/unknown codes discarded",
      "",
      "/?utm_source=facebook#/inicio?utm_source=instagram&utm_medium=social&utm_campaign=QA_PRIVATE",
      {},
      "",
    ],
    [
      "private search and advertising ID",
      "https://www.partner.com/private/QA_REF",
      "/?fbclid=QA_AD_ID#/explorar?q=QA_PRIVATE",
      {},
      "https://partner.com/",
    ],
  ])
    await test(label, { choice: choice(true, false), referrer: ref }, async (h) => {
      await h.visit(QA + suffix);
      await until(() => views(h).length === 1, "first official GA4 page_view");
      const hit = views(h)[0];
      assert.equal(hit.tid, "G-L5DRMC7Z1F");
      assert(hit.cid && hit.sid);
      assert.equal(hit.gcs, "G101"); // ad_storage denied, analytics_storage granted
      assert.equal(hit.npa, "1");
      for (const field of ["cs", "cm", "cn", "cc"]) assert.equal(hit[field], expected[field]);
      assert.equal(hit.dr || "", dr);
      assert.equal(loads(h, "meta"), 0);
      assert(!hit.uid);
    });
}
async function routing() {
  await test(
    "SPA views, profiles, filters, return, slow excluded route",
    { choice: choice(true, true), holdEvents: true },
    async (h) => {
      await h.go("/asuncion");
      await until(() => views(h).length === 1, "Asunción");
      const first = views(h)[0];
      await h.page.locator('#city-featured-cards a[href$="/bar/bar-uno"]').click();
      await h.page.getByRole("heading", { name: "Bar Uno", exact: true }).waitFor();
      await until(() => views(h).length === 2, "first profile");
      assert.equal(views(h)[1].dr, first.dl);
      assert.equal(views(h)[1].sid, first.sid);
      assert.equal(loads(h, "ga4"), 1);
      assert.equal(loads(h, "meta"), 1);
      await h.page.locator("[data-theme-toggle]").click();
      await h.go("/bar/bar-uno?sort=az");
      await wait(180);
      await h.go("/bar/bar-dos");
      await until(() => views(h).length === 3, "second profile");
      assert.equal(views(h)[2]["ep.venue_slug"], "bar-dos");
      await h.page.goBack();
      await until(() => views(h).length === 4, "browser back");
      await h.go("/inicio");
      await until(() => views(h).length === 5, "home");
      await h.go("/");
      await wait(240);
      assert.equal(views(h).length, 5);
      const atNavigation = await h.page
        .locator('a[href$="/eventos"]')
        .first()
        .evaluate(
          (link) =>
            new Promise((resolve) => {
              const timer = setTimeout(() => resolve("no navigate event"), 1500);
              navigation.addEventListener(
                "navigate",
                () => {
                  clearTimeout(timer);
                  resolve(document.querySelectorAll('iframe[title^="Medición"]').length);
                },
                { once: true },
              );
              link.click();
            }),
        );
      assert.equal(atNavigation, 0, "vendor documents must be removed before entering Eventos");
      await h.page.waitForFunction(() => location.hash === "#/eventos");
      await until(() => h.page.frames().length === 1, "retire browser frames", 1000);
      const mark = h.records.length;
      for (const route of [
        "/access/checkin/QA_ACCESS",
        "/payments/access/status?ref=QA_ORDER",
        "/auth/login",
        "/panel",
        "/confirmacion-compra",
        "/evento/QA_PRIVATE",
        "/reservar/bar-dos",
      ]) {
        await h.page.evaluate((route) => {
          location.hash = route;
        }, route);
        await wait(160);
        assert.equal(await h.page.locator('iframe[title^="Medición"]').count(), 0, route);
        assert.equal(h.page.frames().length, 1, route);
      }
      assert.equal(h.records.length, mark);
      await h.go("/inicio");
      await until(() => views(h).length === 6, "fresh public view");
    },
  );
  await test(
    "informational booking redirects to its public profile",
    { choice: choice(true, true) },
    async (h) => {
      await h.go("/reservar/bar-uno");
      await h.page.getByRole("heading", { name: "Bar Uno", exact: true }).waitFor();
      await until(() => views(h).length === 1, "public profile after the internal redirect");
      assert(views(h)[0].dl.endsWith("/#/bar/bar-uno"));
      assert(!views(h)[0].dr);
    },
  );
  for (const url of [
    "/eventos#/inicio",
    "/payments/access/status#/inicio",
    "/#access_token=QA_ACCESS",
    "/?code=QA_ACCESS#/inicio",
    "/?igsh=QA_AD_ID&code=QA_ACCESS#/inicio",
    "/?gclid=QA_AD_ID#/asuncion?gad_source=1&access_token=QA_ACCESS",
    "/?igshid=QA_AD_ID#/inicio?gad_unknown=QA_PRIVATE",
    "/payments/access/status?gclid=QA_AD_ID#/inicio",
    "/#/club/qa-private",
  ]) {
    await test("direct excluded " + url.split(/[?#]/)[0], { choice: choice(true, true) }, async (h) => {
      await h.page.goto(QA + url);
      await wait(350);
      assert.equal(h.records.length, 0);
    });
  }
  for (const cut of ["revoke", "sensitive"])
    await test("late script after " + cut, { choice: choice(true, true), delay: 950 }, async (h) => {
      await h.go("/inicio");
      await until(() => loads(h, "ga4") === 1 && loads(h, "meta") === 1, "both scripts in flight");
      if (cut === "revoke") await pref(h, choice(false, false));
      else
        await h.page.evaluate(() => {
          location.hash = "/access/checkin/QA_ACCESS";
        });
      await wait(1250);
      assert.equal(h.page.frames().length, 1);
      assert.equal(h.hits("ga4").length, 0);
      assert.equal(h.hits("meta").length, 0);
    });
}
async function localActions(h) {
  await h.go("/bar/bar-uno");
  await h.page.getByRole("heading", { name: "Bar Uno", exact: true }).waitFor();
  await h.page.evaluate(() => {
    document.addEventListener(
      "click",
      (e) => {
        if (e.target.closest('a[target="_blank"]')) e.preventDefault();
      },
      true,
    );
  });
  await h.page.getByRole("link", { name: "Reservar en Bar Uno" }).first().click();
  await h.page.getByRole("link", { name: "Cómo llegar", exact: true }).last().click();
  await h.page.getByRole("button", { name: /Ver promoción: Promo QA/ }).click();
  await h.page.getByRole("dialog", { name: "Promo QA" }).waitFor();
  await h.page.keyboard.press("Escape");
  await wait(180);
}
async function yearEnd(h) {
  const p = h.page;
  await h.go("/fin-de-ano");
  await p.locator("button.ny-primary").click();
  const d = p.locator("#party-form-dialog[open]"),
    next = d.locator("#party-next");
  await next.click();
  assert.equal((await d.locator("#party-step-count").textContent()).trim(), "1 de 4");
  for (const [key, value] of Object.entries({
    event: "QA_PRIVATE",
    date: "2026-12-31",
    start: "23:00",
    place: "QA_PRIVATE",
    music: "QA_PRIVATE",
    age: "18",
  }))
    await d.locator('[name="' + key + '"]').fill(value);
  await next.click();
  await d.locator('[name="entry"]').selectOption("pending");
  await next.click();
  await d.locator('[name="tables"]').selectOption("pending");
  await next.click();
  for (const [key, value] of Object.entries({
    organizer: "QA_PRIVATE",
    responsible: "QA_PRIVATE",
    contact_phone: "+595991000111",
  }))
    await d.locator('[name="' + key + '"]').fill(value);
  await d.getByRole("button", { name: "Aún no publiqué" }).click();
  await d.locator('[name="material_mode"]').selectOption("whatsapp");
  await next.click();
  const link = d.getByRole("link", { name: "Abrir WhatsApp" });
  await link.waitFor();
  assert(new URL(await link.getAttribute("href")).searchParams.get("text").includes("QA_PRIVATE"));
  await link.click();
}
async function actions() {
  const fixed = Date.parse("2026-12-27T22:00:00Z");
  for (const slug of ["sanber-papaya-park", "sanber-amelia"]) {
    const prefs = { ...choice(true, true), savedAt: fixed };
    await test("external ticket click / " + slug, { choice: prefs, pixelFixture: true }, async (h) => {
      const { id, name, additional_info } = require("../content/san-bernardino/" + slug + ".json");
      const club = { ...venues[2], id, name, slug, additional_info, hours: ["02/01/2027: 23:00 hs"] };
      await h.context.route("**/public/locals/by-slug/" + slug + "**", r => r.fulfill({ json: club }));
      await h.page.clock.setFixedTime(fixed);
      await h.page.addInitScript(() => document.addEventListener("click", (e) => {
        if (e.target.closest('a[target="_blank"]')) e.preventDefault();
      }, true));
      await h.visit(QA + "/club/" + slug + "?igsh=QA_AD_ID");
      await until(() => views(h).length === 1, "club profile");
      if (slug === "sanber-papaya-park") await h.page.getByRole("button", { name: "Ver fechas" }).click();
      const links = h.page.getByRole("link", { name: /Passline|Linke-Arte/ });
      assert.equal(await links.count(), 1);
      const clicks = () => h.hits("ga4").filter(hit => hit.en === "venue_ticket_click");
      assert.equal(clicks().length, 0);
      await links.click();
      await until(() => clicks().length === 1, "one external click");
      assert.equal(clicks()[0]["ep.venue_slug"], slug);
      assert.equal(clicks()[0]["ep.venue_type"], "club");
      assert(!JSON.stringify(clicks()).match(/passline|linke-arte/i));
      assert(!(await h.queues()).some(q => /trackSingleCustom/.test(q)));
    });
  }
  const ownResults = [];
  for (const [label, opts] of [
    ["official SDKs", {}],
    ["blocked SDKs", { block: true }],
    ["Meta command fixture", { pixelFixture: true }],
  ]) {
    await test(label + " / public actions", { choice: choice(true, true), ...opts }, async (h) => {
      await localActions(h);
      if (!opts.block)
        await until(() => h.hits("ga4").some((r) => r.en === "promo_open"), "promo hit before navigation");
      await yearEnd(h);
      if (!opts.block) {
        await until(
          () =>
            h
              .hits("ga4")
              .some((r) => r.en === "contact_channel_click" && r["ep.placement"] === "year_end_review"),
          "final explicit click",
        );
        const all = h.hits("ga4");
        for (const [name, count] of Object.entries({
          page_view: 2,
          contact_channel_click: 2,
          directions_click: 1,
          promo_open: 1,
          convocation_open: 1,
          convocation_step: 3,
          convocation_draft_ready: 1,
        }))
          assert.equal(all.filter((r) => r.en === name).length, count, name);
        assert.deepEqual(
          all.filter((r) => r.en === "convocation_step").map((r) => r["ep.form_step"]),
          ["paso_2", "paso_3", "paso_4"],
        );
        if (opts.pixelFixture) {
          const recorders = (
            await Promise.all(
              h.page
                .frames()
                .slice(1)
                .map((f) => f.evaluate(() => window.qaPixel)),
            )
          ).filter(Boolean);
          assert.equal(recorders.length, 1, "one Pixel command recorder");
          const commands = recorders[0];
          const names = commands
            .filter((a) => a[0] === "trackSingle" || a[0] === "trackSingleCustom")
            .map((a) => a[2]);
          for (const [name, count] of Object.entries({
            PageView: 2,
            ViewContent: 1,
            WhatsAppClick: 2,
            DirectionsClick: 1,
            PromoOpen: 1,
            ConvocationOpen: 1,
            ConvocationDraftReady: 1,
          }))
            assert.equal(names.filter((n) => n === name).length, count, name);
          assert.deepEqual(
            [...new Set(names)].sort(),
            [
              "PageView",
              "ViewContent",
              "WhatsAppClick",
              "DirectionsClick",
              "PromoOpen",
              "ConvocationOpen",
              "ConvocationDraftReady",
            ].sort(),
          );
        }
      } else {
        assert.equal(h.hits("ga4").length, 0);
        assert.equal(h.hits("meta").length, 0);
      }
      ownResults.push(h.own);
    });
  }
  assert.deepEqual(ownResults[0], ownResults[1]);
  assert.deepEqual(ownResults[0], ownResults[2]);
  assert.deepEqual(
    ownResults[0].map((e) => e.endpoint),
    ["/events/profile_view", "/events/whatsapp_click", "/events/promo_open"],
  );
  assert.deepEqual(Object.keys(ownResults[0][1].data).sort(), ["local_id", "source"]);
  assert.equal(ownResults[0][1].data.source, "bar_reservation");
}
async function ownParity() {
  const payloads = [];
  for (const [label, opts] of [
    ["own / providers off", { origin: "https://preview.test" }],
    ["own / providers on", {}],
    ["own / SDKs blocked", { block: true }],
  ]) {
    await test(label, { choice: choice(true, true), ...opts }, async (h) => {
      await h.go("/bar/bar-dos");
      await h.page.evaluate(() => {
        window.open = () => null;
      });
      await h.page.getByRole("button", { name: "WhatsApp", exact: true }).click();
      const promo = h.page.getByRole("button", { name: /Ver promoción: Promo QA/ });
      for (let i = 0; i < 2; i++) {
        await promo.click();
        const dialog = h.page.getByRole("dialog", { name: "Promo QA" });
        await dialog.getByRole("button", { name: "Cerrar", exact: true }).click();
        await dialog.waitFor({ state: "detached" });
      }
      await until(() => h.own.length >= 3, "all three TAIRET endpoints");
      assert.deepEqual(
        h.own.map((x) => x.endpoint),
        ["/events/profile_view", "/events/whatsapp_click", "/events/promo_open"],
      );
      if (opts.origin) assert.equal(h.records.length, 0);
      else if (!opts.block)
        await until(
          () => h.hits("ga4").filter((r) => r.en === "promo_open").length === 2,
          "two genuine detail opens",
        );
      else assert.equal(h.hits("ga4").length, 0);
      payloads.push(h.own);
    });
  }
  assert.deepEqual(payloads[0], payloads[1]);
  assert.deepEqual(payloads[0], payloads[2]);
}
(async () => {
  fs.mkdirSync(evidence, { recursive: true });
  browser = await chromium.launch({
    executablePath,
    headless: group !== "meta",
    args: [
      "--disable-background-networking",
      "--disable-component-update",
      "--host-resolver-rules=MAP * ~NOTFOUND",
      ...(["meta", "meta-headless"].includes(group) ? ["--start-minimized"] : []),
    ],
  });
  try {
    if (group === "meta" || group === "meta-headless") {
      await runPixelChecks({ test, choice, until, pref, localActions, yearEnd, headlessControl: group === "meta-headless" });
    } else {
      await { consent, routing, actions, acquisition, ownParity }[group]();
    }
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(evidence, group + ".json"), JSON.stringify(result, null, 2));
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
