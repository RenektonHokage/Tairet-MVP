const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { mock } = require("node:test");
const { literal: q } = require("./transport.cjs");
const { until } = require("./postgres-fixture.cjs");

async function seedHistory(sql, locals, oldTicket) {
  const club = locals.club, secondClub = locals.secondClub;
  const candidates = [randomUUID(), randomUUID()];
  // Both zero-price candidates predate the structural migration. Neither may be chosen automatically.
  await sql("INSERT INTO locals(id,name,type) VALUES (" + q(secondClub) + ",'Segunda discoteca','club');" +
    "INSERT INTO ticket_types(id,local_id,name,price,is_active,description) VALUES (" +
    [candidates[0], secondClub, "Opción A", 0, false, "Texto existente"].map(q).join(",") + "),(" +
    [candidates[1], secondClub, "Opción B", 0, true, null].map(q).join(",") + ")");

  const dates = JSON.parse(await sql("SELECT json_agg(d::date) FROM generate_series(" +
    "((now() AT TIME ZONE 'America/Asuncion') - interval '6 hours')::date, " +
    "((now() AT TIME ZONE 'America/Asuncion') - interval '6 hours')::date + 7, interval '1 day') d"));
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  const rows = [[ids[0], 3, dates[1], " 00-a.12 "], [ids[1], 1, dates[1], "00A12"], [ids[2], 9, null, "NO-DATE"]];
  for (const [id, qty, date, document] of rows) {
    await sql("INSERT INTO orders(id,local_id,quantity,total_amount,payment_method,status,intended_date," +
      "customer_document,items,used_at) VALUES (" + [id, club, qty, 0, "free_pass", "paid", date, document,
        [{ kind: "ticket", ticket_type_id: oldTicket, name: "Anterior", qty, price: 0 }],
        "2020-01-01T22:00:00Z"].map(q).join(",") + ")");
  }
  const fingerprint = () => sql("SELECT md5(string_agg(to_jsonb(o)::text, ',' ORDER BY id)) FROM orders o WHERE id IN (" +
    ids.map(q).join(",") + ")");
  const before = await fingerprint();
  const groupId = randomUUID();
  const groupToken = await sql("INSERT INTO orders(id,local_id,quantity,total_amount,payment_method,status,intended_date," +
    "customer_document,items,valid_from,valid_to,valid_window_key,is_window_legacy) SELECT " +
    [groupId, club, 2, 0, "free_pass", "paid", dates[6], "GRUPO-ANTIGUO",
      [{ kind: "ticket", ticket_type_id: oldTicket, name: "Grupo", qty: 2, price: 0 }]].map(q).join(",") +
    ",valid_from,valid_to,window_key,false FROM get_night_window(" + q(dates[6]) + ") RETURNING checkin_token");
  const groupFields = () => sql("SELECT md5((to_jsonb(o)-'used_at')::text) FROM orders o WHERE id=" + q(groupId));
  const groupBefore = await groupFields();
  return { today: dates[0], dates, size: rows.length + 1, candidates, groupToken, assertIntact: async () => {
    assert.equal(await fingerprint(), before);
    assert.equal(await groupFields(), groupBefore);
  } };

}

async function verify({ sql, holdTicket, locals, free, paid, request, actors, payload, history, mailCount, qrCount, failMail, mailFailures }) {
  const [, historical, independent, duplicateRace, lastSeat, edits, otherNight] = history.dates;
  const update = (fields, actor = "owner", id = free) => request("/panel/catalog/tickets/" + id, "PATCH", fields, actors[actor]);
  const usage = (date, actor = "owner") => request("/panel/catalog/free-pass/night?intended_date=" + date, "GET", undefined, actors[actor]);
  const issue = (date, doc, extra = {}) => request("/orders", "POST", { ...payload, intended_date: date, customer_document: doc, ...extra });
  const item = (id, quantity) => ({ ticket_type_id: id, quantity });
  function refused(r, status, code) {
    assert.equal(r.status, status);
    assert.equal(r.data.code, code);
    assert.deepEqual(Object.keys(r.data).sort(), ["code", "error"]);
  }
  async function okEdit(fields) { assert.equal((await update(fields)).status, 200); }
  const creations = async () => Number(await sql("SELECT count(*) FROM operational_activity_events WHERE event_type='order_created'"));
  const orderCount = async () => Number(await sql("SELECT count(*) FROM orders"));
  async function settled() {
    await until(async () => (await creations()) === (await orderCount()) - history.size, "single success event per creation");
  }

  // No public grants (including PUBLIC), independent of table grants or RLS.
  const funcs = ["issue_club_free_pass(jsonb)", "club_free_pass_night(uuid,date,boolean)", "free_pass_document_key(text)"];
  for (const signature of funcs) {
    assert.equal(await sql("SELECT has_function_privilege('anon'," + q(signature) + ",'execute') OR " +
      "has_function_privilege('authenticated'," + q(signature) + ",'execute')"), "f");
    assert.equal(await sql("SELECT has_function_privilege('service_role'," + q(signature) + ",'execute')"), "t");
  }
  assert.equal((await request("/panel/catalog/free-pass/night?intended_date=" + historical, "GET")).status, 401);
  assert.equal((await usage(historical, "staff")).status, 403);
  assert.equal((await update({ is_active: false }, "staff")).status, 403);
  assert.equal((await update({ price: 7 })).status, 400);
  assert.equal((await update({ is_free_pass: false })).status, 400);
  assert.equal((await request("/panel/catalog/tickets/" + free, "DELETE", undefined, actors.owner)).status, 409);
  assert.equal((await update({ is_free_pass: true }, "owner", paid)).status, 400);
  assert.equal((await update({ free_pass_nightly_limit: -1 })).status, 400);
  assert.equal((await update({ free_pass_nightly_limit: 1.5 })).status, 400);

  const newClub = randomUUID(), imported = randomUUID(), importedTicket = randomUUID();
  await sql("INSERT INTO locals(id,name,type) VALUES (" + q(newClub) + ",'Club nuevo','club')");
  assert.equal(await sql("SELECT count(*) FROM ticket_types WHERE local_id=" + q(newClub) +
    " AND is_free_pass AND NOT is_active AND price=0 AND free_pass_nightly_limit IS NULL"), "1");
  await sql("BEGIN; INSERT INTO locals(id,name,type) VALUES (" + q(imported) + ",'Club importado','club');" +
    "INSERT INTO ticket_types(id,local_id,name,price,is_free_pass,description) VALUES (" +
    [importedTicket, imported, "Pase importado", 0, true, "Original"].map(q).join(",") + "); COMMIT;");
  assert.equal(await sql("SELECT count(*) FROM ticket_types WHERE local_id=" + q(imported)), "1");
  assert.equal(await sql("SELECT description FROM ticket_types WHERE id=" + q(importedTicket)), "Original");
  assert.equal(await sql("SELECT count(*) FROM ticket_types WHERE local_id=" + q(locals.other)), "0");

  const secondClub = locals.secondClub, [candidate, spare] = history.candidates;
  assert.equal(await sql("SELECT count(*) FROM ticket_types WHERE local_id=" + q(secondClub) +
    " AND NOT is_free_pass AND free_pass_nightly_limit IS NULL"), "2");
  refused(await issue(otherNight, "unconfigured", { local_id: secondClub }), 409, "FREE_PASS_INACTIVE");
  assert.equal((await update({ is_free_pass: true }, "owner", candidate)).status, 403);
  // Use a separate owner of this club. The original 'other' actor remains scoped to the fixture bar.
  const otherOwner = actors.secondOwner;
  assert.ok(otherOwner);
  const otherEdit = (id, fields) => request("/panel/catalog/tickets/" + id, "PATCH", fields, otherOwner);
  const designated = await otherEdit(candidate, { is_free_pass: true });
  assert.equal(designated.status, 200);
  assert.deepEqual([designated.data.ticket.id, designated.data.ticket.is_active, designated.data.ticket.description,
    designated.data.ticket.free_pass_nightly_limit], [candidate, false, "Texto existente", null]);
  assert.equal((await otherEdit(spare, { is_free_pass: true })).status, 409);
  refused(await issue(otherNight, "inactive", { local_id: secondClub, items: [item(candidate, 1)] }), 409, "FREE_PASS_INACTIVE");
  assert.equal((await otherEdit(candidate, { is_active: true })).status, 200);
  const beforeRejects = await orderCount();
  await assert.rejects(sql("SET ROLE anon; SELECT * FROM issue_club_free_pass('{}')"), e => e.code === "42501");
  await assert.rejects(sql("UPDATE ticket_types SET price=10 WHERE id=" + q(free)), e => e.code === "23514");
  const closedWeek = { version: 1, timezone: "America/Asuncion", days: Object.fromEntries(
    ["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map(day => [day, { closed: true, ranges: [] }])) };
  await sql("UPDATE locals SET opening_hours=" + q(closedWeek) + " WHERE id=" + q(locals.club));
  const closed = await issue(historical, "closed-night");
  assert.deepEqual([closed.status, closed.data.code], [409, "LOCAL_CLOSED_DAY"]);
  await sql("UPDATE locals SET opening_hours=NULL WHERE id=" + q(locals.club));
  assert.equal((await issue("2000-01-01", "past")).status, 400);
  for (const ticketId of [candidate, spare]) {
    const result = await request("/orders", "POST", { local_id: secondClub, quantity: 1,
      total_amount: 20, items: [item(ticketId, 1)] });
    assert.equal(result.status, 400);
  }
  for (const fields of [{ quantity: 2 }, { quantity: 3, items: [] }, { quantity: 2, items: [item(free, 1)] },
    { items: [item(free, 2)] }, { items: [item(free, 1), item(free, 1)] }]) {
    refused(await issue(historical, "quantity", fields), 400, "FREE_PASS_QUANTITY");
  }
  for (const id of [candidate, paid, randomUUID()]) {
    refused(await issue(historical, "wrong-id", { items: [item(id, 1)] }), 400, "FREE_PASS_TICKET");
  }
  refused(await issue(historical, "wrong-id", { local_id: secondClub, items: [item(spare, 1)] }), 400, "FREE_PASS_TICKET");
  refused(await issue(undefined, "no-night", { valid_window: "next" }), 400, "FREE_PASS_DATE");
  refused(await issue(historical, " .- \t"), 400, "FREE_PASS_DOCUMENT");
  refused(await issue(historical, "00a-12"), 409, "FREE_PASS_DUPLICATE");
  assert.equal(await orderCount(), beforeRejects);
  assert.equal((await usage(historical)).data.issued, 4);
  assert.equal((await usage(historical)).data.remaining, null);
  const nightView = await request("/public/locals/" + locals.club + "/free-pass?intended_date=" + historical, "GET");
  assert.equal(nightView.status, 200);
  assert.deepEqual(Object.keys(nightView.data).sort(), ["is_active","remaining","valid_from","valid_to"]);
  assert.equal((await issue(independent, "00a-12")).status, 201);
  assert.equal((await issue(historical, "00a-12", { local_id: secondClub })).status, 201);
  assert.equal((await issue(independent, "0a12")).status, 201); // Leading zeros are significant.
  assert.equal((await issue(independent, "00a/12")).status, 201); // Not all punctuation is stripped.
  assert.equal((await issue(independent, "NO-DATE")).status, 201);
  const accented = await issue(independent, " 00.á-\u00a0b ");
  assert.equal(accented.status, 201);
  refused(await issue(independent, "00ÁB", { customer_email: "different@example.invalid", customer_phone: "111" }),
    409, "FREE_PASS_DUPLICATE");
  assert.equal(await sql("SELECT customer_document FROM orders WHERE id=" + q(accented.data.id)), "00.á-\u00a0b");
  console.log("PASS quantity, canonical ID, document normalization, explicit designation, historical groups and scoped roles");

  await okEdit({ free_pass_nightly_limit: 4, description: "Un beneficio de prueba" });
  refused(await issue(historical, "full"), 409, "FREE_PASS_SOLD_OUT");
  assert.equal((await usage(independent)).data.remaining, 0);
  await okEdit({ free_pass_nightly_limit: 5 });
  const retained = await issue(historical, " QR-01 ");
  assert.equal(retained.status, 201);
  const snapshot = () => sql("SELECT items FROM orders WHERE id=" + q(retained.data.id));
  const originalSnapshot = await snapshot();
  assert.equal(JSON.parse(originalSnapshot)[0].description, "Un beneficio de prueba");
  await okEdit({ is_active: false, free_pass_nightly_limit: 1, description: "Condiciones nuevas" });
  for (const fields of [{}, { items: [] }, { items: [item(free, 1)] }]) {
    refused(await issue(edits, "disabled", fields), 409, "FREE_PASS_INACTIVE");
  }
  // Only the test panel clock moves inside each real window returned by PostgreSQL.
  for (const [date, token, expectedIssued] of [[historical, retained.data.checkin_token, 5],
    [otherNight, history.groupToken, 2]]) {
    const window = (await usage(date)).data;
    assert.deepEqual([window.issued, window.remaining], [expectedIssued, 0]);
    mock.timers.enable({ apis: ["Date"], now: Date.parse(window.valid_from) + 1000 });
    try {
      const url = "/panel/checkin/" + token;
      const first = await request(url, "PATCH", undefined, actors.staff);
      assert.equal(first.status, 200);
      const second = await request(url, "PATCH", undefined, actors.staff);
      assert.deepEqual([second.status, second.data.error, second.data.usedAt], [409, "Order already used", first.data.used_at]);
    } finally { mock.timers.reset(); }
    assert.equal((await usage(date)).data.issued, expectedIssued);
  }
  await okEdit({ is_active: true });
  assert.deepEqual([(await usage(historical)).data.issued, (await usage(historical)).data.remaining], [5, 0]);
  refused(await issue(historical, "full"), 409, "FREE_PASS_SOLD_OUT");
  await okEdit({ free_pass_nightly_limit: null });
  refused(await issue(historical, "qr01"), 409, "FREE_PASS_DUPLICATE");
  assert.equal(await snapshot(), originalSnapshot);

  async function race(date, docs, failureCode) {
    await settled();
    await until(() => mailCount() === qrCount(), "mail callbacks settled");
    const before = [await orderCount(), await creations(), mailCount(), qrCount()];
    const blocker = await holdTicket(free);
    const pending = Promise.all(docs.map(doc => issue(date, doc)));
    try { await blocker.waitForWriters(2); } finally { await blocker.release(); }
    const results = await pending;
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    refused(results.find(r => r.status === 409), 409, failureCode);
    await settled();
    await until(() => mailCount() === before[2] + 1, "one confirmation");
    const after = [await orderCount(), await creations(), mailCount(), qrCount()];
    assert.deepEqual(after.map((value, i) => value - before[i]), [1, 1, 1, 1]);
    console.log("PASS " + failureCode + ": 2 concurrent PostgreSQL sessions observed waiting; HTTP 201/409, 1 order, 1 creation event, 1 confirmation");
  }
  await race(duplicateRace, ["01-race", "0.1 RACE"], "FREE_PASS_DUPLICATE");
  await okEdit({ free_pass_nightly_limit: 1 });
  await race(lastSeat, ["seat-a", "seat-b"], "FREE_PASS_SOLD_OUT");
  for (const [change, code] of [["is_active=false", "FREE_PASS_INACTIVE"], ["free_pass_nightly_limit=0","FREE_PASS_SOLD_OUT"]]) {
    const before = [await orderCount(), await creations(), mailCount()];
    const blocker = await holdTicket(free);
    const pending = issue(edits, "edit-race");
    try { await blocker.waitForWriters(1); }
    finally { await blocker.release("UPDATE ticket_types SET " + change + " WHERE id=" + q(free) + ";"); }
    refused(await pending, 409, code);
    assert.deepEqual([await orderCount(), await creations(), mailCount()], before);
    await okEdit({ is_active: true, free_pass_nightly_limit: null });
    console.log("PASS concurrent configuration edit: waiting issuer sees committed " + change + ", 409, no side effects");
  }

  const beforeMail = mailCount();
  failMail();
  assert.equal((await issue(otherNight, "mail-error")).status, 201);
  await until(() => mailFailures() === 1, "asynchronous mail failure");
  refused(await issue(otherNight, "MAIL.ERROR"), 409, "FREE_PASS_DUPLICATE");
  assert.equal(mailCount(), beforeMail + 1);
  console.log("PASS mail failure after insertion: duplicate rejected with no second confirmation");

  await history.assertIntact();
  console.log("PASS night capacity, activation, description snapshots, old QR, second use and unchanged historical rows");
}
module.exports = { seedHistory, verify };
