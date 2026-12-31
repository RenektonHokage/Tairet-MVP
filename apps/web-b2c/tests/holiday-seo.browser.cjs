// node tests/holiday-seo.browser.cjs <dist> <playwright-core> <chrome.exe> [--closed]
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { harness, QA } = require("./measurement-harness.cjs");
const parties = require("../src/components/yearEnd/guide/program.json");
const [dist, playwrightModule, executablePath] = process.argv.slice(2);
const { chromium } = require(playwrightModule);
const site = "https://www.tairet.com.py";
const guide = "/fin-de-ano/guia";
const route = p => "/fin-de-ano/fiesta/" + p.slug;
const html = pathname => readFileSync(path.join(dist, pathname.slice(1), "index.html"), "utf8");
const now = new Date("2026-12-27T19:00:00-03:00");
const closed = process.argv[5] === "--closed";
const archived = event => closed || event.date === "2026-12-25";
const active = parties.filter(p => !archived(p));

if (closed) {
  const sitemap = readFileSync(path.join(dist, "sitemap.xml"), "utf8");
  assert.doesNotMatch(sitemap, /\/fin-de-ano\/(guia|fiesta)/);
  for (const pathname of [guide, ...parties.map(route)]) {
    const raw = html(pathname);
    assert.match(raw, /name="robots" content="noindex, follow"/);
    assert.doesNotMatch(raw, /tairet-event-schema|schema.org\/ItemList/);
    assert.ok(raw.includes('rel="canonical" href="' + site + pathname + '"'));
  }
  assert.doesNotMatch(html("/plan"), /schema.org\/ItemList/);
}

// Inspect the original HTML separately from the live document to catch transient replacements.
function head(page, source) {
  return page.evaluate(raw => {
    const doc = raw === undefined ? document : new DOMParser().parseFromString(raw, "text/html");
    const all = selector => Array.from(doc.head.querySelectorAll(selector));
    return {
      title: doc.title,
      canonical: all('link[rel="canonical"]').map(el => el.href),
      description: all('meta[name="description"]').map(el => el.content),
      images: all('meta[property="og:image"]').map(el => el.content),
      robots: all('meta[name="robots"]').map(el => el.content),
      schema: all('script[type="application/ld+json"]').map(el => JSON.parse(el.textContent)),
    };
  }, source);
}

async function checkProfile(page, event, held = false) {
  const expected = await head(page, html(route(event)));
  assert.deepEqual(expected.canonical, [site + route(event)]);
  assert.ok(expected.title && expected.description.length === 1 && expected.description[0]);
  assert.deepEqual(expected.images, [site + event.art]);
  const events = expected.schema.filter(s => s["@type"] === "Event");
  if (archived(event)) {
    assert.deepEqual(expected.robots, ["noindex, follow"]);
    assert.deepEqual(events, []);
  } else {
    assert.doesNotMatch(expected.robots.join(), /noindex/);
    assert.deepEqual(events.map(s => s["@id"]), [site + route(event) + "#event"]);
  }
  const selector = '.fn-profile[data-slug="' + event.slug + '"]';
  if (held) assert.equal(await page.locator(selector).count(), 0);
  else await page.locator(selector).waitFor();
  if (!held && !archived(event) && event.slug === "cover-new-year") {
    assert.equal(events[0].startDate, "2026-12-31T23:59:00-03:00");
    const date = page.locator(selector + " .r-date time");
    assert.equal(await date.getAttribute("datetime"), events[0].startDate);
    assert.match(await date.innerText(), /31 (?:de diciembre de|dic) 2026/);
    assert.match(await page.locator(selector + " .r-time").innerText(), /23:59/);
  }
  const current = await head(page);
  for (const key of Object.keys(expected)) {
    assert.deepEqual(current[key], expected[key], event.slug + (held ? " while loading " : " after mount ") + key);
  }
}

async function checkList(page, events, source) {
  if (!source) {
    await page.waitForFunction(n => document.querySelectorAll("#hw-grid .hw-event").length === n, events.length);
    for (const selector of ["#hw-result-count", ".hp-map-summary small"]) {
      const value = await page.locator(selector).textContent();
      assert.equal(Number.parseInt(value, 10), events.length, selector + " count");
    }
    const map = page.locator(".hp-map-actions a");
    if (events.length) {
      const selected = await map.getAttribute("href");
      assert.ok(events.some(e => route(e) === selected), "Map selection must match the filtered grid");
    } else assert.equal(await map.count(), 0);
  }
  const data = await page.evaluate(raw => {
    const doc = raw === undefined ? document : new DOMParser().parseFromString(raw, "text/html");
    const lists = doc.querySelectorAll('[itemtype="https://schema.org/ItemList"]');
    const links = Array.from(doc.querySelectorAll('[itemprop="itemListElement"]'), item => {
      const field = key => item.querySelector('[itemprop="' + key + '"]');
      const link = item.querySelector("a[href]");
      const url = field("url");
      return {
        inList: lists[0]?.contains(item),
        type: item.getAttribute("itemtype"),
        position: field("position")?.content,
        name: field("name")?.content ?? field("name")?.textContent.trim(),
        href: link?.getAttribute("href"),
        url: url?.content ?? (url?.getAttribute("href") && new URL(url.getAttribute("href"), "https://www.tairet.com.py").href),
        card: item.matches("#hw-grid .hw-event") && url?.tagName === "META",
      };
    });
    return { lists: lists.length, links };
  }, source);
  const label = source ? "HTML" : "React";
  assert.equal(data.lists, events.length ? 1 : 0, label + " guide lists");
  assert.equal(data.links.length, events.length, label + " list size");
  // The HTML and the daily editorial rotation may have different permutations.
  const expected = new Map(events.map(e => [route(e), e.title]));
  for (const [index, item] of data.links.entries()) {
    assert.ok(item.inList && (source || item.card), label + " list item outside grid");
    assert.equal(item.type, "https://schema.org/ListItem");
    assert.equal(item.position, String(index + 1));
    assert.ok(expected.has(item.href), label + " unknown or repeated party " + item.href);
    assert.equal(item.name, expected.get(item.href));
    assert.equal(item.url, site + item.href);
    expected.delete(item.href);
  }
  assert.equal(expected.size, 0);
}

async function guideFlow(page) {
  const raw = html(guide);
  const expected = await head(page, raw);
  assert.deepEqual(expected.canonical, [site + guide]);
  assert.ok(!expected.schema.some(s => s["@type"] === "Event"));
  assert.ok(!parties.some(p => expected.images.includes(site + p.art)));
  await checkList(page, active, raw);
  const reset = async () => {
    await checkList(page, active);
    assert.deepEqual(await head(page), expected);
  };
  await reset();
  const days = [...new Set(active.map(p => p.date))];
  const newYearOnly = days.every(day => day === "2026-12-31" || day === "2027-01-01");
  if (newYearOnly) {
    assert.deepEqual(days.sort(), ["2026-12-31", "2027-01-01"]);
    assert.equal(await page.locator("#hw-dates, [data-hw-date], .hp-map-tabs").count(), 0);
    assert.match(expected.description[0], /31 de diciembre.*1 de enero de 2027/);
    const cover = page.locator('[data-event-id="cover-new-year"]');
    assert.equal(await cover.locator("time").getAttribute("datetime"), "2026-12-31");
    assert.match(await cover.innerText(), /23:59/);
  } else {
    for (const day of days) {
      await page.locator('[data-hw-date="' + day + '"]').click();
      await checkList(page, active.filter(p => p.date === day));
    }
    await page.locator('[data-hw-date="all"]').click();
    await reset();
  }
  const search = page.locator("#hw-query");
  await search.pressSequentially("Wynwood");
  await checkList(page, active.filter(p => p.place === "Wynwood"));
  assert.equal(await search.inputValue(), "Wynwood");
  if (!newYearOnly) {
    // Clear the query and pick a date in the same turn, before React catches up.
    await search.evaluate((input, day) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      document.querySelector('[data-hw-date="' + day + '"]').click();
    }, days[0]);
    await page.locator('[data-hw-date="' + days[0] + '"][aria-pressed="true"]').waitFor();
    assert.equal(await search.inputValue(), "");
    await checkList(page, active.filter(p => p.date === days[0]));
    await page.locator('[data-hw-date="all"]').click();
  } else {
    await search.fill("31/12");
    await checkList(page, active.filter(p => p.date === "2026-12-31"));
    await search.fill("31 dic · 23:30 hs");
    await checkList(page, active.filter(p => p.slug === "kova-kream"));
    assert.equal(await page.locator(".hp-map-date").innerText(), "31 dic · 23:30");
    for (const query of ["reguetón", "reggaeton"]) {
      await search.fill(query);
      await checkList(page, active.filter(p => ["cover-new-year", "boticario", "zazil"].includes(p.slug)));
    }
    await search.fill("1 de enero");
    await checkList(page, active.filter(p => p.date === "2027-01-01"));
    await search.fill("COVER 31/12 23:59");
    await checkList(page, active.filter(p => p.slug === "cover-new-year"));
    assert.equal(await page.locator(".hp-map-date").innerText(), "31 dic · 23:59");
    await search.fill("");
  }
  await reset();
  await search.fill("Luque");
  await checkList(page, active.filter(p => p.city === "Luque"));
  assert.deepEqual(await head(page), expected);
  await search.fill("sin-coincidencias-qa");
  await checkList(page, []);
  await page.locator("#hw-empty button").click();
  await reset();
  for (const selector of ['[data-event-id="cover-new-year"] .hw-card-link', '[data-event-id="ox-grupo-flo"] .hw-card-link', '[data-event-id="kova-kream"] .hw-card-link', ".hp-map-actions a"]) {
    const link = page.locator(selector).first();
    const href = await link.getAttribute("href");
    const event = active.find(p => route(p) === href);
    assert.ok(event, "Visible selection must resolve to a listed event");
    await link.click();
    await checkProfile(page, event);
    await page.locator(".fn-profile .dis-profile-back").click();
    await reset();
  }
  if (newYearOnly) {
    // Old bookmarks must not leave a hidden filter on either side of midnight.
    await page.goto(QA + "/#" + guide + "?fecha=2027-01-01", { waitUntil: "domcontentloaded" });
    await reset();
    await page.goto(QA + "/#" + guide + "?fecha=2026-12-31&q=Wynwood", { waitUntil: "domcontentloaded" });
    await checkList(page, active.filter(p => p.place === "Wynwood"));
    assert.equal(await search.inputValue(), "Wynwood");
    await search.fill("");
    await reset();
    assert.doesNotMatch(page.url(), /[?&](fecha|q)=/);
  }
}

async function rollover(browser, viewport) {
  const { context, page, errors, unexpected, records } = await harness(browser, {
    dist, assets: dist,
    choice: { version: 3, savedAt: now.getTime(), external: false, analytics: false, advertising: false },
  });
  const at = async time => {
    await page.clock.setFixedTime(new Date(time + ":00-03:00"));
    await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  };
  try {
    await page.setViewportSize(viewport);
    const access = page.locator("#access");
    for (const slug of ["boticario", "zazil"]) {
      await at("2026-12-31T15:59");
      await page.goto(QA + "/#/fin-de-ano/fiesta/" + slug);
      await page.locator('.fn-profile[data-slug="' + slug + '"]').waitFor();
      await access.getByRole("tab", { name: "Mesas" }).click();
      const voucher = access.getByText(/Retiro de vouchers/);
      await voucher.waitFor();
      assert.match(await voucher.innerText(), /16:00.*La Cabra Sport Bar/);
      if (slug === "boticario") {
        assert.equal(await access.locator('input[name="table"]:disabled').count(), 2);
      }
      await at("2026-12-31T16:00");
      await voucher.waitFor({ state: "detached" });
      await access.getByRole("tab", { name: "Entradas" }).click();
      await at("2026-12-31T20:59");
      assert.match(await access.innerText(), /Hasta las 21:00/);
      assert.equal(await access.locator(".r-price-list dd:visible").count(), 2);
      assert.equal(await access.locator('a[href*="ticketea"]:visible').count(), 1);
      await at("2026-12-31T21:00");
      await access.getByRole("heading", { name: "Venta en puerta" }).waitFor();
      assert.doesNotMatch(await access.innerText(), /Ticketea|Gs\.|anticipadas/i);
      assert.equal(await access.locator('a[href*="ticketea"]').count(), 0);
      await page.goto(QA + "/#" + guide);
      const filter = page.locator("#hw-query");
      await filter.fill(slug);
      const card = page.locator('[data-event-id="' + slug + '"] .hw-price');
      const map = page.locator(".hp-map-price");
      await page.locator("#hw-grid .hw-event:only-child").waitFor();
      for (const slot of [card, map]) assert.equal(await slot.innerText(), "Venta en puerta");
    }
    await at("2026-12-31T23:59");
    await page.goto(QA + "/#/fin-de-ano/fiesta/kova-kream");
    const choices = access.locator(".r-choice:visible");
    await choices.nth(3).click();
    assert.doesNotMatch(await access.innerText(), /Hasta el 29\/12/);
    assert.match(await access.innerText(), /whisky/);
    await access.getByRole("button", { name: "Aumentar entradas" }).click();
    const contact = access.getByRole("button", { name: "Continuar por WhatsApp" });
    await contact.click();
    const modal = page.locator("#ticket-message[open]");
    assert.match(await modal.locator("textarea").inputValue(), /Hombres · Con barra libre/);
    await at("2027-01-01T00:01");
    assert.match(await modal.locator("textarea").inputValue(), /2 entradas.*Hombres · Con barra libre/);
    await page.keyboard.press("Escape");
    await choices.first().click();
    assert.doesNotMatch(await access.innerText(), /whisky/);
    await contact.click();
    assert.match(await modal.locator("textarea").inputValue(), /Mujeres · Sin barra libre/);
    assert.equal(await choices.count(), 4);
    await at("2027-01-02T00:00");
    await modal.waitFor({ state: "detached" });
    await access.getByText("Evento finalizado").waitFor();
    assert.equal(await access.locator("a,button").count(), 0);
    assert.deepEqual([...errors, ...unexpected, ...records], []);
    console.log("PASS", viewport.width, "voucher cutoff, box office, map, midnight and WhatsApp");
  } finally {
    await context.close();
  }
}

async function scenario(browser, viewport, event) {
  const { context, page, errors, unexpected, records } = await harness(browser, {
    dist, assets: dist,
    choice: { version: 3, savedAt: now.getTime(), external: false, analytics: false, advertising: false },
  });
  const writes = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  try {
    await page.setViewportSize(viewport);
    await page.clock.setFixedTime(now);
    const target = route(event);
    const modulePath = /\/HolidayProfile-[^/]+\.js$/;
    await context.route("**/*", async intercept => {
      const req = intercept.request();
      const url = new URL(req.url());
      if (!["GET", "OPTIONS"].includes(req.method())) {
        writes.push(req.method());
        return intercept.abort();
      }
      if (url.origin === QA && url.pathname === target && req.isNavigationRequest()) {
        return intercept.fulfill({ contentType: "text/html", body: html(target) });
      }
      if (modulePath.test(url.pathname)) await gate;
      return intercept.fallback();
    });
    await Promise.all([
      page.waitForRequest(req => modulePath.test(req.url())),
      page.goto(QA + target, { waitUntil: "domcontentloaded" }),
    ]);
    // The dock mounts outside Suspense, after the public route has updated the head.
    await page.locator(".tairet-dock").waitFor({ state: "attached" });
    await checkProfile(page, event, true);
    release();
    await checkProfile(page, event);
    await page.locator(".fn-profile .dis-profile-back").click();
    if (closed) {
      await page.getByRole("heading", { name: /Edición finalizada/ }).waitFor();
      assert.equal(await page.locator("#hw-grid, .hp-map-panel, .guide-actions").count(), 0);
    } else await page.locator("#hw-grid").waitFor();
    if (archived(event)) assert.deepEqual(await head(page), await head(page, html(guide)));
    else await guideFlow(page);
    assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    assert.deepEqual(records, []);
    console.log("PASS", viewport.width, target, "delayed entry, navigation and guide");
  } finally {
    release();
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath, headless: true,
    args: ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"],
  });
  try {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      if (!closed) await rollover(browser, viewport);
      for (const slug of ["wynwood-starlight", "the-last-of-anormal"]) {
        await scenario(browser, viewport, parties.find(p => p.slug === slug));
      }
    }
  } finally {
    await browser.close();
  }
})();
