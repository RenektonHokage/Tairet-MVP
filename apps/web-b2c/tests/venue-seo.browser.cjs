// node tests/venue-seo.browser.cjs <dist> <playwright-core> <chrome.exe>
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { harness, QA } = require("./measurement-harness.cjs");
const names = require("../src/content/venues.public.json");
const details = require("../src/content/venueDetails.public.json");
const parties = require("../src/components/yearEnd/guide/program.json");
const [dist, playwrightModule, executablePath] = process.argv.slice(2);
const { chromium } = require(playwrightModule);
const site = "https://www.tairet.com.py";
const profiles = {
  "/club/wynwood-asuncion": "/asuncion/discotecas",
  "/bar/los-lopez-bar-de-rio": "/asuncion/bares",
  "/club/sanber-papaya-park": "/san-bernardino/discotecas",
  "/club/sanber-amelia": "/san-bernardino/discotecas",
  "/bar/chinchilla": "/asuncion/bares",
  "/bar/koape-rooftop": "/asuncion/bares",
  "/club/ce-la-vie": "/asuncion/discotecas",
};
const descriptionTrials = {
  "/bar/chinchilla": ["Chinchilla – Horarios y reservas en Asunción | TAIRET", /carta.*Chinchilla.*WhatsApp.*horarios.*Ciudad Nueva/i],
  "/bar/koape-rooftop": ["Ko’ape Rooftop – Horarios y reservas en Asunción | TAIRET", /carta.*Ko’ape.*horarios.*WhatsApp.*Zenith/i],
  "/club/ce-la-vie": ["Cé La Vie – Discoteca en Asunción · Entradas y mesas | TAIRET", /entradas y mesas.*Cé La Vie.*Plaza Moiety.*sábado.*edad/i],
};

// Parse the response separately so React cannot repair a broken initial document.
async function readHead(page, html) {
  const { og, twitter, ...head } = await page.evaluate((source) => {
    const doc = source === undefined ? document : new DOMParser().parseFromString(source, "text/html");
    const all = (selector) => Array.from(doc.querySelectorAll(selector));
    return {
      title: doc.title,
      descriptions: all('meta[name="description"]').map(el => el.content),
      og: all('meta[property="og:description"]').map(el => el.content),
      twitter: all('meta[name="twitter:description"]').map(el => el.content),
      canonical: all('link[rel="canonical"]').map(el => el.href),
      images: all('meta[property="og:image"]').map(el => el.content),
      schemas: all('script[type="application/ld+json"]').map(el => ({ id: el.id, data: JSON.parse(el.textContent) })),
    };
  }, html);
  assert.deepEqual(og, head.descriptions);
  assert.deepEqual(twitter, head.descriptions);
  return head;
}

async function scenario(browser, viewport, route, mode) {
  const [, type, slug] = route.split("/");
  const { id, city, address, description, image } = details[route];
  const local = {
    id, city, address, description, type, slug, name: names[route], is_published: true,
    commercial_mode: mode, attributes: [], additional_info: [], hours: [], opening_hours: null,
    gallery: [], promotions: [], cover_url: image, latitude: null, longitude: null,
  };
  const { context, page, errors, unexpected } = await harness(browser, {
    dist, assets: dist,
    choice: { version: 3, savedAt: Date.now(), external: false, analytics: false, advertising: false },
  });
  const writes = [];
  const access = { local_id: id, tickets: [] };
  const clubCatalog = { local_id: id, tickets: [], tables: [] };
  try {
    await page.setViewportSize(viewport);
    // Exercise the same advertised shift before opening and after midnight.
    const wynwood = slug === "wynwood-asuncion" && mode === "informational";
    const open = viewport.width < 600;
    const status = open ? "Abierto" : "Cerrado";
    const online = type === "bar" && mode === "affiliated_active";
    if (type === "bar") {
      local.gallery = [{ kind: "menu", id: "menu", order: 1, url: image, path: image }];
      if (mode === "informational") local.whatsapp = "12345678";
    } else if (mode === "informational") {
      local.additional_info = ["Entradas: Entrada general", "Mesas: Mesa"];
      // Dated tickets only exist for a confirmed night, just like in the public API.
      if (details[route].dates.length) {
        local.hours = details[route].dates.map(d =>
          d.iso.split("-").reverse().join("/") + ": " + d.hours + (d.announcement ? " · " + d.announcement : ""));
      }
    }
    if (mode !== "informational" && details[route].dates.length) {
      local.description = "Programación de prueba en San Bernardino.";
    }
    if (slug === "wynwood-asuncion" || slug === "ce-la-vie" || type === "bar") {
      local.min_age = details[route].minAge;
      await page.clock.setFixedTime(new Date(open ? "2026-12-27T01:00:00-03:00" : "2026-12-26T17:30:00-03:00"));
      const days = Object.fromEntries(["mon","tue","wed","thu","fri","sat","sun"].map(key => [
        key, key === "sat" ? { closed: false, ranges: [{ start: "23:00", end: "05:00" }] } : { closed: true, ranges: [] },
      ]));
      Object.assign(local, {
        operational_date: "2026-12-26", is_open_today: true, today_hours: "23:00–05:00 hs",
        opening_hours: { version: 1, timezone: "America/Asuncion", days },
      });
    }
    await context.route("**/*", (intercept) => {
      const req = intercept.request();
      const url = new URL(req.url());
      if (!["GET", "OPTIONS"].includes(req.method())) {
        writes.push(req.method() + " " + url.pathname);
        return intercept.abort();
      }
      if (url.origin === QA && url.pathname === route && req.isNavigationRequest()) {
        return intercept.fulfill({ path: path.join(dist, route.slice(1), "index.html") });
      }
      const endpoint = url.pathname.replace(/^\/api\//, "/");
      const profile = "/public/locals/by-slug/" + slug;
      const respond = (json) => intercept.fulfill({ json, headers: { "Access-Control-Allow-Origin": QA } });
      if (endpoint === "/public/locals") return respond([wynwood ? { ...local, is_open_now: open } : local]);
      if (endpoint === profile) return respond(local);
      if (endpoint === profile + "/catalog") return respond(clubCatalog);
      if (endpoint === profile + "/access-catalog") return respond(access);
      if (endpoint === "/reviews") return respond({ items: [], total: 0, average: 0 });
      return intercept.fallback(); // The harness serves local assets and blocks external requests.
    });

    const response = await page.goto(QA + route);
    const html = await response.text();
    const initial = await readHead(page, html);
    const trial = descriptionTrials[route];
    assert.ok(initial.title.includes(local.name) && initial.title.includes(city), initial.title);
    assert.equal(initial.descriptions.length, 1);
    if (trial) {
      assert.equal(initial.title, trial[0]);
      assert.match(initial.descriptions[0], trial[1]);
      assert.ok(html.includes("<p>" + description + "</p>"));
    } else assert.ok(initial.descriptions[0].includes(description));
    assert.deepEqual(initial.canonical, [site + route]);
    assert.deepEqual(initial.images, [site + image]);
    assert.deepEqual(initial.schemas.map(schema => schema.id), ["tairet-venue-schema", "tairet-breadcrumb-schema"]);
    assert.deepEqual(initial.schemas[1].data.itemListElement.map(item => item.item),
      ["/", "/" + profiles[route].split("/")[1], profiles[route], route].map(path => site + path));
    const schema = initial.schemas[0].data;
    assert.equal(schema["@id"], site + route + "#local");
    assert.equal(schema["@type"], type === "club" ? "NightClub" : "BarOrPub");
    assert.equal(schema.name, local.name);
    assert.equal(schema.description, description);
    assert.equal(schema.address.addressLocality, city);
    assert.equal(schema.image, site + image);
    if (type === "bar") {
      if (!trial) assert.match(initial.descriptions[0], /Reservas por WhatsApp\.$/);
      assert.equal(schema.acceptsReservations, true);
    }

    async function checkProfile(documentPath) {
      const profile = page.locator(".dis-profile");
      await profile.getByRole("heading", { level: 1, name: local.name, exact: true }).waitFor();
      assert.equal(page.url(), QA + documentPath + "#" + route);
      const current = await readHead(page);
      if (trial) assert.ok((await profile.innerText()).includes(description));
      if (type === "bar" && mode !== "informational") {
        // The managed profile now has a different service and only a Saturday shift.
        const expected = structuredClone(initial);
        expected.schemas[0].data.openingHoursSpecification = [{
          "@type": "OpeningHoursSpecification", dayOfWeek: ["Saturday"], opens: "23:00:00", closes: "05:00:00",
        }];
        expected.descriptions[0] = expected.descriptions[0].replace(" Reservas por WhatsApp.",
          online ? " Solicitá tu reserva en TAIRET." : "");
        if (!online) delete expected.schemas[0].data.acceptsReservations;
        assert.deepEqual(current, expected);
        assert.equal(await profile.getByText("Enviá tu solicitud. El bar te confirma la disponibilidad.").isVisible(), online);
        assert.equal(await profile.locator(".dis-reservation button:enabled").count(), online ? 1 : 0);
      } else if (type === "club" && mode !== "informational") {
        // A managed club with empty catalogs must not inherit editorial sales copy.
        const expected = structuredClone(initial);
        expected.title = slug === "wynwood-asuncion" ? "Wynwood – Discoteca en Asunción | TAIRET"
          : local.name + " – Discoteca en San Bernardino | TAIRET";
        expected.schemas[0].data.mainEntityOfPage.name = expected.title;
        if (details[route].dates.length) {
          expected.descriptions[0] = local.description + " Mirá cómo llegar.";
          expected.schemas[0].data.description = local.description;
          assert.doesNotMatch(JSON.stringify(current), /Seis sábados|Lauta|Kchiporros|02\/01\/2027|06\/02\/2027|\+18/);
        }
        assert.deepEqual(current, expected);
      } else {
        assert.deepEqual(current, initial);
      }
      assert.equal(await profile.locator('.dis-location a[href*="/fin-de-ano/fiesta/"]').count(), 0);
      const cityLink = profile.locator(".dis-location .dis-city-link");
      assert.equal(await cityLink.innerText(), city);
      assert.equal(await cityLink.getAttribute("href"), profiles[route].split("/").slice(0, 2).join("/"));
      if (type === "club") {
        assert.equal(await profile.getByText("Información adicional", { exact: true }).count(), 0);
        assert.doesNotMatch(await profile.innerText(), /smart casual|Presentá cédula o pasaporte/);
      }
      const badge = profile.getByText("Local adherido", { exact: true });
      assert.equal(await badge.isVisible(), mode !== "informational");
    }

    await checkProfile(route);
    if (wynwood) {
      await page.getByText("Horarios · " + status, { exact: true }).waitFor();
      await page.locator("[data-informational-profile]").getByText(status + " · 23:00–05:00 hs", { exact: true }).waitFor();
    }
    const event = parties.find(e => e.venueId === id && e.date === "2027-01-01");
    if (event && mode === "informational") {
      const target = "/fin-de-ano/fiesta/" + event.slug;
      const html = readFileSync(path.join(dist, target.slice(1), "index.html"), "utf8");
      const expected = await readHead(page, html);
      assert.deepEqual(expected.images, [site + event.art]);
      assert.deepEqual(expected.schemas.map(s => s.data["@type"]), ["Event", "BreadcrumbList"]);
      assert.equal(expected.schemas[1].data.itemListElement.at(-1).item, site + target);
      assert.equal(expected.schemas[0].data.location["@id"], site + route + "#local");
      await page.goto(QA + "/#" + target);
      await page.locator('.r-description a[href="' + route + '"]').waitFor();
      assert.deepEqual(await readHead(page), expected);
      await page.locator('.r-description a[href="' + route + '"]').click();
      await checkProfile("/");
      await page.goto(QA + route);
      await checkProfile(route);
    }
    await page.getByRole("link", { name: "Volver a explorar", exact: true }).click();
    await page.locator('.dis-results a[href="' + route + '"]').waitFor();
    if (wynwood) {
      assert.equal(await page.locator('.dis-results a[href="' + route + '"] .dis-time').textContent(), status + " · 23:00–05:00 hs");
    }
    assert.equal(await page.locator("h1").count(), 1);
    const card = page.locator('.dis-results a[href="' + route + '"]');
    assert.equal(await card.getAttribute("itemprop"), "itemListElement");
    assert.equal(await card.locator('[itemprop="position"]').getAttribute("content"), "1");
    assert.equal(await card.locator('[itemprop="url"]').getAttribute("content"), site + route);
    assert.equal(await card.locator('[itemprop="name"]').textContent(), local.name);
    const related = await page.locator(".dis-related a").evaluateAll(links => links.map(link => link.getAttribute("href")));
    assert.equal(await page.locator(".dis-city-link:visible").getAttribute("href"),
      profiles[route].slice(0, profiles[route].lastIndexOf("/")));
    assert.equal(related.length, 3);
    const raw = readFileSync(path.join(dist, profiles[route].slice(1), "index.html"), "utf8");
    for (const link of related) {
      assert.match(link, /^\/(?:(?:asuncion|san-bernardino)\/)?(?:bares|discotecas)$/);
      assert.ok(raw.includes('href="' + link + '"'));
    }
    const search = page.locator(".discovery-search input:visible").first();
    await search.fill((type === "club" ? "boliches" : "bares") + " en " + (city === "San Bernardino" ? "Sanber" : city));
    await page.locator('.search-options a[href="' + route + '"]').waitFor();
    await search.fill(type === "club" ? local.name + " boliche" : local.name);
    await page.locator('.search-options a[href="' + route + '"]').waitFor();
    await search.press("Escape");
    const catalog = await readHead(page);
    assert.deepEqual(catalog.descriptions, (await readHead(page, raw)).descriptions);
    assert.deepEqual(catalog.canonical, [site + profiles[route]]);
    assert.deepEqual(catalog.schemas.map(s => s.data["@type"]), ["BreadcrumbList"]);
    assert.equal(catalog.schemas[0].data.itemListElement.at(-1).item, site + profiles[route]);
    assert.deepEqual(catalog.images, [site + "/tairet-social-512.png"]);
    await page.goBack();
    await checkProfile(route);
    await page.reload();
    await checkProfile(route);
    await page.goto(QA + "/#" + route);
    await checkProfile("/");
    if (mode === "informational") {
      const cityPath = profiles[route].slice(0, profiles[route].lastIndexOf("/"));
      await page.goto(QA + "/#" + cityPath);
      const profileLink = page.locator('.dis-directory li a[href="' + route + '"]');
      await profileLink.waitFor();
      assert.equal(await profileLink.textContent(), local.name);
      await profileLink.click();
      await checkProfile("/");
      await page.getByRole("link", { name: "Volver a explorar", exact: true }).click();
      await profileLink.waitFor();
      assert.deepEqual((await readHead(page)).canonical, [site + cityPath]);
      if (trial) {
        // Remove public services in the fixture without changing the document on disk.
        local.gallery = [];
        local.whatsapp = null;
        local.additional_info = [];
        await page.goto(QA + route);
        await page.locator(".dis-profile").getByRole("heading", { level: 1, name: local.name }).waitFor();
        const cleared = await readHead(page);
        assert.deepEqual(cleared.canonical, initial.canonical);
        assert.equal(cleared.descriptions.length, 1);
        assert.doesNotMatch(cleared.title + " " + cleared.descriptions[0], /carta|reservas?|WhatsApp|entradas|mesas/i);
        assert.equal(cleared.schemas[0].data.description, description);
        assert.equal(cleared.schemas[0].data.acceptsReservations, undefined);
      }
    } else if (slug === "wynwood-asuncion" && mode === "affiliated_active") {
      // Only the public catalog changes. Do not enter checkout or open a contact link.
      access.tickets.push({ access_ticket_type_id: "entrada-local", name: "Entrada de prueba",
        price_gs: 72891, currency: "PYG", payment_kind: "paid", entries_per_unit: 1, description: null });
      await page.reload();
      await page.getByText("Entrada de prueba", { exact: true }).waitFor();
      const tickets = await readHead(page);
      assert.equal(tickets.title, "Wynwood – Discoteca en Asunción · Entradas | TAIRET");
      assert.equal(tickets.schemas[0].data.mainEntityOfPage.name, tickets.title);
      assert.doesNotMatch(JSON.stringify(tickets), /mesas|entrada-local|Entrada de prueba|72891/i);
      clubCatalog.tables.push({ id: "mesa-local", name: "Mesa de prueba", price: 68991, capacity: 4, includes: null });
      await page.reload();
      await page.getByText("Mesa de prueba", { exact: true }).waitFor();
      assert.deepEqual(await readHead(page), initial);
      clubCatalog.local_id = access.local_id = "otro-local";
      await page.reload();
      await page.getByText(/La disponibilidad de entradas no se pudo cargar/).waitFor();
      await page.getByText(/La disponibilidad de mesas no se pudo cargar/).waitFor();
      assert.equal(await page.getByText(/Entrada de prueba|Mesa de prueba/).count(), 0);
      await checkProfile("/");
      clubCatalog.local_id = access.local_id = id;
      access.tickets = [];
      clubCatalog.tables = [];
      await page.reload();
      await checkProfile("/");
    }
    assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log("PASS", viewport.width, route, mode);
  } finally {
    await context.close();
  }
}

async function catalogAreas(browser, viewport) {
  const { context, page, errors, unexpected } = await harness(browser, {
    dist, assets: dist,
    choice: { version: 3, savedAt: Date.now(), external: false, analytics: false, advertising: false },
  });
  const route = "/asuncion/bares";
  const url = QA + "/#" + route;
  const list = ["/bar/koape-rooftop", "/bar/mala-vecina"].map(path => {
    const { id, city, geo, attributes, image } = details[path];
    return { id, city, name: names[path], type: "bar", slug: path.split("/")[2], attributes,
      commercial_mode: "informational", is_published: true, cover_url: image, location: null,
      latitude: geo[0], longitude: geo[1], is_open_today: false, is_open_now: false };
  });
  try {
    await page.setViewportSize(viewport);
    await context.route("**/public/locals?*", request =>
      request.fulfill({ json: list, headers: { "Access-Control-Allow-Origin": QA } }));
    await page.goto(url);
    const places = page.locator(".dis-results .dis-place");
    const query = page.getByLabel("Buscar en el catálogo");
    await places.nth(1).waitFor();
    assert.deepEqual(await places.allTextContents(), ["Félix Bogado", "Zona Shopping del Sol"]);
    for (const value of ["bares con carta en Ykua Sati", "Shopping del Sol", "Austria 1688", "terraza sin reservas"]) {
      await query.fill(value);
      await page.waitForFunction(q => new URLSearchParams(location.hash.split("?")[1]).get("q") === q, value);
      await places.nth(1).waitFor({ state: "detached" });
      assert.equal(await page.locator(".dis-results .dis-card").getAttribute("href"), "/bar/mala-vecina");
      assert.deepEqual((await readHead(page)).canonical, [site + route]);
    }
    for (const zone of ["Ycuá Satí", "Ykua Sati", "Shopping del Sol"]) {
      await page.goto(url + "?" + new URLSearchParams({ zones: zone }));
      await page.waitForFunction(() => document.querySelector(".dis-search input")?.value === "");
      await places.first().waitFor();
      assert.deepEqual(await places.allTextContents(), ["Zona Shopping del Sol"]);
      assert.equal(await page.locator('select[aria-label="Zona"]').inputValue(), "Zona Shopping del Sol");
      assert.equal(await page.locator('input[name="zones"]:checked').locator("..").textContent(), "Zona Shopping del Sol");
    }
    // A move must discard the street even if the new live area has the same name.
    list[0].commercial_mode = "affiliated";
    list[1].longitude += 0.01;
    list[1].location = "Ycuá Satí";
    await page.goto(QA + route);
    await places.nth(1).waitFor();
    assert.deepEqual(await places.allTextContents(), ["Asunción", "Ycuá Satí"]);
    for (const value of ["Austria 1688", "Shopping del Sol"]) {
      await query.fill(value);
      await page.waitForFunction(q => new URLSearchParams(location.hash.split("?")[1]).get("q") === q, value);
      await page.getByText("No encontramos locales con esos filtros.").waitFor();
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
    console.log("PASS", viewport.width, route, "zones, filters, move and membership");
  } finally {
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
      await catalogAreas(browser, viewport);
      for (const route of Object.keys(profiles)) {
        const modes = descriptionTrials[route] ? ["informational"] : ["informational", "affiliated", "affiliated_active"];
        for (const mode of modes) {
          await scenario(browser, viewport, route, mode);
        }
      }
    }
  } finally {
    await browser.close();
  }
})();
