// Runs against the loopback preview and its real, isolated TAIRET fixture database.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [origin, lab, evidence, playwrightModule, executablePath] =
  process.argv.slice(2);
assert.equal(new URL(origin).hostname, "127.0.0.1");
const { chromium } = await import(pathToFileURL(playwrightModule).href);
const fixtures = JSON.parse(
  readFileSync(path.join(lab, "catalog-fixtures.json"), "utf8"),
);
const routeFor = (v) => "/" + v.type + "/" + v.slug;
const fixture = (kind, mode) =>
  fixtures.find(
    (v) => v.type === kind && v.commercial_mode === mode && v.visible,
  );
const bar = fixture("bar", "informational"),
  club = fixture("club", "informational");
const pending = fixture("club", "affiliated"),
  active = fixture("club", "affiliated_active");
const visible = fixtures.filter((v) => v.visible);
assert.equal(visible.length, 8);
mkdirSync(evidence, { recursive: true });
const result = [],
  errors = [],
  writes = [];
let lastPage;
const browser = await chromium.launch({
  executablePath,
  args: ["--disable-background-networking", "--disable-component-update"],
});
const makeContext = async (width, height, choice = true) => {
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (
      ["data:", "blob:"].includes(url.protocol) ||
      ["127.0.0.1", "localhost"].includes(url.hostname)
    )
      return route.continue();
    return route.abort();
  });
  if (choice)
    await context.addInitScript(() => {
      if (!localStorage.getItem("tairet-privacy-v1"))
        localStorage.setItem(
          "tairet-privacy-v1",
          JSON.stringify({
            version: 2,
            savedAt: Date.now(),
            external: false,
            analytics: false,
          }),
        );
    });
  const page = await context.newPage();
  lastPage = page;
  page.setDefaultTimeout(18000);
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname.startsWith("/api/"))
      writes.push(new URL(r.url()).pathname);
  });
  return { context, page };
};
const go = (page, route) =>
  page.goto(origin + "/#" + route, { waitUntil: "domcontentloaded" });
const at = (page, route) => page.waitForURL((url) => url.hash === "#" + route);
const button = (p, name) => p.getByRole("button", { name, exact: true });
const card = (p, v) => p.locator('.dis-results a[href$="' + routeFor(v) + '"]');
const listCount = (p, n) =>
  p.waitForFunction(
    (expected) =>
      document.querySelectorAll(".dis-results .dis-card").length === expected,
    n,
  );
const profile = (p, v) =>
  p
    .locator(".dis-profile")
    .getByRole("heading", { name: v.name, exact: true })
    .first()
    .waitFor();
const snap = async (p, id) => {
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({
    path: path.join(evidence, id + ".jpg"),
    quality: 80,
    animations: "disabled",
  });
};
async function check(label, run) {
  try {
    await run();
    result.push(label);
    console.log("PASS", label);
  } catch (error) {
    console.error("FALLÓ", label, lastPage?.url(), errors);
    if (lastPage && !lastPage.isClosed())
      console.error(
        (await lastPage.locator("body").innerText()).slice(0, 1400),
      );
    throw error;
  }
}
const database = (state, ...args) =>
  execFileSync(
    "python",
    ["-B", path.join(lab, "catalogo.py"), state, ...args],
    { cwd: lab, stdio: "pipe", windowsHide: true },
  );
try {
  for (const [device, width, height] of [
    ["escritorio", 1440, 900],
    ["móvil", 390, 844],
  ]) {
    const { context, page } = await makeContext(width, height);
    const mobile = width < 700,
      prefix = mobile ? "mobile" : "desktop";
    const reqs = [];
    page.on("request", (r) => reqs.push(new URL(r.url()).pathname));
    await check(device + " · La categoría elegida en Inicio se conserva al elegir ciudad", async () => {
      await go(page, "/inicio");
      for (const [index, type, category] of [[0, "bar", "bares"], [1, "club", "discotecas"]]) {
        await page.locator(".night-doors .night-door").nth(index).click();
        await at(page, "/ciudades?type=" + type);
        await page.reload({waitUntil: "domcontentloaded"});
        for (const city of ["asuncion", "san-bernardino"]) {
          const destination = "/" + city + "/" + category;
          await page.locator('#selector a[href$="' + destination + '"]').click();
          await at(page, destination);
          await page.goBack();
          await at(page, "/ciudades?type=" + type);
        }
        await page.goBack();
        await at(page, "/inicio");
        await page.locator(".night-door:focus").waitFor();
        assert.equal(await page.locator(".night-door:focus").getAttribute("id"), "night-door-" + type);
      }
      await page.locator(".night-doors .night-door").nth(2).click();
      await at(page, "/eventos");
    });
    await check(device + " · Ver todos conserva la ciudad al abrir una categoría", async () => {
      for (const city of ["/asuncion", "/san-bernardino"]) {
        for (const [kind, category] of [["bar", "bares"], ["club", "discotecas"]]) {
          await go(page, city);
          await page.locator(".dis-tonight .dis-section-head a").click();
          await at(page, city + "/categorias");
          await page.locator(`.dis-chooser a[data-choice="${kind}"]`).click();
          await at(page, city + "/" + category);
          await page.goBack();
          await at(page, city + "/categorias");
        }
      }
    });
    await check(
      device + " · Inicio, categorías, perfil, galería y contacto",
      async () => {
        await go(page, "/inicio");
        await page.locator('#destinos a[data-city="asuncion"]').click();
        await at(page, "/asuncion");
        await page.locator(".dis-tonight .dis-card").first().waitFor();
        await page.getByRole("link", { name: "Ver todos", exact: true }).click();
        const chooser = page.getByRole("region", {
          name: "¿Qué te pinta hoy?",
        });
        await chooser.waitFor();
        await at(page, "/asuncion/categorias");
        if (mobile) {
          await page.getByRole("navigation", { name: "Navegación inferior" }).getByRole("link", { name: "Mapa", exact: true }).click();
          await at(page, "/mapa");
          await page.locator('#selector a[data-city="asuncion"]').click();
          await page.locator(".dis-map-surface").waitFor();
          await page.goBack();
          await at(page, "/mapa");
          await page.goBack();
          await chooser.waitFor();
        }
        await snap(page, prefix + "-categorias");
        await chooser.getByRole("link", { name: /^Bares/ }).click();
        await at(page, "/asuncion/bares");
        await listCount(page, 4);
        assert.equal(await card(page, bar).locator(".lucide-star").count(), 0);
        await card(page, bar).click();
        await profile(page, bar);
        const contact = page.locator(".dis-reservation").getByRole("link", {
          name: /^Reservar /,
        });
        assert.match(
          await contact.getAttribute("href"),
          /^https:\/\/wa\.me\/12025550126/,
        );
        await page
          .getByText("Cítricos al atardecer", { exact: true })
          .first()
          .waitFor({ state: "attached" });
        assert.doesNotMatch(
          await page.locator(".dis-profile").innerText(),
          /reseñ|free pass|reservar ahora|actualizadas hoy|local adherido/i,
        );
        const directions = new URL(
          await page
            .getByRole("link", { name: "Cómo llegar", exact: true })
            .getAttribute("href"),
        );
        assert.equal(
          directions.searchParams.get("destination"),
          "-25.2805,-57.6091",
        );
        const openGallery = mobile
          ? button(page, "Ver galería")
          : button(page, "Ampliar foto principal");
        await openGallery.click();
        await page.getByRole("dialog").last().waitFor();
        if (mobile) assert.ok(await page.evaluate(() => !document.elementFromPoint(innerWidth/2, innerHeight-24)?.closest(".dock")));
        await snap(page, prefix + "-galeria");
        await page.keyboard.press("Escape");
        await contact.scrollIntoViewIfNeeded();
        await snap(page, prefix + "-contacto");
        await page.reload();
        await profile(page, bar);
        await page.locator(".dis-profile-back").click();
        await at(page, "/asuncion/bares");
        await page.goForward();
        await profile(page, bar);
        await go(page, routeFor(club));
        await profile(page, club);
        assert.doesNotMatch(
          await page.locator(".dis-profile").innerText(),
          /promoci[oó]|promos|reseñ|free pass|local adherido/i,
        );
        for (const title of ["Entradas", "Mesas"]) {
          const section = page.getByRole("region", { name: title, exact: true });
          assert.ok(await section.getByRole("heading", { name: title, exact: true }).isVisible());
          assert.equal(await section.getByRole("button").count(), 0);
        }
        assert.deepEqual(
          reqs.filter((x) =>
            /\/api\/(?:reviews|reservations|orders|payments)(?:\/|$)|\/(?:access-catalog|catalog)$/.test(
              x,
            ),
          ),
          [],
        );
        assert.equal(
          await page
            .locator(".dis-location").getByRole("link", { name: /^Reservar / })
            .count(),
          1,
        );
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      },
    );
    await check(device + " · buscador, filtros, orden y recarga", async () => {
      await go(page, "/inicio");
      await page.locator('[data-app-page="/inicio"]').waitFor({state:"attached"});
      const search = page.getByRole("searchbox", {
        name: "Buscar por zona, local o música",
      });
      await search.fill("orbita");
      await page
        .locator('.search-options a[href$="' + routeFor(club) + '"]')
        .click();
      await profile(page, club);
      await page.locator(".dis-profile-back").click();
      await at(page, "/inicio");
      await page.locator('[data-app-page="/inicio"]').waitFor({state:"attached"});
      await search.fill("Lumbre prueba");
      await search.press("Enter");
      await listCount(page, 1);
      await card(page, bar).waitFor();
      await go(page, "/bares");
      await listCount(page, 4);
      if (mobile) {
        await button(page, "Filtros").click();
        const sheet = page.getByRole("dialog", { name: "Filtros" });
        await sheet.getByLabel("Las Mercedes").check();
        await sheet.getByLabel("Con promociones").check();
        await sheet.locator(".dis-filter-body").evaluate(el=>{el.scrollTop=0;});
          await snap(page, "mobile-filtros");
        await sheet
          .getByRole("button", { name: "Ver 1 bar", exact: true })
          .click();
      } else {
        await page
          .getByLabel("Zona", { exact: true })
          .selectOption("Las Mercedes");
        await button(page, "Promociones").click();
        await page
          .getByLabel("Especialidad", { exact: true })
          .selectOption("Cocteles");
      }
      const searchCat = page.getByRole("searchbox", {
        name: "Buscar en el catálogo",
      });
      await searchCat.pressSequentially("Lumbre prueba");
      assert.equal(await searchCat.inputValue(), "Lumbre prueba");
      await listCount(page, 1);
      await card(page, bar).waitFor();
      const filtered = page.url();
      await page.reload();
      await card(page, bar).waitFor();
      assert.equal(page.url(), filtered);
      await card(page, bar).click();
      await profile(page, bar);
      await page.goBack();
      assert.equal(page.url(), filtered);
      await button(page, "Limpiar filtros").click();
      await listCount(page, 4);
      await page.locator("select:visible").last().selectOption("rating");
      assert.match(
        await page.locator(".dis-results a").first().getAttribute("href"),
        /qa-bar-ambar$/,
      );
      await searchCat.fill("ninguno-privado");
      await page
        .getByText("No encontramos locales con esos filtros.")
        .waitFor();
      const all = await (
        await fetch(origin + "/api/public/locals?type=club&discovery=1")
      ).json();
      await go(page, "/discotecas?openNow=1");
      const expected = all.filter((v) => v.is_open_now === true);
      if (expected.length) await card(page, expected[0]).waitFor();
      else
        await page
          .getByText("No encontramos locales con esos filtros.")
          .waitFor();
      await listCount(page, expected.length);
      await go(page, "/discotecas");
      await listCount(page, 4);
      await go(page, "/explorar");
      await listCount(page, 8);
    });
    await check(device + " · mapa, pin, perfil, regreso y tema", async () => {
      await go(page, "/mapa");
      await page.locator(".dis-pin").first().waitFor();
      assert.equal(await page.locator(".dis-pin").count(), 8);
      await button(page, "Bares").click();
      await page.waitForFunction(
        () => document.querySelectorAll(".dis-pin").length === 4,
      );
      const pin = page.getByRole("button", { name: "Seleccionar " + bar.name });
      // Close locations can overlap at the city zoom. Enter activates the focused marker.
      await pin.focus();
      await pin.press("Enter");
      assert.match(page.url(), /pin=qa-bar-lumbre/);
      const surface = page.getByRole("region", {
        name: "Mapa de ubicaciones confirmadas",
      });
      const plane = surface.locator(".dis-map-plane");
      const before = await plane.evaluate((el) => el.style.transform);
      await surface.focus();
      await surface.press("ArrowRight");
      await page.waitForFunction(previous => document.querySelector(".dis-map-plane")?.style.transform !== previous, before);
      if (mobile) {
        assert.equal(await button(page, "Acercar mapa").count(), 0);
        await surface.press("=");
      } else await button(page, "Acercar mapa").click();
      await button(page, "Restablecer mapa").click();
      await button(page, "Ampliar mapa").click();
      await page.getByRole("dialog", { name: "Mapa ampliado" }).waitFor();
      await button(page, "Cerrar mapa ampliado").click();
      const mapUrl = page.url();
      await page.locator(".dis-map-preview a").click();
      await profile(page, bar);
      await page.locator(".dis-profile-back").click();
      assert.equal(page.url(), mapUrl);
      await page.reload();
      await pin.waitFor();
      assert.equal(await pin.getAttribute("aria-pressed"), "true");
      const initial = await page
        .locator(".prelaunch")
        .getAttribute("data-theme");
      await page.locator("[data-theme-toggle]").click();
      const other = initial === "dark" ? "light" : "dark";
      await page.locator('.prelaunch[data-theme="' + other + '"]').waitFor();
      await page.reload();
      await page.locator('.prelaunch[data-theme="' + other + '"]').waitFor();
      if (mobile) {
        assert.equal(await page.locator(".dock").isVisible(), true);
        assert.equal(await page.locator(".tf-footer").isVisible(), false);
      }
    });
    await check(
      device + " · modalidades, reserva y checkout existentes",
      async () => {
        for (const type of ["bar", "club"]) {
          for (const mode of [null, "affiliated", "affiliated_active"]) {
            const record = fixture(type, mode);
            await go(page, routeFor(record));
            await profile(page, record);
            const body = await page.locator(".dis-profile").innerText();
            if (mode) assert.match(body, /Local adherido/);
            else assert.doesNotMatch(body, /Local adherido/);
            if (mode === "affiliated") {
              assert.doesNotMatch(
                body,
                /Reservar ahora|Proceder al pago|Seleccionar|Catálogo de entradas y mesas/i,
              );
              await page
                .getByText(/reseñas/i)
                .first()
                .waitFor();
            }
          }
        }
        const reservable = fixture("bar", "affiliated_active");
        await go(page, routeFor(reservable));
        await profile(page, reservable);
        await button(page, "Reservar").click();
        await at(page, "/reservar/" + reservable.slug);
        await button(page, "Solicitar reserva").waitFor();
        await go(page, routeFor(active));
        await profile(page, active);
        const paid = page.getByRole("button", { name: /^Agregar / }).first();
        await paid.click();
        await page.locator("[data-purchase-summary]").waitFor();
        assert.match(
          await page.locator("[data-purchase-summary]").innerText(),
          /\d/,
        );
        await page
          .getByRole("button", { name: /^Quitar / })
          .first()
          .click();
        await button(page, "Seleccionar").first().click();
        await page.locator("[data-purchase-summary]").waitFor();
        if (mobile) {
          const summary = await page
              .locator("[data-purchase-summary]")
              .boundingBox(),
            dock = await page.locator(".dock").boundingBox();
          assert.ok(summary.y + summary.height <= dock.y + 1);
        }
        await button(page, "Proceder al pago").click();
        await page
          .getByRole("heading", { name: "Finalizar Compra", exact: true })
          .waitFor();
        await button(page, "Volver").click();
        await go(page, "/reservar/" + bar.slug);
        await at(page, routeFor(bar));
        for (const hidden of fixtures.filter((v) => !v.visible)) {
          await go(page, routeFor(hidden));
          await page
            .getByRole("heading", { name: "404", exact: true })
            .waitFor();
        }
      },
    );
    await context.close();
  }

  await check("Las fichas informativas omiten datos y acciones sin confirmar", async () => {
    const { context, page } = await makeContext(1440, 900);
    try {
      for (const venue of [bar, club]) {
        await page.route("**/public/locals/by-slug/" + venue.slug, async route => {
          const response = await route.fetch();
          const source = await response.json();
          await route.fulfill({ response, json: {
            ...source, description: null, gallery: [], attributes: [], additional_info: [],
            address: null, phone: null, whatsapp: null, opening_hours: null, hours: [],
            latitude: null, longitude: null, promotions: [], ticket_price: 0, is_open_today: null, today_hours: null,
          } });
        });
        await go(page, routeFor(venue));
        await profile(page, venue);
        const view = page.locator(".dis-profile");
        assert.doesNotMatch(await view.innerText(), /pendiente de confirmar|sin informar|por confirmar/i);
        assert.equal(await view.locator(".dis-week-hours, .dis-location-details aside, .dis-location .dis-reserve-link").count(), 0);
        if (venue.type === "bar") {
          assert.equal(await view.locator(".dis-bar-gallery button").count(), 5);
          assert.equal(await view.locator(".dis-reservation").count(), 1);
          assert.equal(await view.locator(".dis-reservation button:disabled").count(), 1);
          assert.equal(await view.locator(".dis-reservation a").count(), 0);
          assert.doesNotMatch(await view.innerText(), /no admite reservas/i);
        } else {
          assert.equal(await view.locator(".dis-offer, .dis-regulation").count(), 0);
          assert.doesNotMatch(await view.innerText(), /23:00–05:00 hs/);
        }
      }
    } finally { await context.close(); }
  });
  await check("La semana distingue rangos combinados, plurales y notas heredadas", async () => {
    const { page, context } = await makeContext(390, 844);
    try {
      await page.route("**/public/locals/by-slug/" + bar.slug, async route => {
        const response = await route.fetch();
        const record = await response.json();
        await route.fulfill({response, json:{...record, opening_hours:null, hours:[
          "Lun a Mié y Vie 18:00–23:00 / 23:30–02:00", "Domingos: Cerrado", "Horario especial por evento",
        ], today_hours:null, is_open_today:null}});
      });
      await go(page, routeFor(bar));
      await profile(page, bar);
      const hours = await page.locator(".dis-week-hours dd").allTextContents();
      assert.deepEqual(await page.locator(".dis-week-hours dt").allTextContents(), ["Lun:", "Mar:", "Mié:", "Vie:", "Dom:"]);
      assert.equal(hours.length, 5);
      for (const entry of hours.slice(0, 4)) assert.match(entry, /18:00.*23:00.*23:30.*02:00/);
      assert.equal(hours[4], "Cerrado");
      await page.getByText("Horario especial por evento", {exact:true}).waitFor();
    } finally {await context.close();}
  });
  await check("La cabecera de discoteca precede la foto incluso con una descripción extensa", async () => {
    const { context, page } = await makeContext(320, 780);
    try {
      await page.route("**/public/locals/by-slug/" + club.slug, async route => {
        const response = await route.fetch();
        const record = await response.json();
        await route.fulfill({response, json: {...record, description: "Descripción extensa del establecimiento. ".repeat(85)}});
      });
      await go(page, routeFor(club));
      await profile(page, club);
      for (const width of [320, 1200]) {
        await page.setViewportSize({width, height:780});
        await page.waitForFunction(() => {
          const title = document.querySelector(".dis-profile header h1");
          const gallery = document.querySelector('[aria-label="Galería de la discoteca"]');
          const photo = [...(gallery?.querySelectorAll("img") ?? [])].find(img => img.clientWidth > 0);
          if (!photo?.naturalWidth) return false;
          const hero = photo.getBoundingClientRect(), identity = title.closest("header").getBoundingClientRect();
          return identity.bottom <= hero.top + 1 && !gallery.contains(title) && document.documentElement.scrollWidth <= innerWidth + 1;
        });
        await page.getByRole("button", {name: "Ver galería", exact:true}).click();
        const thumb = page.getByRole("button", {name:/^Ampliar foto 1 de /});
        await thumb.click();
        const dialog = page.locator(".dis-club-lightbox");
        await dialog.locator("img").evaluate(img => img.decode());
        await page.waitForFunction(() => {
          const dialog = document.querySelector(".dis-club-lightbox");
          if (!dialog) return false;
          const frame = dialog.getBoundingClientRect(), photo = dialog.querySelector("img").getBoundingClientRect();
          return frame.top >= 0 && frame.left >= 0 && frame.bottom <= innerHeight && frame.right <= innerWidth &&
            photo.width > 0 && photo.height > 0 && photo.height <= innerHeight * .73 &&
            photo.top >= frame.top && photo.bottom <= frame.bottom && photo.right <= frame.right;
        });
        await page.keyboard.press("Escape");
        await dialog.waitFor({state:"detached"});
        await page.waitForFunction(el => document.activeElement === el, await thumb.elementHandle());
        await page.keyboard.press("Escape");
        await page.locator(".dis-club-gallery-grid").waitFor({state:"detached"});

      }
    } finally { await context.close(); }
  });
  await check("Precios de referencia y catálogo operativo comparten sus apartados", async () => {
    const { page, context } = await makeContext(1440, 900);
    try {
      const detail = "**/public/locals/by-slug/" + active.slug;
      await page.route(detail, async route => {
        const response = await route.fetch();
        const record = await response.json();
        await route.fulfill({ response, json: { ...record, additional_info: [
          "Entradas: Tarifa de referencia · Gs. 80.000", "Mesas: Mesa de referencia · Gs. 100.000",
          "Mesas: Crédito en barra · Gs. 200.000 · Consumición: Gs. 150.000",
          "Mesas: Mesa limonada · Gs. 100.000 · Sin alcohol: Jarra de limonada",
        ] } });
      });
      await go(page, routeFor(active));
      await page.getByText("Tarifa de referencia", {exact:true}).waitFor();
      await page.getByText("Mesa de referencia", {exact:true}).waitFor();
      const table = name => page.locator("article.dis-offer-table").filter({has:page.getByRole("heading",{name,exact:true})});
      assert.equal(await table("Mesa de referencia").locator("details").count(), 0);
      const credit = table("Crédito en barra");
      await credit.locator("summary").click();
      assert.deepEqual(await credit.locator("details strong").allTextContents(), ["Consumición"]);
      const lemonade = table("Mesa limonada");
      await lemonade.locator("summary").click();
      assert.deepEqual(await lemonade.locator("details strong").allTextContents(), ["Sin alcohol"]);
      const paid = page.getByRole("button", {name:/^Agregar /}).first();
      await paid.waitFor();
      await page.route(detail + "/catalog", route => route.fulfill({status:503, json:{error:"unavailable"}}));
      await page.reload();
      await page.getByText(/La disponibilidad de mesas no se pudo cargar/).waitFor();
      await page.getByText(/No se pudo consultar la disponibilidad completa de entradas/).waitFor();
      await paid.click();
      await page.locator("[data-purchase-summary]").waitFor();
    } finally { await context.close(); }
  });
  await check("Error de transporte, carga pendiente y reintento", async () => {
    const { page, context } = await makeContext(1440, 900);
    let fail = true,
      resume;
    const gate = new Promise((resolve) => {
      resume = resolve;
    });
    await page.route("**/api/public/locals?*", async (r) => {
      await gate;
      return fail ? r.abort("failed") : r.continue();
    });
    try {
      await go(page, "/bares");
      await page.getByText("Cargando locales…").waitFor();
      resume();
      await page
        .getByRole("alert")
        .getByText("No pudimos cargar los locales.")
        .waitFor();
      fail = false;
      await button(page, "Reintentar").click();
      await listCount(page, 4);
    } finally {
      resume();
      await context.close();
    }
  });
  await check("Publicación real de cero, una y ocho fichas", async () => {
    const { page, context } = await makeContext(1440, 900);
    let releaseNotFound;
    const notFoundChunk = new Promise(resolve => { releaseNotFound = resolve; });
    try {
      await go(page, routeFor(active));
      await button(page, "Seleccionar").first().waitFor();
      await page.route(url => /\/(?:assets\/NotFound-[^/]+\.js|src\/pages\/NotFound\.tsx)$/.test(url.pathname), async route => {
        await notFoundChunk;
        await route.continue();
      });
      database("cero");
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await page.waitForURL(url => url.hash === "#/404");
      await button(page, "Seleccionar").first().waitFor({state:"hidden"});
      assert.equal(await page.locator("[data-purchase-summary]").count(), 0);
      releaseNotFound();
      await page.getByRole("heading", { name: "404", exact: true }).waitFor();
      await go(page, "/asuncion");
      await page
        .getByText("Todavía no hay locales publicados en Asunción.")
        .waitFor();
      assert.equal(await page.locator(".dis-promos").count(), 0);
      await page
        .getByText("Sin ubicaciones confirmadas para mostrar.")
        .waitFor();
      await go(page, "/bares");
      await page
        .getByText("Todavía no hay locales publicados en este catálogo.")
        .waitFor();
      await snap(page, "desktop-catalogo-vacio");
      await go(page, routeFor(bar));
      await page.getByRole("heading", { name: "404", exact: true }).waitFor();
      database("uno", bar.slug);
      await go(page, "/explorar");
      await listCount(page, 1);
      await card(page, bar).waitFor();
      await go(page, "/mapa");
      await page.locator(".dis-pin").waitFor();
      assert.equal(await page.locator(".dis-pin").count(), 1);
      await go(page, "/asuncion");
      await page.locator(".dis-tonight .dis-card").waitFor();
      assert.equal(await page.locator(".dis-tonight .dis-card").count(), 1);
      assert.equal(await page.locator(".dis-promo").count(), 1);
      assert.equal(await page.locator(".dis-rail-dots, .dis-rotation").count(), 0);
    } finally {
      releaseNotFound();
      database("restaurar");
      await context.close();
    }
    assert.equal(
      (await (await fetch(origin + "/api/public/locals?discovery=1")).json())
        .length,
      8,
    );
  });
  await check(
    "Consentimiento necesario, analítica opcional y deduplicación",
    async () => {
      const { page, context } = await makeContext(1440, 900, false);
      try {
        const visits = [];
        page.on("request", (r) => {
          if (r.url().endsWith("/events/profile_view")) visits.push(r.method());
        });
        await go(page, routeFor(bar));
        await profile(page, bar);
        assert.deepEqual(visits, []);
        assert.equal(
          await page.evaluate(() =>
            Object.keys(sessionStorage).some((k) =>
              k.startsWith("profile_view:"),
            ),
          ),
          false,
        );
        await page.locator("[data-r4-preferences]:visible").first().click();
        await page.locator("#r4-analytics-toggle").check();
        await page.locator("[data-r4-cookie-save]").click();
        await page.waitForFunction(() =>
          Object.keys(sessionStorage).some((k) =>
            k.startsWith("profile_view:"),
          ),
        );
        await page.reload();
        await profile(page, bar);
        assert.deepEqual(visits, ["POST"]);
      } finally {
        await context.close();
      }
    },
  );
  await check(
    "Enlaces vigentes a Eventos, Halloween e información",
    async () => {
      const { page, context } = await makeContext(1440, 900);
      try {
        for (const [route, title] of [
          ["/explorar?type=evento", /eventos/i],
          ["/halloween", /halloween/i],
          ["/informacion", /información/i],
        ]) {
          await go(page, route);
          await page.getByRole("heading", { name: title }).first().waitFor();
          assert.notEqual(new URL(page.url()).hash, "#/404");
          if (route.startsWith("/explorar"))
            await page
              .getByText("No hay eventos publicados.", { exact: true })
              .waitFor();
        }
      } finally {
        await context.close();
      }
    },
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(
    writes.filter(
      (p) =>
        !p.match(/^\/api\/events\/(profile_view|promo_open|whatsapp_click)$/),
    ),
    [],
  );
  writeFileSync(
    path.join(evidence, "recorridos.json"),
    JSON.stringify(
      {
        passed: result,
        uncaught: errors,
        apiPosts: writes,
        restoredVisible: 8,
      },
      null,
      2,
    ) + "\n",
  );
} finally {
  await browser.close();
}
