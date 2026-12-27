const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { QA, decoded, unsafe } = require("./measurement-harness.cjs");

const ID = "943439322075982";
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pixelRequests = (h) => h.records.filter((record) => record.vendor === "meta");
const hits = (h) => h.hits("meta");
const pixelFrame = 'iframe[title="Medición meta"]';

function auditWire(h) {
  const privateValues = [
    "QA_PRIVATE",
    "qa_private",
    "QA_REF",
    "+595991000111",
    "595991000111",
    "qa.private@example.test",
  ];
  const hashes = privateValues.map((value) => createHash("sha256").update(value).digest("hex"));
  for (const record of pixelRequests(h)) {
    const wire = decoded([record.url, record.body, record.referer].join(" "));
    assert(
      !unsafe.test(wire) && !hashes.some((hash) => wire.includes(hash)),
      "private marker on " + record.path,
    );
    assert.equal(record.referer, "", "HTTP Referer on " + record.path);
  }
  for (const hit of hits(h)) {
    assert.equal(hit.id, ID);
    const location = new URL(hit.dl);
    assert.equal(location.origin, QA);
    assert.match(hit.dl.slice(QA.length), /^\/#\/[a-z0-9/-]+$/, "canonical public URL");
    assert.equal(hit.rl || "", "", "document referrer");
    assert(["empty", "other", "fb", "ig", undefined].includes(hit.ler), "unexpected external referrer");
    for (const key of Object.keys(hit)) {
      assert(!/^(?:ud|aud)(?:\[|$)/i.test(key), "user or advanced matching data");
      if (key.startsWith("cd[")) {
        assert.match(key, /^cd\[(page_key|venue_type|venue_slug|placement|flow|channel)\]$/);
      }
    }
  }
}
function custom(hit) {
  return Object.fromEntries(
    Object.entries(hit)
      .filter(([key]) => key.startsWith("cd["))
      .map(([key, value]) => [key.slice(3, -1), value]),
  );
}
function noPixel(h) {
  assert.equal(pixelRequests(h).length, 0, "no script, config, diagnostics or collector request");
}
async function noPixelCookies(h) {
  assert(!(await h.context.cookies()).some((c) => c.name === "_fbp" || c.name === "_fbc"));
}

async function runPixelChecks({ test, choice, until, pref, localActions, yearEnd, headlessControl }) {
  const adsOnly = () => choice(false, true);
  const check = (label, options, run) =>
    test(label, options, async (h) => {
      const observation = await run(h);
      auditWire(h);
      return observation;
    });
  async function recognized(h, count) {
    await until(
      async () => {
        const frame = h.page.frames().find((f) => f !== h.page.mainFrame());
        return (
          !!frame &&
          (await frame
            .evaluate(
              ({ id, n }) => {
                const pixel = window.fbq?.getState?.()?.pixels?.find((p) => p.id === id);
                return (
                  pixel?.eventCount === n &&
                  performance.getEntriesByType("resource").some((r) => r.name.includes("/signals/config/"))
                );
              },
              { id: ID, n: count },
            )
            .catch(() => false))
        );
      },
      "official SDK did not recognize " + count + " PageView commands",
    );
  }
  await check("same SDK and two public pages", { choice: adsOnly() }, async (h) => {
    await h.go("/inicio");
    await recognized(h, 1);
    await h.go("/contacto");
    await recognized(h, 2);
    if (!headlessControl) await until(() => hits(h).length >= 2, "two official PageView requests");
    await pause(1200);
    assert.deepEqual(
      hits(h).map((hit) => [hit.ev, hit.dl]),
      headlessControl
        ? []
        : [
            ["PageView", QA + "/#/inicio"],
            ["PageView", QA + "/#/contacto"],
          ],
    );
    assert.equal(pixelRequests(h).filter((r) => r.path.endsWith("/fbevents.js")).length, 1);
    return {
      SDKCommands: 2,
      collectorEvents: hits(h).length,
      browserMode: headlessControl ? "headless" : "headed",
    };
  });
  if (headlessControl) return;

  for (const [state, value] of [
    ["no choice", null],
    ["necessary only", choice(false, false)],
    ["external only", { ...choice(false, false), external: true }],
    ["statistics only", choice(true, false)],
    ["v2", choice(true, true, 2)],
    ["expired", { ...adsOnly(), savedAt: Date.now() - 181 * 86400000 }],
  ]) {
    await check("advertising denied / " + state, { choice: value }, async (h) => {
      await h.go("/bar/bar-uno");
      await h.page.getByRole("heading", { name: "Bar Uno", exact: true }).waitFor();
      if (!value) await h.page.getByRole("button", { name: "Solo necesarias" }).click();
      await h.go("/asuncion");
      await pause(450);
      noPixel(h);
      await noPixelCookies(h);
    });
  }
  await check("official profile and campaign actions", { choice: adsOnly() }, async (h) => {
    await localActions(h);
    await until(() => hits(h).some((x) => x.ev === "PromoOpen"), "profile detail events");
    await yearEnd(h);
    await until(
      () => hits(h).some((x) => x.ev === "WhatsAppClick" && x["cd[placement]"] === "year_end_review"),
      "final explicit WhatsApp click",
    );
    await pause(800);
    const profile = { page_key: "bar_profile", venue_type: "bar", venue_slug: "bar-uno" };
    const campaign = { page_key: "year_end", flow: "fin_de_ano_2026" };
    const expected = [
      ["PageView", profile],
      ["ViewContent", profile],
      ["WhatsAppClick", { ...profile, placement: "bar_reservation", channel: "whatsapp", flow: "venue" }],
      ["DirectionsClick", { ...profile, placement: "profile_location" }],
      ["PromoOpen", { ...profile, placement: "venue_promo" }],
      ["PageView", { page_key: "year_end" }],
      ["ConvocationOpen", { ...campaign, placement: "hero" }],
      ["ConvocationDraftReady", campaign],
      ["WhatsAppClick", { ...campaign, placement: "year_end_review", channel: "whatsapp" }],
    ];
    assert.equal(hits(h).length, expected.length, "no additional automatic or conversion events");
    for (const [name, data] of expected) {
      const matching = hits(h).filter((hit) => hit.ev === name && hit["cd[page_key]"] === data.page_key);
      assert.equal(matching.length, 1, name + " " + data.page_key);
      assert.deepEqual(custom(matching[0]), data);
      assert.equal(
        matching[0].dl,
        QA + "/#/" + (data.page_key === "year_end" ? "fin-de-ano" : "bar/bar-uno"),
      );
    }
    assert.equal(h.records.filter((r) => r.vendor === "ga4").length, 0, "advertising alone cannot load GA4");
  });
  await check(
    "search, URL, referrer and private markers",
    { choice: adsOnly(), referrer: "https://www.partner.com/QA_REF?q=QA_PRIVATE" },
    async (h) => {
      await h.visit(
        QA + "/?fbclid=QA_AD_ID&igsh=QA_PRIVATE&utm_source=instagram#/bar/bar-uno?q=QA_PRIVATE&igshid=QA_AD_ID&gclid=QA_AD_ID&gad_source=1",
      );
      await until(() => hits(h).length >= 2, "profile view and content");
      await pause(500);
      assert.deepEqual(
        hits(h)
          .map((hit) => hit.ev)
          .sort(),
        ["PageView", "ViewContent"],
      );
      for (const hit of hits(h)) assert.equal(hit.dl, QA + "/#/bar/bar-uno");
    },
  );
  await check("effective navigation, aliases and browser back", { choice: adsOnly() }, async (h) => {
    const paths = ["/asuncion", "/bar/bar-uno", "/bar/bar-dos", "/bar/bar-uno", "/club/club-uno", "/inicio"];
    const views = () =>
      hits(h)
        .filter((hit) => hit.ev === "PageView")
        .map((hit) => hit.dl.slice(QA.length + 2));
    for (const [index, route] of paths.entries()) {
      if (index === 3) await h.page.goBack();
      else await h.go(route);
      await until(() => views().length >= index + 1, "view for " + route);
      if (index === 1) {
        await h.page.locator("[data-theme-toggle]").click();
        await h.go(route + "?sort=az");
      }
    }
    await h.go("/");
    await pause(650);
    assert.deepEqual(views(), paths);
    assert.deepEqual(
      hits(h)
        .filter((v) => v.ev === "ViewContent")
        .map((v) => v["cd[venue_slug]"]),
      ["bar-uno", "bar-dos", "bar-uno", "club-uno"],
    );
    assert.equal(hits(h).length, 10);
  });
  await check("grant, withdraw across tabs, expiry and fresh grant", { choice: null }, async (h) => {
    await h.go("/inicio");
    await h.page.locator("[data-r4-cookie-accept]").click();
    await until(() => hits(h).length === 1, "view after affirmative choice");
    await h.context.addCookies([
      { url: QA, name: "_fbc", value: "test" },
      { url: QA, name: "own_keep", value: "test" },
    ]);
    const stopped = pixelRequests(h).length;
    await pref(h, choice(true, false));
    assert.equal(await h.page.locator(pixelFrame).count(), 0);
    await noPixelCookies(h);
    await h.go("/asuncion");
    await pause(450);
    assert.equal(pixelRequests(h).length, stopped);
    await pref(h, { ...adsOnly(), savedAt: Date.now() - 180 * 86400000 + 2400 });
    await until(() => hits(h).length === 2, "fresh consent at current Asunción view");
    const beforeExpiry = pixelRequests(h).length;
    await h.page.locator("#r4-cookie-banner").waitFor();
    assert.equal(await h.page.locator(pixelFrame).count(), 0);
    await noPixelCookies(h);
    assert((await h.context.cookies()).some((c) => c.name === "own_keep"));
    await h.go("/inicio");
    await pause(450);
    assert.equal(pixelRequests(h).length, beforeExpiry);
    assert.deepEqual(
      hits(h).map((x) => x.dl),
      [QA + "/#/inicio", QA + "/#/asuncion"],
    );
  });
  await check("sensitive entry points with a saved advertising choice", { choice: adsOnly() }, async (h) => {
    for (const suffix of [
      "/eventos#/inicio",
      "/?code=QA_ACCESS#/inicio",
      "/#/payments/access/status?ref=QA_ORDER",
      "/#/club/unpublished",
    ]) {
      await h.page.goto(QA + suffix);
      await pause(300);
      assert.equal(await h.page.locator(pixelFrame).count(), 0);
    }
    noPixel(h);
  });
  await check(
    "active Pixel leaves before sensitive navigation",
    { choice: adsOnly(), holdEvents: true },
    async (h) => {
      await h.go("/inicio");
      await until(() => hits(h).length === 1, "first PageView");
      const before = pixelRequests(h).length;
      for (const route of [
        "/eventos",
        "/access/checkin/QA_ACCESS",
        "/payments/access/status?ref=QA_ORDER",
        "/auth/login",
        "/panel",
        "/evento/QA_PRIVATE",
        "/reservar/bar-dos",
      ]) {
        await h.page.evaluate((route) => {
          location.hash = route;
        }, route);
        await h.page.waitForFunction((route) => location.hash === "#" + route, route);
        assert.equal(await h.page.locator(pixelFrame).count(), 0, route);
      }
      await pause(1450);
      assert.equal(pixelRequests(h).length, before);
      await h.go("/asuncion");
      await until(() => hits(h).length === 2, "return to public page");
      assert.deepEqual(
        hits(h).map((x) => x.dl),
        [QA + "/#/inicio", QA + "/#/asuncion"],
      );
    },
  );
  for (const phase of ["SDK", "configuration"]) {
    const isPending = (h) =>
      pixelRequests(h).some((r) =>
        phase === "SDK" ? r.path.endsWith("/fbevents.js") : r.path.startsWith("/signals/config/"),
      );
    async function prepareReservation(h) {
      await h.go("/bar/bar-uno");
      await until(() => isPending(h), "pending " + phase);
      const link = h.page.getByRole("link", { name: "Reservar en Bar Uno" }).first();
      await link.evaluate((el) => {
        el.addEventListener("click", (e) => e.preventDefault(), { once: true });
        el.click();
      });
    }
    await check(
      "fast public navigation during " + phase,
      {
        choice: adsOnly(),
        delay: phase === "SDK" ? 2300 : 0,
        pixelConfigDelay: phase === "configuration" ? 2300 : 0,
      },
      async (h) => {
        await prepareReservation(h);
        await h.go("/fin-de-ano");
        await h.page.locator("button.ny-primary").click();
        assert.equal(hits(h).length, 0, "both pages visited before the delayed resource completes");
        await until(() => hits(h).length >= 5, "preserve both public visits and their actions");
        await pause(450);
        assert.deepEqual(
          hits(h).map((hit) => [hit.ev, hit.dl, hit["cd[page_key]"]]),
          [
            ["PageView", QA + "/#/bar/bar-uno", "bar_profile"],
            ["ViewContent", QA + "/#/bar/bar-uno", "bar_profile"],
            ["WhatsAppClick", QA + "/#/bar/bar-uno", "bar_profile"],
            ["PageView", QA + "/#/fin-de-ano", "year_end"],
            ["ConvocationOpen", QA + "/#/fin-de-ano", "year_end"],
          ],
        );
      },
    );
    for (const cut of ["revocation", "sensitive route"]) {
      await check(
        "pending " + phase + " / " + cut,
        {
          choice: adsOnly(),
          delay: phase === "SDK" ? 950 : 0,
          pixelConfigDelay: phase === "configuration" ? 950 : 0,
        },
        async (h) => {
          await prepareReservation(h);
          const inFlight = pixelRequests(h).length;
          if (cut === "revocation") await pref(h, choice(false, false));
          else
            await h.page.evaluate(() => {
              location.hash = "/access/checkin/QA_ACCESS";
            });
          await pause(1400);
          assert.equal(await h.page.locator(pixelFrame).count(), 0);
          assert.equal(hits(h).length, 0, "no queued events after opt-out or operational navigation");
          assert.equal(pixelRequests(h).length, inFlight, "no further requests after cut");
          if (cut === "revocation") await noPixelCookies(h);
          await h.go("/inicio");
          if (cut === "revocation") await pref(h, adsOnly());
          await until(() => hits(h).length > 0, "fresh public PageView");
          await pause(450);
          assert.deepEqual(
            hits(h).map((hit) => [hit.ev, hit.dl]),
            [["PageView", QA + "/#/inicio"]],
          );
        },
      );
    }
  }
}
module.exports = { runPixelChecks };
