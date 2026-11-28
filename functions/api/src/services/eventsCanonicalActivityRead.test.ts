import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { describe, it } from "node:test";
import type { AddressInfo } from "node:net";
import express from "express";
import { eventsCanonicalActivityQuerySchema } from "../schemas/eventsCanonicalActivity";
import { readCanonicalEventActivity } from "./eventsCanonicalActivityRead";

const EVENT = "11111111-1111-4111-8111-111111111111";
const OTHER_EVENT = "22222222-2222-4222-8222-222222222222";
const USER = "33333333-3333-4333-8333-333333333333";
const row = () => ({
  id: "44444444-4444-4444-8444-444444444444",
  event_id: EVENT,
  order_id: "55555555-5555-4555-8555-555555555555",
  entity_type: "DELIVERY_ADMISSION",
  action: "SYSTEM_EMAIL_SETTLED",
  source: "M053_CORE",
  actor_kind: "SYSTEM_DELIVERY",
  actor_id: null,
  created_at: "2026-11-27T10:00:00.123456+00:00",
});

type Result = { data: unknown; count: number | null; error: unknown };
type Trace = Array<{ method: string; args: unknown[] }>;

function fakeRead(result: Result = { data: [row()], count: 1, error: null }) {
  const calls: Trace = [];
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order", "range"]) {
    query[method] = (...args: unknown[]) => { calls.push({ method, args }); return query; };
  }
  query.then = (resolve: (value: Result) => unknown) => Promise.resolve(result).then(resolve);
  return {
    calls,
    client: {
      from: (...args: unknown[]) => { calls.push({ method: "from", args }); return query; },
    } as unknown as Parameters<typeof readCanonicalEventActivity>[0],
  };
}

describe("canonical Event activity read", () => {
  it("restricts the event and allowlists read columns; does not project identifiers or metadata", async () => {
    const { client, calls } = fakeRead();
    const result = await readCanonicalEventActivity(client, EVENT, eventsCanonicalActivityQuerySchema.parse({}));
    assert.equal(result.ok, true);
    assert.deepEqual(calls.find(call => call.method === "from")?.args, ["access_activity_events"]);
    assert(calls.some(call => call.method === "eq" && call.args[0] === "event_id" && call.args[1] === EVENT));
    const selected = String(calls.find(call => call.method === "select")?.args[0]);
    for (const forbidden of ["metadata", "operation_key_digest", "request_digest", "checkin_token", "provider"]) assert(!selected.includes(forbidden));
    if (!result.ok) return;
    assert.equal(result.page.items[0].created_at, row().created_at);
    assert.deepEqual(result.page.items[0].metadata, {});
    assert(!JSON.stringify(result).includes(USER));
    assert(!JSON.stringify(result).includes(row().order_id));
    assert(!("actor_id" in result.page.items[0]));
  });

  it("does not describe a recorded email outcome as delivery to the buyer", async () => {
    const { client } = fakeRead();
    const result = await readCanonicalEventActivity(client, EVENT, eventsCanonicalActivityQuerySchema.parse({}));
    assert(result.ok);
    assert.match(result.page.items[0].message, /no acredita recepción en el buzón/);
    assert.equal(result.page.items[0].actor.label, "Sistema de correo");
  });

  it("applies filters, stable tie ordering and bounded pagination", async () => {
    const { client, calls } = fakeRead({ data: [row()], count: 76, error: null });
    const query = eventsCanonicalActivityQuerySchema.parse({ page: "2", page_size: "25", action: row().action, source: row().source, sort: "created_at_asc" });
    const result = await readCanonicalEventActivity(client, EVENT, query);
    assert(result.ok);
    assert.deepEqual(result.page.pagination, { page: 2, page_size: 25, total: 76, total_pages: 4 });
    assert.deepEqual(calls.filter(call => call.method === "order").map(call => call.args), [["created_at", { ascending: true }], ["id", { ascending: true }]]);
    assert.deepEqual(calls.find(call => call.method === "range")?.args, [25, 49]);
    for (const key of ["action", "source"] as const) assert(calls.some(call => call.method === "eq" && call.args[0] === key && call.args[1] === row()[key]));
  });

  it("rejects caller-controlled scope, unbounded pages and legacy action filters", () => {
    for (const query of [{ event_id: OTHER_EVENT }, { actor_id: USER }, { page: "-1" }, { page: "10001" }, { page_size: "101" }, { page: ["1"] }, { action: "event_entry_checked_in" }, { source: "qr" }, { sort: "created_at.desc,token" }]) {
      assert.equal(eventsCanonicalActivityQuerySchema.safeParse(query).success, false);
    }
  });

  it("fails closed for a cross-event row even if a reader ignores its filter", async () => {
    const { client } = fakeRead({ data: [{ ...row(), event_id: OTHER_EVENT }], count: 1, error: null });
    const result = await readCanonicalEventActivity(client, EVENT, eventsCanonicalActivityQuerySchema.parse({}));
    assert.deepEqual(result, { ok: false, status: 503, error: "activity_invalid_snapshot" });
  });

  it("rejects unknown actions, duplicated identities and unexpected private columns", async () => {
    for (const data of [[{ ...row(), action: "UNREVIEWED_ACTION" }], [row(), row()], [{ ...row(), metadata: { token: "synthetic-not-to-project" } }]]) {
      const { client } = fakeRead({ data, count: 2, error: null });
      assert.equal((await readCanonicalEventActivity(client, EVENT, eventsCanonicalActivityQuerySchema.parse({}))).ok, false);
    }
  });

  it("rejects a row contradicting the filter or a system actor with a human identity", async () => {
    for (const [data, query] of [
      [[row()], { action: "SYSTEM_PAYMENT_APPROVED" }],
      [[{ ...row(), actor_id: USER }], {}],
    ] as const) {
      const { client } = fakeRead({ data, count: 1, error: null });
      assert.equal((await readCanonicalEventActivity(client, EVENT, eventsCanonicalActivityQuerySchema.parse(query))).ok, false);
    }
  });

  it("represents an empty history without manufacturing a business event", async () => {
    const { client } = fakeRead({ data: [], count: 0, error: null });
    assert.deepEqual(await readCanonicalEventActivity(client, EVENT, eventsCanonicalActivityQuerySchema.parse({})), {
      ok: true, page: { items: [], pagination: { page: 1, page_size: 25, total: 0, total_pages: 0 } },
    });
  });

  it("returns a sanitized unavailable response on database failure", async () => {
    const { client } = fakeRead({ data: null, count: null, error: { message: "synthetic-private-diagnostic" } });
    assert.deepEqual(await readCanonicalEventActivity(client, EVENT, eventsCanonicalActivityQuerySchema.parse({})), { ok: false, status: 503, error: "activity_unavailable" });
  });
});

describe("canonical activity route with real eventPanelAuth", () => {
  it("denies absent authentication and foreign membership, permits Owner/Staff and keeps no-store", async () => {
    process.env.SUPABASE_URL = "http://127.0.0.1:1";
    process.env.SUPABASE_SERVICE_ROLE = "synthetic-inert-service-key";
    const { supabase } = await import("./supabase");
    const originalFrom = supabase.from;
    const originalUser = supabase.auth.getUser;
    let role: "owner" | "staff" | null = "owner";
    let activityReads = 0;
    const read = fakeRead();
    supabase.auth.getUser = (async () => ({ data: { user: { id: USER } }, error: null })) as typeof supabase.auth.getUser;
    supabase.from = ((table: string) => {
      if (table === "access_activity_events") { activityReads++; return read.client.from(table); }
      assert(["events", "event_panel_users"].includes(table));
      const conditions = new Map<string, unknown>();
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => { conditions.set(key, value); return query; },
        maybeSingle: async () => {
          if (table === "events") {
            assert.equal(conditions.get("id"), EVENT);
            return { data: { id: EVENT, title: "Synthetic Event", slug: "synthetic", status: "draft" }, error: null };
          }
          assert.equal(conditions.get("event_id"), EVENT);
          assert.equal(conditions.get("auth_user_id"), USER);
          return { data: role ? { event_id: EVENT, auth_user_id: USER, role, display_name: "Synthetic" } : null, error: null };
        },
      };
      return query;
    }) as typeof supabase.from;
    const { panelEventsCanonicalRouter } = await import("../routes/panelEventsCanonical");
    const app = express();
    app.use("/panel/events/:eventId/canonical", panelEventsCanonicalRouter);
    const server = createServer(app).listen(0, "127.0.0.1");
    await once(server, "listening");
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/panel/events/${EVENT}/canonical/activity`;
    try {
      assert.equal((await fetch(url)).status, 401);
      role = null;
      assert.equal((await fetch(url, { headers: { Authorization: "Bearer synthetic" } })).status, 403);
      assert.equal(activityReads, 0);
      for (const permitted of ["owner", "staff"] as const) {
        role = permitted;
        const response = await fetch(url, { headers: { Authorization: "Bearer synthetic" } });
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("cache-control"), "no-store");
        const body = await response.json() as { items: unknown[] };
        assert.equal(body.items.length, 1);
      }
      assert.equal((await fetch(url + "?event_id=" + OTHER_EVENT, { headers: { Authorization: "Bearer synthetic" } })).status, 400);
      assert.equal(activityReads, 2);
    } finally {
      supabase.from = originalFrom;
      supabase.auth.getUser = originalUser;
      server.close();
      server.closeAllConnections();
      await once(server, "close");
    }
  });
});
