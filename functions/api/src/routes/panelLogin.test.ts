import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Request, Response } from "express";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createPanelLoginDestinationHandler } from "./panelLogin";

const USER_A = "11111111-1111-1111-1111-111111111111";
const USER_B = "22222222-2222-2222-2222-222222222222";
const EVENT_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const EVENT_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const LOCAL = "cccccccc-cccc-cccc-cccc-cccccccccccc";
type Row = Record<string, unknown>;

function clientFixture(options: {
  userId?: string | null;
  authError?: boolean;
  thrown?: boolean;
  local?: Row[];
  events?: Row[];
  failTable?: string;
} = {}) {
  const calls: Array<{ table: string; columns: string; filters: Array<[string, unknown]>; limit?: number }> = [];
  const tokens: string[] = [];
  const client = {
    auth: {
      async getUser(token: string) {
        tokens.push(token);
        if (options.thrown) throw new Error("synthetic transport failure");
        return {
          data: { user: options.userId === null ? null : { id: options.userId ?? USER_A } },
          error: options.authError ? new Error("synthetic expired token") : null,
        };
      },
    },
    from(table: string) {
      return {
        select(columns: string) {
          const call = { table, columns, filters: [] as Array<[string, unknown]>, limit: undefined as number | undefined };
          calls.push(call);
          let rows = table === "panel_users" ? options.local ?? [] : options.events ?? [];
          const query = {
            eq(column: string, value: unknown) {
              call.filters.push([column, value]);
              rows = rows.filter((row) => row[column] === value);
              return query;
            },
            in(column: string, values: unknown[]) {
              call.filters.push([column, values]);
              rows = rows.filter((row) => values.includes(row[column]));
              return query;
            },
            limit(max: number) {
              call.limit = max;
              return Promise.resolve({
                data: rows.slice(0, max),
                error: options.failTable === table ? new Error("synthetic read failure") : null,
              });
            },
          };
          return query;
        },
      };
    },
  } as unknown as Pick<SupabaseClient, "auth" | "from">;
  return { client, calls, tokens };
}

async function invoke(fixture: ReturnType<typeof clientFixture>, authorization: string | null = "Bearer inert-session") {
  let statusCode = 0;
  let body: unknown;
  const headers: Record<string, string> = {};
  const response = {
    status(value: number) { statusCode = value; return response; },
    json(value: unknown) { body = value; return response; },
    setHeader(name: string, value: string) { headers[name] = value; return response; },
  } as unknown as Response;
  await createPanelLoginDestinationHandler(fixture.client)({
    headers: { authorization: authorization ?? undefined },
    // User-supplied identities and destinations are deliberately not authoritative.
    query: { userId: USER_B, next: "https://other.example" },
  } as unknown as Request, response, () => assert.fail("must finish the request"));
  assert.equal(headers["Cache-Control"], "no-store");
  return { statusCode, body };
}

describe("GET /panel/login-destination", () => {
  it("rejects missing or malformed bearer headers before reading memberships", async () => {
    for (const header of [null, "", "Basic inert", "Bearer "]) {
      const fixture = clientFixture();
      assert.equal((await invoke(fixture, header)).statusCode, 401);
      assert.equal(fixture.tokens.length, 0);
      assert.equal(fixture.calls.length, 0);
    }
  });

  it("validates the session with Auth and rejects invalid sessions without data reads", async () => {
    for (const fixture of [clientFixture({ userId: null }), clientFixture({ authError: true })]) {
      assert.equal((await invoke(fixture)).statusCode, 401);
      assert.deepEqual(fixture.tokens, ["inert-session"]);
      assert.equal(fixture.calls.length, 0);
    }
  });

  it("preserves the Local default, even if the account also belongs to Events", async () => {
    const fixture = clientFixture({
      local: [{ auth_user_id: USER_A, local_id: LOCAL }],
      events: [{ auth_user_id: USER_A, event_id: EVENT_A, role: "owner" }],
    });
    assert.deepEqual(await invoke(fixture), { statusCode: 200, body: { destination: "/panel" } });
    assert.deepEqual(fixture.calls.map((call) => call.table), ["panel_users"]);
  });

  it("routes an Events-only owner or staff to the single authorized edition", async () => {
    for (const role of ["owner", "staff"]) {
      const fixture = clientFixture({ events: [{ auth_user_id: USER_A, event_id: EVENT_A, role }] });
      assert.deepEqual(await invoke(fixture), {
        statusCode: 200,
        body: { destination: `/panel/events/${EVENT_A}/${role === "owner" ? "summary" : "checkin"}` },
      });
      assert.ok(fixture.calls.every((call) => call.limit === 2));
      assert.deepEqual(fixture.calls[1].filters, [["auth_user_id", USER_A], ["role", ["owner", "staff"]]]);
    }
  });

  it("does not choose an arbitrary event when several memberships exist", async () => {
    const fixture = clientFixture({ events: [
      { auth_user_id: USER_A, event_id: EVENT_A, role: "owner" },
      { auth_user_id: USER_A, event_id: EVENT_B, role: "staff" },
    ] });
    const result = await invoke(fixture);
    assert.equal(result.statusCode, 409);
    assert.equal((result.body as { code: string }).code, "EVENT_LINK_REQUIRED");
    assert.ok(!JSON.stringify(result.body).includes(EVENT_A));
  });

  it("does not use another principal's Local or Event memberships", async () => {
    const fixture = clientFixture({
      local: [{ auth_user_id: USER_B, local_id: LOCAL }],
      events: [{ auth_user_id: USER_B, event_id: EVENT_A, role: "owner" }],
    });
    assert.equal((await invoke(fixture)).statusCode, 403);
    assert.ok(fixture.calls.every((call) => call.filters[0][1] === USER_A));
  });

  it("does not treat an unsupported event role as authorized", async () => {
    const fixture = clientFixture({ events: [{ auth_user_id: USER_A, event_id: EVENT_A, role: "guest" }] });
    assert.equal((await invoke(fixture)).statusCode, 403);
  });

  it("fails closed on read errors instead of hiding them as missing access", async () => {
    for (const failTable of ["panel_users", "event_panel_users"]) {
      const fixture = clientFixture({ failTable });
      assert.equal((await invoke(fixture)).statusCode, 500);
    }
  });

  it("rejects an invalid stored destination without returning it to the browser", async () => {
    for (const fixture of [
      clientFixture({ local: [{ auth_user_id: USER_A, local_id: "//other.example" }] }),
      clientFixture({ events: [{ auth_user_id: USER_A, event_id: "//other.example", role: "owner" }] }),
    ]) {
      const result = await invoke(fixture);
      assert.equal(result.statusCode, 500);
      assert.ok(!JSON.stringify(result.body).includes("other.example"));
    }
  });

  it("does not fall back through a duplicated Local membership", async () => {
    const fixture = clientFixture({
      local: [{ auth_user_id: USER_A, local_id: LOCAL }, { auth_user_id: USER_A, local_id: LOCAL }],
      events: [{ auth_user_id: USER_A, event_id: EVENT_A, role: "owner" }],
    });
    assert.equal((await invoke(fixture)).statusCode, 500);
    assert.equal(fixture.calls.length, 1);
  });

  it("returns a bounded error on unexpected failures", async () => {
    assert.deepEqual(await invoke(clientFixture({ thrown: true })), {
      statusCode: 500,
      body: { error: "No se pudo determinar el panel autorizado." },
    });
  });
});
