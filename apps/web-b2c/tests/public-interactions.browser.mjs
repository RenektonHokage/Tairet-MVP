// Exercise the real, populated loopback preview. Input is restricted to local fixtures.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [origin, output, playwrightModule, executablePath] =
  process.argv.slice(2);
const informationalOnly = process.argv[6] === "--informational-only";
assert.equal(new URL(origin).hostname, "127.0.0.1");
const { chromium } = await import(pathToFileURL(playwrightModule).href);
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({
  executablePath,
  args: ["--disable-background-networking"],
});
const results = [],
  errors = [],
  consoleErrors = [];
const open = async (mobile, theme = "dark", firstVisit = false) => {
  const context = await browser.newContext({
    viewport: mobile
      ? { width: 390, height: 844 }
      : { width: 1440, height: 900 },
    hasTouch: mobile,
    isMobile: mobile,
    colorScheme: theme,
    reducedMotion: "no-preference",
    serviceWorkers: "block",
  });
  await context.route("**/*", (route) => {
    const u = new URL(route.request().url());
    return ["data:", "blob:"].includes(u.protocol) || u.hostname === "127.0.0.1"
      ? route.continue()
      : route.abort();
  });
  await context.addInitScript(([t, first]) => {
    localStorage.setItem("tairet-theme", t);
    if (first) return;
    localStorage.setItem(
      "tairet-privacy-v1",
      JSON.stringify({
        version: 2,
        savedAt: Date.now(),
        analytics: false,
        external: false,
      }),
    );
  }, [theme, firstVisit]);
  const page = await context.newPage();
  page.setDefaultTimeout(16000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  return { context, page };
};
const visit = (p, route) =>
  p.goto(origin + "/#/" + route, { waitUntil: "domcontentloaded" });
const shot = async (p, name) => {
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({
    path: path.join(output, name + ".jpg"),
    quality: 83,
    animations: "disabled",
  });
};
const nextPaint = (p) =>
  p.evaluate(
    () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const promoOffset = (rail) => rail.evaluate(el =>
  el.getBoundingClientRect().left - el.querySelector("a").getBoundingClientRect().left);
const waitForPromoOffset = (page, min, max = Number.MAX_SAFE_INTEGER) =>
  page.waitForFunction(([min, max]) => {
    const rail = document.querySelector(".dis-promo-track");
    const x = rail.getBoundingClientRect().left - rail.querySelector("a").getBoundingClientRect().left;
    return x >= min && x <= max;
  }, [min, max], { timeout: 2600 });
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
};
async function check(name, fn) {
  await fn();
  results.push(name);
  console.log("PASS", name);
}
async function touch(cdp, type, points) {
  await cdp.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: points.map(([id, x, y]) => ({
      id,
      x,
      y,
      radiusX: 4,
      radiusY: 4,
    })),
  });
}
async function swipe(cdp, x0, x1, y) {
  await touch(cdp, "touchStart", [[1, x0, y]]);
  for (let i = 1; i <= 8; i++) {
    await touch(cdp, "touchMove", [[1, x0 + ((x1 - x0) * i) / 8, y]]);
    await wait(20);
  }
  await touch(cdp, "touchEnd", []);
}
const matrix = (p) =>
  p.locator(".dis-map-plane").evaluate((el) => {
    const m = new DOMMatrix(getComputedStyle(el).transform);
    return { scale: Number(el.style.getPropertyValue("--map-scale")), x: m.e, y: m.f };
  });
const dockShape = (p) =>
  p.locator(".tairet-dock a").evaluateAll((links) =>
    links.map((a) => ({
      text: a.textContent.trim(),
      width: a.getBoundingClientRect().width,
      height: a.getBoundingClientRect().height,
      icon: a.querySelector("svg").innerHTML,
    })),
  );
try {
  await check("Fin de Año indica la espera en el botón y permite explorar mientras carga la portada", async () => {
    const { page, context } = await open(true);
    const chunk = deferred(), artwork = deferred();
    try {
      let posters = 0;
      await page.route(
        url => /\/(?:YearEndGuide-[^/]+\.js|YearEndGuide\.tsx)$/.test(url.pathname),
        async route => { await chunk.promise; await route.continue(); },
      );
      await page.route(
        url => /\/convocatoria[^/]*\.(?:webp|webm)$/.test(url.pathname),
        async route => {
          if (route.request().url().includes(".webp")) posters++;
          await artwork.promise;
          await route.continue();
        },
      );
      await visit(page, "inicio");
      const ticket = page.locator(".nycta-design");
      await ticket.waitFor();
      assert.equal(posters, 0);
      await ticket.click();
      await ticket.getByText("Cargando fiestas…").waitFor();
      assert.equal(await page.locator(".tairet-route-progress").count(), 0);
      assert.equal(posters, 1);
      await page.goBack();
      await ticket.getByText("Año Nuevo 2027").waitFor();
      await ticket.click();
      await ticket.getByText("Cargando fiestas…").waitFor();
      chunk.resolve();
      await page.locator(".year-guide .ny-art-loading").waitFor();
      assert.equal(await page.locator(".ny-guide-loading").count(), 0);
      assert.ok(await page.locator(".year-guide .hw-event").count() > 0);
      await page.getByRole("button", { name: "Encontrá tu fiesta" }).click();
      await page.locator("#hw-catalog").waitFor();
      artwork.resolve();
      await page.locator(".ny-art-loading").waitFor({ state: "hidden" });
      await page.locator(".hw-search input").fill("LIV");
      await page.waitForURL(url => url.hash.includes("q=LIV"));
      const filtered = page.url();
      await page.locator('[data-event-id="liv-new-year"] .hw-card-link').click();
      const art = page.locator(".event-profile .d-art");
      await art.waitFor();
      assert.equal(await page.locator(".fn-nav").count(), 0);
      assert.equal(await art.evaluate(el => getComputedStyle(el, "::before").content), "none");
      await page.getByRole("link", { name: "Atrás", exact: true }).click();
      await page.waitForURL(filtered);
      assert.equal(await page.locator(".hw-search input").inputValue(), "LIV");
    } finally {
      chunk.resolve();
      artwork.resolve();
      await context.close();
    }
  });
  await check("Desde Eventos solo el ticket anuncia la carga de la guía", async () => {
    const { page, context } = await open(true);
    const guide = deferred();
    try {
      await page.route(
        url => /\/(?:YearEndGuide-[^/]+\.js|YearEndGuide\.tsx)$/.test(url.pathname),
        async route => { await guide.promise; await route.continue(); },
      );
      await visit(page, "eventos");
      const ticket = page.locator(".nycta-design");
      await ticket.tap();
      await ticket.getByText("Cargando fiestas…").waitFor();
      assert.equal(await ticket.getAttribute("aria-busy"), "true");
      assert.equal(await page.locator(".tairet-route-progress").count(), 0);
      guide.resolve();
      await page.locator(".year-guide .hw-event").first().waitFor();
      assert.equal(await page.locator(".ny-guide-loading, .tairet-route-progress").count(), 0);
    } finally {
      guide.resolve();
      await context.close();
    }
  });
  await check("Al salir pronto de Inicio no se descarga el segundo clip", async () => {
    const { page, context } = await open(true);
    const clips = [];
    page.on("request", req => {
      const name = new URL(req.url()).pathname;
      if (name.startsWith("/portada/") && name.endsWith(".mp4")) clips.push(name);
    });
    try {
      await visit(page, "inicio");
      await page.waitForFunction(() => document.querySelector('video[data-clip="A16"]')?.currentTime > .15);
      await page.locator(".cinema-copy .nycta-design").click();
      await page.locator(".year-guide").waitFor();
      await wait(1800);
      assert.deepEqual([...new Set(clips)], ["/portada/A16.mp4"]);
    } finally { await context.close(); }
  });
  await check("El título único conserva el encuadre de C29 en tablet angosta", async () => {
    const { page, context } = await open(true);
    try {
      await page.setViewportSize({ width: 640, height: 880 });
      await visit(page, "inicio");
      const clip = page.locator('.home-reel video[data-clip="C29m"]').first();
      await clip.waitFor({ state: "attached" });
      assert.equal(await page.locator(".cinema-copy h1").count(), 1);
      // The vertical focal point stays at 17% of the scene, with its 2px offset.
      const error = await clip.evaluate(video => {
        const frame = video.getBoundingClientRect();
        const scene = video.parentElement.getBoundingClientRect();
        return frame.top - scene.top + frame.height * .325 - (scene.height * .17 + 2);
      });
      assert.ok(Math.abs(error) < 1, "Desplazamiento vertical de C29 en px: " + error);
    } finally { await context.close(); }
  });
  await check("El fin del clip anterior no acorta Manos arriba", async () => {
    const { page, context } = await open(true);
    try {
      await visit(page, "inicio");
      // Keep A16 mounted past its natural end, even on fast displays.
      await page.addStyleTag({ content: ".home-reel video { transition-duration: 500ms !important }" });
      const hands = await page.waitForSelector('.home-reel video[data-clip="B48m"]', { state: "attached" });
      // Pin the first element so the next lap cannot hide an early skip.
      await page.waitForFunction(video => !video.isConnected || video.currentTime >= video.duration - 0.55, hands);
      assert.ok(await hands.evaluate(video => video.isConnected && video.currentTime >= video.duration - 0.55));
    } finally { await context.close(); }
  });
  await check(
    "Carga inicial con marca, transición lenta sin segundo splash y skeleton parcial",
    async () => {
      const { context, page } = await open(true, "light");
      const boot = deferred(),
        chunk = deferred(),
        requested = deferred(),
        sharedModule = deferred(),
        sharedRequested = deferred(),
        api = deferred();
      try {
        await page.route(
          (url) =>
            /\/assets\/index-[^/]+\.js$|\/src\/main\.tsx$/.test(url.pathname),
          async (r) => {
            await boot.promise;
            await r.continue();
          },
        );
        // The selector can now request the catalog while Inicio is still visible.
        await page.route("**/api/public/locals?*discovery=1*", async (r) => {
          await api.promise;
          await r.continue();
        });
        const navigation = page.goto(origin + "/#/inicio", {
          waitUntil: "commit",
        });
        await navigation;
        const mark = page.locator("#app-startup img");
        await mark.waitFor();
        await page.waitForFunction(
          () => document.querySelector("#app-startup img")?.naturalWidth > 0,
        );
        await wait(380);
        await shot(page, "carga-inicial-clara");
        boot.resolve();
        await page.locator(".cinema-gateway").waitFor();
        assert.equal(await mark.isVisible(), false);
        await page.route(
          (url) =>
            /\/(?:assets\/Eventos-[^/]+\.js|src\/pages\/Eventos\.tsx)$/.test(
              url.pathname,
            ),
          async (r) => {
            requested.resolve();
            await chunk.promise;
            await r.continue();
          },
        );
        await page
          .locator(".dock")
          .getByRole("link", { name: "Eventos" })
          .click();
        await Promise.race([
          requested.promise,
          wait(6000).then(() => {
            throw Error("No se solicitó el módulo de Eventos");
          }),
        ]);
        await page.getByRole("status", { name: "Abriendo página" }).waitFor();
        assert.equal(await mark.isVisible(), false);
        assert.equal(await page.locator(".cinema-gateway").isVisible(), true);
        chunk.resolve();
        await page
          .getByRole("status", { name: "Abriendo página" })
          .waitFor({ state: "hidden" });
        await page.locator(".dis-events").waitFor();
        await page.locator(".dis-event-loading").waitFor({ state: "hidden" });
        assert.equal(await page.locator(".dis-events .nycta-design").count() +
          await page.getByText("No hay eventos publicados.", {exact:true}).count(), 1);
        await page.route(
          (url) =>
            /\/(?:assets\/LinkedPage-[^/]+\.js|src\/components\/prelaunch\/LinkedPage\.tsx)$/.test(
              url.pathname,
            ),
          async (route) => {
            sharedRequested.resolve();
            await sharedModule.promise;
            await route.continue();
          },
        );
        await page
          .locator(".dock")
          .getByRole("link", { name: "Ciudades" })
          .click();
        await Promise.race([
          sharedRequested.promise,
          wait(6000).then(() => {
            throw Error("No se solicitó el módulo de Asunción y Mapa");
          }),
        ]);
        await page.locator(".dock").getByRole("link", { name: "Mapa" }).click();
        await page.getByRole("status", { name: "Abriendo página" }).waitFor();
        assert.ok(await page.locator(".dis-events").isVisible());
        sharedModule.resolve();
        await page.locator('#selector a[href="/mapa/asuncion"]').waitFor();
        await page
          .locator(".dock")
          .getByRole("link", { name: "Ciudades" })
          .click();
        await page.locator('#selector a[href="/asuncion"]').click();
        await page.locator(".dis-city-skeletons").waitFor();
        assert.equal(await mark.isVisible(), false);
        await shot(page, "carga-parcial-ciudad");
        api.resolve();
        await page.locator(".dis-tonight-grid .dis-card").first().waitFor();
        assert.equal(await page.locator(".dis-city-skeletons").count(), 0);
      } finally {
        boot.resolve();
        chunk.resolve();
        sharedModule.resolve();
        api.resolve();
        await context.close();
      }
    },
  );
  await check(
    informationalOnly ? "Revalidación de perfiles informativos sin parpadeo" :
    "Carga parcial de productos y revalidación de perfiles sin parpadeo",
    async () => {
      const { context, page } = await open(false);
      const products = deferred(),
        refresh = deferred(),
        sent = deferred();
      try {
        const rows = await (
          await fetch(origin + "/api/public/locals?discovery=1")
        ).json();
        const club = rows.find(
          (v) => v.type === "club" && v.commercial_mode === "affiliated_active",
        );
        const bar = rows.find(
          (v) => v.type === "bar" && v.commercial_mode === "informational",
        );
        assert.ok(bar);
        if (informationalOnly) {
          assert.ok(rows.every(row => row.commercial_mode === "informational"));
          console.log("Catálogo informativo: se comprueba la revalidación pública del bar.");
        } else {
          assert.ok(club, "El ensayo de productos requiere un club adherido en el fixture");
          await page.route(
            (url) =>
              url.pathname.endsWith("/" + club.slug + "/catalog") ||
              url.pathname.endsWith("/" + club.slug + "/access-catalog"),
            async (r) => {
              await products.promise;
              await r.continue();
            },
          );
          await visit(page, "club/" + club.slug);
          await page
            .locator(".dis-profile")
            .getByRole("heading", { name: club.name, exact: true })
            .first()
            .waitFor();
          await page
            .getByRole("status", { name: "Cargando opciones del local" })
            .waitFor();
          assert.equal(await page.locator(".dis-profile-skeleton, .venue-skeleton").count(), 0);
          products.resolve();
          await page
            .getByRole("button", { name: "Seleccionar", exact: true })
            .first()
            .waitFor();
        }
        await visit(page, "bar/" + bar.slug);
        await page
          .getByRole("button", { name: "Ampliar foto principal" })
          .click();
        const dialog = page.getByRole("dialog").last();
        await dialog.waitFor();
        await page.route(
          (url) => url.pathname.endsWith("/" + bar.slug),
          async (r) => {
            sent.resolve();
            await refresh.promise;
            await r.continue();
          },
        );
        await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
        await Promise.race([
          sent.promise,
          wait(5000).then(() => {
            throw Error("No hubo revalidación");
          }),
        ]);
        assert.equal(await page.locator(".dis-profile-skeleton, .venue-skeleton").count(), 0);
        assert.ok(await dialog.isVisible());
        refresh.resolve();
      } finally {
        products.resolve();
        refresh.resolve();
        await context.close();
      }
    },
  );
  await check("El resultado de búsqueda sigue montado hasta completar el toque", async () => {
    const { context, page } = await open(true);
    try {
      await visit(page, "inicio");
      const input = page.locator(".discovery-search input");
      await input.tap();
      await input.fill("a");
      const link = page.locator(".search-options .search-venue").first();
      const href = await link.getAttribute("href");
      const target = new URL(href, page.url());
      const path = target.hash.slice(1) || target.pathname;
      await link.locator("strong").tap();
      await page.waitForURL(url => url.hash === "#" + path);
      await page.locator(".search-options").waitFor({ state: "hidden" });
    } finally { await context.close(); }
  });
  await check("Barras fijas, búsqueda y extremos táctiles en móvil", async () => {
    const { context, page } = await open(true, "light");
    try {
      await visit(page, "asuncion/discotecas");
      await page.locator(".dis-results a").first().waitFor();
      const input = page.locator(".discovery-search input");
      const header = page.locator("header.header");
      const dock = page.locator(".tairet-dock");
      for (const width of [320, 384, 430, 860]) {
        const height = 638;
        await page.setViewportSize({ width, height });
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.locator(".discovery-search .icon").tap();
        assert.ok(await input.evaluate(el => el === document.activeElement));
        await input.fill("a");
        const results = page.locator(".search-options");
        await results.getByRole("link").first().waitFor();
        const box = await results.boundingBox();
        const top = await header.boundingBox(), bottom = await dock.boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= width);
        assert.ok(box.y >= top.height && box.y + box.height <= bottom.y);
        await input.press("ArrowDown");
        assert.ok(await results.evaluate(el => el.contains(document.activeElement)));
        await page.keyboard.press("Escape");
        await results.waitFor({ state: "hidden" });
        await input.fill("");
        await page.evaluate(() => window.scrollTo(0, 450));
        await nextPaint(page);
        assert.equal((await header.boundingBox()).y, 0);
        assert.ok(await header.evaluate(el => {
          const style = getComputedStyle(el);
          const glass = CSS.supports("backdrop-filter", "blur(1px)");
          const background = glass
            ? style.backgroundColor === "rgba(255, 255, 255, 0.64)" && style.backdropFilter === "blur(16px)"
            : style.backgroundColor.startsWith("rgb(");
          return background && style.color !== style.backgroundColor;
        }));
        assert.equal((await dock.boundingBox()).y + bottom.height, height);
        assert.deepEqual(await dock.evaluate(el => {
          const { top, height } = el.getBoundingClientRect();
          return [2, innerWidth - 2].map(x =>
            document.elementFromPoint(x, top + height / 2)?.closest("a")?.dataset.nav);
        }), ["home", "informacion"]);
      }
    } finally { await context.close(); }
  });
  await check("Los apóstrofos del teclado no cambian las sugerencias ni los resultados", async () => {
    const { context, page } = await open(true);
    try {
      const venue = { attributes: [], city: "Asunción", is_published: true, cover_url: null, location: null };
      await page.route("**/api/public/locals?*discovery=1*", route => route.fulfill({ json: [
        { ...venue, id: "1", name: "Ko’ape Rooftop", type: "bar", slug: "koape-rooftop" },
        { ...venue, id: "2", name: "McCarthy’s Irish Pub", type: "club", slug: "mccarthys-irish-pub" },
      ] }));
      for (const [query, name, path] of [
        ["koape", "Ko’ape Rooftop", "/bar/koape-rooftop"],
        ["mccarthy's", "McCarthy’s Irish Pub", "/club/mccarthys-irish-pub"],
      ]) {
        await visit(page, "inicio");
        const input = page.locator(".discovery-search input");
        await input.fill(query);
        await page.locator(`.search-venue[href="${path}"]`).waitFor();
        await input.press("Enter");
        await page.locator(`.dis-results a[href="${path}"]`).waitFor();
        assert.deepEqual(await page.locator(".dis-results h3").allTextContents(), [name]);
      }
    } finally { await context.close(); }
  });
  await check("Sugerencias con logo, tipo y ciudad que siguen buscando por barrio", async () => {
    const { context, page } = await open(true);
    try {
      const venue = { location: "Ciudad Nueva", attributes: [], is_published: true };
      await page.route("**/api/public/locals?*discovery=1*", route => route.fulfill({ json: [
        { ...venue, id: "1", slug: "chinchilla", name: "Chinchilla", type: "bar",
          city: "Asunción", cover_url: "/locales/chinchilla/logo-marca-ecdf402fba83.webp" },
        { ...venue, id: "2", slug: "prueba", name: "Prueba", type: "club",
          city: "San Bernardino", cover_url: null },
      ] }));
      await visit(page, "informacion");
      const input = page.locator(".discovery-search input");
      await input.fill("Ciudad Nueva");
      const rows = page.locator(".search-options .search-venue");
      await rows.nth(1).waitFor();
      assert.deepEqual(await rows.locator("small").allTextContents(),
        ["Bar · Asunción", "Discoteca · San Bernardino"]);
      const logo = rows.first().locator("img");
      await logo.evaluate(img => img.decode());
      assert.equal(await logo.getAttribute("src"), "/venue-previews/938fb76a65dd-icon.webp");
      assert.ok(await rows.nth(1).locator(".search-logo svg").isVisible());
      await input.fill("San Bernardino");
      assert.deepEqual(await rows.locator("strong").allTextContents(), ["Prueba"]);
    } finally { await context.close(); }
  });
  for (const [width, path, city, theme] of [
    [390, "san-bernardino", "San Bernardino", "dark"],
    [768, "asuncion", "Asunción", "light"],
    [1440, "san-bernardino", "San Bernardino", "light"],
  ]) {
    await check(`Explorar conserva la portada mientras espera catálogo y fotos en ${city} a ${width}px`, async () => {
      const { context, page } = await open(width < 861, theme);
      const data = deferred(), photos = deferred();
      let requests = 0;
      try {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.route("**/api/public/locals?*discovery=1*", async route => {
          requests++;
          await data.promise;
          await route.fulfill({ json: Array.from({ length: 4 }, (_, i) => ({
            id: String(i), type: "bar", slug: "prueba-" + i, city, name: "Local " + i,
            attributes: ["Terraza"], is_published: true, cover_url: "/prueba-" + i + ".svg",
          })) });
        });
        await page.route("**/prueba-*.svg", async route => {
          await photos.promise;
          await route.fulfill({ contentType: "image/svg+xml",
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="red"/></svg>' });
        });
        const requested = page.waitForRequest("**/api/public/locals?*discovery=1*");
        await visit(page, width === 390 ? "inicio" : "ciudades");
        const destination = page.locator(`.destination[href="/${path}"]`);
        await destination.scrollIntoViewIfNeeded();
        await requested;
        await destination.click();
        const placeholders = page.locator(".dis-city-skeletons i:visible");
        await placeholders.first().waitFor();
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await placeholders.count(), width === 390 ? 1 : 4);
        const before = await placeholders.first().boundingBox();
        const secondRow = width === 768 && await placeholders.nth(2).boundingBox();
        const hasMark = item => item.evaluate(el => getComputedStyle(el, "::before").backgroundImage !== "none");
        assert.ok(await hasMark(placeholders.first()));
        data.resolve();
        const first = page.locator(".city-card").first();
        const waiting = first.locator(".profile-photo-wait");
        await waiting.waitFor();
        assert.ok(await hasMark(waiting));
        assert.deepEqual(await waiting.boundingBox(), before);
        if (secondRow) {
          const third = await page.locator(".city-card .dis-card-img").nth(2).boundingBox();
          assert.ok(Math.abs(third.y - secondRow.y) <= 1);
        }
        assert.equal(await first.getAttribute("href"), "/bar/prueba-0");
        photos.resolve();
        await first.locator('img[data-photo-state="ready"]').waitFor();
        assert.equal(await waiting.count(), 0);
        assert.deepEqual(await first.locator(".dis-card-img").boundingBox(), before);
        assert.equal(requests, 1);
      } finally {
        data.resolve();
        photos.resolve();
        await context.close();
      }
    });
  }
  await check("La última tarjeta y el mapa se pueden ver con el aviso abierto", async () => {
    const { context, page } = await open(true, "dark", true);
    try {
      await page.setViewportSize({ width: 320, height: 520 });
      for (const [route, target] of [
        ["asuncion/discotecas", ".dis-results .dis-card"],
        ["mapa/asuncion", ".dis-mobile-map-credit"],
      ]) {
        await visit(page, route);
        const notice = page.locator("#r4-cookie-banner");
        const last = page.locator(target).last();
        await notice.waitFor();
        await last.waitFor();
        await page.evaluate(() => document.fonts.ready);
        await nextPaint(page);
        await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
        await nextPaint(page);
        const box = await last.boundingBox();
        assert.ok(box.y + box.height <= (await notice.boundingBox()).y + 1);
      }
      await page.locator("[data-r4-cookie-reject]").tap();
      await page.locator("#r4-cookie-banner").waitFor({ state: "hidden" });
      await page.waitForFunction(() =>
        document.querySelector(".dis-mobile-map-credit").getBoundingClientRect().bottom >=
        document.querySelector(".tairet-dock").getBoundingClientRect().top - 1);
    } finally { await context.close(); }
  });
  await check("Un dedo mueve el mapa en ambos ejes y la página solo desde fuera", async () => {
    const { context, page } = await open(true);
    try {
      await visit(page, "asuncion");
      const map = page.locator(".dis-map-surface");
      await map.locator(".dis-pin").first().waitFor();
      await map.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await nextPaint(page);
      const box = await map.boundingBox(), camera = await matrix(page);
      const start = await page.evaluate(() => window.scrollY);
      assert.ok(start > 100);
      const cdp = await context.newCDPSession(page);
      const drag = async (x, y, dx, dy) => {
        await touch(cdp, "touchStart", [[1, x, y]]);
        for (let i = 1; i <= 8; i++) {
          await touch(cdp, "touchMove", [[1, x + dx * i / 8, y + dy * i / 8]]);
          await wait(20);
        }
        await touch(cdp, "touchEnd", []);
        await nextPaint(page);
      };
      const x = box.x + box.width / 2, y = box.y + box.height * 0.4;
      await drag(x, y, 0, -80);
      const up = await matrix(page);
      assert.ok(up.y < camera.y - 60);
      assert.equal(await page.evaluate(() => window.scrollY), start);
      await drag(x, y, 60, 80);
      const diagonal = await matrix(page);
      assert.ok(diagonal.y > up.y + 60 && diagonal.x > up.x + 40);
      assert.equal(await page.evaluate(() => window.scrollY), start);
      // Start in the page content and cross the top edge of the map.
      await drag(x, box.y - 80, 0, 120);
      await page.waitForFunction(before => window.scrollY < before - 40, start);
      assert.deepEqual(await matrix(page), diagonal);
    } finally { await context.close(); }
  });
  for (const theme of ["dark", "light"])
    await check(
      "Navegación persistente, portada móvil y footer · " + theme,
      async () => {
        const { page, context } = await open(true, theme);
        try {
          await visit(page, "inicio");
          const dock = page.locator(".dock");
          await dock.waitFor();
          const shape = await dockShape(page);
          assert.deepEqual(
            shape.map((x) => x.text),
            ["Inicio", "Ciudades", "Mapa", "Eventos", "Información"],
          );
          const node = await dock.elementHandle();
          for (const [name, slug] of [
            ["Ciudades", "ciudades"],
            ["Mapa", "mapa"],
            ["Eventos", "eventos"],
            ["Información", "informacion"],
            ["Inicio", ""],
          ]) {
            await dock.getByRole("link", { name, exact: true }).click();
            await page.waitForURL((url) => url.hash === "#/" + slug);
            await page.waitForFunction(
              (n) =>
                document
                  .querySelector(".dock [aria-current=page]")
                  ?.textContent.trim() === n,
              name,
            );
            assert.ok(
              await node.evaluate(
                (el) => el === document.querySelector(".dock"),
              ),
            );
            assert.deepEqual(await dockShape(page), shape);
            if (slug === "eventos") {
              await page
                .getByRole("heading", { name: "Eventos", exact: true })
                .waitFor();
              assert.equal(
                await page.locator("footer.tf-footer").isVisible(),
                false,
              );
              await shot(page, "eventos-" + theme);
            }
            if (slug === "informacion") {
              const footer = page.locator("#tairet-footer");
              await footer.scrollIntoViewIfNeeded();
              assert.ok(await footer.isVisible());
              await footer.locator("summary").first().click();
              await footer
                .getByRole("link", { name: "Ciudades", exact: true })
                .waitFor();
              await page
                .getByRole("button", { name: "Configurar cookies" })
                .click();
              await page
                .getByRole("dialog", { name: "Preferencias de cookies" })
                .waitFor();
              await page.keyboard.press("Escape");
              await shot(page, "footer-movil-" + theme);
            }
          }
          // The approved home now has two city links instead of a single Asunción tile.
          const gateway = page.locator("#destinos");
          await gateway.scrollIntoViewIfNeeded();
          await nextPaint(page);
          assert.equal(await gateway.getByRole("link").count(), 2);
          await page.locator(".flow-mobile-editorial").waitFor();
          assert.equal(await page.locator(".flow-title").isVisible(), false);
          await shot(page, "inicio-movil-" + theme);
          for (const city of ["asuncion", "san-bernardino"]) {
            const link = gateway.locator('a[href="/' + city + '"]');
            const box = await link.boundingBox();
            assert.ok(box.width >= 44 && box.height >= 44);
            await link.tap();
            await page.waitForURL(url => url.hash === "#/" + city);
            await page.locator(".dis-city-hero").waitFor();
            await page.locator('.dis-directory h2 a[href="/' + city + '/discotecas"]').waitFor();
            await page.goBack();
            await gateway.waitFor();
          }
          const asuncion = gateway.locator('a[href="/asuncion"]');
          await asuncion.focus();
          await asuncion.press("Enter");
          await page.waitForURL(/#\/asuncion$/);
          await page.goBack();
          await gateway.waitFor();
          await page
            .getByRole("button", { name: "Encontrá tu próximo plan" })
            .click();
          await page.waitForFunction(
            () => document.activeElement?.id === "que-te-pinta-esta-noche",
          );
          assert.equal(await page.locator("vite-error-overlay").count(), 0);
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          );
        } finally {
          await context.close();
        }
      },
    );
  await check(
    "Carruseles de establecimientos y promociones, gestos, foco y movimiento reducido",
    async () => {
      const { context, page } = await open(true);
      try {
        const cdp = await context.newCDPSession(page);
        await visit(page, "asuncion");
        const dots = page.locator(".dis-rail-dots button"),
          cards = page.locator(".dis-tonight-grid a");
        await dots.first().waitFor();
        const n = await cards.count();
        assert.ok(n > 1);
        assert.equal(await dots.count(), n);
        await dots.nth(n - 1).click();
        await page.waitForFunction(
          (i) =>
            document
              .querySelectorAll(".dis-rail-dots button")
              [i]?.getAttribute("aria-current") === "true",
          n - 1,
        );
        await dots.first().click();
        await page.waitForFunction(
          () =>
            document
              .querySelector(".dis-rail-dots button:first-child")
              ?.getAttribute("aria-current") === "true",
        );
        await page.locator(".dis-tonight-grid").evaluate((e) =>
          window.scrollTo({
            top: e.getBoundingClientRect().top + scrollY - 150,
            behavior: "instant",
          }),
        );
        const settled = () =>
          page.waitForFunction(() => {
            const rail = document.querySelector(".dis-tonight-grid");
            const i = Array.from(
              document.querySelectorAll(".dis-rail-dots button"),
            ).findIndex((button) => button.hasAttribute("aria-current"));
            return (
              i >= 0 &&
              Math.abs(
                rail.children[i].getBoundingClientRect().left -
                  rail.getBoundingClientRect().left,
              ) < 2
            );
          });
        await settled();
        const railbox = await cards.first().boundingBox();
        await swipe(
          cdp,
          railbox.x + railbox.width * 0.84,
          railbox.x + railbox.width * 0.16,
          railbox.y + 70,
        );
        await page.waitForFunction(
          () =>
            document
              .querySelector(".dis-rail-dots button:first-child")
              ?.getAttribute("aria-current") !== "true",
        );
        await settled();
        await shot(page, "asuncion-carruseles");
        const promos = page.locator(".dis-promo-track");
        await promos.scrollIntoViewIfNeeded();
        const start = await promoOffset(promos);
        await waitForPromoOffset(page, start + 12);
        const moving = await promoOffset(promos);
        await wait(650);
        assert.ok(await promoOffset(promos) > moving + 6);
        assert.ok(await promos.locator("[data-promo-copy]").count() > 0);
        assert.equal(await page.locator(".dis-promos header button").count(), 0);
        const links = promos.getByRole("link");
        await links.first().focus();
        await settled();
        const paused = await promoOffset(promos);
        await wait(850);
        assert.ok(Math.abs(await promoOffset(promos) - paused) < 2);
        await links.first().press("ArrowRight");
        assert.ok(await links.nth(1).evaluate(el => el === document.activeElement));
        await page.waitForFunction(() => {
          const rail = document.querySelector(".dis-promo-track");
          return Math.abs(document.activeElement.getBoundingClientRect().left - rail.getBoundingClientRect().left) < 2;
        });
        const moved = await promos.evaluate(el => el.scrollLeft);
        const box = await promos.boundingBox();
        await swipe(cdp, box.x + 40, box.x + box.width - 40, box.y + 40);
        await page.waitForFunction(
          x => document.querySelector(".dis-promo-track").scrollLeft < x - 40,
          moved,
        );
        await page.evaluate(() => document.activeElement?.blur());
        await page.emulateMedia({ reducedMotion: "reduce" });
        await wait(420);
        const reduced = await promoOffset(promos);
        assert.equal(await promos.locator('[data-promo-copy]').count(), 0);
        await wait(850);
        assert.ok(
          Math.abs((await promoOffset(promos)) - reduced) < 2,
        );
      } finally {
        await context.close();
      }
    },
  );
  await check("Las categorías táctiles esperan al teclado para descargar las vistas previas", async () => {
    const { page, context } = await open(true);
    try {
      await visit(page, "san-bernardino/categorias");
      await page.locator("#dis-choice-title:focus").waitFor();
      const photos = page.locator(".tm-option-photo");
      assert.equal(await photos.count(), 0);
      for (const [i, kind] of ["bar", "club"].entries()) {
        await page.keyboard.press("Tab");
        await page.locator('.dis-chooser[data-door="' + kind + '"]').waitFor();
        assert.equal(await photos.count(), i + 1);
      }
      await page.keyboard.press("Escape");
      await page.waitForURL(url => url.hash === "#/san-bernardino");
    } finally { await context.close(); }
  });
  await check("Volver en su columna y promociones en bucle cuando todas caben en escritorio", async () => {
    const { context, page } = await open(false);
    try {
      await page.setViewportSize({ width: 1920, height: 944 });
      let offerLimit = 3;
      await page.route("**/api/public/locals?*discovery=1*", async route => {
        const response = await route.fetch(), rows = await response.json();
        let remaining = offerLimit;
        const limited = rows.map(venue => {
          const promotions = (venue.promotions ?? []).slice(0, remaining);
          remaining -= promotions.length;
          return { ...venue, promotions };
        });
        await route.fulfill({ response, json: limited });
      });
      await visit(page, "asuncion/categorias");
      const back = page.getByRole("button", { name: "Volver a Asunción", exact: true });
      const title = page.locator(".dis-chooser h1");
      assert.ok(Math.abs((await back.boundingBox()).x - (await title.boundingBox()).x) < 4);
      const choices = page.locator(".dis-chooser-content a");
      await choices.nth(1).hover();
      await page.waitForFunction(() => {
        const photo = document.querySelector('.tm-choice-pair[data-top="club"] img[data-kind="club"]');
        return photo?.complete && photo.naturalWidth > 0 && getComputedStyle(photo).opacity === "1";
      });
      await page.waitForFunction(() => {
        const label = document.querySelector('a[data-choice="club"] strong');
        return new DOMMatrix(getComputedStyle(label).transform).m41 === 2;
      });
      await choices.nth(1).focus();
      await page.keyboard.press("Shift+Tab");
      await page.locator('.dis-chooser[data-door="bar"] .tm-choice-pair[data-top="bar"]').waitFor();
      await back.click();
      await page.waitForURL(url => url.hash === "#/asuncion");
      const rail = page.getByRole("region", { name: "Promociones vigentes" });
      await rail.scrollIntoViewIfNeeded();
      await page.mouse.move(1, 1);
      const offset = await promoOffset(rail);
      await waitForPromoOffset(page, offset + 10);
      const cycle = await rail.evaluate(el => el.querySelector("[data-promo-copy]").getBoundingClientRect().left - el.querySelector("a").getBoundingClientRect().left);
      assert.ok(cycle < await rail.evaluate(el => el.clientWidth));
      const bounds = await rail.boundingBox();
      const x = bounds.x + bounds.width * 0.5, y = bounds.y + bounds.height * 0.5;
      await page.mouse.move(x, y);
      const hoverStart = await promoOffset(rail);
      await waitForPromoOffset(page, hoverStart + 6);
      // Slow, integer-pixel scrolling repeats a position across successive display frames.
      const distances = await rail.evaluate(async el => {
        const card = el.querySelector("a");
        const samples = [];
        for (let i = 0; i < 30; i++) {
          await new Promise(resolve => requestAnimationFrame(resolve));
          samples.push(card.getBoundingClientRect().left);
        }
        return samples.slice(1).map((x, i) => samples[i] - x);
      });
      assert.ok(distances.filter(dx => dx > 0.01).length >= distances.length * 0.8);
      const beforeDrag = await promoOffset(rail);
      await page.mouse.down();
      await page.mouse.move(x - 160, y, { steps: 12 });
      await page.mouse.up();
      const afterDrag = await rail.evaluate(el => el.scrollLeft);
      assert.ok(Math.abs(afterDrag - beforeDrag - 160) < 6);
      assert.equal(new URL(page.url()).hash, "#/asuncion");
      await waitForPromoOffset(page, afterDrag + 5);
      const originals = rail.getByRole("link");
      assert.equal(await originals.count(), await rail.locator("a:not([data-promo-copy])").count());
      await rail.locator("[data-promo-copy]").first().evaluate(el => el.focus({ preventScroll: true }));
      assert.ok(await originals.first().evaluate(el => el === document.activeElement));
      await rail.evaluate((el, size) => {
        el.scrollLeft = size - 12;
        document.activeElement.blur();
      }, cycle);
      await waitForPromoOffset(page, 0, 40);
      // A published offer can expire under the pointer during the periodic refresh.
      offerLimit = 1;
      await page.mouse.move(bounds.x + 130, y);
      await page.mouse.down();
      await page.mouse.move(bounds.x + 100, y, { steps: 4 });
      await page.clock.setFixedTime(new Date(await page.evaluate(() => Date.now()) + 61_000));
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", {bubbles: true})));
      await page.waitForFunction(() => document.querySelectorAll(".dis-promo-track a").length === 1);
      await page.mouse.up();
      assert.equal(new URL(page.url()).hash, "#/asuncion");
    } finally { await context.close(); }
  });
  await check("Asunción conserva sus cuatro destacados aunque un suplente sea el único abierto", async () => {
    const { context, page } = await open(false);
    try {
      await page.clock.setFixedTime(new Date("2026-11-30T22:00:00-03:00"));
      // Present real catalog rows under the editorial slugs, out of order, even in a demo fixture.
      const order = ["wynwood-asuncion", "mala-vecina", "ce-la-vie", "koape-rooftop"];
      // PublicDocument exposes canonical hrefs even though navigation uses HashRouter.
      const paths = ["/club/wynwood-asuncion", "/bar/mala-vecina", "/club/ce-la-vie", "/bar/koape-rooftop"];
      let published = true;
      await page.route("**/api/public/locals?*discovery=1*", async route => {
        const response = await route.fetch(), venues = await response.json();
        const bar = venues.find(v => v.city === "Asunción" && v.type === "bar" && v.is_published);
        const club = venues.find(v => v.city === "Asunción" && v.type === "club");
        assert.ok(bar && club);
        const selected = order.map((slug, i) => ({
          ...(i % 2 ? bar : club), slug, id: "00000000-0000-4000-8000-00000000000" + i,
          is_open_now: false, promotions: [],
        }));
        await route.fulfill({ response, json: [{ ...bar, slug: "suplente", is_open_now: true }, ...selected.reverse().filter(v => published || v.slug !== "mala-vecina")] });
      });
      await visit(page, "asuncion");
      const cards = page.locator(".dis-tonight-grid a");
      await cards.nth(3).waitFor();
      const destinations = () => cards.evaluateAll(links => links.map(a => a.getAttribute("href")));
      assert.deepEqual(await destinations(), paths);
      assert.ok(await page.locator(".dis-tonight").getByRole("heading", {name:"Para explorar"}).isVisible());
      published = false;
      await page.reload();
      await cards.nth(3).waitFor();
      assert.deepEqual(await destinations(), [paths[0], paths[2], paths[3], "/bar/suplente"]);
    } finally { await context.close(); }
  });
  await check("El pie sigue disponible al pasar de acordeones a columnas", async () => {
    const { context, page } = await open(false);
    try {
      await visit(page, "informacion");
      const footer = page.locator("#tairet-footer");
      const group = footer.locator("details").first();
      for (const width of [760, 761, 800, 860, 861]) {
        await page.setViewportSize({ width, height: 900 });
        await footer.waitFor();
        await page.waitForFunction(w => document.querySelector("#tairet-footer details").open === (w > 760), width);
        if (width === 760) {
          const summary = group.locator("summary");
          assert.ok((await summary.boundingBox()).height >= 44);
          assert.notEqual(await summary.evaluate(el => getComputedStyle(el, "::after").display), "none");
          await summary.click();
          const cities = group.getByRole("link", { name: "Ciudades", exact: true });
          assert.ok(await cities.isVisible());
          assert.equal(await cities.getAttribute("href"), "/ciudades");
        }
      }
    } finally { await context.close(); }
  });
  for (const mobile of [false, true])
    await check(
      mobile
        ? "Mapa táctil, pinza, arrastre y altura útil"
        : "Mapa de escritorio, rueda anclada y arrastre",
      async () => {
        const { context, page } = await open(mobile);
        try {
          await visit(page, "mapa");
          await page.locator('#selector a[href="/mapa/asuncion"]').click();
          const map = page.locator(".dis-map-surface");
          await map.waitFor();
          await page.locator(".dis-pin").first().waitFor();
          await nextPaint(page);
          const box = await map.boundingBox(),
            base = await matrix(page);
          const x = box.x + box.width * 0.66,
            y = box.y + box.height * 0.26;
          if (mobile) {
            const dock = await page.locator(".dock").boundingBox();
            // At 390 × 844 the published city controls end at 196px and credits start at 761px.
            assert.ok(Math.abs(box.y - 196) < 2 && Math.abs(box.height - 565) < 2);
            const caption = await page.locator(".dis-mobile-map-credit").boundingBox();
            assert.ok(Math.abs(box.y + box.height - caption.y) <= 2);
            assert.ok(Math.abs(caption.y + caption.height - dock.y) <= 2);
            const cdp = await context.newCDPSession(page);
            const cx = box.x + box.width * 0.5;
            await touch(cdp, "touchStart", [
              [1, cx - 33, y],
              [2, cx + 33, y],
            ]);
            for (let d = 35; d <= 64; d += 3) {
              await touch(cdp, "touchMove", [
                [1, cx - d, y + 5],
                [2, cx + d, y + 5],
              ]);
              await wait(18);
            }
            const pinch = await matrix(page);
            assert.ok(pinch.scale > base.scale * 1.65);
            await touch(cdp, "touchEnd", [[2, cx + 62, y + 5]]);
            await touch(cdp, "touchMove", [[1, cx - 37, y + 32]]);
            await nextPaint(page);
            await touch(cdp, "touchEnd", []);
            const dragged = await matrix(page);
            assert.ok(Math.abs(dragged.y - pinch.y) > 14);
            assert.equal(await page.evaluate(() => window.scrollY), 0);
          } else {
            await page.mouse.move(x, y);
            await page.mouse.wheel(0, -100);
            await wait(400);
            const zoom = await matrix(page);
            assert.ok(
              zoom.scale > base.scale * 1.08 && zoom.scale < base.scale * 1.32,
            );
            const px = x - box.x - 1,
              py = y - box.y - 1;
            assert.ok(
              Math.abs(
                (px - base.x) / base.scale - (px - zoom.x) / zoom.scale,
              ) < 3,
            );
            assert.ok(
              Math.abs(
                (py - base.y) / base.scale - (py - zoom.y) / zoom.scale,
              ) < 3,
            );
            await page.mouse.down();
            await page.mouse.move(x + 38, y + 24, { steps: 8 });
            await page.mouse.up();
            await nextPaint(page);
            assert.ok(Math.abs((await matrix(page)).x - zoom.x) > 25);
          }
          await page.getByRole("button", { name: "Restablecer mapa" }).click();
          await wait(400);
          assert.ok(Math.abs((await matrix(page)).scale - base.scale) < 0.005);
          const before = await matrix(page);
          if (mobile) {
            assert.equal(await map.getByRole("button", { name: /^(Acercar|Alejar) mapa$/ }).count(), 0);
            await map.press("=");
          } else {
            await map.getByRole("button", { name: "Acercar mapa" }).click();
            assert.ok(await map.getByRole("button", { name: "Alejar mapa" }).isVisible());
          }
          await wait(400);
          const after = await matrix(page);
          assert.ok(
            after.scale / before.scale > 1.16 &&
              after.scale / before.scale < 1.25,
          );
          await page.getByRole("button", { name: "Ampliar mapa" }).click();
          await page.getByRole("dialog", { name: "Mapa ampliado" }).waitFor();
          await nextPaint(page);
          const expandedScale = (await matrix(page)).scale;
          assert.ok(Math.abs(expandedScale - after.scale) < 0.005, JSON.stringify({expandedScale, previousScale: after.scale}));
          if (mobile) {
            await page.setViewportSize({ width: 844, height: 390 });
            const dialog = page.getByRole("dialog", { name: "Mapa ampliado" });
            const caption = await dialog.locator(".dis-mobile-map-credit").boundingBox();
            const modal = await dialog.boundingBox();
            assert.ok(caption.y + caption.height <= Math.min(390, modal.y + modal.height) + 1);
            await page.setViewportSize({ width: 390, height: 844 });
          }
          await page
            .getByRole("button", { name: "Cerrar mapa ampliado" })
            .click();
          const pin = page.locator(".dis-pin").nth(1);
          await pin.focus();
          await pin.press("Enter");
          assert.match(page.url(), /pin=/);
          await shot(page, mobile ? "mapa-movil" : "mapa-escritorio");
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          );
          if (!mobile) {
            const footer = page.locator("#tairet-footer");
            await footer.scrollIntoViewIfNeeded();
            assert.equal(await footer.locator("details[open]").count(), 3);
            await shot(page, "footer-escritorio");
          }
        } finally {
          await context.close();
        }
      },
    );
  if (informationalOnly) {
    const venues = await (await fetch(origin + "/api/public/locals?discovery=1")).json();
    const bars = venues.filter(v => v.type === "bar" && v.commercial_mode === "informational");
    assert.ok(bars.length);
    for (const mobile of [true, false]) {
      await check("Misma estructura en todos los bares · " + (mobile ? "móvil" : "escritorio"), async () => {
        const { context, page } = await open(mobile);
        try {
          for (const bar of bars) {
            await visit(page, "bar/" + bar.slug);
            // Hash navigation can leave the previous bar in the DOM for a render.
            const profile = page.locator(".dis-profile").filter({
              has: page.getByRole("heading", { level: 1, name: bar.name, exact: true }),
            });
            await profile.locator(".dis-location").waitFor();
            const order = await profile.locator('[aria-label="Galería del bar"], .dis-reservation, .dis-location')
              .evaluateAll(nodes => nodes.map(n => n.classList.contains("dis-location") ? "ubicación" :
                n.classList.contains("dis-reservation") ? "reservas" : "galería"));
            assert.deepEqual(order, ["galería", "reservas", "ubicación"], bar.slug);
            const section = profile.locator(".dis-reservation");
            const labels = await profile.locator(".dis-reserve-link").allTextContents();
            assert.ok(labels.length && labels.every(label => label.trim() === "Reservar"), bar.slug);
            if (bar.slug === "sanber-hetu") {
              assert.equal(await section.locator("p").innerText(), "Consultá la disponibilidad directamente con el bar.");
              assert.equal(await section.locator('a[href^="https://fiweex.com/"]').count(), 1);
              assert.equal(await profile.locator('.dis-location a[href^="tel:"]').count(), 1);
            }
            const hours = await profile.locator(".dis-location-details").innerText();
            assert.doesNotMatch(hours, /Solo eventos privados/i);
            const notes = await profile.locator(".dis-location-details aside").allTextContents();
            assert.ok(notes.length <= 1 && notes.every(t => !/wa\.me|fiweex|Reservas (al|para grupos:)|Instagram:/i.test(t)));
            if (await section.getByText("Este bar no admite reservas").count()) {
              assert.equal(await section.locator("button:disabled").count(), 1);
              assert.equal(await profile.locator(".dis-reserve-link[href]").count(), 0);
            }
          }
        } finally { await context.close(); }
      });
    }
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(consoleErrors, []);
  writeFileSync(
    path.join(output, "resultado.json"),
    JSON.stringify(
      { checks: results, uncaught: errors, consoleErrors },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
