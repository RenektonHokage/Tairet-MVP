import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { mkdirSync } from "node:fs";
import { createServer } from "vite";

// Called by the acceptance runner against its own Express server and PostgreSQL fixture.
export async function verifyBrowser({ api, dir, playwrightModule, executablePath, setActive, setLimit, onReceipt }) {
  assert.equal(new URL(api).hostname, "127.0.0.1");
  const { chromium } = await import(pathToFileURL(playwrightModule).href);
  const root = fileURLToPath(new URL("../", import.meta.url));
  const previousCwd = process.cwd();
  const envDir = path.join(dir, "empty-vite-env");
  mkdirSync(envDir);
  let vite, browser;
  try {
    process.chdir(root); // Tailwind resolves its config relative to the package, as in the B2C dev script.
    vite = await createServer({
      root, envDir, mode: "test", cacheDir: path.join(dir, "vite-cache"), logLevel: "error",
      define: { "import.meta.env.VITE_API_URL": JSON.stringify("/api") },
      server: { host: "127.0.0.1", port: 0, strictPort: true, hmr: false, watch: null,
        proxy: { "/api": { target: api, rewrite: url => url.slice(4) } } },
    });
    await vite.listen();
    const origin = "http://127.0.0.1:" + vite.httpServer.address().port;
    browser = await chromium.launch({ executablePath, headless: true, args: ["--disable-background-networking",
      "--disable-component-update", "--disable-extensions", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] });
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 },
      timezoneId: "America/Asuncion", serviceWorkers: "block" });
    await context.route("**/*", route => new URL(route.request().url()).origin === origin ?
      route.continue() : route.abort());
    // Verify the Copy action without writing a fixture credential to the host clipboard.
    await context.addInitScript(() => Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async text => { window.fixtureCopy = text; } },
    }));
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const pageErrors = [], consoleErrors = [];
    page.on("pageerror", err => pageErrors.push(err.name));
    page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });
    const clubPage = origin + "/#/club/fixture-discoteca";
    const profileResponse = page.waitForResponse(r => new URL(r.url()).pathname === "/api/public/locals/by-slug/fixture-discoteca");
    await page.goto(onReceipt ? origin + "/club/fixture-discoteca" : clubPage);
    const { id: clubId } = await (await profileResponse).json();
    await page.getByRole("heading", { name: "Discoteca de prueba", exact: true }).waitFor();
    assert.equal(page.url(), clubPage);
    await page.locator("#r4-cookie-banner").getByRole("button", { name: "Solo necesarias" }).click();
    assert.ok((await page.title()).trim().length > 0);
    await page.getByText("+21", { exact: true }).waitFor();
    await page.getByText("Jazz", { exact: true }).waitFor();
    await page.getByText("Fotos no disponibles por el momento", { exact: true }).waitFor();
    await page.getByText("Contacto pendiente de confirmar.", { exact: true }).waitFor();
    assert.ok(await page.locator("section").filter({ has: page.getByRole("heading", { name: "Ubicación", exact: true }) }).getByRole("button", { name: "Reservar", exact: true }).isDisabled());
    assert.equal(await page.locator("vite-error-overlay").count(), 0);
    await page.screenshot({ path: path.join(dir, "club-desktop.png") });
    if (onReceipt) {
      const back = page.getByRole("link", { name: "Volver a explorar" });
      const routePath = url => (url.hash.startsWith("#/") ? url.hash.slice(1) : url.pathname).split("?")[0];
      const category = "/asuncion/discotecas";
      assert.equal(routePath(new URL(await back.getAttribute("href"), page.url())), category);
      await back.click();
      await page.waitForURL(url => routePath(url) === category);
      const card = page.locator('a[href$="/club/fixture-discoteca"]:visible').first();
      await card.click();
      await page.getByRole("heading", { name: "Discoteca de prueba", exact: true }).waitFor();
      await back.click();
      await page.waitForURL(url => routePath(url) === category);
      await card.click();
      await page.getByRole("heading", { name: "Discoteca de prueba", exact: true }).waitFor();
      await page.getByText("Entrada paga de prueba", { exact: true }).waitFor();
      await page.getByText("Mesa de prueba", { exact: true }).waitFor();
      console.log("PASS current catalog -> profile; direct profile fallback and return to discovery");
    }
    await page.getByRole("button", { name: "Seleccionar", exact: true }).click();
    await page.getByRole("button", { name: "Proceder al pago" }).click();
    for (const [field, value] of Object.entries({ firstName: "Test", lastName: "Fixture",
      email: "browser@example.invalid", phone: "0000000000", cedula: "0000000" })) {
      await page.locator("#" + field).fill(value);
    }
    await page.getByRole("checkbox").check();
    await page.getByText("Cupo ilimitado.").waitFor();
    await page.getByText(/Válido desde .*18:00.*hasta antes de .*12:00/).waitFor();
    let seenPosts = 0, releaseRequest, arrived;
    const pending = new Promise(resolve => { releaseRequest = resolve; });
    const observed = new Promise(resolve => { arrived = resolve; });
    const ordersUrl = origin + "/api/orders";
    page.on("request", req => { if (req.method() === "POST" && req.url() === ordersUrl) seenPosts++; });
    await page.route(ordersUrl, async route => { arrived(); await pending; await route.continue(); }, { times: 1 });
    const response = page.waitForResponse(r => r.url() === origin + "/api/orders" && r.request().method() === "POST");
    await page.getByRole("button", { name: "Solicitar Free Pass" }).click();
    await observed;
    try {
      assert.ok(await page.getByRole("button", { name: "Procesando..." }).isDisabled());
      await page.locator("form").filter({ has: page.locator("#cedula") }).evaluate(form => form.requestSubmit());
    } finally { releaseRequest(); }
    const creation = await response;
    assert.equal(creation.status(), 201);
    const receipt = await creation.json();
    assert.equal(receipt.quantity, 1);
    const title = page.getByRole("heading", { name: "Tu Free Pass está listo" });
    await title.waitFor();
    const confirmation = title.locator("..");
    await confirmation.getByText("Guardá este QR o código para ingresar.", { exact: true }).waitFor();
    assert.ok(await confirmation.locator("svg[width='200']").isVisible());
    assert.ok(await confirmation.locator("code").textContent() === receipt.checkin_token, "Code matches the issued credential");
    assert.doesNotMatch(await confirmation.innerText(), /correo|e-?mail|enviamos|entregad/i);
    if (onReceipt) {
      const png = await confirmation.locator("svg[width='200']").locator("..").screenshot({ type: "png" });
      await onReceipt(receipt, png);
    }
    await confirmation.locator("code + button").click();
    assert.ok(await page.evaluate(() => window.fixtureCopy) === receipt.checkin_token, "Copy uses the issued credential");
    assert.ok(await confirmation.getByRole("link", { name: "Volver al inicio" }).isVisible());
    await confirmation.getByRole("button", { name: "Cerrar" }).click();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.route("**/fixture-discoteca/access-catalog", route => route.fulfill({
      status: 200, contentType: "application/json", body: "{",
    }));
    await page.reload();
    await page.getByRole("button", { name: "Seleccionar", exact: true }).waitFor();
    await page.getByRole("heading", { name: "Discoteca de prueba" }).waitFor();
    await page.getByText("No se pudo consultar la disponibilidad completa de entradas.", { exact: true }).waitFor();
    if (onReceipt) {
      await page.getByText("Mesa de prueba", { exact: true }).waitFor();
      assert.equal(await page.getByText("Entrada paga de prueba", { exact: true }).count(), 0);
    }
    await page.screenshot({ path: path.join(dir, "club-mobile.png") });
    // Main already keys the gallery and reviews siblings by the same local ID in React development.
    const galleryReviewsWarning = message => message.startsWith("Warning: Encountered two children with the same key") &&
      message.includes("%s " + clubId) && /at div\s+at div\s+at div\s+at main\s+at div\s+at PublicLayout[^\n]+\n\s*at ClubProfile/.test(message);
    assert.equal(consoleErrors.filter(message => !galleryReviewsWarning(message)).length, 0, "Unexpected console error in the profile or checkout");
    if (consoleErrors.some(galleryReviewsWarning)) console.log("BASELINE React development warning: gallery and reviews share the local ID on main");
    if (onReceipt) {
      const commercialReads = [];
      const track = req => { if (/\/(?:access-catalog|catalog|free-pass)(?:\?|$)/.test(req.url())) commercialReads.push(req.method()); };
      page.on("request", track);
      for (const [route, name] of [["club/club-informativo", "Ficha informativa"], ["bar/fixture-incompatible", "Bar de prueba"]]) {
        await page.goto(origin + "/#/" + route);
        await page.getByRole("heading", { name, exact: true }).waitFor();
        assert.equal(await page.getByRole("button", { name: "Seleccionar", exact: true }).count(), 0);
      }
      page.off("request", track);
      assert.deepEqual(commercialReads, []);
      console.log("PASS informational club and bar render without commercial requests");
    }
    for (const slug of ["fixture-inexistente", "fixture-incompatible"]) {
      await page.goto(origin + "/#/club/" + slug);
      await page.getByRole("heading", { name: "404", exact: true }).waitFor();
      assert.equal(new URL(page.url()).hash, "#/404");
      assert.equal(await page.getByRole("button", { name: "Seleccionar", exact: true }).count(), 0);
    }
    assert.deepEqual(pageErrors, []);
    await setLimit(0);
    await page.goto(clubPage);
    async function openCheckout() {
      await page.getByRole("button", { name: "Seleccionar", exact: true }).click();
      await page.getByRole("button", { name: "Proceder al pago" }).click();
    }
    await openCheckout();
    const exhausted = page.getByText("Cupo agotado para esta noche.");
    await exhausted.waitFor();
    await exhausted.locator("..").screenshot({ path: path.join(process.env.FREE_PASS_TEST_EVIDENCE_DIR || dir, "checkout-cupo.png") });
    await setLimit(null);
    await page.reload();
    await openCheckout();
    await page.getByText("Cupo ilimitado.").waitFor();
    for (const [field, value] of Object.entries({ firstName: "Test", lastName: "Fixture",
      email: "different-browser@example.invalid", phone: "111", cedula: "000.000-0" })) {
      await page.locator("#" + field).fill(value);
    }
    await page.getByRole("checkbox").check();
    const submit = page.getByRole("button", { name: "Solicitar Free Pass" });
    const refusal = page.waitForResponse(r => r.url() === ordersUrl && r.request().method() === "POST");
    await submit.click();
    assert.equal((await refusal).status(), 409);
    await page.getByText("Ya se emitió un Free Pass para esta cédula, local y noche.", { exact: true }).first().waitFor();
    assert.equal(await page.getByRole("heading", { name: "Tu Free Pass está listo" }).count(), 0);
    assert.equal(seenPosts, 2); // One successful submission and one explicit duplicate.
    await page.route(ordersUrl, route => route.abort("connectionreset"), { times: 1 });
    await submit.click();
    await page.getByText(/Se interrumpió la conexión/).first().waitFor();
    await setActive(false);
    await page.reload();
    await page.getByText("El Free Pass está desactivado.").waitFor();
    assert.equal(await page.getByRole("button", { name: "Seleccionar", exact: true }).count(), 0);
    assert.equal(seenPosts, 3);
    await setActive(true);
    console.log("PASS B2C: pending submission locked, backend validity, sold out, duplicate, transport failure without retry, deactivation");
    console.log("PASS FP-04/05: real club profile, independent catalogs, two 404s, Free Pass checkout, QR and Copy in Chromium");
  } finally {
    process.chdir(previousCwd);
    try { await browser?.close(); } finally { await vite?.close(); }
  }
}
