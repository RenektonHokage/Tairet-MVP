import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import type { AccessBancardSingleBuyInput } from "../schemas/accessBancardSingleBuy";
import { createAccessBancardSingleBuy, parsePaymentEnvelope, type BancardSingleBuyDependencies, type PaymentDbResponse, type PaymentEnvelope, type PaymentRpc } from "./bancardSingleBuy";

const ORDER = "00000000-0000-4000-8000-000000000001";
const ATTEMPT = "00000000-0000-4000-8000-000000000002";
const CHECKOUT = "00000000-0000-4000-8000-000000000003";
const DISPATCH = "00000000-0000-4000-8000-000000000004";
const NEXT_DISPATCH = "00000000-0000-4000-8000-000000000005";
const REF = "260914000000001";
const input: AccessBancardSingleBuyInput = {
  source_type: "local", local_id: "00000000-0000-4000-8000-000000000010", access_date: "2026-09-15",
  idempotency_key: "synthetic-payment-key", buyer: { name: "Synthetic", last_name: "Buyer", email: "synthetic@example.test", phone: "000000", document: "000000" },
  items: [{ access_ticket_type_id: "00000000-0000-4000-8000-000000000020", quantity: 1 }],
};
const projection = { ok: true as const, order_id: ORDER, payment_attempt_id: ATTEMPT, public_ref: "synthetic_public_ref",
  status: "pending_payment", expires_at: "2026-09-15T01:00:00Z", provider: "bancard", provider_operation: "single_buy", amount_gs: 5000, currency: "PYG" as const, provider_amount_text: "5000.00" };
function envelope(status: string, overrides: Partial<PaymentEnvelope> = {}): PaymentEnvelope {
  return { ok: true, status, idempotent: false, checkout_id: CHECKOUT, order_id: ORDER, payment_attempt_id: ATTEMPT,
    dispatch_id: null, provider_attempt_ref: null, checkout: projection, public_result: null, error: null, ...overrides };
}
function response(data: unknown): PaymentDbResponse { return { data, error: null }; }
function sqlError(code: string, message = "Synthetic DB error"): PaymentDbResponse { return { data: null, error: { code, message } }; }
type Hook = (name: string, args: Record<string, unknown>, count: number) => Promise<PaymentDbResponse | undefined> | PaymentDbResponse | undefined;
function scenario(hook?: Hook) {
  const calls: { name: string; args: Record<string, unknown>; at: number; signal: AbortSignal }[] = [];
  const provider: { url: string; init: RequestInit | undefined }[] = [];
  const sleeps: number[] = [];
  let time = 0;
  let referenceNumber = 1;
  let durable = envelope("ABSENT", { checkout: null, checkout_id: null, order_id: null, payment_attempt_id: null });
  const rpc: PaymentRpc = async (name, args, signal) => {
    calls.push({ name, args, at: time, signal });
    const count = calls.filter((call) => call.name === name).length;
    const overridden = await hook?.(name, args, count);
    if (overridden) return overridden;
    if (name === "create_access_bancard_checkout") {
      if (durable.status === "ABSENT") { durable = envelope("CHECKOUT_COMMITTED"); return response({ ...durable, status: "CREATED" }); }
      return response({ ...durable, status: durable.public_result ? "EXISTING_RESULT" : "EXISTING_CHECKOUT" });
    }
    if (name === "read_access_bancard_operation") return response(durable);
    if (name === "next_bancard_shop_process_id") return response(`260914${String(referenceNumber++).padStart(9, "0")}`);
    if (name === "prepare_access_bancard_single_buy") {
      assert.equal(args.p_order_id, ORDER); assert.equal(args.p_payment_attempt_id, ATTEMPT); assert.equal(args.p_checkout_id, CHECKOUT);
      if (durable.dispatch_id && durable.dispatch_id !== args.p_dispatch_id) return response({ ...durable, ok: false, status: "OTHER_DISPATCH_ALREADY_ADMITTED" });
      assert.equal(typeof args.p_provider_attempt_ref, "string"); assert.equal(typeof args.p_dispatch_id, "string");
      durable = envelope("DISPATCH_ADMITTED", { dispatch_id: String(args.p_dispatch_id), provider_attempt_ref: String(args.p_provider_attempt_ref) });
      return response({ ...durable, status: "ADMITTED" });
    }
    if (name === "record_access_bancard_single_buy_result") {
      assert.equal(args.p_dispatch_id, durable.dispatch_id); assert.equal(args.p_provider_attempt_ref, durable.provider_attempt_ref);
      // Typed double retains the exact public result sent by the real caller.
      const candidate = args.p_public_result;
      assert.ok(candidate && typeof candidate === "object" && "status" in candidate && "body" in candidate);
      const parsed = JSON.parse(JSON.stringify(candidate)) as PaymentEnvelope["public_result"];
      durable = { ...durable, status: "RESULT_COMMITTED", public_result: parsed };
      return response({ ...durable, status: "RECORDED" });
    }
    assert.fail(`Unexpected RPC ${name}`);
  };
  const dependencies: BancardSingleBuyDependencies = {
    env: { BANCARD_PUBLIC_KEY: "synthetic_public_key", BANCARD_PRIVATE_KEY: "synthetic_private_key",
      BANCARD_BASE_URL: "https://provider.invalid", B2C_BASE_URL: "https://b2c.invalid", BANCARD_HTTP_TIMEOUT_MS: "1000" },
    dispatchId: () => DISPATCH, rpc,
    clock: { now: () => time, sleep: async (ms) => { sleeps.push(ms); time += ms; } },
    fetch: async (url, init) => { provider.push({ url: String(url), init }); return new Response(JSON.stringify({ status: "success", process_id: "synthetic_process" }), { status: 200 }); },
  };
  return { dependencies, calls, provider, sleeps, setTime: (value: number) => { time = value; },
    get durable() { return durable; }, setDurable: (value: PaymentEnvelope) => { durable = value; },
    run: (overrides: Partial<BancardSingleBuyDependencies> = {}) => createAccessBancardSingleBuy(input, { ...dependencies, ...overrides }) };
}
function count(s: ReturnType<typeof scenario>, name: string): number { return s.calls.filter((c) => c.name === name).length; }
function assertFrozenCalls(s: ReturnType<typeof scenario>, name: string) {
  const calls = s.calls.filter((c) => c.name === name);
  assert.ok(calls.length > 1);
  for (const call of calls) { assert.strictEqual(call.args, calls[0].args); assert.ok(Object.isFrozen(call.args)); }
}

describe("M051 payment caller application obligations", () => {
  it("M051_F01_SER_07_MULTIROW_PROTOCOL_BOUNDARY: bulk, UPSERT and MERGE commands cause zero DB/provider calls", async () => {
    for (const operation of ["bulk", "UPSERT", "MERGE"]) {
      const s = scenario();
      const unsupported = { ...input, operation };
      const result = await createAccessBancardSingleBuy(unsupported, s.dependencies);
      assert.equal(result.status, 400); assert.equal(s.calls.length, 0); assert.equal(s.provider.length, 0);
    }
  });
  it("transport cap aborts a stalled mutating request and reads back before retry", async () => {
    const s = scenario(); let started = 0; let aborted = 0;
    const rpc = s.dependencies.rpc!;
    const result = await s.run({ rpc: async (name, args, signal) => {
      if (name === "create_access_bancard_checkout" && ++started === 1) {
        return new Promise((_resolve, reject) => signal.addEventListener("abort", () => { aborted++; reject(new Error("Synthetic stalled request")); }, { once: true }));
      }
      return rpc(name, args, signal);
    } });
    assert.equal(result.status, 200); assert.equal(aborted, 1); assert.equal(s.provider.length, 1);
    assert.equal(s.calls[0].name, "read_access_bancard_operation");
  });
  it("provider transport timeout is recorded UNKNOWN and never retried", async () => {
    const s = scenario(); let calls = 0; let aborted = 0;
    const result = await s.run({ fetch: async (_url, init) => {
      calls++;
      return new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => { aborted++; reject(new Error("Synthetic provider timeout")); }, { once: true }));
    } });
    assert.equal(result.status, 202); assert.equal(calls, 1); assert.equal(aborted, 1);
    const record = s.calls.find((c) => c.name === "record_access_bancard_single_buy_result")!;
    assert.equal(record.args.p_disposition, "UNKNOWN"); assert.equal(record.args.p_http_status, null);
    assert.equal(count(s, "record_access_bancard_single_buy_result"), 1);
  });
  it("only frozen single-order RPC writes are exposed", async () => {
    const s = scenario(); const result = await s.run(); assert.equal(result.status, 200);
    assert.deepEqual(s.calls.map((c) => c.name), ["create_access_bancard_checkout", "next_bancard_shop_process_id", "prepare_access_bancard_single_buy", "record_access_bancard_single_buy_result"]);
    assert.equal(s.provider.length, 1); assert.equal(s.calls[0].args.p_reservation_ttl_seconds, 600);
    const payload = JSON.parse(String(s.provider[0].init?.body));
    assert.equal(payload.operation.token, createHash("md5").update(`synthetic_private_key${REF}5000.00PYG`).digest("hex"));
    assert.equal(payload.operation.shop_process_id, REF);
    assert.equal(JSON.stringify(s.calls[2].args).includes('"token"'), false);
    assert.equal(s.provider[0].url, "https://provider.invalid/vpos/api/0.3/single_buy");
    assert.equal(s.provider[0].init?.method, "POST");
  });
  it("M051_F01_PAY_REFERENCE_RETRY: same reference and dispatch after rollback", async () => {
    const s = scenario((name, _args, n) => name === "prepare_access_bancard_single_buy" && n === 1 ? sqlError("55P03") : undefined);
    assert.equal((await s.run()).status, 200); assert.equal(s.provider.length, 1);
    assertFrozenCalls(s, "prepare_access_bancard_single_buy"); assert.deepEqual(s.sleeps, [100]);
    assert.equal(count(s, "next_bancard_shop_process_id"), 1);
  });
  it("M051_F01_PAY_REFERENCE_COLLISION: only exact index permits another reference", async () => {
    const s = scenario((name, _args, n) => name === "prepare_access_bancard_single_buy" && n === 1 ? sqlError("23505", 'duplicate key value violates unique constraint "idx_payment_attempts_provider_attempt_ref_unique"') : undefined);
    assert.equal((await s.run()).status, 200); assert.equal(s.provider.length, 1);
    const calls = s.calls.filter((c) => c.name === "prepare_access_bancard_single_buy");
    assert.notEqual(calls[0].args.p_provider_attempt_ref, calls[1].args.p_provider_attempt_ref);
    assert.equal(calls[0].args.p_dispatch_id, calls[1].args.p_dispatch_id);
    assert.equal(count(s, "next_bancard_shop_process_id"), 2);
  });
  for (const code of ["55P03", "40001", "40P01"]) it(`M051_F01_PAY_RESULT_RETRY: ${code} never retries provider`, async () => {
    const s = scenario((name, _args, n) => name === "record_access_bancard_single_buy_result" && n < 3 ? sqlError(code) : undefined);
    assert.equal((await s.run()).status, 200); assert.equal(s.provider.length, 1);
    assert.equal(count(s, "record_access_bancard_single_buy_result"), 3); assert.equal(count(s, "read_access_bancard_operation"), 0);
    assertFrozenCalls(s, "record_access_bancard_single_buy_result"); assert.deepEqual(s.sleeps, [100, 250]);
  });
  it("M051_F01_PAY_RESULT_EXHAUSTION_RESTART / PAY_UNSETTLED_EXPIRY_NO_RECLAIM: durable unknown survives discarded caller", async () => {
    const s = scenario((name) => name === "record_access_bancard_single_buy_result" ? sqlError("55P03") : undefined);
    const first = await s.run(); assert.equal(first.status, 202); assert.equal(first.body.ok, false);
    assert.equal(s.provider.length, 1); assert.equal(count(s, "record_access_bancard_single_buy_result"), 3);
    assert.equal(s.durable.status, "DISPATCH_ADMITTED"); assert.equal(s.durable.public_result, null);
    s.setTime(100_000_000);
    const second = await s.run({ dispatchId: () => NEXT_DISPATCH });
    assert.equal(second.status, 202); assert.equal(s.provider.length, 1);
    assert.equal(count(s, "prepare_access_bancard_single_buy"), 1);
    assert.equal(count(s, "record_access_bancard_single_buy_result"), 3);
  });
  it("M051_F01_PAY_RETRY_BUDGET: slow unknown requests and readbacks share phase deadline", async () => {
    let time = 0; const s = scenario((name) => {
      if (name === "create_access_bancard_checkout" || name === "read_access_bancard_operation") { time += 2001; s.setTime(time); throw new Error("Synthetic lost response"); }
      return undefined;
    });
    assert.equal((await s.run()).status, 503); assert.equal(s.provider.length, 0);
    assert.equal(count(s, "create_access_bancard_checkout"), 1); assert.equal(count(s, "read_access_bancard_operation"), 2);
    assert.ok(s.calls.every((c) => c.at + 2000 <= 8000));
    assert.ok(s.calls.every((c) => c.signal.aborted));
  });
  for (const code of ["25P02", "22003", "23514", "23503"]) it(`M051_F01_PAY_ABORTED_TX_AND_PERMANENT_ERRORS: ${code} stops without provider`, async () => {
    const s = scenario((name) => name === "create_access_bancard_checkout" ? sqlError(code) : undefined);
    assert.equal((await s.run()).status, 500); assert.equal(s.calls.length, 1); assert.equal(s.provider.length, 0);
  });
  it("M051_F01_PAY_CHECKOUT_HASH_CONFLICT: contender cannot proceed", async () => {
    const s = scenario((name) => name === "create_access_bancard_checkout" ? response(envelope("IDEMPOTENCY_CONFLICT", { ok: false, error: { code: "identity_conflict", message: "Payment operation identity conflict" } })) : undefined);
    assert.equal((await s.run()).status, 409); assert.equal(s.calls.length, 1); assert.equal(s.provider.length, 0);
  });
  for (const phase of ["checkout", "admission", "result"] as const) it(`M051_F01_PAY_${phase === "checkout" ? "CHECKOUT_COMMIT_UNKNOWN" : phase === "admission" ? "ADMISSION_LOST_REPLY" : "RESULT_COMMIT_UNKNOWN"}: readback before continuation`, async () => {
    const s = scenario(); const rpc = s.dependencies.rpc!; let lost = false;
    const target = phase === "checkout" ? "create_access_bancard_checkout" : phase === "admission" ? "prepare_access_bancard_single_buy" : "record_access_bancard_single_buy_result";
    const result = await s.run({ rpc: async (name, args, signal) => {
      const result = await rpc(name, args, signal);
      if (name === target && !lost) { lost = true; throw new Error("Synthetic committed response lost"); }
      return result;
    } });
    assert.equal(result.status, 200); assert.equal(s.provider.length, 1);
    assert.equal(count(s, target), 1); assert.equal(count(s, "read_access_bancard_operation"), 1);
    assert.equal(s.calls[s.calls.findIndex((c) => c.name === target) + 1].name, "read_access_bancard_operation");
  });
  it("M051_F01_PAY_CHECKOUT_ATOMIC: concurrent callers share checkout and only winner may call provider", async () => {
    const s = scenario(); const results = await Promise.all([s.run(), s.run({ dispatchId: () => NEXT_DISPATCH })]);
    assert.equal(s.provider.length, 1); assert.equal(s.durable.checkout_id, CHECKOUT);
    assert.equal(results.filter((r) => r.status === 200).length, 1);
  });
  it("M051_F01_PAY_RESULT_CALLBACK_RACE / SINGLE_BUY_CREATED_ONLY: SQL reconciliation is not coerced to success", async () => {
    const s = scenario((name) => name === "record_access_bancard_single_buy_result" ? response(envelope("CURRENT_PAYMENT_STATE_REQUIRES_RECONCILIATION", {
      dispatch_id: DISPATCH, provider_attempt_ref: REF, public_result: { status: 202, body: { ok: false, error: { code: "bancard_ambiguous", message: "Payment is under manual review" } } },
    })) : undefined);
    assert.equal((await s.run()).status, 202); assert.equal(s.provider.length, 1);
    assert.equal(count(s, "record_access_bancard_single_buy_result"), 1);
  });
  it("provider rejection is settled once with frozen known failure", async () => {
    const s = scenario(); let providerCalls = 0;
    const result = await s.run({ fetch: async () => { providerCalls++; return new Response('{"status":"error"}', { status: 502 }); } });
    assert.equal(result.status, 502); assert.equal(providerCalls, 1);
    const call = s.calls.find((c) => c.name === "record_access_bancard_single_buy_result")!;
    assert.equal(call.args.p_disposition, "KNOWN_FAILURE"); assert.equal(call.args.p_http_status, 502);
  });
  it("provider timeout does not imply non-delivery or permit another purchase", async () => {
    const s = scenario(); let providerCalls = 0;
    const result = await s.run({ fetch: async () => { providerCalls++; s.setTime(1001); throw new Error("Synthetic timeout"); } });
    assert.equal(result.status, 202); assert.equal(providerCalls, 1);
    const call = s.calls.find((c) => c.name === "record_access_bancard_single_buy_result")!;
    assert.equal(call.args.p_disposition, "UNKNOWN"); assert.equal(call.args.p_http_status, null);
    assert.equal(call.args.p_sanitized_response, null);
  });
  it("malformed/extra envelope fields fail closed and never leak SQL payloads", async () => {
    const s = scenario((name) => name === "create_access_bancard_checkout" ? response({ ...envelope("CREATED"), error_payload: { private: "synthetic" } }) : undefined);
    assert.equal((await s.run()).status, 503); assert.equal(s.provider.length, 0);
  });
});


const eventInput: AccessBancardSingleBuyInput = {
  ...input, source_type: "event", local_id: null, event_id: "00000000-0000-4000-8000-000000000011",
};
const checkoutExpired = {
  status: 409,
  body: { ok: false as const, error: { code: "checkout_expired" as const, message: "Checkout expired" } },
};
function rejectedEnvelope(status: "DISPATCH_REJECTED" | "RESULT_COMMITTED" | "EXISTING_RESULT"): PaymentEnvelope {
  const prepare = status === "DISPATCH_REJECTED";
  return envelope(status, {
    ok: !prepare, idempotent: !prepare, public_result: checkoutExpired,
    error: prepare ? { code: "checkout_expired", message: "Checkout expired" } : null,
  });
}
function runEvent(s: ReturnType<typeof scenario>, overrides: Partial<BancardSingleBuyDependencies> = {}) {
  return createAccessBancardSingleBuy(eventInput, { ...s.dependencies, ...overrides });
}

describe("M053 Event admission caller contract", () => {
  it("SV-TTL-BOUND caller: confirmed dispatch rejection returns the exact 409 without HTTP or result write", async () => {
    const s = scenario((name) => {
      if (name !== "prepare_access_bancard_single_buy") return undefined;
      s.setDurable(rejectedEnvelope("RESULT_COMMITTED"));
      return response(rejectedEnvelope("DISPATCH_REJECTED"));
    });
    assert.deepEqual(await runEvent(s), checkoutExpired);
    assert.equal(s.provider.length, 0);
    assert.equal(count(s, "prepare_access_bancard_single_buy"), 1);
    assert.equal(count(s, "record_access_bancard_single_buy_result"), 0);
    assert.equal(s.durable.dispatch_id, null);
    assert.equal(s.durable.provider_attempt_ref, null);
    assert.equal(Object.keys(s.durable).length, 11);
  });

  it("SV-TTL-HISTORY caller: lost rejection reply recovers once and a replacement replays that same result", async () => {
    const s = scenario((name) => {
      if (name !== "prepare_access_bancard_single_buy") return undefined;
      s.setDurable(rejectedEnvelope("RESULT_COMMITTED"));
      return response(rejectedEnvelope("DISPATCH_REJECTED"));
    });
    const rpc = s.dependencies.rpc!;
    const first = await runEvent(s, { rpc: async (name, args, signal) => {
      const result = await rpc(name, args, signal);
      if (name === "prepare_access_bancard_single_buy") throw new Error("Synthetic rejection committed; reply lost");
      return result;
    } });
    assert.deepEqual(first, checkoutExpired);
    assert.equal(count(s, "prepare_access_bancard_single_buy"), 1);
    assert.equal(count(s, "read_access_bancard_operation"), 1);
    assert.equal(s.calls.find((call) => call.name === "read_access_bancard_operation")!.args.p_dispatch_id, null);
    s.setTime(100_000);
    assert.deepEqual(await runEvent(s, { dispatchId: () => NEXT_DISPATCH }), checkoutExpired);
    assert.equal(count(s, "next_bancard_shop_process_id"), 1);
    assert.equal(count(s, "prepare_access_bancard_single_buy"), 1);
    assert.equal(count(s, "record_access_bancard_single_buy_result"), 0);
    assert.equal(s.provider.length, 0);
  });

  it("SV-TTL-PROOF parser: only the three closed rejection/replay envelopes accept checkout_expired", () => {
    for (const status of ["DISPATCH_REJECTED", "RESULT_COMMITTED", "EXISTING_RESULT"] as const) {
      const value = rejectedEnvelope(status);
      assert.deepEqual(parsePaymentEnvelope(value, [status]), value);
    }
    const prepare = rejectedEnvelope("DISPATCH_REJECTED");
    const malformed: unknown[] = [
      { ...prepare, ok: true },
      { ...prepare, error: null },
      { ...prepare, error: { code: "checkout_expired", message: "Different message" } },
      { ...prepare, dispatch_id: DISPATCH },
      { ...prepare, provider_attempt_ref: REF },
      { ...prepare, checkout_id: null },
      { ...prepare, order_id: null },
      { ...prepare, payment_attempt_id: null },
      { ...prepare, checkout: null },
      { ...prepare, checkout: { ...projection, order_id: NEXT_DISPATCH } },
      { ...prepare, public_result: null },
      { ...prepare, public_result: { ...checkoutExpired, status: 400 } },
      { ...prepare, public_result: { status: 409, body: { ok: false, error: { code: "checkout_expired", message: "Different message" } } } },
      { ...prepare, public_result: { status: 409, body: { ok: false, error: { code: "sold_out", message: "Sold out" } } } },
      { ...prepare, m051_payment_operation: { version: 2 } },
      { ...prepare, public_result: { ...checkoutExpired, extra: true } },
    ];
    for (const value of malformed) assert.equal(parsePaymentEnvelope(value, ["DISPATCH_REJECTED"]), null);
    for (const status of ["CREATED", "ADMITTED", "DISPATCH_ADMITTED", "RECORDED", "EXACT_REPLAY", "RESULT_CONFLICT"]) {
      assert.equal(parsePaymentEnvelope({ ...rejectedEnvelope("RESULT_COMMITTED"), status }, [status]), null);
    }
    for (const patch of [{ ok: false }, { idempotent: false }, { error: prepare.error }]) {
      assert.equal(parsePaymentEnvelope({ ...rejectedEnvelope("RESULT_COMMITTED"), ...patch }, ["RESULT_COMMITTED"]), null);
    }
  });

  it("SV-TTL-SHAPE caller: an otherwise valid rejection for another checkout cannot become this request's 409", async () => {
    const s = scenario((name) => name === "prepare_access_bancard_single_buy"
      ? response({ ...rejectedEnvelope("DISPATCH_REJECTED"), checkout_id: NEXT_DISPATCH }) : undefined);
    assert.equal((await runEvent(s)).status, 503);
    assert.equal(s.provider.length, 0);
    assert.equal(count(s, "record_access_bancard_single_buy_result"), 0);
  });

  it("SV-TTL-SHAPE caller: inconsistent SQL TTL is an internal error, not a temporal rejection", async () => {
    const s = scenario((name) => name === "prepare_access_bancard_single_buy"
      ? sqlError("55000", "checkout_ttl_inconsistent") : undefined);
    const result = await runEvent(s);
    assert.equal(result.status, 500);
    assert.deepEqual(result.body, { ok: false, error: { code: "internal_error", message: "Internal error" } });
    assert.equal(s.provider.length, 0);
    assert.equal(count(s, "read_access_bancard_operation"), 0);
  });

  it("SV-LOCAL caller: a fabricated Event-only rejection cannot change Local policy", async () => {
    const s = scenario((name) => name === "prepare_access_bancard_single_buy"
      ? response(rejectedEnvelope("DISPATCH_REJECTED")) : undefined);
    assert.equal((await s.run()).status, 503);
    assert.equal(s.provider.length, 0);
  });
});


describe("M053 first HTTP and F01 budgets", () => {
  function admittedExpiredProjection() {
    // This caller fixture proves no local TTL recheck. SQL proof and exact
    // cutoff comparisons belong to the separate real-PostgreSQL parity cases.
    const frozenCheckout = { ...projection, expires_at: "2000-01-01T00:00:00Z" };
    const s = scenario((name, args) => {
      if (name === "create_access_bancard_checkout") {
        s.setDurable(envelope("CHECKOUT_COMMITTED", { checkout: frozenCheckout }));
        return response({ ...s.durable, status: "CREATED" });
      }
      if (name === "prepare_access_bancard_single_buy") {
        s.setDurable(envelope("DISPATCH_ADMITTED", {
          checkout: frozenCheckout, dispatch_id: String(args.p_dispatch_id),
          provider_attempt_ref: String(args.p_provider_attempt_ref),
        }));
        return response({ ...s.durable, status: "ADMITTED" });
      }
      return undefined;
    });
    return { s, frozenCheckout };
  }

  it("SV-TTL-FIRST caller: the same admitted live dispatch may use an already-expired checkout projection once", async () => {
    const { s, frozenCheckout } = admittedExpiredProjection();
    const result = await runEvent(s);
    assert.equal(result.status, 200);
    assert.equal(s.provider.length, 1);
    assert.equal(count(s, "prepare_access_bancard_single_buy"), 1);
    assert.equal(count(s, "record_access_bancard_single_buy_result"), 1);
    assert.equal(result.body.ok && result.body.expires_at, frozenCheckout.expires_at);
    const admission = s.calls.find((call) => call.name === "prepare_access_bancard_single_buy")!;
    const recorded = s.calls.find((call) => call.name === "record_access_bancard_single_buy_result")!;
    assert.equal(recorded.args.p_dispatch_id, admission.args.p_dispatch_id);
    assert.equal(recorded.args.p_provider_attempt_ref, admission.args.p_provider_attempt_ref);
  });

  it("SV-TTL-FIRST caller: lost admission reply permits only the same live first HTTP after correlated readback", async () => {
    const { s } = admittedExpiredProjection();
    const rpc = s.dependencies.rpc!;
    const result = await runEvent(s, { rpc: async (name, args, signal) => {
      const result = await rpc(name, args, signal);
      if (name === "prepare_access_bancard_single_buy") throw new Error("Synthetic admission committed; reply lost");
      return result;
    } });
    assert.equal(result.status, 200);
    assert.equal(s.provider.length, 1);
    assert.equal(count(s, "prepare_access_bancard_single_buy"), 1);
    assert.equal(count(s, "read_access_bancard_operation"), 1);
    assert.equal(count(s, "record_access_bancard_single_buy_result"), 1);
  });

  it("SV-TTL-RESTART caller: durable admission never gives a replacement NOT_CALLED knowledge", async () => {
    const s = scenario();
    s.setDurable(envelope("DISPATCH_ADMITTED", { dispatch_id: DISPATCH, provider_attempt_ref: REF }));
    assert.equal((await runEvent(s, { dispatchId: () => NEXT_DISPATCH })).status, 202);
    assert.equal(s.provider.length, 0);
    assert.equal(count(s, "next_bancard_shop_process_id"), 0);
    assert.equal(count(s, "prepare_access_bancard_single_buy"), 0);
    assert.equal(count(s, "record_access_bancard_single_buy_result"), 0);
    assert.equal(s.durable.dispatch_id, DISPATCH);
  });

  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.MAX_VALUE]) {
    it("SV-TTL-BUDGET caller: invalid initial clock prevents every operation (" + String(bad) + ")", async () => {
      const s = scenario();
      assert.equal((await runEvent(s, { clock: { now: () => bad, sleep: async () => assert.fail("Unexpected sleep") } })).status, 503);
      assert.equal(s.calls.length, 0);
      assert.equal(s.provider.length, 0);
    });
  }

  it("SV-TTL-BUDGET caller: clock failure is fail-closed without external work", async () => {
    const s = scenario();
    assert.equal((await runEvent(s, { clock: {
      now: () => { throw new Error("Synthetic clock failure"); },
      sleep: async () => assert.fail("Unexpected sleep"),
    } })).status, 503);
    assert.equal(s.calls.length, 0);
    assert.equal(s.provider.length, 0);
  });

  for (const late of [Number.NaN, Number.POSITIVE_INFINITY, -1, 8_001]) {
    it("SV-TTL-BUDGET caller: final first-HTTP guard rejects invalid or exhausted time (" + String(late) + ")", async () => {
      const s = scenario();
      const rpc = s.dependencies.rpc!;
      let admissionReturned = false;
      let afterAdmissionReads = 0;
      const result = await runEvent(s, {
        rpc: async (name, args, signal) => {
          const result = await rpc(name, args, signal);
          if (name === "prepare_access_bancard_single_buy") admissionReturned = true;
          return result;
        },
        clock: {
          // The transport's two post-response budget observations remain valid;
          // the next observation occurs at the no-await first-HTTP boundary.
          now: () => admissionReturned && ++afterAdmissionReads >= 3 ? late : 0,
          sleep: async () => assert.fail("Unexpected retry after conclusive admission"),
        },
      });
      assert.equal(result.status, 503);
      assert.equal(s.provider.length, 0);
      assert.equal(count(s, "prepare_access_bancard_single_buy"), 1);
      assert.equal(count(s, "record_access_bancard_single_buy_result"), 0);
      assert.equal(s.durable.status, "DISPATCH_ADMITTED");
      assert.equal(s.durable.dispatch_id, DISPATCH);
    });
  }

  it("SV-TTL-BUDGET caller: maximum HTTP timeout plus settlement must fit the original total deadline", async () => {
    const s = scenario();
    const result = await runEvent(s, {
      env: { ...s.dependencies.env, BANCARD_HTTP_TIMEOUT_MS: "30000" },
      dispatchId: () => { s.setTime(30_000); return DISPATCH; },
    });
    assert.equal(result.status, 503);
    assert.equal(s.provider.length, 0);
    assert.equal(count(s, "prepare_access_bancard_single_buy"), 1);
    assert.equal(count(s, "record_access_bancard_single_buy_result"), 0);
    assert.equal(s.durable.status, "DISPATCH_ADMITTED");
    // Starting another invocation does not renew that live invocation's budget.
    assert.equal((await runEvent(s, { dispatchId: () => NEXT_DISPATCH })).status, 202);
    assert.equal(s.provider.length, 0);
  });

  it("SV-TTL-RESULT caller: a temporal error cannot be accepted as a financial provider result", async () => {
    const s = scenario((name) => name === "record_access_bancard_single_buy_result"
      ? response({ ...rejectedEnvelope("RESULT_COMMITTED"), status: "RECORDED" }) : undefined);
    const result = await runEvent(s);
    assert.equal(result.status, 202);
    assert.equal(s.provider.length, 1);
    assert.equal(count(s, "record_access_bancard_single_buy_result"), 3);
    assert.equal(count(s, "read_access_bancard_operation"), 3);
    assert.equal(s.durable.status, "DISPATCH_ADMITTED");
  });

  it("SV-TTL-HISTORY caller: original access_date and request hash survive retries and readback", async () => {
    const s = scenario();
    const rpc = s.dependencies.rpc!;
    const original = structuredClone(eventInput);
    const mutable = structuredClone(eventInput);
    let created = 0;
    const result = await createAccessBancardSingleBuy(mutable, { ...s.dependencies,
      rpc: async (name, args, signal) => {
        if (name === "create_access_bancard_checkout" && ++created === 1) {
          mutable.access_date = "2030-01-01";
          return sqlError("40001");
        }
        const result = await rpc(name, args, signal);
        if (name === "prepare_access_bancard_single_buy") throw new Error("Synthetic admission reply lost");
        return result;
      },
    });
    assert.equal(result.status, 200);
    assert.equal(s.provider.length, 1);
    const checkoutCall = s.calls.find((call) => call.name === "create_access_bancard_checkout")!;
    const readCall = s.calls.find((call) => call.name === "read_access_bancard_operation")!;
    assert.equal(checkoutCall.args.p_access_date, original.access_date);
    assert.equal(checkoutCall.args.p_request_hash, readCall.args.p_request_hash);
    function ordered(value: unknown): unknown {
      if (Array.isArray(value)) return value.map(ordered);
      if (value && typeof value === "object") return Object.fromEntries(
        Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, ordered(item)]),
      );
      return value;
    }
    const expectedPayload = { source_type: original.source_type, local_id: null, event_id: original.event_id,
      access_date: original.access_date, buyer: original.buyer, items: original.items };
    assert.equal(checkoutCall.args.p_request_hash, createHash("sha256").update(JSON.stringify(ordered(expectedPayload))).digest("hex"));
  });
});
