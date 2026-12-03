import assert from "node:assert/strict";
import { it } from "node:test";

it("keeps door searches out of URLs and consumes only the explicitly selected package entry", async () => {
  // All fetches are captured in-process before they can reach a socket.
  const env = { ...process.env };
  const previousFetch = globalThis.fetch;
  const eventId = "aa001100-0000-4000-8000-000000000010";
  const ref = "acc_" + "e".repeat(32);
  const name = "Persona Sintética";
  const code = "000824";
  const holder = { name: "Persona", lastName: "Sintética", documentSuffix: "0824" };
  const ids = ["aa001100-0000-4000-8000-000000000011", "aa001100-0000-4000-8000-000000000012"];
  const base = { eventId, orderPublicRef: ref, ticketLabel: "Paquete sintético", holderDisplayName: name,
    issueStatus: "issued", checkInStatus: "unused", checkedInAt: null };
  const reads = ids.map((entryId, index) => ({ ...base, entryId, unitIndex: index + 1,
    firstUseMethod: null, accessDate: "2026-11-27", registered: holder, buyer: null, productCode: "PACK", batchCode: "A", ticketTypeId:ids[0], issuedAt:"2026-11-27T15:00:00Z" }));
  const calls: { url: string; method: string; body: Record<string, unknown> | null }[] = [];
  process.env.NEXT_PUBLIC_API_URL = "http://127.0.0.1:1";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:1";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-loopback-only";
  globalThis.fetch = async (input, options) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "http://127.0.0.1:1");
    const method = options?.method ?? "GET";
    const body = options?.body ? JSON.parse(String(options.body)) : null;
    calls.push({ url: url.toString(), method, body });
    if (url.pathname.endsWith("/entries/search")) {
      assert.equal(method, "POST"); assert.equal(url.search, "");
      const counters={live:"2", pending:"2", used:"0", voided:"0"};
      return Response.json({ items: reads, nextCursor: null, total:"2", options:[], filterCounts:counters, editionCounts:{...counters,issued:"2"} });
    }
    if (url.pathname.endsWith("/entries")) {
      assert.equal(url.searchParams.get("public_ref"), ref);
      return Response.json({ items: ids.map(entryId => ({ ...base, entryId })), nextCursor: null });
    }
    if (url.pathname.endsWith("/checkin/count")) return Response.json({ usedCount: "9007199254740993",liveCount:"9007199254740993",pendingCount:"0" });
    if (url.pathname.endsWith("/checkin/manual")) {
      assert.deepEqual(body, { entryId: ids[1] });
      return Response.json({ entryId: ids[1], firstUseMethod: "manual", result: { outcome: "checked_in",
        holderDisplayName: name, ticketLabel: base.ticketLabel, checkedInAt: "2026-11-27T15:00:00Z" } });
    }
    throw new Error("Unexpected transport");
  };
  try {
    const { searchEventEntriesForCheckin, checkInEventEntryManually } = await import("./eventsCanonicalCheckin");
    const { getOperationalCheckinCount } = await import("./eventsPanelOperationalEntries");
    const names = await searchEventEntriesForCheckin({ eventId, kind: "name", value: name });
    const documents = await searchEventEntriesForCheckin({ eventId, kind: "document", value: code });
    assert.equal(calls[0].body?.name, name); assert.equal(calls[1].body?.document, code);
    assert.deepEqual(names.items.map(i => i.entry.id), ids);
    assert.deepEqual(documents.items.map(i => i.unitIndex), [1, 2]);
    const exact = await searchEventEntriesForCheckin({ eventId, kind: "public_ref", value: ref });
    assert.equal(calls[2].method, "POST"); assert.equal(calls[2].body?.public_ref,ref); assert.deepEqual(exact.items.map(i => i.entry.id), ids);
    assert.equal(await getOperationalCheckinCount(eventId), "9007199254740993");
    assert(calls.every(c => !c.url.includes(code) && !c.url.includes(encodeURIComponent(name))));
    assert(calls.every(c => !c.url.endsWith("/checkin/manual")));
    const selected = documents.items[1];
    const outcome = await checkInEventEntryManually({ eventId, entryId: selected.entry.id });
    assert.equal(outcome.entry?.id, ids[1]);
    assert.equal(calls.filter(c => c.url.endsWith("/checkin/manual")).length, 1);
  } finally {
    globalThis.fetch = previousFetch;
    for (const key of ["NEXT_PUBLIC_API_URL", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]) {
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
    }
  }
});
