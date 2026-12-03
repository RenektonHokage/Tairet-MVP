// Run via the existing tsx CLI: catalog-controls.cjs <PostgreSQL bin> [Playwright module] [Chromium].
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { mock } = require("node:test");
const express = require("express");
const { withPostgres } = require("./postgres-fixture.cjs");
const { installTransport, literal: q } = require("./transport.cjs");

const sqlRoot = path.resolve(__dirname, "../../../../infra/sql");
const migration = name => readFileSync(path.join(sqlRoot, "migrations", name), "utf8");
const route = "/panel/catalog/tickets";
const nights = "/panel/catalog/free-pass/night";

async function seed(sql, locals) {
  const schema = readFileSync(path.join(sqlRoot, "schema.sql"), "utf8");
  await sql(schema.split("-- Tabla: payment_events")[0] +
    "\nCREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;");
  for (const file of ["006_create_catalog_tables.sql", "007_money_bigint.sql", "011_add_orders_valid_window.sql",
    "012_add_orders_intended_date_night_window.sql", "052_add_club_catalog_visibility.sql", "060_local_commercial_mode.sql"]) {
    await sql(migration(file));
  }
  await sql("INSERT INTO locals(id,name,slug,type) VALUES (" + q(locals.secondClub) + ",'Club anterior','club-anterior','club');" +
    "INSERT INTO ticket_types(local_id,name,price,is_active) SELECT " + q(locals.secondClub) +
    ", 'Entrada ' || i, 1000, i<=2 FROM generate_series(1,4) i;");
  await sql(migration("056_individual_club_free_pass.sql"));
  // Exercise the automatic configuration of a newly inserted club.
  await sql("INSERT INTO locals(id,name,slug,type) VALUES (" + q(locals.club) + ",'Club nuevo','club-nuevo','club');" +
    "GRANT SELECT ON locals, ticket_types, orders TO service_role;");
}

async function withServerTime(instant, run) {
  mock.timers.enable({ apis: ["Date"], now: Date.parse(instant) });
  try { await run(); } finally { mock.timers.reset(); }
}

async function apiCases(call) {
  const post = (actor, fields) => call(actor, route, "POST", fields);
  const patch = (actor, id, fields) => call(actor, route + "/" + id, "PATCH", fields);
  const config = { name: "Free Pass", is_free_pass: true, price: 0, is_active: false };
  async function counts(actor, total, active, freeActive) {
    const response = await call(actor, route);
    assert.equal(response.status, 200);
    const regular = response.data.tickets.filter(row => !row.is_free_pass);
    const free = response.data.tickets.filter(row => row.is_free_pass);
    assert.deepEqual([regular.length, regular.filter(row => row.is_active).length], [total, active]);
    assert.deepEqual(free.map(row => row.is_active), freeActive);
    return free[0];
  }

  await counts("secondOwner", 4, 2, []);
  const created = await post("secondOwner", config);
  assert.equal(created.status, 201);
  assert.equal((await post("secondOwner", config)).status, 409);
  const activated = await patch("secondOwner", created.data.ticket.id, { is_active: true });
  assert.equal(activated.status, 200);
  await counts("secondOwner", 4, 2, [true]);
  assert.equal((await post("staff", config)).status, 403);
  assert.equal((await patch("staff", created.data.ticket.id, { is_active: false })).status, 403);
  assert.equal((await patch("owner", created.data.ticket.id, { is_active: false })).status, 403);
  assert.equal((await patch("secondOwner", created.data.ticket.id, { price: 1 })).status, 400);
  assert.equal((await call("secondOwner", route + "/" + created.data.ticket.id, "DELETE")).status, 409);
  console.log("PASS catalog regression: staff write and cross-club edit 403, fixed price 400, designated ticket deletion 409");
  assert.equal((await post("secondOwner", { ...config, is_active: true })).status, 409);
  console.log("PASS a/b/e: 4 regular, 2 active; Free Pass creation 201, activation 200; second Free Pass 409 before and after activation");

  const auto = await counts("owner", 0, 0, [false]);
  assert.equal((await patch("owner", auto.id, { is_active: true })).status, 200);
  const entry = (n, isActive) => ({ name: "General " + n, price: n === 3 ? 0 : 1000, is_active: isActive });
  const first = await post("owner", entry(1, true));
  assert.equal(first.status, 201);
  assert.equal((await post("owner", entry(2, true))).status, 201);
  const extraActive = await post("owner", entry(3, true));
  assert.equal(extraActive.status, 400);
  assert.match(extraActive.data.error, /2 entradas activas/);
  const third = await post("owner", entry(3, false));
  assert.equal(third.status, 201);
  assert.equal((await post("owner", entry(4, false))).status, 201);
  const extraType = await post("owner", entry(5, false));
  assert.equal(extraType.status, 400);
  assert.match(extraType.data.error, /4 tipos de entrada/);
  assert.equal((await patch("owner", third.data.ticket.id, { is_active: true })).status, 400);
  // Designation and activation in one PATCH follows the Free Pass uniqueness rule, even with 2 active regular tickets.
  assert.equal((await patch("owner", third.data.ticket.id, { is_active: true, is_free_pass: true })).status, 409);
  await counts("owner", 4, 2, [true]);
  assert.equal((await patch("owner", first.data.ticket.id, { is_active: false })).status, 200);
  assert.equal((await patch("owner", third.data.ticket.id, { is_active: true })).status, 200);
  await counts("owner", 4, 2, [true]);
  console.log("PASS c/d: automatic Free Pass plus four regular types (including a zero-price regular ticket); fifth type and third active rejected; ordinary slot reusable");

  for (const [instant, expected] of [
    ["2026-11-25T23:59:59-03:00", "2026-11-25"], ["2026-11-26T00:00:00-03:00", "2026-11-25"],
    ["2026-11-26T02:00:00-03:00", "2026-11-25"], ["2026-11-26T05:59:59-03:00", "2026-11-25"],
    ["2026-11-26T06:00:00-03:00", "2026-11-26"], ["2026-11-26T13:00:00-03:00", "2026-11-26"],
    ["2027-01-01T02:00:00-03:00", "2026-12-31"],
  ]) {
    await withServerTime(instant, async () => {
      const result = await call("owner", nights);
      assert.equal(result.status, 200);
      assert.equal(result.data.intended_date, expected);
      assert.equal(new Date(result.data.valid_from).toISOString().slice(0,10), expected);
    });
    console.log("PASS API operational night: " + instant + " -> " + expected);
  }
  const explicit = await call("owner", nights + "?intended_date=2026-12-04");
  assert.deepEqual([explicit.status, explicit.data.intended_date], [200, "2026-12-04"]);
  assert.equal((await call("owner", nights + "?intended_date=")).status, 400);
  assert.equal((await call("staff", nights)).status, 403);
  console.log("PASS selected date, invalid empty date and owner restriction");
}

async function profileCases(profile) {
  const settings = page => page.locator("section").filter({ has: page.getByRole("heading", { name: "Free Pass individual · ₲0" }) }).last();
  const counter = (page, total, active) => page.getByText(total + "/4 creadas · " + active + "/2 activas · Free Pass aparte", { exact: true });
  const add = page => page.getByRole("button", { name: "+ Nueva entrada", exact: true });
  async function submit(page, button, method, status) {
    const response = page.waitForResponse(r => r.request().method() === method && new URL(r.url()).pathname.startsWith(route));
    await button.click();
    assert.equal((await response).status(), status);
  }
  const legacy = await profile("secondOwner");
  await counter(legacy.page, 4, 2).waitFor();
  assert.ok(await add(legacy.page).isDisabled());
  const section = settings(legacy.page);
  await submit(legacy.page, section.getByRole("button", { name: "Crear Free Pass desactivado" }), "POST", 201);
  await section.getByLabel("Habilitar nuevas emisiones").check();
  await submit(legacy.page, section.getByRole("button", { name: "Guardar configuración" }), "PATCH", 200);
  await section.getByText("Free Pass · Activo", { exact: true }).waitFor();
  assert.equal(await section.getByRole("button", { name: "Crear Free Pass desactivado" }).count(), 0);
  await counter(legacy.page, 4, 2).waitFor();
  assert.equal(await legacy.page.getByRole("button", { name: "Activar", exact: true }).count(), 2);
  for (const button of await legacy.page.getByRole("button", { name: "Activar", exact: true }).all()) assert.ok(await button.isDisabled());
  assert.deepEqual(legacy.errors, []);
  await legacy.close();
  console.log("PASS B2B legacy club: full regular catalog, Free Pass creation/activation usable, second creation absent, regular controls locked");

  for (const [instant, expected] of [["2026-11-26T02:00:00-03:00","2026-11-25"],["2026-11-26T06:00:00-03:00","2026-11-26"]]) {
    await withServerTime(instant, async () => {
      const view = await profile("owner");
      const area = settings(view.page);
      await area.getByText("Emitidos: 0 · Disponibles: ilimitados").waitFor();
      assert.equal(await area.getByLabel("Consultar emisiones por noche").inputValue(), expected);
      assert.deepEqual(view.errors, []);
      await view.close();
    });
    console.log("PASS B2B initial night rendered: " + instant + " -> " + expected);
  }

  const fresh = await profile("owner");
  const page = fresh.page;
  await counter(page, 0, 0).waitFor();
  await settings(page).getByLabel("Habilitar nuevas emisiones").check();
  await submit(page, settings(page).getByRole("button", { name: "Guardar configuración" }), "PATCH", 200);
  await settings(page).getByText("Free Pass · Activo", { exact: true }).waitFor();
  for (let n = 1; n <= 4; n++) {
    assert.ok(await add(page).isEnabled());
    await add(page).click();
    await page.getByPlaceholder("Ej: Entrada General").fill("General " + n);
    await page.getByPlaceholder("Ej: 50000").fill(n === 3 ? "0" : "1000");
    const label = n <= 2 ? "Crear entrada" : "Crear entrada desactivada";
    await submit(page, page.getByRole("button", { name: label, exact: true }), "POST", 201);
    await counter(page, n, Math.min(n, 2)).waitFor();
  }
  assert.ok(await add(page).isDisabled());
  const first = page.locator("article").filter({ has: page.getByText("General 1", { exact: true }) });
  const third = page.locator("article").filter({ has: page.getByText("General 3", { exact: true }) });
  assert.ok(await third.getByRole("button", { name: "Activar", exact: true }).isDisabled());
  await submit(page, first.getByRole("button", { name: "Desactivar", exact: true }), "PATCH", 200);
  await counter(page, 4, 1).waitFor();
  await submit(page, third.getByRole("button", { name: "Activar", exact: true }), "PATCH", 200);
  await counter(page, 4, 2).waitFor();
  assert.deepEqual(fresh.errors, []);
  await fresh.close();
  console.log("PASS B2B new club: automatic Free Pass excluded from counters; four ordinary creations, inactive creation at two active, add/toggle controls at limits");
}

async function run({ sql, dir }) {
  const locals = { club: randomUUID(), secondClub: randomUUID(), other: randomUUID() };
  await seed(sql, locals);
  const transport = installTransport(sql, locals);
  const { logger } = require("../../src/utils/logger");
  for (const level of ["info","warn","error"]) mock.method(logger, level, () => {});
  const app = express();
  app.use(express.json());
  app.use("/panel", require("../../src/routes/panel").panelRouter);
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const api = "http://127.0.0.1:" + server.address().port;
    if (process.argv[3]) {
      const { withPanelProfiles, verifyPanelBrowser } = await import("./panel-browser.mjs");
      const options = { api, panel: process.env.FREE_PASS_TEST_PANEL_URL, actors: transport.actors, dir,
        playwrightModule: process.argv[3], executablePath: process.argv[4], date: "2026-12-04" };
      await withPanelProfiles(options, profileCases);
      await verifyPanelBrowser(options);
    } else {
      await apiCases(async (actor, url, method = "GET", body) => {
        const res = await transport.fetch(api + url, { method, headers: {
          authorization: "Bearer " + transport.actors[actor], "content-type": "application/json",
        }, body: body && JSON.stringify(body) });
        return { status: res.status, data: await res.json() };
      });
    }
  } finally {
    await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    transport.restore();
    mock.restoreAll();
  }
}

withPostgres(process.argv[2], run).catch(error => { console.error(error.message); process.exitCode = 1; });
