import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

interface Fixture {
  api: string; out: string; root: string; pgPort: string;
  sql(text: string): string;
  check(name: string, fn: () => unknown | Promise<unknown>): Promise<void>;
  mutations(): number;
}

export async function runInformational({ api, out, root, pgPort, sql, check, mutations }: Fixture) {
  assert.match(api, /^http:\/\/127\.0\.0\.1:\d+$/);
  const template = JSON.parse(readFileSync(join(root, "infra/sql/admin/informational_local.example.json"), "utf8"));
  const media = api + "/fixture-media/";
  const gallery = (type: string) => {
    const images = type === "bar"
      ? [["cover","bar-scene"], ["hero","bar-scene"], ["interior","after-office"], ["drinks","tragos-fresh-promo"]]
      : [["cover","nightclub-hero"], ["hero","nightclub-hero"], ["carousel","boliche-club"]];
    return images.map(([kind, image], order) => ({ kind, order, id: kind, url: media + image + ".jpg", path: "fixtures/" + image + ".jpg" }));
  };
  const base = { ...template, description: "Información editorial de prueba.", gallery: gallery("bar"),
    whatsapp: "+12025550126", min_age: 21, latitude: -25.29, longitude: -57.63 };
  const current = { id: randomUUID(), title: "Promoción vigente de prueba", description: "De viernes a sábado",
    image_url: media + "tragos-fresh-promo.jpg", is_active: true, sort_order: 0 };
  const expired = { ...current, id: randomUUID(), title: "Promo vencida de prueba", end_date: "2000-01-01T00:00:00Z" };
  const disabled = { ...current, id: randomUUID(), title: "Promo desactivada de prueba", is_active: false };
  const future = { ...current, id: randomUUID(), title: "Promo futura de prueba", start_date: "2099-01-01T00:00:00Z" };
  const bar = { ...base, id: randomUUID(), slug: "editorial-bar-uno", name: "Bar de prueba Centro", promotions: [current, expired, disabled, future] };
  const club = { ...base, id: randomUUID(), slug: "editorial-club-dos", name: "Club de prueba Centro",
    type: "club", gallery: gallery("club"), whatsapp: null, phone: "021000000", min_age: null, attributes: ["Pop"], promotions: [] };
  const hidden = { ...club, id: randomUUID(), name: "Club de prueba oculto", slug: "editorial-club-oculto" };
  const dataFile = join(out,"admin-fixture.json");
  const execute = promisify(execFile);
  async function admin(action: string, input: unknown, { dry = false, fail = false } = {}) {
    writeFileSync(dataFile, JSON.stringify(input));
    const args = [require.resolve("tsx/cli"), join(root, "functions/api/scripts/informationalLocal.ts"),
      action, dataFile, ...(dry ? ["--dry-run"] : [])];
    const result = execute(process.execPath, args, { encoding: "utf8", windowsHide: true,
      env: { ...process.env, PGHOST: "127.0.0.1", PGHOSTADDR: "127.0.0.1", PGPORT: pgPort, PGDATABASE: "b01",
        PGUSER: "postgres", PGSERVICE: undefined, PGOPTIONS: undefined, PGSSLMODE: "disable" } });
    if (fail) { await assert.rejects(result); return null; }
    return JSON.parse((await result).stdout);
  }
  async function http(path: string, body?: unknown, token?: string, method = body ? "POST" : "GET") {
    const res = await fetch(api + path, { method, headers: { "content-type": "application/json", connection: "close",
      ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined }).catch(error => {
      throw new Error(method + " " + path + ": " + (error.cause?.message ?? error.message));
    });
    return { status: res.status, body: await res.json() };
  }
  const detail = (slug: string) => "/public/locals/by-slug/" + slug;
  const visibility = (record: typeof base, value: string) => admin("visibility", { ...record, visibility: value });
  const orders = (id: string) => ({ local_id: id, quantity: 1, total_amount: 50000 });
  const review = (l: typeof base) => ({ venue_id: l.id, venue_type: l.type, display_name: "Visitante", rating: 5,
    comment: "Comentario de prueba", fingerprint: "fixture-informational" });
  const buyer = { name: "Visitante", last_name: "Prueba", email: "fixture@example.invalid", phone: "00000000", document: "0000" };
  const free = (id: string) => ({ ...orders(id), total_amount: 0, payment_method: "free_pass", intended_date: "2026-11-30",
    customer_name: buyer.name, customer_last_name: buyer.last_name, customer_email: buyer.email,
    customer_phone: buyer.phone, customer_document: buyer.document });
  const paid = (id: string) => ({ source_type: "local", local_id: id, access_date: "2026-11-30", buyer,
    items: [{ access_ticket_type_id: current.id, quantity: 1 }], idempotency_key: "fixture-local-060" });
  const tables = ["orders","reservations","payment_events","reviews","panel_users","ticket_types","table_types","access_ticket_types"];
  const totals = () => sql("SELECT jsonb_build_array(" + tables.map(t => "(SELECT count(*) FROM " + t + ")").join(",") + ");");

  await check("060 and admin: legacy modes NULL, validate, dry-run, hidden creation and unique identity", async () => {
    assert.equal(sql("SELECT count(*) FROM locals WHERE commercial_mode IS NOT NULL"), "0");
    const before = totals();
    await admin("validate", bar);
    await admin("validate", { ...bar, whatsapp: "abc12345678" }, { fail: true });
    await admin("validate", { ...bar, attributes: ["Pop"] }, { fail: true });
    await admin("validate", { ...bar, opening_hours: { ...bar.opening_hours, days: {
      ...bar.opening_hours.days, mon: { closed: "false", ranges: [] } } } }, { fail: true });
    await admin("validate", { ...club, gallery: bar.gallery }, { fail: true });
    await admin("create", { ...bar, visibility: "published" }, { fail: true });
    assert.equal((await admin("create", bar, { dry: true })).record.visibility, "hidden");
    assert.equal(sql("SELECT count(*) FROM locals WHERE id='" + bar.id + "'"), "0");
    for (const l of [bar, club]) {
      assert.equal((await admin("create", l)).record.visibility, "hidden");
      assert.equal((await http(detail(l.slug))).status, 404);
      const list = (await http("/public/locals?type=" + l.type)).body;
      assert.ok(!list.some((x: {id:string}) => x.id === l.id));
    }
    await admin("create", hidden);
    assert.equal(totals(), before);
    await admin("create", bar, { fail: true });
    await admin("create", { ...bar, id: randomUUID(), name: "Otro nombre" }, { fail: true });
    await admin("create", { ...bar, id: randomUUID(), slug: "otra-ficha" }, { fail: true });
    await admin("update", { ...bar, slug: club.slug }, { fail: true });
    const change = { ...club, description: "Cambio que debe revertirse", promotions: [current] };
    await admin("update", change, { fail: true });
    assert.equal((await admin("verify", club)).record.profile.description, club.description);
    const saved = (await admin("update", { ...bar, visibility: "published", promotions: [
      { id: expired.id, title: "Oferta pasada editada", is_active: true, sort_order: 1 }] })).record;
    assert.equal(saved.visibility, "hidden");
    assert.equal(saved.promotions.length, 4);
    await admin("update", { ...bar, description: "Revertir el intervalo", promotions: [
      { id: expired.id, title: "Intervalo inválido", is_active: true, sort_order: 1, start_date: "2030-01-01T00:00:00Z" }] }, { fail: true });
    assert.deepEqual((await admin("verify", bar)).record, saved);
    assert.ok(saved.promotions.find((p: {id:string}) => p.id === expired.id).end_date);
    assert.equal(sql("SELECT count(*) FROM locals WHERE id IN ('" + bar.id + "','" + club.id + "')"), "2");
  });

  await check("Published bar and club: canonical slugs, editorial content and date-window promotions", async () => {
    for (const l of [bar, club]) {
      await visibility(l, "published");
      const result = await http(detail(l.slug));
      assert.equal(result.status, 200);
      assert.equal(result.body.id, l.id);
      assert.equal(result.body.commercial_mode, "informational");
      assert.equal(result.body.description, l.description);
      assert.deepEqual(result.body.gallery, l.gallery);
      assert.deepEqual(result.body.promotions.map((p: {id:string}) => p.id), l === bar ? [current.id] : []);
      const list = await http("/public/locals?type=" + l.type);
      assert.ok(list.body.some((v:{id:string;commercial_mode:string}) => v.id === l.id && v.commercial_mode === "informational"));
      for (const suffix of ["catalog","access-catalog"]) assert.equal((await http(detail(l.slug) + "/" + suffix)).status, 404);
    }
    await visibility(club, "hidden");
    assert.equal((await http(detail(club.slug))).status, 404);
    await visibility(club, "published");
  });

  // Simulate historical records and an already-existing membership. No user accounts are provisioned.
  const history = randomUUID();
  sql("INSERT INTO reviews(venue_id,venue_type,display_name,rating,comment) VALUES ('" + bar.id + "','bar','Histórico',1,'Histórico');" +
    " INSERT INTO orders(id,local_id,quantity,total_amount) VALUES ('" + history + "','" + club.id + "',1,100);");
  const historicOrder = () => sql("SELECT md5(to_jsonb(o)::text) FROM orders o WHERE id='" + history + "'");
  const historyBefore = historicOrder();
  await check("Review detail and aggregate exclude informational history; all admissions reject without writes or RPC", async () => {
    const global = (await http("/reviews")).body;
    assert.ok(global.items.every((r: { venue_id: string }) => r.venue_id !== bar.id && r.venue_id !== club.id));
    const totalReviews = global.stats.totalReviews;
    for (const id of [hidden.id, randomUUID()]) {
      const result = await http("/reviews?venue_id=" + id);
      assert.equal(result.status, 404);
      assert.equal(result.body.stats, undefined);
    }
    assert.equal(totalReviews, Number(sql("SELECT count(*) FROM reviews r JOIN locals l ON l.id=r.venue_id " +
      "WHERE l.commercial_mode IS NULL AND (l.type='club' OR l.is_published)")));
    const before = totals(), mutationCount = mutations();
    for (const l of [bar, club]) {
      const read = await http("/reviews?venue_id=" + l.id);
      assert.equal(read.status, 404);
      assert.equal(read.body.stats, undefined);
      assert.equal((await http("/reviews", review(l))).status, 404);
      assert.equal((await http("/reservations", { local_id: l.id, ...buyer, guests: 2, date: new Date(Date.now()+86400000).toISOString() })).status, 404);
      assert.equal((await http("/orders", orders(l.id))).status, 403);
      assert.equal((await http("/orders", free(l.id))).status, 403);
      assert.equal((await http("/orders", { ...free(l.id), items: [{ ticket_type_id: current.id, quantity: 1 }] })).status, 403);
      const checkout = await http("/payments/access/bancard/single-buy", paid(l.id));
      assert.equal(checkout.status, 403);
      assert.equal(checkout.body.error.code, "local_unavailable");
    }
    assert.equal(totals(), before);
    assert.equal(mutations(), mutationCount);
    assert.equal(historicOrder(), historyBefore);
  });

  await check("Accidental Owner/Staff memberships denied, tenant cannot set mode, legacy membership preserved", async () => {
    const legacy = "10000000-0000-4000-8000-000000000001";
    for (const token of ["b01-owner","b01-staff"]) assert.equal((await http("/panel/me", undefined, token)).status, 200);
    const edit = await http("/panel/local", { commercial_mode: "affiliated_active", name: "Ignorar" }, "b01-owner", "PATCH");
    assert.equal(edit.status, 403);
    for (const role of ["anon", "authenticated"]) {
      assert.throws(() => sql("SET ROLE " + role + "; UPDATE locals SET commercial_mode='affiliated_active' WHERE id='" + club.id + "'"));
    }
    sql("UPDATE panel_users SET local_id='" + club.id + "' WHERE local_id='" + legacy + "'");
    for (const token of ["b01-owner","b01-staff"]) {
      assert.equal((await http("/panel/me", undefined, token)).status, 403);
      assert.equal((await http("/panel/local", undefined, token)).status, 403);
      assert.equal((await http("/panel/local", {name:"Ignorar"}, token, "PATCH")).status, 403);
    }
    sql("UPDATE panel_users SET local_id='" + legacy + "' WHERE local_id='" + club.id + "'");
  });

  await check("Simulated affiliation keeps UUID, URL, media, data and promotions; activation is separate", async () => {
    const before = (await http(detail(bar.slug))).body, counts = totals();
    sql("UPDATE locals SET commercial_mode='affiliated' WHERE id='" + bar.id + "' AND commercial_mode='informational'");
    const after = await http(detail(bar.slug));
    assert.equal(after.status, 200);
    assert.deepEqual(after.body, { ...before, commercial_mode: "affiliated" });
    assert.equal((await http("/orders", orders(bar.id))).status, 403);
    assert.equal((await http("/reservations", { local_id: bar.id, ...buyer, guests: 2, date: new Date(Date.now()+86400000).toISOString() })).status, 404);
    assert.equal((await http("/payments/access/bancard/single-buy", paid(bar.id))).status, 403);
    await admin("update", bar, {fail:true});
    assert.equal(totals(), counts);
    assert.equal(historicOrder(), historyBefore);
    sql("UPDATE locals SET commercial_mode='informational' WHERE id='" + bar.id + "'");
  });
  writeFileSync(join(out,"informational-fixtures.json"), JSON.stringify({ bar: bar.slug, club: club.slug, hidden: hidden.slug }));
}
