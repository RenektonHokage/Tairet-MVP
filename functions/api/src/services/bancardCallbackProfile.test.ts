import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { bindBancardCallbackCall, permitsNewBancardCheckout } from "./bancardCallbackProfile";
import { confirmBancardAccessPayment } from "./bancardConfirm";
import { createAccessBancardSingleBuy, type PaymentRpc } from "./bancardSingleBuy";
import { bancardConfirmSchema } from "../schemas/bancardConfirm";

const old = Object.freeze({
  BANCARD_CALLBACK_PROFILE: "historical_staging", BANCARD_ENVIRONMENT: "staging",
  BANCARD_BASE_URL: "https://vpos.infonet.com.py:8888", BANCARD_PUBLIC_KEY: "fixture-merchant-legacy",
  BANCARD_PRIVATE_KEY: "fixture-verifier-legacy", ACCESS_LEGACY_DIRECT_EMAIL_ENABLED: "false",
});
const current = Object.freeze({
  BANCARD_CALLBACK_PROFILE: "commercial_production", BANCARD_ENVIRONMENT: "production",
  BANCARD_BASE_URL: "https://vpos.infonet.com.py", BANCARD_PUBLIC_KEY: "fixture-merchant-commercial",
  BANCARD_PRIVATE_KEY: "fixture-verifier-commercial", ACCESS_LEGACY_DIRECT_EMAIL_ENABLED: "false",
});

test("legacy configuration remains compatible and only bound commercial ingress admits new checkouts", async () => {
  assert.equal(permitsNewBancardCheckout({}), true);
  assert.equal(permitsNewBancardCheckout(old), false);
  assert.equal(permitsNewBancardCheckout(current), true);
  let calls = 0;
  const blocked = await createAccessBancardSingleBuy({} as never, {
    env: old, rpc: async () => { calls++; throw new Error("unexpected RPC"); },
  });
  assert.equal(blocked.status, 503);
  assert.equal(calls, 0);
  for (const bad of [{ ...current, BANCARD_ENVIRONMENT: "staging" }, { ...current, BANCARD_BASE_URL: old.BANCARD_BASE_URL },
    { ...current, BANCARD_CALLBACK_PROFILE: "" }, { ...current, BANCARD_PRIVATE_KEY: "" }]) {
    assert.equal(permitsNewBancardCheckout(bad), false);
    assert.equal(bindBancardCallbackCall("confirm_bancard_access_payment", {}, bad), null);
  }
});

test("the canonical verifier accepts only the key of its ingress before any financial RPC", async () => {
  const quiet = { info() {}, warn() {}, error() {} };
  for (const ingress of [old, current]) {
    for (const signer of [old, current]) {
      const ref = "740000001";
      const token = createHash("md5").update(signer.BANCARD_PRIVATE_KEY + ref + "confirm7000.00PYG").digest("hex");
      const input = bancardConfirmSchema.parse({ operation: {
        shop_process_id: ref, amount: "7000.00", currency: "PYG", token, response: "N", response_code: "05",
      } });
      let calls = 0;
      const rpc: PaymentRpc = async (name, args) => {
        const call = bindBancardCallbackCall(name, args, ingress);
        assert.equal(call?.name, "process_bound_access_bancard_callback");
        assert.equal(call.parameters.p_environment, ingress.BANCARD_ENVIRONMENT);
        assert.equal(call.parameters.p_readback, false);
        assert.equal(call.parameters.p_merchant_sha256, createHash("sha256").update(ingress.BANCARD_PUBLIC_KEY).digest("hex"));
        const frozen = call.parameters.p_callback as Record<string, unknown>;
        assert.equal(frozen.shop_process_id, ref);
        assert.equal("token" in frozen, false);
        calls++;
        return { data: { ok: true, status: "rejected", idempotent: false, manual_review: false,
          order_id: "00000000-0000-4000-8000-000000000101", payment_attempt_id: "00000000-0000-4000-8000-000000000102",
          public_ref: "acc_fixture" }, error: null };
      };
      const result = await confirmBancardAccessPayment(input, { env: ingress, rpc, logger: quiet });
      assert.equal(calls, signer === ingress ? 1 : 0);
      assert.equal(result.status, signer === ingress ? 200 : 401);
    }
  }
});

test("lost-response readback uses the same bound authority and keeps the single-profile transport intact", () => {
  const frozen = { shop_process_id: "740000001" };
  const args = { p_provider_attempt_ref: frozen.shop_process_id, p_frozen_callback: frozen };
  const bound = bindBancardCallbackCall("read_access_bancard_callback_state", args, old);
  assert.equal(bound?.name, "process_bound_access_bancard_callback");
  assert.equal(bound.parameters.p_readback, true);
  assert.equal(bound.parameters.p_callback, frozen);
  assert.equal(bound.parameters.p_environment, "staging");
  assert.deepEqual(bindBancardCallbackCall("read_access_bancard_callback_state", args, {}), {
    name: "read_access_bancard_callback_state", parameters: args,
  });
  assert.deepEqual(bindBancardCallbackCall("issue_access_entries_for_paid_order", {}, current), {
    name: "issue_access_entries_for_paid_order", parameters: {},
  });
});
