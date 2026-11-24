import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";
import { describe, it } from "node:test";
import { createContext, SourceTextModule, SyntheticModule } from "node:vm";

import type { AccessOrderEntriesEmailResult, sendAccessOrderEntriesEmail } from "./accessEmails";
import type { EmailOptions } from "./emails";

// Run with Node's --experimental-vm-modules. Both module instances execute their
// real source; only imports and environment are doubles. No Supabase client or
// provider is initialized, and no production credential/environment is read.
const REPOSITORY = path.resolve(__dirname, "../../../..");
const SOURCE_PATH = "functions/api/src/services/accessEmails.ts";
const PREDECESSOR = "c0354a0b10f6bc21066f6e8a3d9a250206dd9bf3";
const PREDECESSOR_SHA256 = "0b8c6a5d5a68f407e69b375926ef414fc1979fd0cfbbf85e1917b9ee39b090f3";
const candidateSource = readFileSync(path.join(REPOSITORY, SOURCE_PATH), "utf8");
const ORDER_ID = "10000000-0000-4000-8000-000000000001";
const ENTRY_ID = "20000000-0000-4000-8000-000000000002";
const ITEM_ID = "30000000-0000-4000-8000-000000000003";
const AUTHORIZATION_ID = "40000000-0000-4000-8000-000000000004";
const PRIVATE_ERROR = "synthetic_private_query_failure";

interface QueryResult {
  data: unknown;
  error: { message: string } | null;
}

interface QueryOperation {
  table: string;
  select?: string;
  update?: Record<string, unknown>;
  filters: Array<[string, unknown]>;
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

class Scenario {
  readonly operations: QueryOperation[] = [];
  readonly sends: EmailOptions[] = [];
  readonly events: string[] = [];
  readonly logs: unknown[] = [];
  readonly providerStarted = deferred<void>();
  readonly providerOutcome = deferred<void>();
  order: Record<string, unknown> | null = {
    id: ORDER_ID,
    public_ref: "acc_synthetic_legacy",
    fulfillment_authorization_id: AUTHORIZATION_ID,
    source_type: "local",
    local_id: "50000000-0000-4000-8000-000000000005",
    event_id: null,
    access_date: "2026-09-22",
    buyer_name: "Synthetic",
    buyer_last_name: "Buyer",
    buyer_email: "synthetic@example.test",
    status: "paid",
  };
  orderFailure: "query" | "throw" | null = null;
  entry = {
    id: ENTRY_ID,
    order_item_id: ITEM_ID,
    unit_index: 1,
    checkin_token: "SYNTHETIC_TOKEN_NOT_FOR_LOGGING",
    attendee_name: "Synthetic",
    attendee_last_name: "Attendee",
    status: "issued",
    checkin_status: "unused",
    email_status: "not_sent",
    email_sent_at: null as string | null,
  };
  paymentConflict = false;

  execute(operation: QueryOperation): QueryResult {
    this.operations.push(structuredClone(operation));
    this.events.push(`${operation.table}:${operation.update ? "update" : "select"}`);
    if (operation.table === "access_orders") {
      if (this.orderFailure === "throw") throw new Error(PRIVATE_ERROR);
      return this.orderFailure === "query"
        ? { data: null, error: { message: PRIVATE_ERROR } }
        : { data: this.order ? { ...this.order } : null, error: null };
    }
    if (operation.table === "access_entries") {
      if (operation.update) {
        const expectedStatus = operation.filters.find(([column]) => column === "email_status")?.[1];
        if (expectedStatus !== undefined && expectedStatus !== this.entry.email_status) {
          return { data: [], error: null };
        }
        Object.assign(this.entry, operation.update);
      }
      return { data: [{ ...this.entry }], error: null };
    }
    if (operation.table === "access_order_items") {
      return { data: [{ id: ITEM_ID, name_snapshot: "Synthetic ticket", quantity: 1, entries_per_unit: 1 }], error: null };
    }
    if (operation.table === "locals") return { data: { name: "Synthetic venue" }, error: null };
    assert.fail(`Unexpected table: ${operation.table}`);
  }
}

class Query implements PromiseLike<QueryResult> {
  readonly operation: QueryOperation;

  constructor(private readonly scenario: Scenario, table: string) {
    this.operation = { table, filters: [] };
  }

  select(columns: string): this {
    this.operation.select = columns;
    return this;
  }

  update(values: Record<string, unknown>): this {
    this.operation.update = values;
    return this;
  }

  eq(column: string, value: unknown): this {
    this.operation.filters.push([column, value]);
    return this;
  }

  in(column: string, values: string[]): this {
    this.operation.filters.push([column, values]);
    return this;
  }

  order(): this { return this; }
  maybeSingle(): this { return this; }

  then<TFulfilled = QueryResult, TRejected = never>(
    onfulfilled?: ((value: QueryResult) => TFulfilled | PromiseLike<TFulfilled>) | null,
    onrejected?: ((reason: unknown) => TRejected | PromiseLike<TRejected>) | null,
  ): PromiseLike<TFulfilled | TRejected> {
    return Promise.resolve().then(() => this.scenario.execute(this.operation)).then(onfulfilled, onrejected);
  }
}

async function loadSender(
  source: string,
  scenario: Scenario,
  legacyFlag?: string,
): Promise<typeof sendAccessOrderEntriesEmail> {
  const context = createContext({
    process: { env: {
      EMAIL_ENABLED: "true",
      RESEND_API_KEY: "synthetic_key_not_used",
      EMAIL_FROM_ADDRESS: "synthetic@example.test",
      ACCESS_LEGACY_DIRECT_EMAIL_ENABLED: legacyFlag,
    } },
  });
  class MockMessageError extends Error { readonly code = "synthetic_render_error"; }
  const imports: Record<string, Record<string, unknown>> = {
    "./accessEmailMessage": {
      AccessEmailMessageError: MockMessageError,
      normalizeAccessEmailAddress: (value: string) => value,
      buildAccessEntriesEmailHtml: () => "<p>Synthetic</p>",
      renderAccessEntriesEmailContent: async () => ({
        subject: "Synthetic access email",
        html: "<p>Synthetic access email</p>",
        attachments: [],
      }),
    },
    "./accessQr": { generateAccessEntryQrPng: async () => "synthetic_png" },
    "./emails": { sendEmail: async (input: EmailOptions) => {
      scenario.sends.push(structuredClone(input));
      scenario.events.push("send:start");
      scenario.providerStarted.resolve();
      await scenario.providerOutcome.promise;
      scenario.events.push("send:accepted");
    } },
    "./supabase": { supabase: { from: (table: string) => new Query(scenario, table) } },
    "../utils/logger": { logger: Object.fromEntries(["info", "warn", "error"].map((level) => [
      level, (...args: unknown[]) => scenario.logs.push({ level, args }),
    ])) },
  };
  const subject = new SourceTextModule(stripTypeScriptTypes(source), { context });
  const modules = new Map<string, SyntheticModule>();
  await subject.link((specifier) => {
    const exports = imports[specifier];
    assert.ok(exports, `Unexpected import ${specifier}`);
    let module = modules.get(specifier);
    if (!module) {
      module = new SyntheticModule(Object.keys(exports), function () {
        for (const [name, value] of Object.entries(exports)) this.setExport(name, value);
      }, { context });
      modules.set(specifier, module);
    }
    return module;
  });
  await subject.evaluate();
  const exported: unknown = Reflect.get(subject.namespace, "sendAccessOrderEntriesEmail");
  assert.equal(typeof exported, "function");
  return exported as typeof sendAccessOrderEntriesEmail;
}

function plain(result: AccessOrderEntriesEmailResult): AccessOrderEntriesEmailResult {
  // VM objects have a different Object prototype; compare their own data.
  return { ...result };
}

function assertNoNewLegacyWork(scenario: Scenario): void {
  assert.equal(scenario.sends.length, 0);
  assert.equal(scenario.operations.length, 1);
  assert.equal(scenario.operations[0]?.table, "access_orders");
  assert.equal(scenario.operations[0]?.update, undefined);
  assert.ok(scenario.operations[0]?.select?.split(", ").includes("fulfillment_authorization_id"));
  assert.deepEqual(scenario.operations[0]?.filters, [["id", ORDER_ID]]);
  assert.equal(scenario.entry.email_status, "not_sent");
  assert.equal(scenario.entry.email_sent_at, null);
}

describe("M051 F01 legacy Access email boundary", () => {
  it("M051_F01_LEGACY_DIRECT_ENTRYPOINT_COVERED: defers before E reads/claims regardless of the legacy flag", { timeout: 5_000 }, async () => {
    for (const flag of [undefined, "true", "false", "malformed"]) {
      const scenario = new Scenario();
      const send = await loadSender(candidateSource, scenario, flag);
      assert.deepEqual(plain(await send({ orderId: ORDER_ID })), {
        ok: true, status: "deferred_durable", entriesClaimed: 0, entriesSent: 0,
        errorCode: "durable_delivery_required",
      });
      assertNoNewLegacyWork(scenario);
    }
  });

  it("M051_F01_LEGACY_DIRECT_ENTRYPOINT_UNKNOWN: missing/null/malformed pin, missing O and query failures fail closed", { timeout: 5_000 }, async () => {
    for (const condition of ["missing_order", "null_pin", "missing_pin", "blank_pin", "numeric_pin", "query", "throw"] as const) {
      const scenario = new Scenario();
      if (condition === "missing_order") scenario.order = null;
      else if (condition === "query" || condition === "throw") scenario.orderFailure = condition;
      else {
        assert.ok(scenario.order);
        if (condition === "missing_pin") delete scenario.order.fulfillment_authorization_id;
        else scenario.order.fulfillment_authorization_id = condition === "null_pin" ? null : condition === "blank_pin" ? " " : 1;
      }
      const send = await loadSender(candidateSource, scenario, "true");
      const actual = plain(await send({ orderId: ORDER_ID }));
      assert.deepEqual(actual, {
        ok: false, status: "failed", entriesClaimed: 0, entriesSent: 0,
        errorCode: ["missing_order", "query", "throw"].includes(condition)
          ? "order_not_found" : "durable_delivery_authority_unknown",
      }, condition);
      assertNoNewLegacyWork(scenario);
      assert.equal(JSON.stringify(scenario.logs).includes(PRIVATE_ERROR), false);
      assert.equal(JSON.stringify(scenario.logs).includes("synthetic@example.test"), false);
    }
  });

  it("M051_F01_LEGACY_STARTED_SETTLEMENT_PRESERVED: immutable predecessor invocation settles after cutover without a new send", { timeout: 5_000 }, async () => {
    const predecessorBytes = execFileSync("git", [
      "--no-optional-locks", "-C", REPOSITORY, "show", `${PREDECESSOR}:${SOURCE_PATH}`,
    ], { maxBuffer: 1024 * 1024, windowsHide: true });
    assert.equal(createHash("sha256").update(predecessorBytes).digest("hex"), PREDECESSOR_SHA256);
    const predecessorSource = predecessorBytes.toString("utf8");
    const continuationMarker = "  try {\n    await sendEmail({";
    assert.ok(predecessorSource.includes(continuationMarker));
    assert.equal(
      candidateSource.slice(candidateSource.indexOf(continuationMarker)),
      predecessorSource.slice(predecessorSource.indexOf(continuationMarker)),
      "candidate must preserve the entire send/settlement continuation byte-for-byte",
    );
    for (const outcome of ["accepted", "failed"] as const) {
      const scenario = new Scenario();
      assert.ok(scenario.order);
      scenario.order.fulfillment_authorization_id = null;
      const existingSender = await loadSender(predecessorSource, scenario, "true");
      const existingInvocation = existingSender({ orderId: ORDER_ID });
      await scenario.providerStarted.promise;
      assert.equal(scenario.entry.email_status, "failed");
      assert.equal(scenario.sends.length, 1);
      assert.deepEqual(scenario.sends[0], {
        to: "synthetic@example.test", subject: "Synthetic access email",
        html: "<p>Synthetic access email</p>", attachments: [],
      });
      // The already-loaded predecessor owns the in-flight continuation. A new
      // candidate invocation has no way to inherit that send authority.
      scenario.order.fulfillment_authorization_id = AUTHORIZATION_ID;
      scenario.order.status = "manual_review";
      scenario.paymentConflict = true;
      const writesBeforeCutover = scenario.operations.filter((operation) => operation.update).length;
      const candidateSender = await loadSender(candidateSource, scenario, "true");
      assert.equal((await candidateSender({ orderId: ORDER_ID })).status, "deferred_durable");
      assert.equal(scenario.operations.filter((operation) => operation.update).length, writesBeforeCutover);
      assert.equal(scenario.sends.length, 1);
      if (outcome === "accepted") scenario.providerOutcome.resolve();
      else scenario.providerOutcome.reject(new Error("synthetic_provider_failure"));
      const settled = await existingInvocation;
      assert.equal(settled.status, outcome === "accepted" ? "sent" : "failed");
      assert.equal(settled.entriesClaimed, 1);
      assert.equal(settled.entriesSent, outcome === "accepted" ? 1 : 0);
      assert.equal(scenario.sends.length, 1);
      assert.equal(scenario.entry.email_status, outcome === "accepted" ? "sent" : "failed");
      assert.equal(scenario.paymentConflict, true);
      const finalOperation = scenario.operations.at(-1);
      assert.equal(finalOperation?.table, "access_entries");
      assert.equal(finalOperation?.update?.email_status, outcome === "accepted" ? "sent" : "failed");
      assert.deepEqual(finalOperation?.filters.find(([column]) => column === "order_id"), ["order_id", ORDER_ID]);
      assert.deepEqual(finalOperation?.filters.find(([column]) => column === "id"), ["id", [ENTRY_ID]]);
      assert.ok(scenario.events.indexOf("send:start") < scenario.events.lastIndexOf("access_entries:update"));
    }
  });
});
