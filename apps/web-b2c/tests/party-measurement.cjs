const assert = require("node:assert/strict");
const { unsafe, decoded } = require("./measurement-harness.cjs");

module.exports = async function checkParties({ browser, suite, stats, delay, until, QA, marker }) {
  const guide = "/fin-de-ano/guia";
  const slug = "cover-new-year";
  const detail = "/fin-de-ano/fiesta/";
  const profile = detail + slug;
  const card = '[data-event-id="' + slug + '"]';
  const fixed = Date.parse("2026-12-26T15:00:00Z");
  const choice = { ...stats, savedAt: fixed, statisticsNotice: 3 };
  const run = (name, options, check) => suite(browser, name, { party: true, choice, ...options }, async h => {
    await h.page.clock.setFixedTime(fixed);
    h.page.setDefaultTimeout(10000);
    // Prevent any outbound navigation, including a new tab, after the app handles the click.
    await h.page.addInitScript(() => document.addEventListener("click", event => {
      if (event.target.closest("a[target='_blank']")) event.preventDefault();
    }));
    await check(h);
    assert.deepEqual(h.own, []);
    assert.deepEqual(h.missing, []);
    for (const { url, body, referer, vendor, topUrl } of h.records) {
      // topUrl is the harness observation, not part of the network request.
      const payload = decoded(url + " " + body + " " + referer);
      assert(!unsafe.test(payload), "Private data in " + vendor);
      assert(!topUrl.includes("token="), "Request on a callback");
      if (vendor === "meta") assert(!payload.includes(detail));
    }
    for (const queue of await h.queues()) assert(!unsafe.test(decoded(queue)));
  });
  await run("Mobile guide, favorites, profile, contact and back", {}, async h => {
    const { page, events } = h;
    await page.setViewportSize({ width: 390, height: 844 });
    await h.visit(QA + guide + "?fecha=2026-12-31");
    await h.expectViews([guide]);
    await page.locator("#hw-query").fill("COVER");
    await page.locator(card).scrollIntoViewIfNeeded();
    await delay(300);
    assert.deepEqual(events, []);
    await until(() => events.length === 1, "visible card");
    assert.deepEqual(events, [["party_card_view", slug, guide]]);
    await page.locator(card + " .hw-save").click();
    await page.locator(card + " .hw-save").click();
    await page.locator("#hw-query").fill(marker);
    await page.locator(card).waitFor({ state: "detached" });
    await page.locator("#hw-query").fill("COVER");
    await page.locator(card).scrollIntoViewIfNeeded();
    await delay(1250);
    assert.deepEqual(events.slice(1), [["party_save", slug, guide]]);
    await page.locator(card + " a").click();
    await h.expectViews([guide, profile]);
    assert.deepEqual(events[2], ["party_guide_click", slug, guide]);
    await page.locator(".fn-contact > button:visible").first().click();
    await delay(150);
    assert.equal(events.length, 3);
    await page.locator("dialog[open] a").click();
    await page.keyboard.press("Escape");
    await page.locator(".ep-map-actions a").click();
    await until(() => events.length === 5, "links from the actual party");
    assert.deepEqual(events.slice(3), [["party_whatsapp", slug, profile], ["party_directions", slug, profile]]);
    await until(() => h.hits("ga4").some(r => r.en === "party_directions"), "GA4 party actions");
    const hits = h.hits("ga4");
    assert.deepEqual(hits.filter(r => r.en === "page_view").map(r => r.dl), [QA + "/#" + guide, QA + "/#" + profile]);
    assert.deepEqual(hits.filter(r => r.en.startsWith("party_")).map(r => [r.en, r["ep.party_slug"]]),
      events.map(([name, id]) => [name, id]));
    await page.locator(".dis-profile-back").click();
    await h.expectViews([guide, profile, guide]);
  });
  await run("A quick guide click keeps its original page while the SDK loads", {
    choice: { ...choice, statisticsNotice: 2 }, delay: 2300,
  }, async h => {
    await h.go(guide + "?q=cover");
    await h.page.locator(card + " a").click();
    await h.expectViews([guide, profile]);
    // Allow time for both the delayed SDK and its own batched network flush.
    await until(() => h.hits("ga4").filter(r => r.en === "page_view").length >= 2, "Both GA4 views", 14000);
    const hits = h.hits("ga4");
    assert.deepEqual(hits.filter(r => r.en === "page_view").map(r => r.dl), [QA + "/#" + guide, QA + "/#" + profile]);
    assert.deepEqual(hits.filter(r => r.en === "party_guide_click").map(r => [r.dl, r["ep.party_slug"]]),
      [[QA + "/#" + guide, slug]]);
    assert.deepEqual(h.events, []);
  });
  await run("Desktop, shared bookmark, ticket vendor and Instagram", {
    choice: { ...choice, advertising: true }, pixelFixture: true,
  }, async h => {
    await h.visit(QA + "/plan?f=cv");
    await h.expectViews([profile]);
    await h.go(detail + "ox-grupo-flo");
    await h.page.locator("#access a.ep-action:visible").first().click();
    await h.go(detail + "liv-new-year");
    await h.page.locator(".fn-contact > button:visible").first().click();
    await h.page.locator("dialog[open] a").click();
    await h.expectViews([profile, detail + "ox-grupo-flo", detail + "liv-new-year"]);
    assert.deepEqual(h.events, [
      ["party_tickets", "ox-grupo-flo", detail + "ox-grupo-flo"],
      ["party_instagram", "liv-new-year", detail + "liv-new-year"],
    ]);
    assert(!h.records.some(r => r.vendor === "meta"));
  });
  await run("Direct party, previous Vercel notice, private callback and unknown slug", {
    choice: { ...choice, statisticsNotice: 2 },
  }, async h => {
    await h.visit(QA + profile + "?q=" + marker);
    await h.expectViews([profile]);
    await h.page.locator(".ep-map-actions a").click();
    await h.go(profile + "?token=" + marker);
    await h.page.locator(".ep-map-actions a").click();
    await h.go(detail + "not-published");
    await h.expectViews([profile, guide]);
    assert.deepEqual(h.events, []);
  });
  await run("Map and saved links, with no save on a rejected sixth choice", {}, async h => {
    const { page, events } = h;
    await h.go(guide + "?q=cover");
    await page.locator(".hp-map-actions button").click();
    await page.locator(".hp-map-actions a").click();
    await h.expectViews([guide, profile]);
    assert.deepEqual(events.filter(e => e[0] !== "party_card_view"),
      [["party_save", slug, guide], ["party_guide_click", slug, guide]]);
    await page.locator(".dis-profile-back").click();
    await page.locator(".guide-actions [aria-haspopup=dialog]").click();
    await page.locator("dialog[open] .pp-profile").click();
    await h.expectViews([guide, profile, guide, profile]);
    await page.locator(".dis-profile-back").click();
    await page.locator("#hw-query").fill("");
    const remaining = page.locator('.hw-save[aria-pressed="false"]');
    for (let i = 0; i < 5; i++) await remaining.first().click();
    await page.locator("dialog[open]").waitFor();
    await delay(1100);
    assert.equal(events.filter(e => e[0] === "party_save").length, 5);
    assert.equal(events.filter(e => e[0] === "party_guide_click").length, 2);
  });
  await run("No visible-card event behind the favorites dialog or after revocation", {}, async h => {
    const { page } = h;
    await page.setViewportSize({ width: 390, height: 844 });
    await h.go(guide + "?q=cover");
    await page.locator(card).evaluate(el => {
      el.scrollIntoView({ block: "center", behavior: "instant" });
      document.querySelector(".guide-actions [aria-haspopup=dialog]").click();
    });
    await page.locator("dialog[open]").waitFor();
    await delay(1100);
    assert.deepEqual(h.events, []);
    // Revoke while the card is still covered. Opening another tab on a slow
    // machine can otherwise give the uncovered card a full, valid second.
    const other = await h.context.newPage();
    await other.goto(QA + "/tairet-measurement.html");
    await other.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), {
      key: require("./measurement-harness.cjs").KEY, value: { ...choice, analytics: false },
    });
    await page.bringToFront();
    await page.locator('iframe[title="Vercel Web Analytics"]').waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await page.locator(card + " .hw-save").click();
    await delay(1150);
    assert.deepEqual(h.events, []);
  });
  await run("Advertising alone cannot measure party visits or actions", {
    choice: { ...choice, analytics: false, advertising: true }, pixelFixture: true,
  }, async h => {
    await h.visit(QA + profile);
    await h.page.locator(".ep-map-actions a").click();
    await h.go(guide);
    await h.page.locator(card + " .hw-save").click();
    await delay(1150);
    assert.equal(h.loads(), 0);
    assert.deepEqual(h.events, []);
    assert.deepEqual(h.hits("ga4"), []);
  });
};
