import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it, type TestContext } from "node:test";

import type { BancardConfirmInput } from "../schemas/bancardConfirm";
import type { AccessOrderEntriesEmailResult } from "./accessEmails";
import {
  confirmBancardAccessPayment,
  type BancardConfirmDependencies,
} from "./bancardConfirm";
import type { PaymentDbResponse, PaymentRpc } from "./bancardSingleBuy";

const PRIVATE_KEY = "private-key-test-sentinel";
const INVALID_GATE_VALUE = "raw-invalid-authority-test-sentinel";
const BUYER_EMAIL = "buyer-private@example.test";
const BUYER_NAME = "Buyer Private Name";
const ORDER_ID = "00000000-0000-4000-8000-000000000001";
const PAYMENT_ATTEMPT_ID = "00000000-0000-4000-8000-000000000002";
const PUBLIC_REF = "acc_00000000000000000000000000000001";

const APPROVED_CONFIRM_RESULT = {
  ok: true,
  status: "approved",
  idempotent: false,
  manual_review: false,
  order_id: ORDER_ID,
  payment_attempt_id: PAYMENT_ATTEMPT_ID,
  public_ref: PUBLIC_REF,
};

const ISSUED_RESULT = {
  ok: true,
  status: "issued",
  delivery_authority: "durable",
  authorization_id: "00000000-0000-4000-8000-000000000003",
  public_ref: PUBLIC_REF,
  expected_entries: 2,
  existing_entries_before: 0,
  inserted_entries: 2,
  total_entries: 2,
  idempotent: false,
};

const SENT_RESULT: AccessOrderEntriesEmailResult = {
  ok: true,
  status: "sent",
  entriesClaimed: 2,
  entriesSent: 2,
};

interface RpcStubResponse {
  data: unknown;
  error: { code?: string; message?: string } | null;
}

interface LogEntry {
  level: "info" | "warn" | "error";
  message: string;
  metadata?: Record<string, unknown>;
}

interface ScenarioOptions {
  includePrivateKey?: boolean;
  validToken?: boolean;
  legacyGate?: string;
  mutateLegacyGateDuringConfirm?: string;
  confirmResponse?: RpcStubResponse;
  issueResponse?: RpcStubResponse;
  loaderThrows?: boolean;
  senderThrows?: boolean;
  senderThrowMessage?: string;
  senderResult?: AccessOrderEntriesEmailResult;
}

interface ScenarioState {
  events: string[];
  rpcCalls: Array<{
    name: string;
    parameters: Record<string, unknown>;
  }>;
  senderLoaderCalls: number;
  senderCalls: number;
  senderInputs: Array<{ orderId: string; publicRef?: string | null }>;
  logs: LogEntry[];
}

function md5Hex(value: string): string {
  return createHash("md5").update(value).digest("hex");
}

function makeInput(validToken = true): BancardConfirmInput {
  const operation = {
    shop_process_id: "shop-process-test",
    amount: "125000.00",
    currency: "PYG" as const,
    response_code: "00",
    response: "S",
    response_details: "approved",
    extended_response_description: null,
    iva_amount: null,
    authorization_number: "authorization-test",
    ticket_number: "ticket-test",
    response_description: "approved",
    security_information: {
      buyer_email: BUYER_EMAIL,
      buyer_name: BUYER_NAME,
    },
    buyer_email: BUYER_EMAIL,
    buyer_name: BUYER_NAME,
  };
  const valid = md5Hex(
    `${PRIVATE_KEY}${operation.shop_process_id}confirm${operation.amount}${operation.currency}`,
  );

  return {
    operation: {
      ...operation,
      token: validToken ? valid : "0".repeat(32),
    },
  };
}

function createScenario(options: ScenarioOptions = {}): {
  input: BancardConfirmInput;
  dependencies: BancardConfirmDependencies;
  state: ScenarioState;
} {
  const input = makeInput(options.validToken !== false);
  const env: Record<string, string | undefined> = {};
  if (options.includePrivateKey !== false) {
    env.BANCARD_PRIVATE_KEY = PRIVATE_KEY;
  }
  if (options.legacyGate !== undefined) {
    env.ACCESS_LEGACY_DIRECT_EMAIL_ENABLED = options.legacyGate;
  }

  const state: ScenarioState = {
    events: [],
    rpcCalls: [],
    senderLoaderCalls: 0,
    senderCalls: 0,
    senderInputs: [],
    logs: [],
  };

  const logger: NonNullable<BancardConfirmDependencies["logger"]> = {
    info(message, metadata) {
      state.logs.push({ level: "info", message, metadata });
    },
    warn(message, metadata) {
      state.logs.push({ level: "warn", message, metadata });
    },
    error(message, metadata) {
      state.logs.push({ level: "error", message, metadata });
    },
  };

  const rpc: NonNullable<BancardConfirmDependencies["rpc"]> = async (
    name,
    parameters,
  ) => {
    state.events.push(name === "confirm_bancard_access_payment" ? "confirm" : name === "read_access_bancard_callback_state" ? "readback" : "issue");
    state.rpcCalls.push({ name, parameters });

    if (name === "read_access_bancard_callback_state") return { data: null, error: null };
    if (name === "confirm_bancard_access_payment") {
      if (options.mutateLegacyGateDuringConfirm !== undefined) {
        env.ACCESS_LEGACY_DIRECT_EMAIL_ENABLED =
          options.mutateLegacyGateDuringConfirm;
      }
      return (
        options.confirmResponse ?? {
          data: APPROVED_CONFIRM_RESULT,
          error: null,
        }
      );
    }

    return (
      options.issueResponse ?? {
        data: ISSUED_RESULT,
        error: null,
      }
    );
  };

  const loadLegacyEmailSender: NonNullable<
    BancardConfirmDependencies["loadLegacyEmailSender"]
  > = async () => {
    state.senderLoaderCalls += 1;
    state.events.push("loader");
    if (options.loaderThrows) {
      throw new Error(options.senderThrowMessage ?? "loader failed");
    }

    return async (senderInput) => {
      state.senderCalls += 1;
      state.events.push("sender");
      state.senderInputs.push(senderInput);
      if (options.senderThrows) {
        throw new Error(options.senderThrowMessage ?? "sender failed");
      }
      return options.senderResult ?? SENT_RESULT;
    };
  };

  return {
    input,
    dependencies: {
      env,
      rpc,
      logger,
      loadLegacyEmailSender,
    },
    state,
  };
}

async function runScenario(options: ScenarioOptions = {}) {
  const scenario = createScenario(options);
  const callbackResult = await confirmBancardAccessPayment(
    scenario.input,
    scenario.dependencies,
  );
  return { ...scenario, callbackResult };
}

function assertErrorResult(value: unknown, status: number): void {
  assert.deepEqual(value, {
    status,
    body: { status: "error" },
  });
}

function assertSuccessResult(value: unknown): void {
  assert.deepEqual(value, {
    status: 200,
    body: { status: "success" },
  });
}

function assertNoLegacyEmail(state: ScenarioState): void {
  assert.equal(state.senderLoaderCalls, 0);
  assert.equal(state.senderCalls, 0);
}

describe("confirmBancardAccessPayment legacy email authority gate", () => {
  it("rejects a missing private key before every dependency", async () => {
    const { callbackResult, state } = await runScenario({
      includePrivateKey: false,
    });

    assertErrorResult(callbackResult, 500);
    assert.equal(state.rpcCalls.length, 0);
    assertNoLegacyEmail(state);
  });

  it("preserves timing-safe token rejection before the authority gate", async () => {
    const { callbackResult, state } = await runScenario({
      validToken: false,
      legacyGate: INVALID_GATE_VALUE,
    });

    assertErrorResult(callbackResult, 401);
    assert.equal(state.rpcCalls.length, 0);
    assertNoLegacyEmail(state);
  });

  it("fails closed on an invalid legacy gate before the first RPC", async () => {
    const { callbackResult, state } = await runScenario({
      legacyGate: INVALID_GATE_VALUE,
    });

    assertErrorResult(callbackResult, 500);
    assert.equal(state.rpcCalls.length, 0);
    assertNoLegacyEmail(state);
    assert.deepEqual(state.logs.at(-1), {
      level: "error",
      message: "Bancard confirm legacy email authority configuration is invalid",
      metadata: {
        responseCode: "00",
        errorCode: "invalid_access_fulfillment_configuration",
        field: "ACCESS_LEGACY_DIRECT_EMAIL_ENABLED",
      },
    });
  });

  it("M051_F01_LEGACY_CALLBACK_DURABLE_MARKER: default-true uses durable delivery", async () => {
    const { callbackResult, state } = await runScenario();

    assertSuccessResult(callbackResult);
    assert.deepEqual(state.events, ["confirm", "issue"]);
    assert.equal(state.senderLoaderCalls, 0);
    assert.equal(state.senderCalls, 0);
    assert.deepEqual(state.senderInputs, []);
  });

  it("explicit-true retains durable delivery", async () => {
    const { callbackResult, state } = await runScenario({
      legacyGate: "true",
    });

    assertSuccessResult(callbackResult);
    assert.equal(state.senderLoaderCalls, 0);
    assert.equal(state.senderCalls, 0);
  });

  it("skips both loader and sender when the gate is false", async () => {
    const { callbackResult, state } = await runScenario({
      legacyGate: "false",
    });

    assertSuccessResult(callbackResult);
    assert.deepEqual(state.events, ["confirm", "issue"]);
    assert.equal(state.senderLoaderCalls, 0);
    assert.equal(state.senderCalls, 0);
    assert.ok(
      state.logs.some(
        (entry) =>
          entry.message
          === "Access Core entries issued; durable delivery required",
      ),
    );
  });

  it("reads and freezes the false gate before confirm mutates the env", async () => {
    const { callbackResult, state } = await runScenario({
      legacyGate: "false",
      mutateLegacyGateDuringConfirm: "true",
    });

    assertSuccessResult(callbackResult);
    assert.deepEqual(state.events, ["confirm", "issue"]);
    assertNoLegacyEmail(state);
  });

  it("does not issue or load email for rejected and manual-review results", async () => {
    for (const status of ["rejected", "manual_review"]) {
      const { callbackResult, state } = await runScenario({
        confirmResponse: {
          data: {
            ok: true,
            status,
            idempotent: false,
            manual_review: status === "manual_review",
            order_id: ORDER_ID, payment_attempt_id: PAYMENT_ATTEMPT_ID, public_ref: PUBLIC_REF,
          },
          error: null,
        },
      });

      assertSuccessResult(callbackResult);
      assert.deepEqual(state.events, ["confirm"]);
      assertNoLegacyEmail(state);
    }
  });

  it("does not load email after a confirm RPC error", async () => {
    const { callbackResult, state } = await runScenario({
      confirmResponse: {
        data: null,
        error: { code: "confirm_failed", message: BUYER_EMAIL },
      },
    });

    assertErrorResult(callbackResult, 500);
    assert.deepEqual(state.events, ["confirm", "readback"]);
    assertNoLegacyEmail(state);
  });

  it("does not load email after a malformed confirm response", async () => {
    const { callbackResult, state } = await runScenario({
      confirmResponse: { data: null, error: null },
    });

    assertErrorResult(callbackResult, 500);
    assert.deepEqual(state.events, ["confirm", "readback"]);
    assertNoLegacyEmail(state);
  });

  it("does not load email after an issue RPC error", async () => {
    const { callbackResult, state } = await runScenario({
      issueResponse: {
        data: null,
        error: { code: "22003", message: BUYER_NAME },
      },
    });

    assertErrorResult(callbackResult, 500);
    assert.deepEqual(state.events, ["confirm", "issue"]);
    assertNoLegacyEmail(state);
  });

  it("does not load email after a malformed issue response", async () => {
    const { callbackResult, state } = await runScenario({
      issueResponse: { data: null, error: null },
    });

    assertErrorResult(callbackResult, 500);
    assert.deepEqual(state.events, ["confirm", "issue", "issue"]);
    assertNoLegacyEmail(state);
  });

  it("requires approved identifiers before issuing or loading email", async () => {
    const { callbackResult, state } = await runScenario({
      confirmResponse: {
        data: {
          ok: true,
          status: "approved",
          public_ref: PUBLIC_REF,
        },
        error: null,
      },
    });

    assertErrorResult(callbackResult, 500);
    assert.deepEqual(state.events, ["confirm", "readback"]);
    assertNoLegacyEmail(state);
  });

  it("keeps a controlled sender failure non-blocking after issuance", async () => {
    const { callbackResult, state } = await runScenario({
      senderResult: {
        ok: false,
        status: "failed",
        entriesClaimed: 2,
        entriesSent: 0,
        errorCode: "email_send_failed",
      },
    });

    assertSuccessResult(callbackResult);
    assert.deepEqual(state.events, ["confirm", "issue"]);
    assert.ok(
      state.logs.some(
        (entry) =>
          entry.level === "info"
          && entry.message
            === "Access Core entries issued; durable delivery required",
      ),
    );
  });

  it("keeps a sender loader failure non-blocking after issuance", async () => {
    const { callbackResult, state } = await runScenario({
      loaderThrows: true,
    });

    assertSuccessResult(callbackResult);
    assert.deepEqual(state.events, ["confirm", "issue"]);
    assert.equal(state.senderLoaderCalls, 0);
    assert.equal(state.senderCalls, 0);
  });

  it("keeps a sender throw non-blocking after issuance", async () => {
    const { callbackResult, state } = await runScenario({
      senderThrows: true,
    });

    assertSuccessResult(callbackResult);
    assert.deepEqual(state.events, ["confirm", "issue"]);
    assert.equal(state.senderLoaderCalls, 0);
    assert.equal(state.senderCalls, 0);
  });

  it("never logs secrets, tokens, buyer PII, email, or raw invalid values", async () => {
    const invalid = await runScenario({
      legacyGate: INVALID_GATE_VALUE,
    });
    const sensitiveError =
      `${PRIVATE_KEY} ${invalid.input.operation.token} ${BUYER_NAME} ${BUYER_EMAIL}`;
    const senderFailure = await runScenario({
      senderThrows: true,
      senderThrowMessage: sensitiveError,
    });
    const issueFailure = await runScenario({
      issueResponse: {
        data: null,
        error: { code: "22003", message: sensitiveError },
      },
    });
    const serializedLogs = JSON.stringify([
      ...invalid.state.logs,
      ...senderFailure.state.logs,
      ...issueFailure.state.logs,
    ]);

    for (const forbidden of [
      PRIVATE_KEY,
      invalid.input.operation.token,
      BUYER_NAME,
      BUYER_EMAIL,
      INVALID_GATE_VALUE,
    ]) {
      assert.equal(serializedLogs.includes(forbidden), false);
    }
  });
});

// Supplemental subcases of PAY_RETRY_BUDGET,
// PAY_ABORTED_TX_AND_PERMANENT_ERRORS and REC_CALLBACK_PHASE_SEPARATION.
// These call the actual callback and shared payment phase runner.
describe("REC R3 focused corrections", () => {
  type Step = PaymentDbResponse | "unknown";
  interface ControlledWait {
    ms: number;
    release(elapsed?: number): void;
    cancel(): void;
  }
  const success = (data: unknown): PaymentDbResponse => ({ data, error: null });
  const rawError = (code: string): PaymentDbResponse => ({
    data: null,
    // Deliberately unrelated text: SQLSTATE alone determines this decision.
    error: { code, message: "Synthetic message is not a classification signal" },
  });
  const transientEnvelope = success({
    ok: false, retryable: true,
    error: { code: "concurrency_conflict", message: "Concurrency conflict" },
  });

  function controlled(t: TestContext, steps: Step[]) {
    const scenario = createScenario();
    const events: string[] = [];
    const calls: { name: string; at: number; args: Record<string, unknown> }[] = [];
    const queued: ControlledWait[] = [];
    const listeners: ((wait: ControlledWait) => void)[] = [];
    let time = 0;
    let recCalls = 0;
    const external = t.mock.method(globalThis, "fetch", async () => {
      throw new Error("External transport forbidden in REC test");
    });
    const rpc: PaymentRpc = async (name, args) => {
      calls.push({ name, at: time, args });
      if (name === "confirm_bancard_access_payment") {
        events.push("callback");
        return success(APPROVED_CONFIRM_RESULT);
      }
      assert.equal(name, "issue_access_entries_for_paid_order");
      events.push(`rec:${++recCalls}`);
      assert.deepEqual(args, { p_order_id: ORDER_ID, p_payment_attempt_id: PAYMENT_ATTEMPT_ID });
      const step = steps[recCalls - 1];
      assert.notEqual(step, undefined, "No unplanned mutating invocation");
      if (step === "unknown") throw new Error("Synthetic uncertain commit");
      return step;
    };
    const clock = {
      now: () => time,
      sleep(ms: number): Promise<void> {
        events.push(`wait:${ms}:start`);
        return new Promise((resolve, reject) => {
          const wait: ControlledWait = {
            ms,
            release(elapsed = ms) {
              time += elapsed;
              events.push(`wait:${ms}:end`);
              resolve();
            },
            cancel() {
              events.push(`wait:${ms}:cancel`);
              reject(new DOMException("Synthetic cancelled wait", "AbortError"));
            },
          };
          const listener = listeners.shift();
          if (listener) listener(wait); else queued.push(wait);
        });
      },
    };
    return {
      calls, events, scenario,
      get recCalls() { return recCalls; },
      run: () => confirmBancardAccessPayment(scenario.input, { ...scenario.dependencies, clock, rpc }),
      nextWait: (): Promise<ControlledWait> => new Promise((resolve) => {
        const wait = queued.shift();
        if (wait) resolve(wait); else listeners.push(resolve);
      }),
      assertIsolated() {
        assert.equal(calls.filter((c) => c.name === "confirm_bancard_access_payment").length, 1);
        assert.equal(external.mock.callCount(), 0);
        assertNoLegacyEmail(scenario.state);
        const rec = calls.filter((c) => c.name === "issue_access_entries_for_paid_order");
        for (const call of rec) {
          assert.ok(Object.isFrozen(call.args));
          assert.strictEqual(call.args, rec[0].args);
        }
      },
    };
  }

  it("42501 on first REC attempt stops after one mutation with no wait", async (t) => {
    const s = controlled(t, [rawError("42501")]);
    assertErrorResult(await s.run(), 500);
    assert.equal(s.recCalls, 1);
    assert.deepEqual(s.events, ["callback", "rec:1"]);
    s.assertIsolated();
  });

  for (const code of ["42501", "22003", "23514", "25P02", "55000"]) {
    it(`unknown REC then permanent ${code} stops after the second mutation`, async (t) => {
      const s = controlled(t, ["unknown", rawError(code)]);
      const result = s.run();
      const wait = await s.nextWait();
      assert.equal(wait.ms, 100);
      assert.equal(s.recCalls, 1);
      await Promise.resolve();
      assert.equal(s.recCalls, 1, "No RPC before the unresolved wait completes");
      wait.release();
      assertErrorResult(await result, 500);
      assert.equal(s.recCalls, 2);
      assert.deepEqual(s.events, ["callback", "rec:1", "wait:100:start", "wait:100:end", "rec:2"]);
      s.assertIsolated();
    });
  }

  for (const transient of ["55P03", "40001", "40P01", "concurrency_conflict"]) {
    it(`legitimate ${transient} retry followed by 42501 does not use a third attempt`, async (t) => {
      const s = controlled(t, [transient === "concurrency_conflict" ? transientEnvelope : rawError(transient), rawError("42501")]);
      const result = s.run();
      const wait = await s.nextWait();
      assert.equal(wait.ms, 100); assert.equal(s.recCalls, 1);
      wait.release();
      assertErrorResult(await result, 500);
      assert.equal(s.recCalls, 2);
      assert.deepEqual(s.events, ["callback", "rec:1", "wait:100:start", "wait:100:end", "rec:2"]);
      s.assertIsolated();
    });
  }

  for (const second of ["unknown", "55P03", "40001", "40P01", "concurrency_conflict"]) {
    it(`unknown REC then ${second} then success awaits both ordinal backoffs`, async (t) => {
      const step: Step = second === "unknown" ? "unknown" : second === "concurrency_conflict" ? transientEnvelope : rawError(second);
      const s = controlled(t, ["unknown", step, success(ISSUED_RESULT)]);
      const result = s.run();
      const first = await s.nextWait();
      assert.equal(first.ms, 100); assert.equal(s.recCalls, 1);
      await Promise.resolve(); assert.equal(s.recCalls, 1);
      first.release();
      const secondWait = await s.nextWait();
      assert.equal(secondWait.ms, 250); assert.equal(s.recCalls, 2);
      await Promise.resolve(); assert.equal(s.recCalls, 2);
      secondWait.release();
      assertSuccessResult(await result);
      assert.deepEqual(s.calls.filter((c) => c.name === "issue_access_entries_for_paid_order").map((c) => c.at), [0, 100, 350]);
      assert.deepEqual(s.events, ["callback", "rec:1", "wait:100:start", "wait:100:end", "rec:2", "wait:250:start", "wait:250:end", "rec:3"]);
      s.assertIsolated();
    });
  }

  it("initial success has no unnecessary wait or replay", async (t) => {
    const s = controlled(t, [success(ISSUED_RESULT)]);
    assertSuccessResult(await s.run());
    assert.deepEqual(s.events, ["callback", "rec:1"]);
    s.assertIsolated();
  });

  it("unknown outcomes exhaust one shared three-mutation budget", async (t) => {
    const s = controlled(t, ["unknown", "unknown", "unknown"]);
    const result = s.run();
    (await s.nextWait()).release();
    (await s.nextWait()).release();
    assertErrorResult(await result, 500);
    assert.equal(s.recCalls, 3);
    assert.deepEqual(s.events, ["callback", "rec:1", "wait:100:start", "wait:100:end", "rec:2", "wait:250:start", "wait:250:end", "rec:3"]);
    s.assertIsolated();
  });

  it("a delayed backoff consumes the original deadline instead of starting a new phase", async (t) => {
    const s = controlled(t, ["unknown"]);
    const result = s.run();
    const wait = await s.nextWait();
    assert.equal(wait.ms, 100); assert.equal(s.recCalls, 1);
    wait.release(6001); // A full 2000ms request no longer fits in the 8000ms phase.
    assertErrorResult(await result, 500);
    assert.equal(s.recCalls, 1);
    s.assertIsolated();
  });

  it("cancelled backoff stops without replay or a rollback assertion", async (t) => {
    const s = controlled(t, ["unknown"]);
    const result = s.run();
    (await s.nextWait()).cancel();
    assertErrorResult(await result, 500);
    assert.equal(s.recCalls, 1);
    assert.deepEqual(s.events, ["callback", "rec:1", "wait:100:start", "wait:100:cancel"]);
    s.assertIsolated();
  });

  it("a conclusive permanent REC envelope after an unknown result stops recovery", async (t) => {
    const s = controlled(t, ["unknown", success({ ok: false, retryable: false, error: { code: "internal_error", message: "Internal error" } })]);
    const result = s.run();
    (await s.nextWait()).release();
    assertErrorResult(await result, 500);
    assert.equal(s.recCalls, 2);
    s.assertIsolated();
  });

  it("a failed pure callback readback cannot authorize another mutation or REC", async (t) => {
    const scenario = createScenario();
    const calls: string[] = [];
    const external = t.mock.method(globalThis, "fetch", async () => { throw new Error("External transport forbidden"); });
    const result = await confirmBancardAccessPayment(scenario.input, { ...scenario.dependencies,
      clock: { now: () => 0, sleep: async () => assert.fail("No mutation may be scheduled from a failed read") },
      rpc: async (name, args) => {
        calls.push(name);
        if (name === "confirm_bancard_access_payment") throw new Error("Synthetic uncertain callback commit");
        assert.equal(name, "read_access_bancard_callback_state");
        assert.equal(args.p_provider_attempt_ref, scenario.input.operation.shop_process_id);
        return rawError("42501");
      },
    });
    assertErrorResult(result, 503);
    assert.deepEqual(calls, ["confirm_bancard_access_payment", ...Array<string>(3).fill("read_access_bancard_callback_state")]);
    assert.equal(external.mock.callCount(), 0); assertNoLegacyEmail(scenario.state);
  });
});

describe("M051 callback phases", () => {
  function setup(handler: PaymentRpc) {
    const scenario = createScenario();
    const calls: { name: string; args: Record<string, unknown>; signal: AbortSignal }[] = [];
    const sleeps: number[] = [];
    let time = 0;
    return { scenario, calls, sleeps,
      run: () => confirmBancardAccessPayment(scenario.input, { ...scenario.dependencies,
        clock: { now: () => time, sleep: async (ms) => { sleeps.push(ms); time += ms; } },
        rpc: async (name, args, signal) => { calls.push({ name, args, signal }); return handler(name, args, signal); },
      }),
    };
  }
  const success = (data: unknown): PaymentDbResponse => ({ data, error: null });
  const rollback = (code: string): PaymentDbResponse => ({ data: null, error: { code } });
  function readback(status: string, args: Record<string, unknown>): PaymentDbResponse {
    return success({ ok: true, status, idempotent: true, checkout_id: null, order_id: ORDER_ID,
      payment_attempt_id: PAYMENT_ATTEMPT_ID, dispatch_id: null, provider_attempt_ref: args.p_provider_attempt_ref,
      checkout: null, public_result: null, error: null });
  }
  for (const code of ["55P03", "40001", "40P01", "concurrency_conflict"]) {
    it(`M051_F01_CALLBACK_DB_RETRY: ${code} preserves all ten inputs and received_at`, async () => {
      let attempts = 0;
      const s = setup(async (name) => {
        if (name === "issue_access_entries_for_paid_order") return success(ISSUED_RESULT);
        assert.equal(name, "confirm_bancard_access_payment");
        attempts++;
        if (attempts === 1) {
          s.scenario.input.operation.amount = "999999.00";
          return code === "concurrency_conflict" ? success({ ok: false, retryable: true, error: { code, message: "Concurrency conflict" } }) : rollback(code);
        }
        return success(APPROVED_CONFIRM_RESULT);
      });
      assertSuccessResult(await s.run()); assert.equal(attempts, 2); assert.deepEqual(s.sleeps, [100]);
      assert.strictEqual(s.calls[0].args, s.calls[1].args); assert.equal(Object.keys(s.calls[0].args).length, 10);
      assert.equal(s.calls[0].args.p_amount, "125000.00");
      assert.ok(Object.isFrozen(s.calls[0].args)); assert.ok(Object.isFrozen(s.calls[0].args.p_callback_payload));
      assert.deepEqual(s.calls.map((c) => c.name), ["confirm_bancard_access_payment", "confirm_bancard_access_payment", "issue_access_entries_for_paid_order"]);
      assertNoLegacyEmail(s.scenario.state);
    });
  }
  it("M051_F01_CALLBACK_UNKNOWN_READBACK: only correlated terminal proof permits continuation", async () => {
    const s = setup(async (name, args) => {
      if (name === "confirm_bancard_access_payment") throw new Error("Synthetic lost reply");
      if (name === "read_access_bancard_callback_state") return readback("MATCHING_CURRENT_TERMINAL_STATE", args);
      assert.equal(name, "issue_access_entries_for_paid_order"); return success(ISSUED_RESULT);
    });
    assertSuccessResult(await s.run());
    assert.deepEqual(s.calls.map((c) => c.name), ["confirm_bancard_access_payment", "read_access_bancard_callback_state", "issue_access_entries_for_paid_order"]);
    assert.deepEqual(s.calls[0].args.p_callback_payload, s.calls[1].args.p_frozen_callback);
    assert.equal(s.calls[1].args.p_provider_attempt_ref, s.scenario.input.operation.shop_process_id);
    assertNoLegacyEmail(s.scenario.state);
  });
  for (const status of ["MATCHING_PERSISTED_OBSERVATION", "UNPROVEN", "NOT_FOUND"]) {
    it(`M051_F01_CALLBACK_PERSISTENCE_EXHAUSTION: ${status} cannot be coerced to approved`, async () => {
      const s = setup(async (name, args) => {
        if (name === "confirm_bancard_access_payment") throw new Error("Synthetic lost reply");
        assert.equal(name, "read_access_bancard_callback_state"); return readback(status, args);
      });
      assertErrorResult(await s.run(), 503);
      assert.equal(s.calls.filter((c) => c.name === "confirm_bancard_access_payment").length, 3);
      assert.equal(s.calls.filter((c) => c.name === "read_access_bancard_callback_state").length, 3);
      assertNoLegacyEmail(s.scenario.state);
    });
  }
  it("M051_F01_REC_CALLBACK_PHASE_SEPARATION: retry REC without replaying confirmed callback", async () => {
    let rec = 0;
    const s = setup(async (name) => {
      if (name === "confirm_bancard_access_payment") return success(APPROVED_CONFIRM_RESULT);
      assert.equal(name, "issue_access_entries_for_paid_order"); rec++;
      return rec < 3 ? rollback("40001") : success(ISSUED_RESULT);
    });
    assertSuccessResult(await s.run()); assert.equal(rec, 3);
    assert.equal(s.calls.filter((c) => c.name === "confirm_bancard_access_payment").length, 1);
    assert.strictEqual(s.calls[1].args, s.calls[3].args); assertNoLegacyEmail(s.scenario.state);
  });
  it("REC uncertain replay counts against the same three mutation attempts", async () => {
    let rec = 0;
    const s = setup(async (name) => {
      if (name === "confirm_bancard_access_payment") return success(APPROVED_CONFIRM_RESULT);
      assert.equal(name, "issue_access_entries_for_paid_order"); rec++; throw new Error("Synthetic REC lost reply");
    });
    assertErrorResult(await s.run(), 500); assert.equal(rec, 3); assertNoLegacyEmail(s.scenario.state);
  });
  it("M051_F01_LEGACY_CALLBACK_MISSING_MARKER: missing, malformed, and wrong-authority markers reject", async () => {
    const { delivery_authority: _authority, authorization_id: _id, ...missing } = ISSUED_RESULT;
    for (const data of [missing, { ...ISSUED_RESULT, delivery_authority: "legacy" }, { ...ISSUED_RESULT, authorization_id: null }, { ...ISSUED_RESULT, authorization_id: "bad" }]) {
      const s = setup(async (name) => success(name === "confirm_bancard_access_payment" ? APPROVED_CONFIRM_RESULT : data));
      assertErrorResult(await s.run(), 500); assertNoLegacyEmail(s.scenario.state);
    }
  });
  it("M051_F01_EVID_19_COMMON_GATE_EQUIVALENCE / CONFLICT_REPLAY_NO_REACTIVATION: denied REC stops at payment gate", async () => {
    const s = setup(async (name) => success(name === "confirm_bancard_access_payment" ? APPROVED_CONFIRM_RESULT
      : { ok: false, retryable: false, error: { code: "payment_ineligible", message: "Payment is ineligible" } }));
    assertErrorResult(await s.run(), 500); assert.equal(s.calls.length, 2); assertNoLegacyEmail(s.scenario.state);
  });
});
