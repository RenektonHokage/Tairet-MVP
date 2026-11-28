import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  EVENTS_CANONICAL_ACTIVITY_ACTIONS,
  EVENTS_CANONICAL_ACTIVITY_SOURCES,
} from "../../functions/api/src/schemas/eventsCanonicalActivity";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:1";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-inert-anon-key";
process.env.NEXT_PUBLIC_API_URL = "http://127.0.0.1:1";

describe("Event activity client", () => {
  it("uses canonical filters with labels for every persisted action", async () => {
    const client = await import("../../apps/web-next/lib/eventActivity");
    assert.deepEqual(client.EVENT_ACTIVITY_ACTIONS, EVENTS_CANONICAL_ACTIVITY_ACTIONS);
    assert.deepEqual(client.EVENT_ACTIVITY_SOURCES, EVENTS_CANONICAL_ACTIVITY_SOURCES);
    for (const action of client.EVENT_ACTIVITY_ACTIONS) {
      assert(client.getEventActivityActionLabel(action));
      assert(client.getEventActivityCategoryLabel(client.getEventActivityCategory(action)));
    }
    assert(!client.EVENT_ACTIVITY_ACTIONS.some(action => String(action).includes("checked_in")));
  });

  it("does not give email admission/settlement the success badge of confirmed payment or issuance", async () => {
    const client = await import("../../apps/web-next/lib/eventActivity");
    for (const action of ["SYSTEM_EMAIL_ADMITTED", "SYSTEM_EMAIL_RECEIPT_RECORDED", "SYSTEM_EMAIL_SETTLED"] as const) {
      assert.equal(client.getEventActivityBadgeVariant(action), "neutral");
      assert(!client.getEventActivityActionLabel(action).includes("enviado"));
    }
    assert.equal(client.getEventActivityBadgeVariant("SYSTEM_PAYMENT_APPROVED"), "success");
    assert.equal(client.getEventActivityBadgeVariant("SYSTEM_ISSUANCE_COMPLETED"), "success");
  });

  it("requests the canonical event endpoint once using only GET and the current auth session", async () => {
    const { getEventActivity } = await import("../../apps/web-next/lib/eventActivity");
    const { supabase } = await import("../../apps/web-next/lib/supabase");
    const originalSession = supabase.auth.getSession;
    const originalFetch = globalThis.fetch;
    const requests: Array<{ url: string; init?: RequestInit }> = [];
    const result = { items: [], pagination: { page: 2, page_size: 25, total: 0, total_pages: 0 } };
    supabase.auth.getSession = (async () => ({ data: { session: { access_token: "synthetic-session" } }, error: null })) as typeof supabase.auth.getSession;
    globalThis.fetch = async (input, init) => {
      requests.push({ url: String(input), init });
      return new Response(JSON.stringify(result), { status: 200, headers: { "content-type": "application/json" } });
    };
    try {
      assert.deepEqual(await getEventActivity({ eventId: "11111111-1111-4111-8111-111111111111", action: "SYSTEM_PAYMENT_APPROVED", source: "M053_U1", page: 2, pageSize: 25, sort: "created_at_desc" }), result);
      assert.equal(requests.length, 1);
      const request = requests[0];
      const url = new URL(request.url);
      assert.equal(url.pathname, "/panel/events/11111111-1111-4111-8111-111111111111/canonical/activity");
      assert.equal(url.searchParams.get("action"), "SYSTEM_PAYMENT_APPROVED");
      assert.equal(url.searchParams.get("source"), "M053_U1");
      assert.equal(url.searchParams.get("page"), "2");
      assert.equal(request.init?.method, "GET");
      assert.equal(new Headers(request.init?.headers).get("Authorization"), "Bearer synthetic-session");
      assert.equal(request.init?.body, undefined);
    } finally {
      globalThis.fetch = originalFetch;
      supabase.auth.getSession = originalSession;
    }
  });
});
