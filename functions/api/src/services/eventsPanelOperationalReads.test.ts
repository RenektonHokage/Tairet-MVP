import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Request, Response } from "express";
import { errorHandler } from "../middlewares/error";
import { requireEventRole } from "../middlewares/requireEventRole";
import { operationalEntryFiltersSchema, operationalEntrySearchSchema } from "../schemas/eventsPanelOperationalReads";
import { countOperationalCheckins, exportOperationalEntries, searchOperationalEntries } from "./eventsPanelOperationalReads";

const eventId = "c1000000-0000-4000-8000-000000000001";
const authUserId = "c1000000-0000-4000-8000-000000000002";
const entryId = "c1000000-0000-4000-8000-000000000003";
const owner = { eventId, authUserId, role: "owner" as const };
const staff = { ...owner, role: "staff" as const };
const buyer = { name: "Synthetic", lastName: "Buyer", document: "000001", email:"buyer@example.invalid", phone:"0001" };
const row = { eventId, entryId, orderPublicRef: "acc_" + "a".repeat(32), unitIndex: 1,
  ticketLabel: "General", holderDisplayName: "Synthetic Recorded", issueStatus: "issued", checkInStatus: "unused",
  checkedInAt: null, firstUseMethod: null, accessDate: "2026-11-27", productCode: "GENERAL", batchCode: "A",
  ticketTypeId: entryId, issuedAt:"2026-11-27T14:12:10Z",
  registered: { name: "Synthetic", lastName: "Recorded", document: "000002", email:"entry@example.invalid", phone:"0002" }, buyer };
const instant = "2026-11-27T14:12:10.123456+00:00";
const next = { createdAt: instant, id: entryId };
const query = operationalEntrySearchSchema.parse({ document: "000001", limit: 1 });
const filters = operationalEntryFiltersSchema.parse({ document: "000001" });

function fake(data: unknown, code?: string) {
  const calls: Array<Record<string, unknown>> = [];
  const client = { rpc: async (name: string, args: Record<string, unknown>) => {
    assert.equal(name, "read_events_organizer_entries");
    calls.push(args);
    const counters = { live:"1", used:"0", pending:"1", voided:"0" };
    const output = data && typeof data==="object" && "items" in data
      ? { ...data, total:"1", editionCounts:{...counters,issued:"1"}, filterCounts:counters, options:[] } : data;
    return { data:output, error: code ? { code, message: "Private diagnosis must not escape" } : null };
  } } as unknown as Pick<SupabaseClient, "rpc">;
  return { client, calls };
}
describe("Bound operational entry reads", () => {
  it("preserves separately the recorded identity and the buyer, with an exact microsecond cursor", async () => {
    const f = fake({ items: [row], nextPosition: next });
    const first = await searchOperationalEntries(f.client, owner, query);
    assert(first.ok && first.data.nextCursor);
    const cursor = first.data.nextCursor;
    assert.deepEqual(first.data.items[0].buyer, buyer);
    assert(!Buffer.from(cursor, "base64url").toString().includes("000001\""));
    assert.equal(f.calls[0].p_event_id, eventId);
    assert.equal(f.calls[0].p_actor_auth_user_id, authUserId);
    assert.equal(f.calls[0].p_expected_role, "owner");
    const last = fake({ items: [], nextPosition: null });
    assert((await searchOperationalEntries(last.client, owner, { ...query, cursor })).ok);
    assert.equal(last.calls[0].p_after_created_at, instant);
    assert.equal(last.calls[0].p_after_id, entryId);
    for (const [actor, changed] of [
      [staff, query], [{ ...owner, eventId: entryId }, query], [{ ...owner, authUserId: entryId }, query],
      [owner, { ...query, document: "000002" }], [owner, { ...query, sort: "created_at_asc" as const }],
    ] as const) {
      assert.deepEqual(await searchOperationalEntries(last.client, actor, { ...changed, cursor }),
        { ok: false, status: 400, error: "invalid_entries_cursor" });
    }
    assert.equal(last.calls.length, 1);
  });
  it("rejects data outside the event, private buyer staff projections and mixed scope", async () => {
    const wrongRow = { ...row, eventId: entryId };
    const bad = fake({ items: [wrongRow], nextPosition: null });
    assert(!(await searchOperationalEntries(bad.client, owner, query)).ok);
    const f = fake({ items: [row], nextPosition: null });
    assert(!(await searchOperationalEntries(f.client, staff, query)).ok);
    const staffRow = { ...row, registered: { name: "Synthetic", lastName: "Recorded", documentSuffix: "0002" }, buyer: null };
    const good = fake({ items: [staffRow], nextPosition: null });
    assert((await searchOperationalEntries(good.client, staff, query)).ok);
    const leaking = fake({ items: [{ ...staffRow, buyer_phone: "synthetic" }], nextPosition: null });
    assert(!(await searchOperationalEntries(leaking.client, staff, query)).ok);
    assert(!operationalEntrySearchSchema.safeParse({ ...query, authUserId }).success);
    assert(!operationalEntryFiltersSchema.safeParse({ ...filters, access_date_from: "2026-05-02", access_date_to: "2026-05-01" }).success);
  });
  it("fails closed on partial or oversized exports and exact counts", async () => {
    const f = fake({ items: [row], nextPosition: next });
    assert.deepEqual(await exportOperationalEntries(f.client, staff, filters),
      { ok: false, status: 403, error: "entry_read_forbidden" });
    assert.equal(f.calls.length, 0);
    assert(!(await exportOperationalEntries(f.client, owner, filters)).ok);
    const overflow = fake(null, "54000");
    assert.deepEqual(await exportOperationalEntries(overflow.client, owner, filters),
      { ok: false, status: 413, error: "entries_export_exceeds_10000" });
    assert.equal(overflow.calls[0].p_mode, "export");
    assert.deepEqual(await countOperationalCheckins(fake({ usedCount: "9557720000012345678", liveCount:"9557720000012345678", pendingCount:"0" }).client, staff),
      { ok: true, data: { usedCount: "9557720000012345678", liveCount:"9557720000012345678", pendingCount:"0" } });
  });
  it("excludes search, parse diagnostics and stack from failed Event request logs", async () => {
    const sensitive = "synthetic_private_marker";
    const req = { method: "POST", path: "/entries/search", params: { eventId },
      originalUrl: "/panel/events/" + eventId + "/canonical/entries/search?document=" + sensitive,
      headers: { "x-request-id": "correlation-test" }, body: { name: sensitive } } as unknown as Request;
    const output: string[] = [];
    const res = { status: () => res, setHeader: () => undefined, json: (v: unknown) => { output.push(JSON.stringify(v)); } } as unknown as Response;
    const original = console.log;
    // Missing token is resolved before any hosted interface or fixture can be reached.
    const prevUrl = process.env.SUPABASE_URL, prevKey = process.env.SUPABASE_SERVICE_ROLE;
    process.env.SUPABASE_URL = "http://127.0.0.1:1";
    process.env.SUPABASE_SERVICE_ROLE = "inert-local-test";
    try {
      const { eventPanelAuth } = await import("../middlewares/eventPanelAuth");
      console.log = (...args) => output.push(JSON.stringify(args));
      await eventPanelAuth(req, res, () => assert.fail("unexpected auth pass"));
      req.eventPanelUser = { ...staff, displayName: null };
      requireEventRole(["owner"])(req, res, () => assert.fail("unexpected staff pass"));
      errorHandler(Object.assign(new Error(sensitive), { statusCode: 400 }), req, res, () => undefined);
    } finally {
      console.log = original;
      if (prevUrl === undefined) delete process.env.SUPABASE_URL;
      else process.env.SUPABASE_URL = prevUrl;
      if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE;
      else process.env.SUPABASE_SERVICE_ROLE = prevKey;
    }
    assert(output.length >= 6);
    assert(output.join("").includes("correlation-test"));
    assert(output.join("").includes("/canonical/entries/search"));
    assert(!output.join("").includes(sensitive));
    assert(!output.join("").includes("?document="));
  });
});
