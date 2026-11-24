import type { SupabaseClient } from "@supabase/supabase-js";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ACCESS_FULFILLMENT_RPC,
  type AccessFulfillmentAuthorization,
  parseAccessFulfillmentAuthorization,
  accessFulfillmentAuthorizationsEqual,
  accessFulfillmentEpochsEqual,
  parseReconcileAuthorizedFulfillmentResponse,
  type AccessEmailPreclaimTerminalFailureErrorCode,
  type AccessFulfillmentRpcName,
  type AccessFulfillmentRpcTransport,
  type AccessFulfillmentRpcTransportRequest,
  type AccessFulfillmentRpcTransportResult,
  type AdmitEmailDeliveryInput,
  type RecordEmailAdmittedOutcomeInput,
  createAccessFulfillmentClient,
  isCorrelatedEmailDeliveryProcessingResponse,
  isF01EmailDeliveryProcessingResponse,
  parseEmailDeliveryAdmissionResponse,
  parseEmailAdmittedOutcomeResponse,
  parseEmailDeliveryClaimResponse,
  parseEmailDeliveryOutcomeResponse,
  parseEmailPreclaimTerminalFailureResponse,
  parseFulfillmentBatchResponse,
  parseFulfillmentLeaseReleaseResponse,
  parseIssueAccessEntriesResponse,
  parseReconcileFulfillmentResponse,
} from "./accessFulfillment";

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const PAYMENT_ATTEMPT_ID = "22222222-2222-4222-8222-222222222222";
const LEASE_TOKEN = "33333333-3333-4333-8333-333333333333";
const DELIVERY_ATTEMPT_ID = "44444444-4444-4444-8444-444444444444";
const ENTRY_ID_A = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const ENTRY_ID_B = "00000000-0000-4000-8000-000000000000";
const ENTRY_SNAPSHOT_HASH = "a".repeat(64);
const REQUEST_PAYLOAD_HASH = "b".repeat(64);
const ADMISSION_ID = "55555555-5555-4555-8555-555555555555";
const AUTHORIZATION_ID = "66666666-6666-4666-8666-666666666666";

const PRECLAIM_TERMINAL_FAILURE_ERROR_CODES = [
  "order_invalid",
  "order_items_invalid",
  "entries_not_found",
  "entries_invalid",
  "entry_count_mismatch",
  "entry_not_deliverable",
  "source_invalid",
  "invalid_recipient",
] as const satisfies readonly AccessEmailPreclaimTerminalFailureErrorCode[];

const EMAIL_PRECLAIM_TERMINAL_FRESH = {
  ok: true,
  status: "manual_review",
  terminal: true,
  order_id: ORDER_ID,
  generation: 1,
  epoch: 7,
  error_code: "invalid_recipient",
  idempotent: false,
};

const PRECLAIM_BUSINESS_ERROR = {
  ok: false,
  error: {
    code: "invalid_request",
    message: "Invalid request",
  },
};

const BUSINESS_ERROR = {
  ok: false,
  error: {
    code: "future_business_code",
    message: "A safe business error",
  },
};

type ServiceRoleClientIsCompatible = SupabaseClient extends AccessFulfillmentRpcTransport
  ? true
  : false;
const SERVICE_ROLE_CLIENT_IS_COMPATIBLE: ServiceRoleClientIsCompatible = true;

const BATCH_SUCCESS = {
  ok: true,
  claimed_count: 1,
  idempotent: false,
  items: [
    {
      order_id: ORDER_ID,
      approved_payment_attempt_id: PAYMENT_ATTEMPT_ID,
      work_type: "issuance",
      issuance_status: "pending",
      email_status: "pending",
      expected_entries: 2,
      issued_entries: 0,
      email_generation: 1,
      reconcile_lease_epoch: 7,
    },
  ],
};

const RECONCILE_SUCCESS = {
  ok: true,
  status: "issued",
  order_id: ORDER_ID,
  payment_attempt_id: PAYMENT_ATTEMPT_ID,
  public_ref: "ACCESS-001",
  expected_entries: 2,
  existing_entries_before: 1,
  inserted_entries: 1,
  total_entries: 2,
  idempotent: false,
};

const EMAIL_CLAIM_PROCESSING = {
  ok: true,
  status: "processing",
  order_id: ORDER_ID,
  delivery_attempt_id: DELIVERY_ATTEMPT_ID,
  generation: 1,
  provider: "resend",
  idempotency_key: `access-email-delivery/${DELIVERY_ATTEMPT_ID}`,
  entry_ids: [ENTRY_ID_A, ENTRY_ID_B],
  entry_snapshot_hash: ENTRY_SNAPSHOT_HASH,
  template_version: "access-v1",
  epoch: 7,
  idempotent: false,
};

const EMAIL_CLAIM_CORRELATED_PROCESSING = {
  ...EMAIL_CLAIM_PROCESSING,
  entry_count: 2,
  request_payload_hash: REQUEST_PAYLOAD_HASH,
  idempotency_remaining_ms: 60_000,
};

const EMAIL_CLAIM_F01_PROCESSING = {
  ...EMAIL_CLAIM_CORRELATED_PROCESSING,
  provider_call_ordinal: 1,
};

const ADMISSION_INPUT: AdmitEmailDeliveryInput = {
  admissionId: ADMISSION_ID,
  orderId: ORDER_ID,
  deliveryAttemptId: DELIVERY_ATTEMPT_ID,
  providerCallOrdinal: 1,
  generation: 1,
  reconcileLeaseToken: LEASE_TOKEN,
  reconcileLeaseEpoch: "7",
  requestPayloadHash: REQUEST_PAYLOAD_HASH,
  idempotencyKey: `access-email-delivery/${DELIVERY_ATTEMPT_ID}`,
};

const ADMISSION_SUCCESS = {
  ok: true,
  status: "ADMITTED",
  admission_id: ADMISSION_ID,
  order_id: ORDER_ID,
  delivery_attempt_id: DELIVERY_ATTEMPT_ID,
  provider_call_ordinal: 1,
  generation: 1,
  authorization_id: AUTHORIZATION_ID,
  authorized_item_set_revision: "0",
  payment_evidence_revision: "3",
  epoch: "7",
  request_payload_hash: REQUEST_PAYLOAD_HASH,
  idempotency_key: `access-email-delivery/${DELIVERY_ATTEMPT_ID}`,
  decision_code: null,
  idempotency_remaining_ms: 60_000,
  lease_remaining_ms: 30_000,
  idempotent: false,
};

const RECEIPT_INPUT: RecordEmailAdmittedOutcomeInput = {
  admissionId: ADMISSION_ID,
  orderId: ORDER_ID,
  deliveryAttemptId: DELIVERY_ATTEMPT_ID,
  reconcileLeaseToken: LEASE_TOKEN,
  reconcileLeaseEpoch: "7",
  outcome: "accepted",
  providerMessageId: "provider-message-synthetic",
  errorCode: null,
  retryAfterSeconds: null,
};

const ACCEPTED_SETTLEMENT = {
  ok: true,
  status: "accepted",
  accepted: true,
  manual_review: false,
  order_id: ORDER_ID,
  delivery_attempt_id: DELIVERY_ATTEMPT_ID,
  idempotent: false,
};

const RECEIPT_SUCCESS = {
  ok: true,
  status: "SETTLED",
  admission_id: ADMISSION_ID,
  order_id: ORDER_ID,
  delivery_attempt_id: DELIVERY_ATTEMPT_ID,
  outcome: "accepted",
  idempotent: false,
  settlement: ACCEPTED_SETTLEMENT,
};

function assertMalformedEmailClaim(input: unknown): void {
  assert.equal(
    parseEmailDeliveryClaimResponse(input).kind,
    "malformed_response",
  );
}

interface RecordedRpcCall {
  name: AccessFulfillmentRpcName;
  parameters: Readonly<Record<string, unknown>>;
}

function createRpcRequest(
  result: PromiseLike<AccessFulfillmentRpcTransportResult>,
  onSignal: (signal: AbortSignal) => void,
): AccessFulfillmentRpcTransportRequest {
  const promise = Promise.resolve(result);

  return {
    abortSignal(signal) {
      onSignal(signal);
      return this;
    },
    then(onfulfilled, onrejected) {
      return promise.then(onfulfilled, onrejected);
    },
  };
}

class QueueTransport implements AccessFulfillmentRpcTransport {
  readonly calls: RecordedRpcCall[] = [];
  readonly signals: Array<AbortSignal | undefined> = [];

  constructor(private readonly results: AccessFulfillmentRpcTransportResult[]) {}

  rpc(
    name: AccessFulfillmentRpcName,
    parameters: Readonly<Record<string, unknown>>,
  ): AccessFulfillmentRpcTransportRequest {
    const callIndex = this.calls.length;
    this.calls.push({ name, parameters });
    this.signals.push(undefined);
    const result = this.results.shift();
    if (!result) {
      throw new Error("Mock response queue exhausted");
    }

    return createRpcRequest(Promise.resolve(result), (signal) => {
      this.signals[callIndex] = signal;
    });
  }
}

describe("access fulfillment response parsers", () => {
  it("matches fresh, replayed, and empty batch idempotency semantics", () => {
    const freshNonEmpty = parseFulfillmentBatchResponse(BATCH_SUCCESS);
    assert.equal(freshNonEmpty.kind, "success");
    if (freshNonEmpty.kind !== "success") {
      assert.fail("expected a successful batch");
    }
    assert.equal(freshNonEmpty.response.items[0]?.work_type, "issuance");

    const lostResponseReplay = parseFulfillmentBatchResponse({
      ...BATCH_SUCCESS,
      idempotent: true,
    });
    assert.equal(lostResponseReplay.kind, "success");

    const freshEmpty = parseFulfillmentBatchResponse({
      ok: true,
      claimed_count: 0,
      idempotent: false,
      items: [],
    });
    assert.equal(freshEmpty.kind, "success");

    const invalidEmptyReplay = parseFulfillmentBatchResponse({
      ok: true,
      claimed_count: 0,
      idempotent: true,
      items: [],
    });
    assert.equal(invalidEmptyReplay.kind, "malformed_response");

    const countMismatch = parseFulfillmentBatchResponse({
      ...BATCH_SUCCESS,
      claimed_count: 2,
    });
    assert.equal(countMismatch.kind, "malformed_response");

    const partial = parseFulfillmentBatchResponse({
      ok: true,
      claimed_count: 1,
      idempotent: false,
    });
    assert.equal(partial.kind, "malformed_response");
    if (partial.kind !== "malformed_response") {
      assert.fail("expected a malformed batch");
    }
    assert.equal(partial.rpc, ACCESS_FULFILLMENT_RPC.claimBatch);
    assert.equal(partial.field.length > 0, true);
    assert.equal(partial.reason.length > 0, true);
  });

  it("preserves unknown business codes and stale lease context", () => {
    const future = parseFulfillmentBatchResponse(BUSINESS_ERROR);
    assert.equal(future.kind, "business_error");
    if (future.kind !== "business_error") {
      assert.fail("expected a business error");
    }
    assert.equal(future.response.error.code, "future_business_code");

    const stale = parseReconcileFulfillmentResponse({
      ok: false,
      retryable: true,
      order_id: ORDER_ID,
      payment_attempt_id: PAYMENT_ATTEMPT_ID,
      error: {
        code: "stale_lease",
        message: "The lease is stale",
      },
    });
    assert.equal(stale.kind, "business_error");
    if (stale.kind !== "business_error") {
      assert.fail("expected a stale-lease business error");
    }
    assert.equal(stale.response.retryable, true);
    assert.equal(stale.response.order_id, ORDER_ID);
    assert.equal(stale.response.error.code, "stale_lease");
  });

  it("parses both reconciliation RPCs and distinguishes unknown status", () => {
    const reconcile = parseReconcileFulfillmentResponse(RECONCILE_SUCCESS);
    const issue = parseIssueAccessEntriesResponse(RECONCILE_SUCCESS);
    assert.equal(reconcile.kind, "success");
    assert.equal(issue.kind, "success");
    assert.equal(reconcile.rpc, ACCESS_FULFILLMENT_RPC.reconcile);
    assert.equal(issue.rpc, ACCESS_FULFILLMENT_RPC.issueEntries);

    const unknown = parseReconcileFulfillmentResponse({
      ...RECONCILE_SUCCESS,
      status: "future_status",
    });
    assert.deepEqual(unknown, {
      kind: "unknown_status",
      rpc: ACCESS_FULFILLMENT_RPC.reconcile,
      field: "status",
      status: "future_status",
    });
  });

  it("validates processing claim provider, snapshot, entry order, and exact fields", () => {
    const processing = parseEmailDeliveryClaimResponse(EMAIL_CLAIM_PROCESSING);
    assert.equal(processing.kind, "success");
    if (processing.kind !== "success" || processing.response.status !== "processing") {
      assert.fail("expected a processing claim");
    }
    assert.deepEqual(processing.response.entry_ids, [ENTRY_ID_A, ENTRY_ID_B]);

    const duplicate = parseEmailDeliveryClaimResponse({
      ...EMAIL_CLAIM_PROCESSING,
      entry_ids: [ENTRY_ID_A, ENTRY_ID_A],
    });
    assert.equal(duplicate.kind, "malformed_response");

    const invented = parseEmailDeliveryClaimResponse({
      ...EMAIL_CLAIM_PROCESSING,
      provider_call_count: 1,
    });
    assert.equal(invented.kind, "malformed_response");

    const unsupportedProvider = parseEmailDeliveryClaimResponse({
      ...EMAIL_CLAIM_PROCESSING,
      provider: "provider-neutral",
    });
    assert.equal(unsupportedProvider.kind, "malformed_response");

    const invalidSnapshotHash = parseEmailDeliveryClaimResponse({
      ...EMAIL_CLAIM_PROCESSING,
      entry_snapshot_hash: "sha256:snapshot",
    });
    assert.equal(invalidSnapshotHash.kind, "malformed_response");
  });

  it("parses fresh, replayed, and reclaimed correlated processing responses", () => {
    const cases = [
      {
        name: "fresh",
        response: EMAIL_CLAIM_CORRELATED_PROCESSING,
        expectedIdempotent: false,
      },
      {
        name: "replay",
        response: {
          ...EMAIL_CLAIM_CORRELATED_PROCESSING,
          idempotency_remaining_ms: 59_000,
          idempotent: true,
        },
        expectedIdempotent: true,
      },
      {
        name: "ambiguous reclaim",
        response: {
          ...EMAIL_CLAIM_CORRELATED_PROCESSING,
          idempotency_remaining_ms: 58_000,
          idempotent: false,
        },
        expectedIdempotent: false,
      },
    ];

    const expectedFields = [
      "delivery_attempt_id",
      "entry_count",
      "entry_ids",
      "entry_snapshot_hash",
      "epoch",
      "generation",
      "idempotency_key",
      "idempotency_remaining_ms",
      "idempotent",
      "ok",
      "order_id",
      "provider",
      "request_payload_hash",
      "status",
      "template_version",
    ];

    for (const testCase of cases) {
      const parsed = parseEmailDeliveryClaimResponse(testCase.response);
      assert.equal(parsed.kind, "success", testCase.name);
      if (parsed.kind !== "success" || parsed.response.status !== "processing") {
        assert.fail(`expected correlated processing for ${testCase.name}`);
      }
      assert.equal(isCorrelatedEmailDeliveryProcessingResponse(parsed.response), true);
      if (!isCorrelatedEmailDeliveryProcessingResponse(parsed.response)) {
        assert.fail(`expected correlated type guard for ${testCase.name}`);
      }
      assert.deepEqual(Object.keys(parsed.response).sort(), expectedFields);
      assert.deepEqual(parsed.response.entry_ids, [ENTRY_ID_A, ENTRY_ID_B]);
      assert.equal(parsed.response.entry_count, 2);
      assert.equal(parsed.response.request_payload_hash, REQUEST_PAYLOAD_HASH);
      assert.equal(parsed.response.idempotent, testCase.expectedIdempotent);
    }
  });

  it("keeps complete legacy processing compatible without granting correlated evidence", () => {
    const parsed = parseEmailDeliveryClaimResponse(EMAIL_CLAIM_PROCESSING);
    assert.equal(parsed.kind, "success");
    if (parsed.kind !== "success" || parsed.response.status !== "processing") {
      assert.fail("expected legacy processing");
    }
    assert.equal(isCorrelatedEmailDeliveryProcessingResponse(parsed.response), false);
    assert.equal("entry_count" in parsed.response, false);
    assert.equal("request_payload_hash" in parsed.response, false);
    assert.equal("idempotency_remaining_ms" in parsed.response, false);
  });

  it("rejects every partial correlated processing field combination", () => {
    const partialFields = [
      { entry_count: 2 },
      { request_payload_hash: REQUEST_PAYLOAD_HASH },
      { idempotency_remaining_ms: 60_000 },
      { entry_count: 2, request_payload_hash: REQUEST_PAYLOAD_HASH },
      { entry_count: 2, idempotency_remaining_ms: 60_000 },
      {
        request_payload_hash: REQUEST_PAYLOAD_HASH,
        idempotency_remaining_ms: 60_000,
      },
    ];

    for (const fields of partialFields) {
      assertMalformedEmailClaim({ ...EMAIL_CLAIM_PROCESSING, ...fields });
    }

    assertMalformedEmailClaim({
      ...EMAIL_CLAIM_CORRELATED_PROCESSING,
      unexpected: true,
    });
  });

  it("validates correlated entry count and entry IDs strictly", () => {
    const invalidCounts = [
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
      1,
    ];
    for (const entryCount of invalidCounts) {
      assertMalformedEmailClaim({
        ...EMAIL_CLAIM_CORRELATED_PROCESSING,
        entry_count: entryCount,
      });
    }

    const invalidEntrySets = [
      [],
      [ENTRY_ID_A, "not-a-uuid"],
      [ENTRY_ID_A, ENTRY_ID_A],
    ];
    for (const entryIds of invalidEntrySets) {
      assertMalformedEmailClaim({
        ...EMAIL_CLAIM_CORRELATED_PROCESSING,
        entry_ids: entryIds,
      });
    }
  });

  it("requires lowercase 64-character hexadecimal correlation hashes", () => {
    const invalidHashes: unknown[] = [
      "A".repeat(64),
      "g".repeat(64),
      "a".repeat(63),
      "a".repeat(65),
      "",
      null,
    ];

    for (const field of ["entry_snapshot_hash", "request_payload_hash"] as const) {
      for (const value of invalidHashes) {
        assertMalformedEmailClaim({
          ...EMAIL_CLAIM_CORRELATED_PROCESSING,
          [field]: value,
        });
      }
    }
  });

  it("requires the correlated idempotency key to name the delivery attempt", () => {
    const exact = parseEmailDeliveryClaimResponse(EMAIL_CLAIM_CORRELATED_PROCESSING);
    assert.equal(exact.kind, "success");

    const invalidKeys = [
      "access-email-delivery/55555555-5555-4555-8555-555555555555",
      "access/order/generation/1",
      "",
      `email-delivery/${DELIVERY_ATTEMPT_ID}`,
    ];
    for (const idempotencyKey of invalidKeys) {
      assertMalformedEmailClaim({
        ...EMAIL_CLAIM_CORRELATED_PROCESSING,
        idempotency_key: idempotencyKey,
      });
    }
  });

  it("accepts only non-negative safe integer idempotency remaining durations", () => {
    for (const remaining of [0, 1, 42_000, Number.MAX_SAFE_INTEGER]) {
      const parsed = parseEmailDeliveryClaimResponse({
        ...EMAIL_CLAIM_CORRELATED_PROCESSING,
        idempotency_remaining_ms: remaining,
      });
      assert.equal(parsed.kind, "success");
    }

    for (const remaining of [
      -1,
      1.5,
      Number.MAX_SAFE_INTEGER + 1,
      "1000",
      null,
    ]) {
      assertMalformedEmailClaim({
        ...EMAIL_CLAIM_CORRELATED_PROCESSING,
        idempotency_remaining_ms: remaining,
      });
    }
  });

  it("rejects forbidden correlated processing fields and providers", () => {
    const forbiddenExtras = [
      { provider_call_count: 1 },
      { idempotency_expires_at: "2026-07-18T12:00:00Z" },
      { database_now: "2026-07-18T12:00:00Z" },
    ];
    for (const fields of forbiddenExtras) {
      assertMalformedEmailClaim({
        ...EMAIL_CLAIM_CORRELATED_PROCESSING,
        ...fields,
      });
    }

    assertMalformedEmailClaim({
      ...EMAIL_CLAIM_CORRELATED_PROCESSING,
      provider: "provider-neutral",
    });
  });

  it("parses skipped claims and reports unknown claim status separately", () => {
    const skipped = parseEmailDeliveryClaimResponse({
      ok: true,
      status: "skipped_sent",
      order_id: ORDER_ID,
      generation: 1,
      epoch: 7,
      idempotent: true,
    });
    assert.equal(skipped.kind, "success");

    const unknown = parseEmailDeliveryClaimResponse({
      ...EMAIL_CLAIM_PROCESSING,
      status: "future_claim_status",
    });
    assert.equal(unknown.kind, "unknown_status");
  });

  it("accepts every SQL email outcome shape and rejects inconsistent outcomes", () => {
    const accepted = parseEmailDeliveryOutcomeResponse({
      ok: true,
      status: "accepted",
      accepted: true,
      manual_review: false,
      order_id: ORDER_ID,
      delivery_attempt_id: DELIVERY_ATTEMPT_ID,
      idempotent: false,
    });
    const failedReplay = parseEmailDeliveryOutcomeResponse({
      ok: true,
      status: "failed",
      order_id: ORDER_ID,
      delivery_attempt_id: DELIVERY_ATTEMPT_ID,
      idempotent: true,
    });
    const ambiguous = parseEmailDeliveryOutcomeResponse({
      ok: true,
      status: "ambiguous",
      manual_review: false,
      order_id: ORDER_ID,
      delivery_attempt_id: DELIVERY_ATTEMPT_ID,
      retryable: true,
      idempotent: false,
    });
    const manualReview = parseEmailDeliveryOutcomeResponse({
      ok: true,
      status: "manual_review",
      manual_review: true,
      order_id: ORDER_ID,
      delivery_attempt_id: DELIVERY_ATTEMPT_ID,
      retryable: false,
      idempotent: false,
    });

    assert.equal(accepted.kind, "success");
    assert.equal(failedReplay.kind, "success");
    assert.equal(ambiguous.kind, "success");
    assert.equal(manualReview.kind, "success");

    const inconsistent = parseEmailDeliveryOutcomeResponse({
      ok: true,
      status: "manual_review",
      manual_review: false,
      order_id: ORDER_ID,
      delivery_attempt_id: DELIVERY_ATTEMPT_ID,
      retryable: true,
      idempotent: false,
    });
    assert.equal(inconsistent.kind, "malformed_response");

    const unknown = parseEmailDeliveryOutcomeResponse({
      ok: true,
      status: "future_outcome",
    });
    assert.equal(unknown.kind, "unknown_status");
  });

  it("parses fresh and replayed pre-claim terminal failures for the closed allowlist", () => {
    for (const errorCode of PRECLAIM_TERMINAL_FAILURE_ERROR_CODES) {
      const fresh = parseEmailPreclaimTerminalFailureResponse({
        ...EMAIL_PRECLAIM_TERMINAL_FRESH,
        error_code: errorCode,
      });
      assert.equal(fresh.kind, "success");
      if (fresh.kind !== "success") {
        assert.fail("expected a fresh pre-claim terminal failure");
      }
      assert.equal(fresh.rpc, ACCESS_FULFILLMENT_RPC.recordEmailPreclaimTerminalFailure);
      assert.equal(fresh.response.error_code, errorCode);
      assert.equal(fresh.response.idempotent, false);
    }

    const replay = parseEmailPreclaimTerminalFailureResponse({
      ...EMAIL_PRECLAIM_TERMINAL_FRESH,
      idempotent: true,
    });
    assert.equal(replay.kind, "success");
    if (replay.kind !== "success") {
      assert.fail("expected a replayed pre-claim terminal failure");
    }
    assert.equal(replay.response.idempotent, true);
  });

  it("rejects malformed pre-claim terminal success responses and separates unknown status", () => {
    const malformedResponses = [
      {
        ok: true,
        status: "manual_review",
        order_id: ORDER_ID,
        generation: 1,
        epoch: 7,
        error_code: "invalid_recipient",
        idempotent: false,
      },
      { ...EMAIL_PRECLAIM_TERMINAL_FRESH, unexpected: "field" },
      { ...EMAIL_PRECLAIM_TERMINAL_FRESH, order_id: "not-a-uuid" },
      { ...EMAIL_PRECLAIM_TERMINAL_FRESH, generation: 0 },
      { ...EMAIL_PRECLAIM_TERMINAL_FRESH, generation: -1 },
      { ...EMAIL_PRECLAIM_TERMINAL_FRESH, generation: 1.5 },
      { ...EMAIL_PRECLAIM_TERMINAL_FRESH, epoch: 0 },
      { ...EMAIL_PRECLAIM_TERMINAL_FRESH, epoch: -1 },
      { ...EMAIL_PRECLAIM_TERMINAL_FRESH, epoch: 1.5 },
      { ...EMAIL_PRECLAIM_TERMINAL_FRESH, terminal: false },
      { ...EMAIL_PRECLAIM_TERMINAL_FRESH, error_code: "future_error_code" },
      { ...EMAIL_PRECLAIM_TERMINAL_FRESH, idempotent: "false" },
    ];

    for (const response of malformedResponses) {
      assert.equal(
        parseEmailPreclaimTerminalFailureResponse(response).kind,
        "malformed_response",
      );
    }

    const unknown = parseEmailPreclaimTerminalFailureResponse({
      ...EMAIL_PRECLAIM_TERMINAL_FRESH,
      status: "future_terminal_status",
    });
    assert.deepEqual(unknown, {
      kind: "unknown_status",
      rpc: ACCESS_FULFILLMENT_RPC.recordEmailPreclaimTerminalFailure,
      field: "status",
      status: "future_terminal_status",
    });
  });

  it("accepts only the exact pre-claim terminal business-error variants", () => {
    const noOrderCodes = [
      "invalid_request",
      "invalid_error_code",
      "order_not_found",
      "internal_error",
    ] as const;
    const orderCodes = [
      "fulfillment_not_found",
      "stale_lease",
      "generation_mismatch",
      "provider_outcome_required",
      "delivery_state_conflict",
      "email_already_sent",
    ] as const;

    for (const code of noOrderCodes) {
      const parsed = parseEmailPreclaimTerminalFailureResponse({
        ok: false,
        error: { code, message: "Safe business error" },
      });
      assert.equal(parsed.kind, "business_error");
    }

    for (const code of orderCodes) {
      const parsed = parseEmailPreclaimTerminalFailureResponse({
        ok: false,
        order_id: ORDER_ID,
        error: { code, message: "Safe order business error" },
      });
      assert.equal(parsed.kind, "business_error");
    }

    const concurrency = parseEmailPreclaimTerminalFailureResponse({
      ok: false,
      retryable: true,
      error: {
        code: "concurrency_conflict",
        message: "Concurrency conflict",
      },
    });
    assert.equal(concurrency.kind, "business_error");
    if (concurrency.kind !== "business_error") {
      assert.fail("expected a retryable concurrency conflict");
    }
    assert.deepEqual(concurrency.response, {
      ok: false,
      retryable: true,
      error: {
        code: "concurrency_conflict",
        message: "Concurrency conflict",
      },
    });

    const malformedBusinessResponses = [
      {
        ok: false,
        error: { code: "fulfillment_not_found", message: "Missing order context" },
      },
      {
        ok: false,
        order_id: ORDER_ID,
        error: { code: "invalid_request", message: "Unexpected order context" },
      },
      {
        ok: false,
        retryable: false,
        error: { code: "concurrency_conflict", message: "Not retryable" },
      },
      {
        ok: false,
        retryable: true,
        order_id: ORDER_ID,
        error: { code: "concurrency_conflict", message: "Unexpected order context" },
      },
      {
        ok: false,
        error: { code: "future_business_code", message: "Unknown code" },
      },
      {
        ok: false,
        error: { code: "invalid_request", message: "", detail: "invented" },
      },
    ];

    for (const response of malformedBusinessResponses) {
      assert.equal(
        parseEmailPreclaimTerminalFailureResponse(response).kind,
        "malformed_response",
      );
    }
  });

  it("accepts terminal and retryable lease releases", () => {
    const terminal = parseFulfillmentLeaseReleaseResponse({
      ok: true,
      status: "released",
      terminal: true,
      order_id: ORDER_ID,
      epoch: 7,
      retryable: false,
    });
    const retryable = parseFulfillmentLeaseReleaseResponse({
      ok: true,
      status: "released",
      order_id: ORDER_ID,
      epoch: 7,
      retryable: true,
    });

    assert.equal(terminal.kind, "success");
    assert.equal(retryable.kind, "success");

    const unknown = parseFulfillmentLeaseReleaseResponse({
      ok: true,
      status: "future_release",
    });
    assert.equal(unknown.kind, "unknown_status");
  });

  it("does not include response values in malformed diagnostics", () => {
    const secret = "sensitive-response-value";
    const malformed = parseFulfillmentBatchResponse({
      ok: true,
      claimed_count: secret,
      idempotent: false,
      items: [],
    });
    assert.equal(malformed.kind, "malformed_response");
    assert.equal(JSON.stringify(malformed).includes(secret), false);
  });
  it("rejects invalid UUID and epoch fields", () => {
    const invalidBatchUuid = parseFulfillmentBatchResponse({
      ...BATCH_SUCCESS,
      items: [{ ...BATCH_SUCCESS.items[0], order_id: "not-a-uuid" }],
    });
    const invalidClaimEpoch = parseEmailDeliveryClaimResponse({
      ...EMAIL_CLAIM_PROCESSING,
      epoch: 0,
    });
    const invalidReleaseEpoch = parseFulfillmentLeaseReleaseResponse({
      ok: true,
      status: "released",
      order_id: ORDER_ID,
      epoch: 1.5,
      retryable: true,
    });
    const unsafeReleaseEpoch = parseFulfillmentLeaseReleaseResponse({
      ok: true,
      status: "released",
      order_id: ORDER_ID,
      epoch: Number.MAX_SAFE_INTEGER + 1,
      retryable: true,
    });

    assert.equal(invalidBatchUuid.kind, "malformed_response");
    assert.equal(invalidClaimEpoch.kind, "malformed_response");
    assert.equal(invalidReleaseEpoch.kind, "malformed_response");
    assert.equal(unsafeReleaseEpoch.kind, "malformed_response");
  });

  it("retains each RPC family's validated business-error context", () => {
    const claimError = parseEmailDeliveryClaimResponse({
      ...BUSINESS_ERROR,
      retryable: true,
      order_id: ORDER_ID,
      delivery_attempt_id: DELIVERY_ATTEMPT_ID,
      generation: 1,
      epoch: 7,
    });
    const outcomeError = parseEmailDeliveryOutcomeResponse({
      ...BUSINESS_ERROR,
      order_id: ORDER_ID,
      delivery_attempt_id: DELIVERY_ATTEMPT_ID,
    });
    const releaseError = parseFulfillmentLeaseReleaseResponse({
      ...BUSINESS_ERROR,
      retryable: true,
      order_id: ORDER_ID,
      epoch: 7,
    });

    assert.equal(claimError.kind, "business_error");
    assert.equal(outcomeError.kind, "business_error");
    assert.equal(releaseError.kind, "business_error");
    if (
      claimError.kind !== "business_error" ||
      outcomeError.kind !== "business_error" ||
      releaseError.kind !== "business_error"
    ) {
      assert.fail("expected validated business errors");
    }
    assert.equal("delivery_attempt_id" in claimError.response && claimError.response.delivery_attempt_id, DELIVERY_ATTEMPT_ID);
    assert.equal(outcomeError.response.error.code, "future_business_code");
    assert.equal(releaseError.response.retryable, true);
  });

  it("classifies every real email claim business error without rewriting its code", () => {
    const businessErrors = [
      {
        ok: false,
        error: { code: "invalid_request", message: "Invalid request" },
      },
      {
        ok: false,
        error: { code: "invalid_provider", message: "Invalid provider" },
      },
      {
        ok: false,
        error: { code: "order_not_found", message: "Order not found" },
      },
      {
        ok: false,
        order_id: ORDER_ID,
        error: { code: "fulfillment_not_found", message: "Fulfillment not found" },
      },
      {
        ok: false,
        order_id: ORDER_ID,
        error: { code: "stale_lease", message: "Stale lease" },
      },
      {
        ok: false,
        order_id: ORDER_ID,
        error: {
          code: "issuance_manual_review",
          message: "Completed issuance requires manual review",
        },
      },
      {
        ok: false,
        order_id: ORDER_ID,
        error: {
          code: "issuance_not_complete",
          message: "Entry issuance is not complete",
        },
      },
      {
        ok: false,
        order_id: ORDER_ID,
        delivery_attempt_id: DELIVERY_ATTEMPT_ID,
        error: {
          code: "ambiguous_idempotency_window_expired",
          message: "Idempotency window expired",
        },
      },
      {
        ok: false,
        order_id: ORDER_ID,
        error: {
          code: "multiple_approved_payment_attempts",
          message: "Order does not have exactly one approved payment attempt",
        },
      },
      {
        ok: false,
        order_id: ORDER_ID,
        error: {
          code: "fulfillment_attempt_mismatch",
          message: "Fulfillment payment attempt mismatch",
        },
      },
      {
        ok: false,
        order_id: ORDER_ID,
        error: {
          code: "unsupported_approved_provider",
          message: "Approved payment provider is unsupported",
        },
      },
      {
        ok: false,
        order_id: ORDER_ID,
        error: { code: "order_not_paid", message: "Order is not paid" },
      },
      {
        ok: false,
        order_id: ORDER_ID,
        delivery_attempt_id: null,
        error: {
          code: "delivery_payload_drift",
          message: "Delivery payload no longer matches the entry snapshot",
        },
      },
      {
        ok: false,
        order_id: ORDER_ID,
        error: {
          code: "email_manual_review",
          message: "Email delivery requires manual review",
        },
      },
      {
        ok: false,
        order_id: ORDER_ID,
        error: {
          code: "delivery_state_conflict",
          message: "Delivery state conflict",
        },
      },
      {
        ok: false,
        retryable: true,
        error: { code: "concurrency_conflict", message: "Concurrency conflict" },
      },
      {
        ok: false,
        error: { code: "internal_error", message: "Internal error" },
      },
    ];

    for (const response of businessErrors) {
      const parsed = parseEmailDeliveryClaimResponse(response);
      assert.equal(parsed.kind, "business_error", response.error.code);
      if (parsed.kind !== "business_error") {
        assert.fail(`expected business error ${response.error.code}`);
      }
      assert.equal(parsed.response.error.code, response.error.code);
    }
  });

  it("normalizes null and omitted claim attempt IDs while preserving valid UUIDs", () => {
    const driftError = {
      ok: false,
      order_id: ORDER_ID,
      error: {
        code: "delivery_payload_drift",
        message: "Delivery payload no longer matches the entry snapshot",
      },
    };

    for (const response of [
      { ...driftError, delivery_attempt_id: null },
      driftError,
      { ...driftError, delivery_attempt_id: undefined },
    ]) {
      const parsed = parseEmailDeliveryClaimResponse(response);
      assert.equal(parsed.kind, "business_error");
      if (parsed.kind !== "business_error") {
        assert.fail("expected a normalized delivery payload drift error");
      }
      assert.equal(
        Object.prototype.hasOwnProperty.call(parsed.response, "delivery_attempt_id"),
        false,
      );
    }

    const correlated = parseEmailDeliveryClaimResponse({
      ...driftError,
      delivery_attempt_id: DELIVERY_ATTEMPT_ID,
    });
    assert.equal(correlated.kind, "business_error");
    if (correlated.kind !== "business_error") {
      assert.fail("expected a correlated delivery payload drift error");
    }
    assert.equal("delivery_attempt_id" in correlated.response && correlated.response.delivery_attempt_id, DELIVERY_ATTEMPT_ID);

    for (const deliveryAttemptId of ["not-a-uuid", 42]) {
      assertMalformedEmailClaim({
        ...driftError,
        delivery_attempt_id: deliveryAttemptId,
      });
    }
  });
});

describe("M051_F01 closed delivery RPC contracts", () => {
  it("preserves historical claims without granting the F01 ordinal contract", () => {
    for (const historical of [EMAIL_CLAIM_PROCESSING, EMAIL_CLAIM_CORRELATED_PROCESSING]) {
      assert.equal(parseEmailDeliveryClaimResponse(historical).kind, "success");
      assert.equal(isF01EmailDeliveryProcessingResponse(historical), false);
      assert.equal(Object.hasOwn(historical, "provider_call_ordinal"), false);
    }
  });

  it("requires the exact authoritative ordinal on fresh and replay F01 claims", () => {
    for (const ordinal of [1, 2, 17, 2_147_483_647]) {
      for (const idempotent of [false, true]) {
        const response = { ...EMAIL_CLAIM_F01_PROCESSING, provider_call_ordinal: ordinal, idempotent };
        const parsed = parseEmailDeliveryClaimResponse(response);
        assert.equal(parsed.kind, "success");
        assert.equal(isF01EmailDeliveryProcessingResponse(response), true);
        assert.equal(isCorrelatedEmailDeliveryProcessingResponse(response), true);
        if (parsed.kind !== "success" || !isF01EmailDeliveryProcessingResponse(parsed.response)) {
          assert.fail("expected the closed F01 claim");
        }
        assert.equal(parsed.response.provider_call_ordinal, ordinal);
      }
    }
  });

  it("rejects invalid ordinal values, aliases, and extra claim fields without coercion", () => {
    for (const ordinal of [null, undefined, "1", 0, -1, 1.5, 2_147_483_648, NaN, Infinity]) {
      const input = { ...EMAIL_CLAIM_F01_PROCESSING, provider_call_ordinal: ordinal };
      assert.equal(isF01EmailDeliveryProcessingResponse(input), false);
      assertMalformedEmailClaim(input);
    }
    const { provider_call_ordinal: _ordinal, ...historical } = EMAIL_CLAIM_F01_PROCESSING;
    assertMalformedEmailClaim({ ...historical, provider_call_count: 1 });
    assertMalformedEmailClaim({ ...EMAIL_CLAIM_F01_PROCESSING, provider_call_count: 1 });
    assertMalformedEmailClaim({ ...EMAIL_CLAIM_F01_PROCESSING, invented: "sentinel" });
    for (const field of ["generation", "entry_ids", "request_payload_hash"] as const) {
      const malformed: Record<string, unknown> = { ...EMAIL_CLAIM_F01_PROCESSING };
      delete malformed[field];
      assertMalformedEmailClaim(malformed);
    }
  });

  it("retains the complete durable REC marker on new, replay, and repair responses", () => {
    for (const idempotent of [false, true]) {
      const response = { ...RECONCILE_SUCCESS, delivery_authority: "durable", authorization_id: AUTHORIZATION_ID, idempotent };
      for (const parser of [parseReconcileFulfillmentResponse, parseIssueAccessEntriesResponse]) {
        const parsed = parser(response);
        assert.equal(parsed.kind, "success");
        if (parsed.kind !== "success") assert.fail("expected durable reconcile result");
        assert.deepEqual(parsed.response, response);
        for (const mutation of [
          { authorization_id: undefined }, { authorization_id: "not-a-uuid" },
          { delivery_authority: undefined }, { delivery_authority: "legacy" },
          { private_marker: "sentinel" },
        ]) {
          assert.equal(parser({ ...response, ...mutation }).kind, "malformed_response");
        }
      }
    }
    assert.equal(parseReconcileFulfillmentResponse(RECONCILE_SUCCESS).kind, "success");
  });

  it("M051_F01_DEL_29_MALFORMED_ADMISSION_RESPONSE: requires every closed response field", () => {
    assert.equal(parseEmailDeliveryAdmissionResponse(ADMISSION_SUCCESS, ADMISSION_INPUT).kind, "success");
    for (const key of Object.keys(ADMISSION_SUCCESS)) {
      const missing: Record<string, unknown> = { ...ADMISSION_SUCCESS };
      delete missing[key];
      assert.equal(parseEmailDeliveryAdmissionResponse(missing).kind, "malformed_response", key);
    }
    for (const mutation of [
      { private_payload: "sentinel" }, { reconcile_lease_token: LEASE_TOKEN },
      { status: "future-status" }, { decision_code: "payment_ineligible" },
      { provider_call_ordinal: "1" }, { provider_call_ordinal: 0 },
      { provider_call_ordinal: 2_147_483_648 }, { generation: 2_147_483_648 },
      { request_payload_hash: "sha256:invented" }, { idempotency_key: "wrong" },
      { idempotent: "false" }, { authorization_id: "not-a-uuid" },
    ]) {
      assert.equal(parseEmailDeliveryAdmissionResponse({ ...ADMISSION_SUCCESS, ...mutation }).kind, "malformed_response");
    }
  });

  it("preserves decimal bigint strings exactly throughout their PostgreSQL range", () => {
    for (const field of ["authorized_item_set_revision", "payment_evidence_revision", "epoch"] as const) {
      for (const value of ["1", "9007199254740993", "9223372036854775807"]) {
        const parsed = parseEmailDeliveryAdmissionResponse({ ...ADMISSION_SUCCESS, [field]: value });
        assert.equal(parsed.kind, "success");
        if (parsed.kind !== "success") assert.fail("expected exact bigint response");
        assert.equal(parsed.response[field], value);
      }
      for (const value of [7, 9007199254740992, null, "", "01", "-1", "+1", "1.0", "1e3", " 1", "1 ", "9223372036854775808", "99999999999999999999"]) {
        assert.equal(parseEmailDeliveryAdmissionResponse({ ...ADMISSION_SUCCESS, [field]: value }).kind, "malformed_response", `${field}:${value}`);
      }
    }
    assert.equal(parseEmailDeliveryAdmissionResponse({ ...ADMISSION_SUCCESS, epoch: "0" }).kind, "malformed_response");
    assert.equal(parseEmailDeliveryAdmissionResponse({ ...ADMISSION_SUCCESS, payment_evidence_revision: "0" }).kind, "success");
  });

  it("enforces SQL remaining-time bounds and exact denial decision codes", () => {
    for (const field of ["idempotency_remaining_ms", "lease_remaining_ms"] as const) {
      for (const value of [0, 1, 2_147_483_647]) {
        assert.equal(parseEmailDeliveryAdmissionResponse({ ...ADMISSION_SUCCESS, [field]: value }).kind, "success");
      }
      for (const value of [-1, 1.5, 2_147_483_648, "1000", NaN, Infinity, null]) {
        assert.equal(parseEmailDeliveryAdmissionResponse({ ...ADMISSION_SUCCESS, [field]: value }).kind, "malformed_response");
      }
    }
    for (const decision_code of ["payment_ineligible", "issuance_ineligible", "payload_drift", "idempotency_window_expired", "lease_expired"]) {
      assert.equal(parseEmailDeliveryAdmissionResponse({ ...ADMISSION_SUCCESS, status: "DENIED_NO_SEND", decision_code }).kind, "success");
    }
    for (const decision_code of [null, "admission_identity_conflict", "future_code"]) {
      assert.equal(parseEmailDeliveryAdmissionResponse({ ...ADMISSION_SUCCESS, status: "DENIED_NO_SEND", decision_code }).kind, "malformed_response");
    }
  });

  it("correlates the admission success to every returned request component", () => {
    const changes: Array<Partial<AdmitEmailDeliveryInput>> = [
      { admissionId: AUTHORIZATION_ID }, { orderId: AUTHORIZATION_ID },
      { deliveryAttemptId: AUTHORIZATION_ID }, { providerCallOrdinal: 2 },
      { generation: 2 }, { reconcileLeaseEpoch: "8" },
      { requestPayloadHash: "c".repeat(64) }, { idempotencyKey: "wrong-key" },
    ];
    for (const change of changes) {
      assert.equal(parseEmailDeliveryAdmissionResponse(ADMISSION_SUCCESS, { ...ADMISSION_INPUT, ...change }).kind, "malformed_response");
    }
  });

  it("admits only SQL's enumerated error code and constant message pairs", () => {
    const admittedErrors = [
      { code: "admission_identity_conflict", message: "Admission identity conflict" },
      { code: "admission_identity_conflict", message: "Delivery admission correlation mismatch" },
      { code: "stale_lease", message: "Stale lease" },
    ];
    const receiptErrors = [
      admittedErrors[0],
      { code: "outcome_conflict", message: "Admitted outcome conflict" },
    ];
    for (const [parser, errors] of [
      [parseEmailDeliveryAdmissionResponse, admittedErrors],
      [parseEmailAdmittedOutcomeResponse, receiptErrors],
    ] as const) {
      for (const error of errors) {
        const response = { ok: false, retryable: false, error };
        assert.equal(parser(response).kind, "business_error");
        for (const mutation of [
          { retryable: true }, { retryable: undefined }, { extra: "sentinel" },
          { error: { ...error, message: "private-sentinel" } },
          { error: { ...error, code: "future-code" } },
          { error: { ...error, detail: "private-sentinel" } },
        ]) {
          assert.equal(parser({ ...response, ...mutation }).kind, "malformed_response");
        }
      }
    }
    assert.equal(parseEmailAdmittedOutcomeResponse({ ok: false, retryable: false, error: admittedErrors[1] }).kind, "malformed_response");
  });

  it("distinguishes receipt-only, canonical settlement, and exact replay after fence expiry", () => {
    const receiptOnly = { ...RECEIPT_SUCCESS, status: "RECEIPT_RECORDED_PENDING_RECONCILIATION", settlement: null };
    const settledReplay = { ...RECEIPT_SUCCESS, idempotent: true, settlement: null };
    for (const response of [RECEIPT_SUCCESS, receiptOnly, settledReplay]) {
      const parsed = parseEmailAdmittedOutcomeResponse(response, RECEIPT_INPUT);
      assert.equal(parsed.kind, "success");
      if (parsed.kind !== "success") assert.fail("expected admitted receipt");
      assert.deepEqual(parsed.response, response);
    }
    assert.equal(parseEmailAdmittedOutcomeResponse({ ...receiptOnly, settlement: ACCEPTED_SETTLEMENT }).kind, "malformed_response");
  });

  it("validates failed/ambiguous canonical settlement and its exact outer correlation", () => {
    for (const outcome of ["failed", "ambiguous"]) {
      for (const status of [outcome, "manual_review"]) {
        const response = {
          ...RECEIPT_SUCCESS, outcome,
          settlement: {
            ok: true, status, manual_review: status === "manual_review",
            order_id: ORDER_ID, delivery_attempt_id: DELIVERY_ATTEMPT_ID,
            retryable: status !== "manual_review", idempotent: false,
          },
        };
        assert.equal(parseEmailAdmittedOutcomeResponse(response).kind, "success");
      }
    }
    for (const settlement of [
      { ...ACCEPTED_SETTLEMENT, order_id: AUTHORIZATION_ID },
      { ...ACCEPTED_SETTLEMENT, delivery_attempt_id: AUTHORIZATION_ID },
      { ...ACCEPTED_SETTLEMENT, idempotent: "true" },
      { ...ACCEPTED_SETTLEMENT, raw_provider: "sentinel" },
      { ok: false, retryable: false, error: { code: "stale_lease", message: "Stale lease" } },
      { ok: true, status: "failed", order_id: ORDER_ID, delivery_attempt_id: DELIVERY_ATTEMPT_ID, idempotent: true },
    ]) {
      assert.equal(parseEmailAdmittedOutcomeResponse({ ...RECEIPT_SUCCESS, settlement }).kind, "malformed_response");
    }
    for (const change of [
      { admissionId: AUTHORIZATION_ID }, { orderId: AUTHORIZATION_ID },
      { deliveryAttemptId: AUTHORIZATION_ID }, { outcome: "failed" as const },
    ]) {
      assert.equal(parseEmailAdmittedOutcomeResponse(RECEIPT_SUCCESS, { ...RECEIPT_INPUT, ...change }).kind, "malformed_response");
    }
    for (const key of Object.keys(RECEIPT_SUCCESS)) {
      const missing: Record<string, unknown> = { ...RECEIPT_SUCCESS };
      delete missing[key];
      assert.equal(parseEmailAdmittedOutcomeResponse(missing).kind, "malformed_response");
    }
  });

  it("M051_F01_DEL_28_PRIVACY_ACL: closed diagnostics never echo unknown values or property names", () => {
    const sentinel = "synthetic-private-sentinel";
    for (const parser of [parseEmailDeliveryAdmissionResponse, parseEmailAdmittedOutcomeResponse]) {
      for (const response of [
        { ...ADMISSION_SUCCESS, status: sentinel },
        { ...ADMISSION_SUCCESS, [sentinel]: sentinel },
        { ...RECEIPT_SUCCESS, settlement: { ...ACCEPTED_SETTLEMENT, [sentinel]: sentinel } },
        { ok: false, retryable: false, error: { code: sentinel, message: sentinel } },
      ]) {
        const parsed = parser(response);
        assert.equal(parsed.kind, "malformed_response");
        assert.equal(JSON.stringify(parsed).includes(sentinel), false);
        assert.equal(JSON.stringify(parsed).includes(LEASE_TOKEN), false);
      }
    }
  });
});

describe("createAccessFulfillmentClient", () => {
  it("sends admission and receipt once with exact SQL parameters and preserved bigint strings", async () => {
    const epoch = "9007199254740993";
    const admissionInput = { ...ADMISSION_INPUT, reconcileLeaseEpoch: epoch };
    const receiptInput = { ...RECEIPT_INPUT, reconcileLeaseEpoch: epoch };
    const transport = new QueueTransport([
      { data: { ...ADMISSION_SUCCESS, epoch }, error: null },
      { data: RECEIPT_SUCCESS, error: null },
    ]);
    const client = createAccessFulfillmentClient(transport);
    const controller = new AbortController();
    const options = { signal: controller.signal };
    assert.equal((await client.admitEmailDelivery(admissionInput, options)).kind, "success");
    assert.equal((await client.recordEmailAdmittedOutcome(receiptInput, options)).kind, "success");
    assert.deepEqual(transport.calls, [
      {
        name: "admit_access_email_delivery",
        parameters: {
          p_admission_id: ADMISSION_ID, p_order_id: ORDER_ID,
          p_delivery_attempt_id: DELIVERY_ATTEMPT_ID, p_provider_call_ordinal: 1,
          p_generation: 1, p_reconcile_lease_token: LEASE_TOKEN,
          p_reconcile_lease_epoch: epoch, p_request_payload_hash: REQUEST_PAYLOAD_HASH,
          p_idempotency_key: ADMISSION_INPUT.idempotencyKey,
        },
      },
      {
        name: "record_access_email_admitted_outcome",
        parameters: {
          p_admission_id: ADMISSION_ID, p_order_id: ORDER_ID,
          p_delivery_attempt_id: DELIVERY_ATTEMPT_ID,
          p_reconcile_lease_token: LEASE_TOKEN, p_reconcile_lease_epoch: epoch,
          p_outcome: "accepted", p_provider_message_id: RECEIPT_INPUT.providerMessageId,
          p_error_code: null, p_retry_after_seconds: null,
        },
      },
    ]);
    assert.deepEqual(transport.signals, [controller.signal, controller.signal]);
  });

  it("preserves unlimited provider IDs byte-for-byte and sends failed/ambiguous receipt tuples unchanged", async () => {
    const messageId = `  ${"synthetic".repeat(2048)}  `;
    const transport = new QueueTransport([
      { data: RECEIPT_SUCCESS, error: null },
      { data: { ...RECEIPT_SUCCESS, outcome: "failed", status: "RECEIPT_RECORDED_PENDING_RECONCILIATION", settlement: null }, error: null },
      { data: { ...RECEIPT_SUCCESS, outcome: "ambiguous", status: "RECEIPT_RECORDED_PENDING_RECONCILIATION", settlement: null }, error: null },
    ]);
    const client = createAccessFulfillmentClient(transport);
    assert.equal((await client.recordEmailAdmittedOutcome({ ...RECEIPT_INPUT, providerMessageId: messageId })).kind, "success");
    for (const [outcome, retryAfterSeconds] of [["failed", 0], ["ambiguous", 604_800]] as const) {
      assert.equal((await client.recordEmailAdmittedOutcome({
        ...RECEIPT_INPUT, outcome, providerMessageId: null,
        errorCode: "worker_email_provider_timeout", retryAfterSeconds,
      })).kind, "success");
    }
    assert.equal(transport.calls[0]?.parameters.p_provider_message_id, messageId);
    assert.equal(transport.calls[1]?.parameters.p_retry_after_seconds, 0);
    assert.equal(transport.calls[2]?.parameters.p_retry_after_seconds, 604_800);
    assert.equal(transport.calls[2]?.parameters.p_error_code, "worker_email_provider_timeout");
  });

  it("rejects cross-operation admission and receipt replies without exposing response contents", async () => {
    const transport = new QueueTransport([
      { data: { ...ADMISSION_SUCCESS, admission_id: AUTHORIZATION_ID }, error: null },
      { data: { ...RECEIPT_SUCCESS, admission_id: AUTHORIZATION_ID }, error: null },
    ]);
    const client = createAccessFulfillmentClient(transport);
    const results = [await client.admitEmailDelivery(ADMISSION_INPUT), await client.recordEmailAdmittedOutcome(RECEIPT_INPUT)];
    for (const result of results) {
      assert.equal(result.kind, "malformed_response");
      assert.equal(JSON.stringify(result).includes(AUTHORIZATION_ID), false);
    }
    assert.equal(transport.calls.length, 2);
  });

  it("freezes correlation before awaiting a mutable caller's admission response", async () => {
    let resolveResponse: (result: AccessFulfillmentRpcTransportResult) => void = () => assert.fail("not initialized");
    const response = new Promise<AccessFulfillmentRpcTransportResult>((resolve) => { resolveResponse = resolve; });
    const calls: RecordedRpcCall[] = [];
    const client = createAccessFulfillmentClient({
      rpc(name, parameters) {
        calls.push({ name, parameters });
        return createRpcRequest(response, () => {});
      },
    });
    const input = { ...ADMISSION_INPUT };
    const resultPromise = client.admitEmailDelivery(input);
    input.admissionId = AUTHORIZATION_ID;
    input.providerCallOrdinal = 99;
    resolveResponse({ data: ADMISSION_SUCCESS, error: null });
    assert.equal((await resultPromise).kind, "success");
    assert.equal(calls[0]?.parameters.p_admission_id, ADMISSION_ID);
    assert.equal(calls[0]?.parameters.p_provider_call_ordinal, 1);
  });

  it("M051_F01_DEL_21_DB_RETRY_NO_RESEND: new RPC client never retries and strips raw transport diagnostics", async () => {
    for (const code of ["55P03", "40001", "40P01", "25P02", "22003", "23505", "42501", "ABORT_ERR", "private-sentinel"]) {
      const transport = new QueueTransport([
        { data: { secret: "private-sentinel" }, error: { code, message: "private-sentinel" } },
        { data: { secret: "private-sentinel" }, error: { code, message: "private-sentinel" } },
      ]);
      const client = createAccessFulfillmentClient(transport);
      const results = [await client.admitEmailDelivery(ADMISSION_INPUT), await client.recordEmailAdmittedOutcome(RECEIPT_INPUT)];
      for (const result of results) {
        assert.equal(result.kind, "transport_error");
        if (result.kind !== "transport_error") assert.fail("expected transport error");
        assert.equal(result.code, code === "private-sentinel" ? undefined : code);
        assert.equal(JSON.stringify(result).includes("private-sentinel"), false);
      }
      assert.equal(transport.calls.length, 2);
    }
  });

  it("calls every RPC once with its exact SQL parameter names", async () => {
    assert.equal(SERVICE_ROLE_CLIENT_IS_COMPATIBLE, true);
    assert.equal(
      ACCESS_FULFILLMENT_RPC.recordEmailPreclaimTerminalFailure,
      "record_access_email_preclaim_terminal_failure",
    );
    const transport = new QueueTransport([
      ...Array.from({ length: 4 }, () => ({ data: BUSINESS_ERROR, error: null })),
      { data: PRECLAIM_BUSINESS_ERROR, error: null },
      { data: BUSINESS_ERROR, error: null },
    ]);
    const client = createAccessFulfillmentClient(transport);
    const controller = new AbortController();
    const options = { signal: controller.signal };

    const results = [
      await client.claimFulfillmentBatch({
        reconcileLeaseToken: LEASE_TOKEN,
        limit: 5,
        leaseSeconds: 300,
      }, options),
      await client.reconcileOrderFulfillment(
        {
          orderId: ORDER_ID,
          paymentAttemptId: PAYMENT_ATTEMPT_ID,
          reconcileLeaseToken: LEASE_TOKEN,
          reconcileLeaseEpoch: 7,
        },
        options,
      ),
      await client.claimEmailDelivery(
        {
          orderId: ORDER_ID,
          reconcileLeaseToken: LEASE_TOKEN,
          reconcileLeaseEpoch: 7,
          entryIds: [ENTRY_ID_A, ENTRY_ID_B],
          requestPayloadHash: "sha256:payload",
          templateVersion: "access-v1",
          provider: "provider-neutral",
        },
        options,
      ),
      await client.recordEmailDeliveryOutcome(
        {
          orderId: ORDER_ID,
          deliveryAttemptId: DELIVERY_ATTEMPT_ID,
          reconcileLeaseToken: LEASE_TOKEN,
          reconcileLeaseEpoch: 7,
          outcome: "accepted",
          providerMessageId: "provider-message-1",
          errorCode: null,
          retryAfterSeconds: null,
        },
        options,
      ),
      await client.recordEmailPreclaimTerminalFailure(
        {
          orderId: ORDER_ID,
          reconcileLeaseToken: LEASE_TOKEN,
          reconcileLeaseEpoch: 7,
          emailGeneration: 1,
          errorCode: "invalid_recipient",
        },
        options,
      ),
      await client.releaseFulfillmentLease(
        {
          orderId: ORDER_ID,
          reconcileLeaseToken: LEASE_TOKEN,
          reconcileLeaseEpoch: 7,
          retryAfterSeconds: 60,
          errorCode: "retryable_failure",
        },
        options,
      ),
    ];
    assert.deepEqual(
      results.map((result) => result.kind),
      Array.from({ length: 6 }, () => "business_error"),
    );

    assert.deepEqual(transport.calls, [
      {
        name: ACCESS_FULFILLMENT_RPC.claimBatch,
        parameters: {
          p_reconcile_lease_token: LEASE_TOKEN,
          p_limit: 5,
          p_lease_seconds: 300,
        },
      },
      {
        name: ACCESS_FULFILLMENT_RPC.reconcile,
        parameters: {
          p_order_id: ORDER_ID,
          p_payment_attempt_id: PAYMENT_ATTEMPT_ID,
          p_reconcile_lease_token: LEASE_TOKEN,
          p_reconcile_lease_epoch: 7,
        },
      },
      {
        name: ACCESS_FULFILLMENT_RPC.claimEmail,
        parameters: {
          p_order_id: ORDER_ID,
          p_reconcile_lease_token: LEASE_TOKEN,
          p_reconcile_lease_epoch: 7,
          p_entry_ids: [ENTRY_ID_A, ENTRY_ID_B],
          p_request_payload_hash: "sha256:payload",
          p_template_version: "access-v1",
          p_provider: "provider-neutral",
        },
      },
      {
        name: ACCESS_FULFILLMENT_RPC.recordEmailOutcome,
        parameters: {
          p_order_id: ORDER_ID,
          p_delivery_attempt_id: DELIVERY_ATTEMPT_ID,
          p_reconcile_lease_token: LEASE_TOKEN,
          p_reconcile_lease_epoch: 7,
          p_outcome: "accepted",
          p_provider_message_id: "provider-message-1",
          p_error_code: null,
          p_retry_after_seconds: null,
        },
      },
      {
        name: ACCESS_FULFILLMENT_RPC.recordEmailPreclaimTerminalFailure,
        parameters: {
          p_order_id: ORDER_ID,
          p_reconcile_lease_token: LEASE_TOKEN,
          p_reconcile_lease_epoch: 7,
          p_email_generation: 1,
          p_error_code: "invalid_recipient",
        },
      },
      {
        name: ACCESS_FULFILLMENT_RPC.releaseLease,
        parameters: {
          p_order_id: ORDER_ID,
          p_reconcile_lease_token: LEASE_TOKEN,
          p_reconcile_lease_epoch: 7,
          p_retry_after_seconds: 60,
          p_error_code: "retryable_failure",
        },
      },
    ]);
    assert.deepEqual(
      transport.signals,
      Array.from({ length: 6 }, () => controller.signal),
    );
  });

  it("returns parsed success and malformed responses as distinct results", async () => {
    const transport = new QueueTransport([
      { data: BATCH_SUCCESS, error: null },
      { data: { ok: true }, error: null },
    ]);
    const client = createAccessFulfillmentClient(transport);
    const input = {
      reconcileLeaseToken: LEASE_TOKEN,
      limit: 5,
      leaseSeconds: 300,
    };

    const success = await client.claimFulfillmentBatch(input);
    const malformed = await client.claimFulfillmentBatch(input);

    assert.equal(success.kind, "success");
    assert.equal(malformed.kind, "malformed_response");
    assert.equal(transport.calls.length, 2);
    assert.deepEqual(transport.signals, [undefined, undefined]);
  });

  it("passes the exact signal to an abortable request and sanitizes its failure", async () => {
    let observedSignal: AbortSignal | undefined;
    let resolveRequest: (result: AccessFulfillmentRpcTransportResult) => void =
      () => assert.fail("request resolved before the abort listener was installed");
    const pendingRequest = new Promise<AccessFulfillmentRpcTransportResult>((resolve) => {
      resolveRequest = resolve;
    });
    const transport: AccessFulfillmentRpcTransport = {
      rpc() {
        return createRpcRequest(pendingRequest, (signal) => {
          observedSignal = signal;
          signal.addEventListener(
            "abort",
            () =>
              resolveRequest({
                data: { secret: "must-not-escape" },
                error: {
                  code: "ABORT_ERR",
                  message: "sensitive abort transport detail",
                },
              }),
            { once: true },
          );
        });
      },
    };
    const client = createAccessFulfillmentClient(transport);
    const controller = new AbortController();

    const resultPromise = client.claimFulfillmentBatch(
      {
        reconcileLeaseToken: LEASE_TOKEN,
        limit: 5,
        leaseSeconds: 300,
      },
      { signal: controller.signal },
    );

    assert.equal(observedSignal, controller.signal);
    controller.abort();
    const result = await resultPromise;

    assert.deepEqual(result, {
      kind: "transport_error",
      rpc: ACCESS_FULFILLMENT_RPC.claimBatch,
      code: "ABORT_ERR",
      message: "Supabase RPC transport failed",
    });
    assert.equal(JSON.stringify(result).includes("must-not-escape"), false);
    assert.equal(JSON.stringify(result).includes("sensitive abort transport detail"), false);
  });

  it("separates transport failures from business responses without retrying or leaking data", async () => {
    const transport = new QueueTransport([
      {
        data: { secret: "must-not-escape" },
        error: { code: "PGRST500", message: "raw transport detail" },
      },
    ]);
    const client = createAccessFulfillmentClient(transport);

    const result = await client.claimFulfillmentBatch({
      reconcileLeaseToken: LEASE_TOKEN,
      limit: 5,
      leaseSeconds: 300,
    });

    assert.deepEqual(result, {
      kind: "transport_error",
      rpc: ACCESS_FULFILLMENT_RPC.claimBatch,
      code: "PGRST500",
      message: "Supabase RPC transport failed",
    });
    assert.equal(transport.calls.length, 1);
    assert.equal(JSON.stringify(result).includes("must-not-escape"), false);
    assert.equal(JSON.stringify(result).includes("raw transport detail"), false);
  });
  it("normalizes thrown transport failures without retrying", async () => {
    let calls = 0;
    const transport: AccessFulfillmentRpcTransport = {
      rpc() {
        calls += 1;
        throw new Error("sensitive thrown transport detail");
      },
    };
    const client = createAccessFulfillmentClient(transport);

    const result = await client.claimFulfillmentBatch({
      reconcileLeaseToken: LEASE_TOKEN,
      limit: 5,
      leaseSeconds: 300,
    });

    assert.deepEqual(result, {
      kind: "transport_error",
      rpc: ACCESS_FULFILLMENT_RPC.claimBatch,
      message: "Supabase RPC transport failed",
    });
    assert.equal(calls, 1);
    assert.equal(JSON.stringify(result).includes("sensitive thrown transport detail"), false);
  });

  it("sanitizes pre-claim terminal transport failures and never retries", async () => {
    const input = {
      orderId: ORDER_ID,
      reconcileLeaseToken: LEASE_TOKEN,
      reconcileLeaseEpoch: 7,
      emailGeneration: 1,
      errorCode: "invalid_recipient",
    } as const;
    const failedTransport = new QueueTransport([
      {
        data: { secret: "must-not-escape" },
        error: { code: "PGRST500", message: "sensitive pre-claim transport detail" },
      },
    ]);
    const failedClient = createAccessFulfillmentClient(failedTransport);

    const failed = await failedClient.recordEmailPreclaimTerminalFailure(input);

    assert.deepEqual(failed, {
      kind: "transport_error",
      rpc: ACCESS_FULFILLMENT_RPC.recordEmailPreclaimTerminalFailure,
      code: "PGRST500",
      message: "Supabase RPC transport failed",
    });
    assert.equal(failedTransport.calls.length, 1);
    assert.equal(JSON.stringify(failed).includes("must-not-escape"), false);
    assert.equal(JSON.stringify(failed).includes("sensitive pre-claim transport detail"), false);

    let thrownCalls = 0;
    const thrownTransport: AccessFulfillmentRpcTransport = {
      rpc() {
        thrownCalls += 1;
        throw new Error("sensitive thrown pre-claim detail");
      },
    };
    const thrownClient = createAccessFulfillmentClient(thrownTransport);

    const thrown = await thrownClient.recordEmailPreclaimTerminalFailure(input);

    assert.deepEqual(thrown, {
      kind: "transport_error",
      rpc: ACCESS_FULFILLMENT_RPC.recordEmailPreclaimTerminalFailure,
      message: "Supabase RPC transport failed",
    });
    assert.equal(thrownCalls, 1);
    assert.equal(JSON.stringify(thrown).includes("sensitive thrown pre-claim detail"), false);
  });
});

const V2_EVENT_ID = "77777777-7777-4777-8777-777777777777";
const V2_LOCAL_ID = "88888888-8888-4888-8888-888888888888";
const V2_AUTHORIZATIONS: readonly AccessFulfillmentAuthorization[] = [
  {
    authorization_id: AUTHORIZATION_ID, fulfillment_authorization_kind: "APPROVED_PAYMENT",
    source_type: "local", local_id: V2_LOCAL_ID, event_id: null,
    authorized_item_set_revision: "1", payment_evidence_revision: "3",
    payment_attempt_id: PAYMENT_ATTEMPT_ID,
  },
  {
    authorization_id: AUTHORIZATION_ID, fulfillment_authorization_kind: "APPROVED_PAYMENT",
    source_type: "event", local_id: null, event_id: V2_EVENT_ID,
    authorized_item_set_revision: "1", payment_evidence_revision: "3",
    payment_attempt_id: PAYMENT_ATTEMPT_ID,
  },
  ...(["MANUAL_TRANSFER_CONFIRMED", "COURTESY_AUTHORIZED"] as const).map(
    (fulfillment_authorization_kind) => ({
      authorization_id: AUTHORIZATION_ID, fulfillment_authorization_kind,
      source_type: "event" as const, local_id: null, event_id: V2_EVENT_ID,
      authorized_item_set_revision: "1", payment_evidence_revision: "0",
      payment_attempt_id: null,
    }),
  ),
];

function v2WorkItem(authorization: AccessFulfillmentAuthorization) {
  return {
    work_authority: "AUTHORIZED", order_id: ORDER_ID, authorization,
    work_type: "issuance", issuance_status: "pending", email_status: "pending",
    expected_entries: 2, issued_entries: 0, email_generation: 1,
    reconcile_lease_epoch: "9007199254740993",
  };
}

function v2Claim(authorization: AccessFulfillmentAuthorization) {
  return { ...EMAIL_CLAIM_F01_PROCESSING, contract_version: 2, authorization,
    epoch: "9007199254740993" };
}

function v2Admission(authorization: AccessFulfillmentAuthorization) {
  return { ...ADMISSION_SUCCESS, contract_version: 2, authorization,
    authorization_id: authorization.authorization_id,
    authorized_item_set_revision: authorization.authorized_item_set_revision,
    payment_evidence_revision: authorization.payment_evidence_revision,
    epoch: "9007199254740993" };
}

function v2Reconcile(authorization: AccessFulfillmentAuthorization) {
  const { payment_attempt_id: _payment, ...observation } = RECONCILE_SUCCESS;
  return { ...observation, contract_version: 2, authorization, delivery_authority: "durable" };
}

describe("M053 successor closed authorization and V2 envelopes", () => {
  it("accepts exactly the four kind/scope combinations without authority coercion", () => {
    for (const authorization of V2_AUTHORIZATIONS) {
      const parsed = parseAccessFulfillmentAuthorization(authorization);
      assert.deepEqual(parsed, authorization);
      assert.ok(parsed && Object.isFrozen(parsed));
      assert.ok(parsed && accessFulfillmentAuthorizationsEqual(parsed, authorization));
      for (const field of Object.keys(authorization)) {
        const missing: Record<string, unknown> = { ...authorization };
        delete missing[field];
        assert.equal(parseAccessFulfillmentAuthorization(missing), null, field);
      }
      for (const mutation of [
        { authorization_id: "invalid" }, { extra: true }, { source_type: "unknown" },
        { authorized_item_set_revision: 1 }, { payment_evidence_revision: "01" },
        { authorized_item_set_revision: "9223372036854775808" },
      ]) assert.equal(parseAccessFulfillmentAuthorization({ ...authorization, ...mutation }), null);
    }
    assert.equal(parseAccessFulfillmentAuthorization({ ...V2_AUTHORIZATIONS[0], payment_attempt_id: null }), null);
    assert.equal(parseAccessFulfillmentAuthorization({ ...V2_AUTHORIZATIONS[1], local_id: V2_LOCAL_ID }), null);
    for (const authorization of V2_AUTHORIZATIONS.slice(2)) {
      assert.equal(parseAccessFulfillmentAuthorization({ ...authorization, payment_attempt_id: PAYMENT_ATTEMPT_ID }), null);
      assert.equal(parseAccessFulfillmentAuthorization({
        ...authorization, source_type: "local", local_id: V2_LOCAL_ID, event_id: null,
      }), null);
    }
  });

  it("preserves exact signed64 decimal revisions and compares legacy epochs only when safe", () => {
    for (const value of ["0", "1", "9007199254740993", "9223372036854775807"]) {
      assert.ok(parseAccessFulfillmentAuthorization({
        ...V2_AUTHORIZATIONS[0], authorized_item_set_revision: value, payment_evidence_revision: value,
      }));
    }
    assert.equal(accessFulfillmentEpochsEqual("9007199254740993", "9007199254740993"), true);
    assert.equal(accessFulfillmentEpochsEqual(7, "7"), true);
    for (const unsafe of [9007199254740992, "01", "0", "9223372036854775808", null]) {
      assert.equal(accessFulfillmentEpochsEqual(unsafe, unsafe), false);
    }
    assert.equal(accessFulfillmentEpochsEqual("9007199254740993", "9007199254740992"), false);
  });

  it("reads a closed authorized batch and a separate initial Local bootstrap without A", () => {
    for (const authorization of V2_AUTHORIZATIONS) {
      const raw = { ok: true, contract_version: 2, claimed_count: 1, idempotent: false,
        items: [v2WorkItem(authorization)] };
      assert.equal(parseFulfillmentBatchResponse(raw).kind, "success");
      for (const mutation of [
        { reconcile_lease_epoch: 7 }, { authorization: null },
        { approved_payment_attempt_id: PAYMENT_ATTEMPT_ID }, { work_authority: "LOCAL_INITIAL_BOOTSTRAP" },
      ]) assert.equal(parseFulfillmentBatchResponse({
        ...raw, items: [{ ...raw.items[0], ...mutation }],
      }).kind, "malformed_response");
      assert.equal(parseFulfillmentBatchResponse({
        ...raw, claimed_count: 2, items: [raw.items[0], raw.items[0]],
      }).kind, "malformed_response");
    }
    const { authorization: _authorization, ...fields } = v2WorkItem(V2_AUTHORIZATIONS[0]!);
    const bootstrap = { ...fields, work_authority: "LOCAL_INITIAL_BOOTSTRAP",
      source_type: "local", local_id: V2_LOCAL_ID, event_id: null,
      approved_payment_attempt_id: PAYMENT_ATTEMPT_ID };
    const raw = { ok: true, contract_version: 2, claimed_count: 1, idempotent: false, items: [bootstrap] };
    assert.equal(parseFulfillmentBatchResponse(raw).kind, "success");
    for (const mutation of [
      { authorization: V2_AUTHORIZATIONS[0] }, { authorization: null }, { work_type: "email" },
      { source_type: "event", local_id: null, event_id: V2_EVENT_ID },
      { approved_payment_attempt_id: null },
    ]) assert.equal(parseFulfillmentBatchResponse({ ...raw, items: [{ ...bootstrap, ...mutation }] }).kind, "malformed_response");
  });
});

describe("M053 successor coordinated producers and historical boundaries", () => {
  it("correlates reconcile, claim and admission for every real authorization kind", () => {
    for (const authorization of V2_AUTHORIZATIONS) {
      const reconcile = v2Reconcile(authorization);
      const expected = { orderId: ORDER_ID, authorizationId: AUTHORIZATION_ID,
        reconcileLeaseToken: LEASE_TOKEN, reconcileLeaseEpoch: "9007199254740993" };
      const parsed = parseReconcileAuthorizedFulfillmentResponse(reconcile, expected);
      assert.equal(parsed.kind, "success");
      assert.equal(parseReconcileAuthorizedFulfillmentResponse(reconcile, {
        ...expected, authorizationId: DELIVERY_ATTEMPT_ID,
      }).kind, "malformed_response");
      for (const mutation of [
        { inserted_entries: 2 }, { total_entries: 1 }, { idempotent: true },
        { payment_attempt_id: null }, { authorization_id: AUTHORIZATION_ID },
      ]) assert.equal(parseReconcileAuthorizedFulfillmentResponse({ ...reconcile, ...mutation }).kind, "malformed_response");
      const claim = v2Claim(authorization);
      assert.equal(parseEmailDeliveryClaimResponse(claim).kind, "success");
      assert.equal(isF01EmailDeliveryProcessingResponse(claim), true);
      assert.equal(isCorrelatedEmailDeliveryProcessingResponse(claim), true);
      for (const mutation of [
        { epoch: 7 }, { entry_count: 1 }, { entry_ids: [ENTRY_ID_A, ENTRY_ID_A] },
        { idempotency_key: "wrong" }, { authorization: null }, { provider_call_ordinal: 0 },
      ]) assertMalformedEmailClaim({ ...claim, ...mutation });
      assert.equal(parseEmailDeliveryClaimResponse({
        ok: true, contract_version: 2, status: "skipped_sent", order_id: ORDER_ID,
        authorization, generation: 1, epoch: "9007199254740993", idempotent: true,
      }).kind, "success");

      const admission = v2Admission(authorization);
      const expectedAdmission = { ...ADMISSION_INPUT, authorization,
        reconcileLeaseEpoch: "9007199254740993" };
      assert.equal(parseEmailDeliveryAdmissionResponse(admission, expectedAdmission).kind, "success");
      for (const mutation of [
        { authorization_id: DELIVERY_ATTEMPT_ID }, { authorized_item_set_revision: "2" },
        { payment_evidence_revision: "4" }, { epoch: 7 }, { extra: true },
      ]) assert.equal(parseEmailDeliveryAdmissionResponse({ ...admission, ...mutation }).kind, "malformed_response");
      assert.equal(parseEmailDeliveryAdmissionResponse(admission, {
        ...expectedAdmission, authorization: { ...authorization, authorization_id: DELIVERY_ATTEMPT_ID },
      }).kind, "malformed_response");
      if (authorization.fulfillment_authorization_kind !== "APPROVED_PAYMENT") {
        assert.equal(parseEmailDeliveryAdmissionResponse({
          ...admission, status: "DENIED_NO_SEND", decision_code: "payment_ineligible",
        }).kind, "malformed_response");
        assert.equal(parseEmailDeliveryAdmissionResponse({
          ...admission, status: "DENIED_NO_SEND", decision_code: "issuance_ineligible",
        }).kind, "success");
      }
      assert.equal(parseIssueAccessEntriesResponse(reconcile).kind, "malformed_response");
    }
  });

  it("binds each V2 error context to its exact identities, code and constant message", () => {
    const groups = [
      ["NONE", [
        ["invalid_request", "Invalid request"], ["order_not_found", "Order not found"],
        ["concurrency_conflict", "Concurrency conflict"], ["internal_error", "Internal error"],
      ]],
      ["ORDER", [
        ["authorization_missing", "Authorization missing"], ["authorization_mismatch", "Authorization mismatch"],
        ["fulfillment_not_found", "Fulfillment not found"], ["history_unproven", "Issuance history is unproven"],
        ["delivery_identity_conflict", "Delivery identity conflict"],
      ]],
      ["AUTHORIZATION", [
        ["authorization_mismatch", "Authorization mismatch"], ["payment_ineligible", "Payment is ineligible"],
        ["issuance_ineligible", "Issuance is ineligible"], ["stale_lease", "Stale lease"],
        ["history_unproven", "Issuance history is unproven"], ["repair_conflict", "Repair conflict"],
        ["delivery_identity_conflict", "Delivery identity conflict"], ["payload_drift", "Payload drift"],
        ["legacy_delivery_ambiguous", "Legacy delivery is ambiguous"],
        ["delivery_receipt_pending", "Delivery receipt pending"],
        ["entries_count_mismatch", "Entry count mismatch"], ["entry_insert_failed", "Entry insertion failed"],
      ]],
    ] as const;
    for (const [context, codes] of groups) {
      for (const [code, message] of codes) {
        const raw = { ok: false, contract_version: 2, status: "ERROR", context,
          ...(context === "NONE" ? {} : { order_id: ORDER_ID }),
          ...(context === "AUTHORIZATION" ? { authorization_id: AUTHORIZATION_ID } : {}),
          retryable: code === "concurrency_conflict", error: { code, message } };
        for (const parser of [
          parseReconcileAuthorizedFulfillmentResponse, parseEmailDeliveryClaimResponse,
          parseEmailDeliveryAdmissionResponse,
        ]) {
          assert.equal(parser(raw).kind, "business_error", context + "/" + code);
          for (const mutation of [
            { payment_attempt_id: null }, { delivery_attempt_id: DELIVERY_ATTEMPT_ID },
            { admission_id: ADMISSION_ID }, { retryable: code !== "concurrency_conflict" },
            { error: { code, message: "private-sentinel" } },
            { error: { code: "unrecognized", message } },
          ]) {
            const parsed = parser({ ...raw, ...mutation });
            assert.equal(parsed.kind, "malformed_response");
            assert.equal(JSON.stringify(parsed).includes("private-sentinel"), false);
          }
        }
        assert.equal(parseFulfillmentBatchResponse(raw).kind,
          context === "NONE" ? "business_error" : "malformed_response");
      }
    }
  });

  it("retains AP Local history errors and every historical receipt/release boundary", () => {
    for (const [code, message] of [
      ["history_unproven", "Issuance history is unproven"],
      ["repair_conflict", "Repair conflict"],
    ]) {
      const raw = { ok: false, order_id: ORDER_ID, payment_attempt_id: PAYMENT_ATTEMPT_ID,
        public_ref: "ACCESS-001", error: { code, message } };
      assert.deepEqual(parseReconcileFulfillmentResponse(raw), {
        kind: "business_error", rpc: ACCESS_FULFILLMENT_RPC.reconcile, response: raw,
      });
      assert.equal(parseReconcileFulfillmentResponse({
        ...raw, authorization_id: AUTHORIZATION_ID,
      }).kind, "malformed_response");
    }
    for (const [parser, raw] of [
      [parseEmailDeliveryOutcomeResponse, ACCEPTED_SETTLEMENT],
      [parseEmailAdmittedOutcomeResponse, RECEIPT_SUCCESS],
      [parseEmailPreclaimTerminalFailureResponse, EMAIL_PRECLAIM_TERMINAL_FRESH],
      [parseFulfillmentLeaseReleaseResponse, { ok: true, status: "released",
        order_id: ORDER_ID, epoch: 7, retryable: true }],
    ] as const) {
      assert.equal(parser(raw).kind, "success");
      assert.equal(parser({ ...raw, contract_version: 2, authorization: V2_AUTHORIZATIONS[0] }).kind, "malformed_response");
    }
    assert.equal(parseEmailAdmittedOutcomeResponse({
      ...RECEIPT_SUCCESS, idempotent: true, settlement: null,
    }).kind, "success");
    assert.equal(parseEmailAdmittedOutcomeResponse({
      ...RECEIPT_SUCCESS, status: "RECEIPT_RECORDED_PENDING_RECONCILIATION",
    }).kind, "malformed_response");
  });

  it("sends the A-centric RPC once with exact bigint and without a kind selector", async () => {
    const authorization = V2_AUTHORIZATIONS[2]!;
    const transport = new QueueTransport([{ data: v2Reconcile(authorization), error: null }]);
    const client = createAccessFulfillmentClient(transport);
    const result = await client.reconcileAuthorizedOrder({
      orderId: ORDER_ID, authorizationId: AUTHORIZATION_ID,
      reconcileLeaseToken: LEASE_TOKEN, reconcileLeaseEpoch: "9007199254740993",
    });
    assert.equal(result.kind, "success");
    assert.deepEqual(transport.calls, [{
      name: "reconcile_access_authorized_order",
      parameters: { p_order_id: ORDER_ID, p_authorization_id: AUTHORIZATION_ID,
        p_reconcile_lease_token: LEASE_TOKEN, p_reconcile_lease_epoch: "9007199254740993" },
    }]);
  });
});
