// Real loopback preview and fixtures. Transport holds exercise slow loads without replacing successful responses.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const [origin, out, playwrightModule, executablePath] = process.argv.slice(2);
assert.equal(new URL(origin).hostname, "127.0.0.1");
const { chromium } = await import(pathToFileURL(playwrightModule).href);
const browser = await chromium.launch({
  executablePath,
  args: ["--disable-background-networking"],
});
mkdirSync(out, { recursive: true });
const results = [],
  errors = [],
  externalMaps = [],
  evidence = {};
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const gate = () => {
  let release;
  const promise = new Promise((done) => {
    release = done;
  });
  return { promise, release };
};
async function open(mobile = false, theme = "dark", motion = "no-preference") {
  const ctx = await browser.newContext({
    viewport: mobile
      ? { width: 390, height: 844 }
      : { width: 1440, height: 900 },
    deviceScaleFactor: mobile ? 2 : 1,
    hasTouch: mobile,
    isMobile: mobile,
    colorScheme: theme,
    reducedMotion: motion,
    serviceWorkers: "block",
  });
  await ctx.addInitScript((t) => {
    localStorage.setItem("tairet-theme", t);
    localStorage.setItem(
      "tairet-privacy-v1",
      JSON.stringify({
        version: 2,
        savedAt: Date.now(),
        external: false,
        analytics: false,
      }),
    );
    window.qaEntrance = [];
    window.qaLabels = [];
    document.addEventListener("animationstart", (e) => {
      if (e.animationName === "tairet-venue-in")
        window.qaEntrance.push({
          href: e.target.getAttribute("href"),
          time: performance.now(),
          delay: getComputedStyle(e.target).animationDelay,
          section: e.target.closest(".dis-results")
            ? "catalog"
            : e.target.closest(".dis-promos")
              ? "promos"
              : "cards",
        });
    });
    const methods = CanvasRenderingContext2D.prototype,
      clear = methods.fillRect,
      text = methods.fillText;
    methods.fillRect = function (...args) {
      if (
        this.canvas.classList?.contains("dis-vector-map") &&
        args[0] === 0 &&
        args[1] === 0 &&
        args[2] === this.canvas.width
      )
        window.qaLabels = [];
      return clear.apply(this, args);
    };
    methods.fillText = function (value, ...rest) {
      if (this.canvas.classList?.contains("dis-vector-map")) {
        const m = this.getTransform(),
          r = this.canvas.getBoundingClientRect(),
          x = m.e / devicePixelRatio,
          y = m.f / devicePixelRatio;
        if (x >= 0 && x < r.width && y >= 0 && y < r.height)
          window.qaLabels.push({
            text: value,
            font: this.font,
            scale: Math.hypot(m.a, m.b) / devicePixelRatio,
          });
      }
      return text.call(this, value, ...rest);
    };
  }, theme);
  await ctx.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (["blob:", "data:"].includes(u.protocol) || u.hostname === "127.0.0.1")
      return r.continue();
    if (/mapbox|openfreemap|openstreetmap/.test(u.hostname))
      externalMaps.push(u.host);
    return r.abort();
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(16000);
  page.on("pageerror", (e) => errors.push(e.message));
  return { page, ctx };
}
async function check(name, run) {
  await run();
  results.push(name);
  console.log("PASS", name);
}
const visit = (page, route) =>
  page.goto(origin + "/#/" + route, { waitUntil: "domcontentloaded" });
const shot = (page, name) =>
  page.screenshot({
    path: path.join(out, name + ".jpg"),
    quality: 84,
    scale: "css",
  });
const mapScale = (p) =>
  p
    .locator(".dis-map-plane")
    .evaluate((el) => Number(el.style.getPropertyValue("--map-scale")));
async function zoomTo(page, target) {
  const box = await page.locator(".dis-map-surface").boundingBox();
  // The preview and zoom buttons sit along the edges. Zoom at the centre.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  let current = await mapScale(page);
  for (let i = 0; i < 26 && Math.abs(current - target) > 0.008; i++) {
    const delta = Math.max(
      -140,
      Math.min(140, -Math.log(target / current) / 0.0018),
    );
    await page.mouse.wheel(0, Math.sign(delta) * Math.max(1, Math.abs(delta)));
    await pause(100);
    current = await mapScale(page);
  }
  assert.ok(
    Math.abs(current - target) < 0.035,
    "Zoom " + current + " vs " + target,
  );
}
const rows = await (
  await fetch(origin + "/api/public/locals?discovery=1")
).json();
const fixture = (kind) =>
  rows.find((v) => v.type === kind && v.commercial_mode === "informational");
try {
  for (const [mobile, theme] of [
    [false, "light"],
    [true, "dark"],
  ]) {
    await check(
      "Plano vectorial, etiquetas y edificios · " +
        (mobile ? "móvil" : "escritorio"),
      async () => {
        const { page, ctx } = await open(mobile, theme, "reduce"),
          detailRequests = [];
        page.on("request", (r) => {
          if (
            /\/(?:\d{4}-\d{4})(?:-[\w-]+)?\.json/.test(
              new URL(r.url()).pathname,
            )
          )
            detailRequests.push(r.url());
        });
        try {
          await visit(page, "mapa?pin=qa-club-bruma");
          const canvas = page.locator(
            "canvas.dis-vector-map[data-state=ready]",
          );
          await canvas.waitFor();
          await page.evaluate(() => document.fonts.ready);
          const box = await page.locator(".dis-map-surface").boundingBox(),
            pin = page.locator(".dis-pin[aria-pressed=true]");
          const pinWidth = (await pin.boundingBox()).width;
          assert.equal(
            await page.locator(".dis-map-surface img.dis-basemap").count(),
            0,
          );
          const bitmap = await canvas.evaluate((c) => ({
            width: c.width,
            height: c.height,
            ratio: devicePixelRatio,
            css: c.getBoundingClientRect().width,
          }));
          assert.ok(Math.abs(bitmap.width - bitmap.css * bitmap.ratio) < 2);
          assert.equal(detailRequests.length, 0);
          await page
            .getByRole("button", { name: /^Centrar .* en el mapa$/ })
            .click();
          await zoomTo(page, 4.04);
          await page.waitForFunction(() =>
            window.qaLabels.some((l) => /\d+px/.test(l.font)),
          );
          await page.waitForFunction(() =>
            performance
              .getEntriesByType("resource")
              .some((e) =>
                /\/\d{4}-\d{4}(?:-[\w-]+)?\.json/.test(
                  new URL(e.name).pathname,
                ),
              ),
          );
          await pause(220);
          await shot(page, "mapa-" + theme + "-barrio");
          await zoomTo(page, 13);
          await pause(350);
          const labels = await page.evaluate(() => window.qaLabels),
            nameList = labels.map((l) => l.text);
          assert.ok(labels.length >= 1);
          assert.ok(
            labels.every(
              (l) =>
                Number(/([\d.]+)px/.exec(l.font)[1]) <= 16 &&
                Math.abs(l.scale - 1) < 0.012,
            ),
            JSON.stringify(labels),
          );
          assert.ok(
            !nameList.some(
              (n) => n === "LAS MERCEDES (ASUNCIÓN)" || n === "LAS MERCEDES",
            ),
          );
          // Check pixels actually painted by the close-up building layer in the central local tile, in both themes.
          const buildings = await canvas.evaluate(
            (c, rgb) => {
              const a = c
                .getContext("2d")
                .getImageData(0, 0, c.width, c.height).data;
              let n = 0;
              for (let i = 0; i < a.length; i += 32)
                if (
                  a[i] === rgb[0] &&
                  a[i + 1] === rgb[1] &&
                  a[i + 2] === rgb[2]
                )
                  n++;
              return n;
            },
            mobile ? [52, 64, 74] : [225, 220, 210],
          );
          assert.ok(buildings > 100, "Faltan huellas de edificios visibles");
          assert.ok(Math.abs((await pin.boundingBox()).width - pinWidth) < 0.8);
          const center = await page
            .locator(".dis-pin-anchor:has([aria-pressed=true])")
            .boundingBox();
          assert.ok(
            Math.hypot(
              center.x - box.x - box.width / 2,
              center.y - box.y - box.height / 2,
            ) < 14,
          );
          assert.equal(await page.locator(".dis-map-scale").count(), 0);
          const credits = page.getByRole("button", { name: "Créditos del mapa" });
          assert.equal(await credits.isVisible(), !mobile);
          const caption = page.locator(".dis-mobile-map-credit");
          assert.equal(await caption.isVisible(), mobile);
          if (mobile) {
            assert.equal(await caption.getByRole("link").count(), 3);
            assert.equal(await caption.getByRole("link", { name: "OpenStreetMap" }).getAttribute("href"), "https://www.openstreetmap.org/copyright");
          }
          await shot(page, "mapa-" + theme + "-calle");
          await zoomTo(page, 16);
          await page.mouse.wheel(0, -270);
          await pause(140);
          assert.ok((await mapScale(page)) <= 16.001);
          await page.getByRole("button", { name: "Restablecer mapa" }).click();
          await pause(120);
          await page.getByRole("button", { name: "Local siguiente" }).click();
          await page.locator(".dis-map-preview a").click();
          await page.locator(".dis-profile").waitFor();
          evidence["mapa_" + theme] = {
            bitmap,
            detailFiles: new Set(detailRequests).size,
            buildingSamples: buildings,
            labels: nameList,
          };
        } finally {
          await ctx.close();
        }
      },
    );
  }
  await check(
    "Plano demorado, fallo de red y recuperación conservando pines",
    async () => {
      const { page, ctx } = await open();
      const wait = gate();
      let fail = true;
      await page.route(
        (url) =>
          /asuncion-vectors(?:-[\w-]+)?\.json/.test(url.pathname) &&
          !url.search.includes("import"),
        async (route) => {
          await wait.promise;
          return fail ? route.abort("failed") : route.continue();
        },
      );
      try {
        await visit(page, "mapa");
        await page.getByText("Cargando plano…", { exact: true }).waitFor();
        await page.locator(".dis-pin").first().waitFor();
        wait.release();
        await page
          .getByRole("alert")
          .getByText("No se pudo cargar el plano.", { exact: false })
          .waitFor();
        fail = false;
        await page
          .getByRole("button", { name: "Reintentar", exact: true })
          .click();
        await page.locator("canvas[data-state=ready]").waitFor();
      } finally {
        wait.release();
        await ctx.close();
      }
    },
  );
  await check(
    "Créditos consultables y recuperación del detalle con la cámara quieta",
    async () => {
      const { page, ctx } = await open(false, "dark", "reduce");
      let failedSector;
      const requests = [];
      await page.route(
        (url) => /\/calles-\d+-\d+(?:-[\w-]+)?\.json$/.test(url.pathname),
        (route) => {
          const url = route.request().url();
          requests.push(url);
          if (!failedSector) {
            failedSector = url;
            return route.abort("failed");
          }
          return route.continue();
        },
      );
      try {
        await visit(page, "mapa");
        await page.locator("canvas[data-state=ready]").waitFor();
        const credits = page.getByRole("button", { name: "Créditos del mapa" });
        const source = page.getByRole("link", {
          name: "OpenStreetMap",
          exact: true,
        });
        await source.waitFor();
        await source.waitFor({ state: "hidden", timeout: 8500 });
        await credits.click();
        assert.equal(
          await source.getAttribute("href"),
          "https://www.openstreetmap.org/copyright",
        );
        await source.focus();
        await source.press("Escape");
        assert.ok(
          await credits.evaluate((el) => el === document.activeElement),
        );
        assert.equal(await credits.getAttribute("aria-expanded"), "false");
        assert.equal(requests.length, 0);
        const recovered = page.waitForResponse(
          (response) => response.ok() && response.url() === failedSector,
          { timeout: 12000 },
        );
        await page.getByRole("button", { name: /^Centrar / }).click();
        await recovered;
        assert.equal(requests.filter((url) => url === failedSector).length, 2);
        assert.ok(new Set(requests).size < 12);
        assert.ok(await page.locator(".dis-pin").first().isVisible());
        assert.ok(await page.locator("canvas[data-state=ready]").isVisible());
      } finally {
        await ctx.close();
      }
    },
  );
  for (const kind of ["bar", "club"])
    await check(
      "Entrada y prioridad real de la foto principal · " + kind,
      async () => {
        const v = fixture(kind),
          endpoint = "/api/public/locals/by-slug/" + v.slug;
        const info = await (await fetch(origin + endpoint)).json();
        const local = info.local ?? info;
        const media =
          local.gallery.find((p) => p.kind === "hero") ??
          local.gallery.find((p) => p.kind === "cover");
        assert.ok(media?.url);
        const metadata = gate(),
          photo = gate(),
          { page, ctx } = await open(kind === "club");
        try {
          await page.route(
            (url) => url.pathname === endpoint,
            async (r) => {
              await metadata.promise;
              await r.continue();
            },
          );
          await page.route(
            (url) => url.href === media.url,
            async (r) => {
              await photo.promise;
              await r.continue();
            },
          );
          await visit(page, kind + "/" + v.slug);
          const loading = page.locator(".dis-profile-skeleton");
          await loading.locator(".profile-loading-mark").waitFor();
          assert.equal(await page.locator("#app-startup").isVisible(), false);
          await shot(page, "abriendo-" + kind);
          metadata.release();
          await page
            .locator(".dis-profile")
            .getByRole("heading", { name: v.name, exact: true })
            .first()
            .waitFor();
          const img = page
            .locator('img.profile-image[fetchpriority="high"]')
            .first();
          await img.waitFor({ state: "attached" });
          assert.equal(await img.getAttribute("data-photo-state"), "loading");
          await page
            .getByRole("status", { name: "Cargando foto principal" })
            .waitFor();
          // The contact action is already available while the same real image request is held.
          assert.ok(
            await page
              .locator(kind === "bar" ? ".dis-reservation" : ".dis-location").getByRole("link", { name: /^Reservar / })
              .getAttribute("href"),
          );
          if (kind === "club")
            assert.equal(
              await page.locator(".dis-profile img.profile-image").count(),
              1,
            );
          await shot(page, "foto-en-carga-" + kind);
          photo.release();
          await page.waitForFunction(
            () =>
              document.querySelector('img.profile-image[fetchpriority="high"]')
                ?.dataset.photoState === "ready",
          );
          assert.ok(
            await img.evaluate((el) => el.complete && el.naturalWidth > 0),
          );
          assert.equal(
            await page
              .getByRole("status", { name: "Cargando foto principal" })
              .count(),
            0,
          );
          assert.doesNotMatch(
            await page.locator(".dis-profile").innerText(),
            /free pass|reservar ahora|reseñas/i,
          );
          await shot(page, "ficha-lista-" + kind);
        } finally {
          metadata.release();
          photo.release();
          await ctx.close();
        }
      },
    );
  await check("Error de portada sin bloquear el perfil", async () => {
    const v = fixture("bar"),
      info = await (
        await fetch(origin + "/api/public/locals/by-slug/" + v.slug)
      ).json();
    const hero = (info.local ?? info).gallery.find((p) => p.kind === "hero");
    const { page, ctx } = await open();
    try {
      await page.route(
        (url) => url.href === hero.url,
        (r) => r.abort("failed"),
      );
      await visit(page, "bar/" + v.slug);
      await page.locator(".profile-photo-error").first().waitFor();
      await page
        .locator(".dis-reservation").getByRole("link", { name: /^Reservar / })
        .waitFor();
      assert.equal(
        await page
          .getByRole("status", { name: "Cargando foto principal" })
          .count(),
        0,
      );
    } finally {
      await ctx.close();
    }
  });
  await check(
    "Entrada escalonada al ver locales y promociones; movimiento reducido",
    async () => {
      const { page, ctx } = await open();
      try {
        await page.setViewportSize({ width: 1440, height: 635 });
        await visit(page, "asuncion");
        const n = (await page.locator(".dis-tonight-grid a").count()) || 4;
        await page.waitForFunction(
          (count) =>
            window.qaEntrance.filter((e) => e.section === "cards").length >=
            count,
          n,
        );
        const cards = await page.evaluate(() =>
          window.qaEntrance.filter((e) => e.section === "cards"),
        );
        assert.ok(cards.length >= 2);
        assert.ok(cards.some((e) => parseFloat(e.delay) > 0.1));
        assert.ok(cards.at(-1).time - cards[0].time > 80);
        assert.equal(
          await page.evaluate(
            () =>
              window.qaEntrance.filter((e) => e.section === "promos").length,
          ),
          0,
        );
        await page.locator(".dis-promos").scrollIntoViewIfNeeded();
        await page.waitForFunction(() =>
          window.qaEntrance.some((e) => e.section === "promos"),
        );
        await page.locator(".dis-tonight").scrollIntoViewIfNeeded();
        await pause(550);
        assert.equal(
          await page.evaluate(
            () => window.qaEntrance.filter((e) => e.section === "cards").length,
          ),
          cards.length,
        );
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.reload();
        await page.locator(".dis-tonight-grid a").first().waitFor();
        await pause(600);
        assert.equal(await page.evaluate(() => window.qaEntrance.length), 0);
        assert.equal(
          await page
            .locator(".dis-tonight-grid a")
            .first()
            .evaluate((e) => getComputedStyle(e).opacity),
          "1",
        );
        evidence.entradas = cards.map((c) => ({
          delay: c.delay,
          ms: Math.round(c.time - cards[0].time),
        }));
      } finally {
        await ctx.close();
      }
    },
  );
  await check(
    "Hero de Inicio cada tres segundos, imágenes decodificadas y pausa fuera de vista",
    async () => {
      const { page, ctx } = await open();
      try {
        await page.addInitScript(() => {
          window.qaScenes = [];
          new MutationObserver(() => {
            const el = document.querySelector(".cinema-scenes img.active");
            if (!el) return;
            const id = el.dataset.sceneImg;
            if (window.qaScenes.at(-1)?.id !== id)
              window.qaScenes.push({
                id,
                now: performance.now(),
                width: el.naturalWidth,
              });
          }).observe(document, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ["class"],
          });
        });
        await visit(page, "inicio");
        await page.waitForFunction(() => window.qaScenes.length >= 4, null, {
          timeout: 14500,
        });
        const scenes = await page.evaluate(() => window.qaScenes.slice(0, 4));
        assert.deepEqual(
          scenes.map((s) => s.id),
          ["0", "1", "2", "0"],
        );
        const elapsed = scenes
          .slice(1)
          .map((s, i) => Math.round(s.now - scenes[i].now));
        assert.ok(
          elapsed.every((ms) => ms >= 2800 && ms < 3600),
          JSON.stringify(elapsed),
        );
        assert.ok(scenes.slice(1).every((s) => s.width > 0));
        await page.locator(".cinema-gateway").scrollIntoViewIfNeeded();
        await page.evaluate(() =>
          window.scrollTo({
            top:
              document.querySelector(".cinema-flow").getBoundingClientRect()
                .top +
              scrollY -
              80,
            behavior: "instant",
          }),
        );
        const count = await page.evaluate(() => window.qaScenes.length);
        await pause(3300);
        assert.equal(await page.evaluate(() => window.qaScenes.length), count);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.evaluate(() =>
          window.scrollTo({ top: 0, behavior: "instant" }),
        );
        await pause(3300);
        assert.equal(await page.evaluate(() => window.qaScenes.length), count);
        evidence.heroIntervalosMs = elapsed;
      } finally {
        await ctx.close();
      }
    },
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(externalMaps, []);
  writeFileSync(
    path.join(out, "resultado.json"),
    JSON.stringify(
      { checks: results, evidence, uncaught: errors, externalMaps },
      null,
      2,
    ),
  );
} finally {
  await browser.close();
}
