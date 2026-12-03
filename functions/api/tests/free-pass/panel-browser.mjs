import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";

// Exercise the built Next profile against the same Express/Postgres fixture as checkout.
// Only the test actor is supplied by the transport. The catalog handlers and role checks run normally.
export async function withPanelProfiles({ api, panel, actors, playwrightModule, executablePath }, run) {
  const origin = new URL(panel).origin;
  for (const url of [api, origin]) assert.equal(new URL(url).hostname, "127.0.0.1");
  const { chromium } = await import(pathToFileURL(playwrightModule).href);
  const browser = await chromium.launch({ executablePath, headless: true, args: [
    "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
  ] });
  async function closeContext(context) {
    await context.unrouteAll({ behavior: "wait" });
    await context.close();
  }
  async function profile(actor) {
    const context = await browser.newContext({ timezoneId: "America/Asuncion", serviceWorkers: "block" });
    await context.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.hostname !== "127.0.0.1" || !url.pathname.startsWith("/panel/")) return route.abort();
      const cors = { "access-control-allow-origin": origin, "access-control-allow-credentials": "true",
        "access-control-allow-methods": "GET, POST, PATCH, OPTIONS", "access-control-allow-headers": "content-type, authorization" };
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const res = await route.fetch({ url: api + url.pathname + url.search, maxRedirects: 0,
        headers: { "content-type": "application/json", authorization: "Bearer " + actors[actor] } });
      return route.fulfill({ response: res, headers: { ...res.headers(), ...cors } });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(18000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.name));
    page.on("console", m => { if (m.type() === "error") errors.push("console error"); });
    await page.goto(origin + "/panel/profile");
    await page.getByRole("heading", { name: "Catálogo de Entradas y Mesas" }).waitFor();
    assert.equal(new URL(page.url()).pathname, "/panel/profile");
    assert.ok((await page.title()).trim());
    return { close: () => closeContext(context), page, errors };
  }
  try {
    await run(profile);
  } finally {
    try { await Promise.all(browser.contexts().map(closeContext)); } finally { await browser.close(); }
  }
}

export async function verifyPanelBrowser(options) {
  const { date, dir } = options;
  await withPanelProfiles(options, async profile => {
    const { close, page, errors } = await profile("owner");
    const region = page.locator("section").filter({ has: page.getByRole("heading", { name: "Free Pass individual · ₲0" }) }).last();
    await region.getByLabel("Beneficios y condiciones").fill("Beneficio de la noche de prueba");
    await region.getByLabel("Cupo general por noche").selectOption("limited");
    await region.getByLabel("Límite de emisiones por noche").fill("7");
    await region.getByLabel("Habilitar nuevas emisiones").uncheck();
    const saved = page.waitForResponse(r => r.request().method() === "PATCH" && r.url().includes("/panel/catalog/tickets/"));
    await region.getByRole("button", { name: "Guardar configuración" }).click();
    assert.equal((await saved).status(), 200);
    await region.getByText("Configuración guardada.").waitFor();
    await region.getByLabel("Consultar emisiones por noche").fill(date);
    await region.getByText("Emitidos: 0 · Disponibles: 7").waitFor();
    await page.reload();
    assert.equal(await region.getByLabel("Habilitar nuevas emisiones").isChecked(), false);
    assert.equal(await region.getByLabel("Límite de emisiones por noche").inputValue(), "7");
    assert.equal(await region.getByLabel("Beneficios y condiciones").inputValue(), "Beneficio de la noche de prueba");
    await region.getByLabel("Consultar emisiones por noche").fill(date);
    await region.getByText("Emitidos: 0 · Disponibles: 7").waitFor();
    await region.screenshot({ path: path.join(process.env.FREE_PASS_TEST_EVIDENCE_DIR || dir, "panel-free-pass.png") });
    assert.deepEqual(errors, []);
    await close();

    const staff = await profile("staff");
    await staff.page.getByText("Free Pass", { exact: true }).first().waitFor();
    assert.equal(await staff.page.getByRole("button", { name: "Guardar configuración" }).count(), 0);
    assert.deepEqual(staff.errors, []);
    await staff.close();
    console.log("PASS B2B: owner updated activation, terms and general limit; night read and reload persisted; staff read-only");
  });
}
