import { z } from "zod";

export const ACCESS_FULFILLMENT_RPC = {
  claimBatch: "claim_access_fulfillment_batch",
  reconcile: "reconcile_access_order_fulfillment",
  reconcileAuthorized: "reconcile_access_authorized_order",
  issueEntries: "issue_access_entries_for_paid_order",
  claimEmail: "claim_access_email_delivery",
  readResend: "read_access_event_resend_message",
  admitEmail: "admit_access_email_delivery",
  recordEmailAdmittedOutcome: "record_access_email_admitted_outcome",
  recordEmailOutcome: "record_access_email_delivery_outcome",
  recordEmailPreclaimTerminalFailure: "record_access_email_preclaim_terminal_failure",
  releaseLease: "release_access_fulfillment_lease",
} as const;

export type AccessFulfillmentRpcName =
  (typeof ACCESS_FULFILLMENT_RPC)[keyof typeof ACCESS_FULFILLMENT_RPC];

const uuidSchema = z.string().uuid();
const nonEmptyStringSchema = z.string().min(1);
const sha256HexSchema = z.string().regex(/^[0-9a-f]{64}$/);
const nonNegativeIntegerSchema = z.number().int().safe().nonnegative();
const positiveIntegerSchema = z.number().int().safe().positive();
const positiveSqlIntegerSchema = positiveIntegerSchema.max(2_147_483_647);
const boundedRemainingMillisecondsSchema = nonNegativeIntegerSchema.max(2_147_483_647);
const nonNegativeBigintStringSchema = z.string().regex(/^(0|[1-9][0-9]*)$/).refine(
  (value) => value.length < 19 ||
    (value.length === 19 && value <= "9223372036854775807"),
  "must fit a nonnegative PostgreSQL bigint",
);
const positiveBigintStringSchema = nonNegativeBigintStringSchema.refine(
  (value) => value !== "0",
  "must be positive",
);

const authorizationIdentityShape = {
  authorization_id: uuidSchema,
  authorized_item_set_revision: nonNegativeBigintStringSchema,
  payment_evidence_revision: nonNegativeBigintStringSchema,
} as const;

const eventAuthorizationScope = {
  source_type: z.literal("event"),
  local_id: z.null(),
  event_id: uuidSchema,
} as const;

const accessFulfillmentAuthorizationSchema = z.union([
  z.object({
    ...authorizationIdentityShape,
    fulfillment_authorization_kind: z.literal("APPROVED_PAYMENT"),
    source_type: z.literal("local"),
    local_id: uuidSchema,
    event_id: z.null(),
    payment_attempt_id: uuidSchema,
  }).strict(),
  z.object({
    ...authorizationIdentityShape,
    ...eventAuthorizationScope,
    fulfillment_authorization_kind: z.literal("APPROVED_PAYMENT"),
    payment_attempt_id: uuidSchema,
  }).strict(),
  z.object({
    ...authorizationIdentityShape,
    ...eventAuthorizationScope,
    fulfillment_authorization_kind: z.literal("MANUAL_TRANSFER_CONFIRMED"),
    payment_attempt_id: z.null(),
  }).strict(),
  z.object({
    ...authorizationIdentityShape,
    ...eventAuthorizationScope,
    fulfillment_authorization_kind: z.literal("COURTESY_AUTHORIZED"),
    payment_attempt_id: z.null(),
  }).strict(),
]);

export type AccessFulfillmentAuthorization = z.infer<
  typeof accessFulfillmentAuthorizationSchema
>;

export function parseAccessFulfillmentAuthorization(
  input: unknown,
): AccessFulfillmentAuthorization | null {
  try {
    const parsed = accessFulfillmentAuthorizationSchema.safeParse(input);
    return parsed.success ? Object.freeze(parsed.data) : null;
  } catch {
    return null;
  }
}

export function accessFulfillmentAuthorizationsEqual(
  left: AccessFulfillmentAuthorization,
  right: AccessFulfillmentAuthorization,
): boolean {
  return left.authorization_id === right.authorization_id &&
    left.fulfillment_authorization_kind === right.fulfillment_authorization_kind &&
    left.source_type === right.source_type &&
    left.local_id === right.local_id &&
    left.event_id === right.event_id &&
    left.authorized_item_set_revision === right.authorized_item_set_revision &&
    left.payment_evidence_revision === right.payment_evidence_revision &&
    left.payment_attempt_id === right.payment_attempt_id;
}

// Requests retain the PostgreSQL bigint exactly. A historical numeric reply is
// evidence only within its existing safe-integer domain.
export function accessFulfillmentEpochsEqual(
  left: unknown,
  right: unknown,
): boolean {
  const canonical = (value: unknown): string | null => {
    if (typeof value === "number") {
      return Number.isSafeInteger(value) && value > 0 ? String(value) : null;
    }
    return typeof value === "string" && positiveBigintStringSchema.safeParse(value).success
      ? value : null;
  };
  const first = canonical(left);
  return first !== null && first === canonical(right);
}

export const ACCESS_EMAIL_PRECLAIM_TERMINAL_FAILURE_ERROR_CODES = [
  "order_invalid",
  "order_items_invalid",
  "entries_not_found",
  "entries_invalid",
  "entry_count_mismatch",
  "entry_not_deliverable",
  "source_invalid",
  "invalid_recipient",
] as const;

export type AccessEmailPreclaimTerminalFailureErrorCode =
  (typeof ACCESS_EMAIL_PRECLAIM_TERMINAL_FAILURE_ERROR_CODES)[number];

const accessEmailPreclaimTerminalFailureErrorCodeSchema = z.enum(
  ACCESS_EMAIL_PRECLAIM_TERMINAL_FAILURE_ERROR_CODES,
);

const rpcErrorSchema = z
  .object({
    code: nonEmptyStringSchema,
    message: nonEmptyStringSchema,
  })
  .strict();

const m053ErrorMessages = {
  invalid_request: "Invalid request",
  order_not_found: "Order not found",
  concurrency_conflict: "Concurrency conflict",
  internal_error: "Internal error",
  authorization_missing: "Authorization missing",
  authorization_mismatch: "Authorization mismatch",
  fulfillment_not_found: "Fulfillment not found",
  history_unproven: "Issuance history is unproven",
  delivery_identity_conflict: "Delivery identity conflict",
  payment_ineligible: "Payment is ineligible",
  issuance_ineligible: "Issuance is ineligible",
  stale_lease: "Stale lease",
  repair_conflict: "Repair conflict",
  payload_drift: "Payload drift",
  legacy_delivery_ambiguous: "Legacy delivery is ambiguous",
  delivery_receipt_pending: "Delivery receipt pending",
  entries_count_mismatch: "Entry count mismatch",
  entry_insert_failed: "Entry insertion failed",
} as const;

const v2ErrorBaseShape = {
  ok: z.literal(false),
  contract_version: z.literal(2),
  status: z.literal("ERROR"),
} as const;

const v2ErrorSchema = z.discriminatedUnion("context", [
  z.object({
    ...v2ErrorBaseShape,
    context: z.literal("NONE"),
    retryable: z.boolean(),
    error: z.object({
      code: z.enum(["invalid_request", "order_not_found", "concurrency_conflict", "internal_error"]),
      message: nonEmptyStringSchema,
    }).strict(),
  }).strict(),
  z.object({
    ...v2ErrorBaseShape,
    context: z.literal("ORDER"),
    order_id: uuidSchema,
    retryable: z.literal(false),
    error: z.object({
      code: z.enum([
        "authorization_missing", "authorization_mismatch", "fulfillment_not_found",
        "history_unproven", "delivery_identity_conflict",
      ]),
      message: nonEmptyStringSchema,
    }).strict(),
  }).strict(),
  z.object({
    ...v2ErrorBaseShape,
    context: z.literal("AUTHORIZATION"),
    order_id: uuidSchema,
    authorization_id: uuidSchema,
    retryable: z.literal(false),
    error: z.object({
      code: z.enum([
        "authorization_mismatch", "payment_ineligible", "issuance_ineligible",
        "stale_lease", "history_unproven", "repair_conflict",
        "delivery_identity_conflict", "payload_drift", "legacy_delivery_ambiguous",
        "delivery_receipt_pending", "entries_count_mismatch", "entry_insert_failed",
      ]),
      message: nonEmptyStringSchema,
    }).strict(),
  }).strict(),
]).superRefine((value, context) => {
  if (value.error.message !== m053ErrorMessages[value.error.code] ||
      value.retryable !== (value.error.code === "concurrency_conflict")) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["error"],
      message: "must match the closed error contract",
    });
  }
});

type V2FulfillmentError = z.infer<typeof v2ErrorSchema>;

const v2WorkItemShape = {
  order_id: uuidSchema,
  issuance_status: z.enum(["pending", "partial", "complete", "manual_review"]),
  email_status: z.enum(["pending", "processing", "failed", "sent", "manual_review"]),
  expected_entries: nonNegativeIntegerSchema,
  issued_entries: nonNegativeIntegerSchema,
  email_generation: positiveIntegerSchema,
  reconcile_lease_epoch: positiveBigintStringSchema,
} as const;

const v2AuthorizedWorkItemSchema = z.object({
  ...v2WorkItemShape,
  work_authority: z.literal("AUTHORIZED"),
  authorization: accessFulfillmentAuthorizationSchema,
  work_type: z.enum(["issuance", "email"]),
  resend: z.object({
    request_id: uuidSchema,
    entry_ids: z.array(uuidSchema).min(1).refine((ids) => new Set(ids).size === ids.length),
  }).strict().optional(),
}).strict();

const v2LocalBootstrapWorkItemSchema = z.object({
  ...v2WorkItemShape,
  work_authority: z.literal("LOCAL_INITIAL_BOOTSTRAP"),
  source_type: z.literal("local"),
  local_id: uuidSchema,
  event_id: z.null(),
  approved_payment_attempt_id: uuidSchema,
  work_type: z.literal("issuance"),
}).strict();

const v2ClaimBatchSuccessSchema = z.object({
  ok: z.literal(true),
  contract_version: z.literal(2),
  claimed_count: nonNegativeIntegerSchema,
  idempotent: z.boolean(),
  items: z.array(z.discriminatedUnion("work_authority", [
    v2AuthorizedWorkItemSchema,
    v2LocalBootstrapWorkItemSchema,
  ])),
}).strict().superRefine((value, context) => {
  if (value.claimed_count !== value.items.length ||
      (value.idempotent && value.claimed_count === 0) ||
      new Set(value.items.map((item) => item.order_id)).size !== value.items.length ||
      value.items.some(item => item.work_authority === "AUTHORIZED" && item.resend !== undefined &&
        (item.work_type !== "email" || item.authorization.source_type !== "event" ||
         item.authorization.fulfillment_authorization_kind !== "APPROVED_PAYMENT" ||
         item.email_generation <= 1 || item.issuance_status !== "complete" || item.email_status !== "pending" ||
         item.issued_entries !== item.expected_entries || item.resend.entry_ids.length > item.issued_entries ||
         value.items.length !== 1))) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["items"],
      message: "must match the closed batch identity and count",
    });
  }
});

export type AuthorizedFulfillmentWorkItem = z.infer<typeof v2AuthorizedWorkItemSchema>;
export type LocalBootstrapFulfillmentWorkItem = z.infer<typeof v2LocalBootstrapWorkItemSchema>;

const claimBatchSuccessSchema = z
  .object({
    ok: z.literal(true),
    claimed_count: nonNegativeIntegerSchema,
    idempotent: z.boolean(),
    items: z.array(
      z
        .object({
          order_id: uuidSchema,
          approved_payment_attempt_id: uuidSchema,
          work_type: z.enum(["issuance", "email"]),
          issuance_status: z.enum(["pending", "partial", "complete", "manual_review"]),
          email_status: z.enum(["pending", "processing", "failed", "sent", "manual_review"]),
          expected_entries: nonNegativeIntegerSchema,
          issued_entries: nonNegativeIntegerSchema,
          email_generation: positiveIntegerSchema,
          reconcile_lease_epoch: positiveIntegerSchema,
        })
        .strict(),
    ),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.claimed_count !== value.items.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["claimed_count"],
        message: "must equal the number of returned items",
      });
    }

    if (value.idempotent && value.claimed_count === 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["idempotent"],
        message: "cannot be true when claimed_count is zero",
      });
    }
  });

const claimBatchErrorSchema = z
  .object({
    ok: z.literal(false),
    retryable: z.boolean().optional(),
    error: rpcErrorSchema,
  })
  .strict();

const reconcileSuccessSchema = z
  .object({
    ok: z.literal(true),
    status: z.literal("issued"),
    order_id: uuidSchema,
    payment_attempt_id: uuidSchema,
    public_ref: nonEmptyStringSchema,
    expected_entries: nonNegativeIntegerSchema,
    existing_entries_before: nonNegativeIntegerSchema,
    inserted_entries: nonNegativeIntegerSchema,
    total_entries: nonNegativeIntegerSchema,
    idempotent: z.boolean(),
  })
  .strict();

const durableReconcileSuccessSchema = reconcileSuccessSchema.extend({
  delivery_authority: z.literal("durable"),
  authorization_id: uuidSchema,
}).strict();

const reconcileSuccessResponseSchema = z.union([
  durableReconcileSuccessSchema,
  reconcileSuccessSchema,
]);

const reconcileErrorSchema = z
  .object({
    ok: z.literal(false),
    retryable: z.boolean().optional(),
    order_id: uuidSchema.optional(),
    payment_attempt_id: uuidSchema.optional(),
    public_ref: nonEmptyStringSchema.optional(),
    expected_entries: nonNegativeIntegerSchema.optional(),
    existing_entries_before: nonNegativeIntegerSchema.optional(),
    inserted_entries: nonNegativeIntegerSchema.optional(),
    total_entries: nonNegativeIntegerSchema.optional(),
    idempotent: z.boolean().optional(),
    error: rpcErrorSchema,
  })
  .strict();

const v2ReconcileSuccessSchema = z.object({
  ok: z.literal(true),
  contract_version: z.literal(2),
  status: z.literal("issued"),
  order_id: uuidSchema,
  public_ref: nonEmptyStringSchema,
  authorization: accessFulfillmentAuthorizationSchema,
  expected_entries: nonNegativeIntegerSchema,
  existing_entries_before: nonNegativeIntegerSchema,
  inserted_entries: nonNegativeIntegerSchema,
  total_entries: nonNegativeIntegerSchema,
  idempotent: z.boolean(),
  delivery_authority: z.literal("durable"),
}).strict().superRefine((value, context) => {
  if (value.total_entries !== value.expected_entries ||
      value.existing_entries_before + value.inserted_entries !== value.total_entries ||
      (value.idempotent && value.inserted_entries !== 0)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["total_entries"],
      message: "must match the observed complete universe",
    });
  }
});

const emailClaimProcessingShape = {
  ok: z.literal(true),
  status: z.literal("processing"),
  order_id: uuidSchema,
  delivery_attempt_id: uuidSchema,
  generation: positiveIntegerSchema,
  provider: z.literal("resend"),
  idempotency_key: nonEmptyStringSchema,
  entry_ids: z.array(uuidSchema).min(1),
  entry_snapshot_hash: sha256HexSchema,
  template_version: nonEmptyStringSchema,
  epoch: positiveIntegerSchema,
  idempotent: z.boolean(),
} as const;

function validateUniqueEmailClaimEntryIds(
  value: { entry_ids: string[] },
  context: z.RefinementCtx,
): void {
  if (new Set(value.entry_ids).size !== value.entry_ids.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["entry_ids"],
      message: "must not contain duplicate entry IDs",
    });
  }
}

// Migration 046 never returns provider_call_count; strict parsing rejects that invented field.
const legacyEmailClaimProcessingSchema = z
  .object(emailClaimProcessingShape)
  .strict()
  .superRefine(validateUniqueEmailClaimEntryIds);

const correlatedEmailClaimProcessingShape = {
  ...emailClaimProcessingShape,
  entry_count: positiveIntegerSchema,
  request_payload_hash: sha256HexSchema,
  idempotency_remaining_ms: nonNegativeIntegerSchema,
} as const;

function validateEmailClaimCorrelation(
  value: {
    entry_ids: string[];
    entry_count: number;
    idempotency_key: string;
    delivery_attempt_id: string;
  },
  context: z.RefinementCtx,
): void {
  validateUniqueEmailClaimEntryIds(value, context);

  if (value.entry_count !== value.entry_ids.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["entry_count"],
      message: "must equal the number of returned entry IDs",
    });
  }

  if (value.idempotency_key !== `access-email-delivery/${value.delivery_attempt_id}`) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["idempotency_key"],
      message: "must correlate to delivery_attempt_id",
    });
  }
}

const correlatedEmailClaimProcessingSchema = z
  .object(correlatedEmailClaimProcessingShape)
  .strict()
  .superRefine(validateEmailClaimCorrelation);

// Only this closed F01 variant supplies the authoritative admission ordinal.
// Historical processing responses remain readable, but never acquire this field.
const f01EmailClaimProcessingSchema = z
  .object({
    ...correlatedEmailClaimProcessingShape,
    generation: positiveSqlIntegerSchema,
    provider_call_ordinal: positiveSqlIntegerSchema,
  })
  .strict()
  .superRefine(validateEmailClaimCorrelation);

const v2EmailClaimProcessingSchema = z.object({
  ...correlatedEmailClaimProcessingShape,
  contract_version: z.literal(2),
  authorization: accessFulfillmentAuthorizationSchema,
  generation: positiveSqlIntegerSchema,
  provider_call_ordinal: positiveSqlIntegerSchema,
  epoch: positiveBigintStringSchema,
}).strict().superRefine(validateEmailClaimCorrelation);

export type V2EmailDeliveryProcessingResponse = z.infer<
  typeof v2EmailClaimProcessingSchema
>;
export type AdmissibleEmailDeliveryProcessingResponse =
  | F01EmailDeliveryProcessingResponse
  | V2EmailDeliveryProcessingResponse;

export type LegacyEmailDeliveryProcessingResponse = z.infer<
  typeof legacyEmailClaimProcessingSchema
>;

export type CorrelatedEmailDeliveryProcessingResponse = z.infer<
  typeof correlatedEmailClaimProcessingSchema
>;

export type F01EmailDeliveryProcessingResponse = z.infer<
  typeof f01EmailClaimProcessingSchema
>;

export type EmailDeliveryProcessingResponse =
  | LegacyEmailDeliveryProcessingResponse
  | CorrelatedEmailDeliveryProcessingResponse
  | F01EmailDeliveryProcessingResponse
  | V2EmailDeliveryProcessingResponse;

export function isCorrelatedEmailDeliveryProcessingResponse(
  response: unknown,
): response is CorrelatedEmailDeliveryProcessingResponse | AdmissibleEmailDeliveryProcessingResponse {
  return correlatedEmailClaimProcessingSchema.safeParse(response).success ||
    f01EmailClaimProcessingSchema.safeParse(response).success ||
    v2EmailClaimProcessingSchema.safeParse(response).success;
}

export function isF01EmailDeliveryProcessingResponse(
  response: unknown,
): response is AdmissibleEmailDeliveryProcessingResponse {
  return f01EmailClaimProcessingSchema.safeParse(response).success ||
    v2EmailClaimProcessingSchema.safeParse(response).success;
}

const emailClaimSkippedSchema = z
  .object({
    ok: z.literal(true),
    status: z.literal("skipped_sent"),
    order_id: uuidSchema,
    generation: positiveIntegerSchema,
    epoch: positiveIntegerSchema,
    idempotent: z.literal(true),
  })
  .strict();

const v2EmailClaimSkippedSchema = z.object({
  ok: z.literal(true),
  contract_version: z.literal(2),
  status: z.literal("skipped_sent"),
  order_id: uuidSchema,
  authorization: accessFulfillmentAuthorizationSchema,
  generation: positiveIntegerSchema,
  epoch: positiveBigintStringSchema,
  idempotent: z.literal(true),
}).strict();

const emailClaimErrorSchema = z
  .object({
    ok: z.literal(false),
    retryable: z.boolean().optional(),
    order_id: uuidSchema.optional(),
    delivery_attempt_id: uuidSchema.nullable().optional(),
    generation: positiveIntegerSchema.optional(),
    epoch: positiveIntegerSchema.optional(),
    error: rpcErrorSchema,
  })
  .strict()
  .transform(({ delivery_attempt_id: deliveryAttemptId, ...response }) => ({
    ...response,
    ...(deliveryAttemptId === null || deliveryAttemptId === undefined
      ? {}
      : { delivery_attempt_id: deliveryAttemptId }),
  }));

const acceptedEmailOutcomeSchema = z
  .object({
    ok: z.literal(true),
    status: z.literal("accepted"),
    accepted: z.literal(true),
    manual_review: z.boolean(),
    order_id: uuidSchema,
    delivery_attempt_id: uuidSchema,
    idempotent: z.boolean(),
  })
  .strict();

const replayedEmailOutcomeSchema = z
  .object({
    ok: z.literal(true),
    status: z.enum(["failed", "ambiguous"]),
    order_id: uuidSchema,
    delivery_attempt_id: uuidSchema,
    idempotent: z.literal(true),
  })
  .strict();

const recordedEmailOutcomeSchema = z
  .object({
    ok: z.literal(true),
    status: z.enum(["failed", "ambiguous", "manual_review"]),
    manual_review: z.boolean(),
    order_id: uuidSchema,
    delivery_attempt_id: uuidSchema,
    retryable: z.boolean(),
    idempotent: z.literal(false),
  })
  .strict()
  .superRefine((value, context) => {
    const expectedManualReview = value.status === "manual_review";
    if (value.manual_review !== expectedManualReview) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["manual_review"],
        message: "is inconsistent with status",
      });
    }

    if (value.retryable === expectedManualReview) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["retryable"],
        message: "is inconsistent with status",
      });
    }
  });

const emailOutcomeErrorSchema = z
  .object({
    ok: z.literal(false),
    retryable: z.boolean().optional(),
    order_id: uuidSchema.optional(),
    delivery_attempt_id: uuidSchema.optional(),
    error: rpcErrorSchema,
  })
  .strict();

const emailAdmissionIdentityErrorSchema = z.object({
  code: z.literal("admission_identity_conflict"),
  message: z.enum([
    "Admission identity conflict",
    "Delivery admission correlation mismatch",
  ]),
}).strict();

const emailAdmissionErrorSchema = z.object({
  ok: z.literal(false),
  retryable: z.literal(false),
  error: z.union([
    emailAdmissionIdentityErrorSchema,
    z.object({ code: z.literal("stale_lease"), message: z.literal("Stale lease") }).strict(),
  ]),
}).strict();

const emailAdmissionSuccessShape = {
  ok: z.literal(true),
  admission_id: uuidSchema,
  order_id: uuidSchema,
  delivery_attempt_id: uuidSchema,
  provider_call_ordinal: positiveSqlIntegerSchema,
  generation: positiveSqlIntegerSchema,
  authorization_id: uuidSchema,
  authorized_item_set_revision: nonNegativeBigintStringSchema,
  payment_evidence_revision: nonNegativeBigintStringSchema,
  epoch: positiveBigintStringSchema,
  request_payload_hash: sha256HexSchema,
  idempotency_key: nonEmptyStringSchema,
  idempotency_remaining_ms: boundedRemainingMillisecondsSchema,
  lease_remaining_ms: boundedRemainingMillisecondsSchema,
  idempotent: z.boolean(),
} as const;

const emailAdmissionSuccessSchema = z.discriminatedUnion("status", [
  z.object({
    ...emailAdmissionSuccessShape,
    status: z.literal("ADMITTED"),
    decision_code: z.null(),
  }).strict(),
  z.object({
    ...emailAdmissionSuccessShape,
    status: z.literal("DENIED_NO_SEND"),
    decision_code: z.enum([
      "payment_ineligible",
      "issuance_ineligible",
      "payload_drift",
      "idempotency_window_expired",
      "lease_expired",
    ]),
  }).strict(),
]).superRefine((value, context) => {
  if (value.idempotency_key !== `access-email-delivery/${value.delivery_attempt_id}`) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["idempotency_key"],
      message: "must correlate to delivery_attempt_id",
    });
  }
});

const v2EmailAdmissionShape = {
  ...emailAdmissionSuccessShape,
  contract_version: z.literal(2),
  authorization: accessFulfillmentAuthorizationSchema,
} as const;

const v2EmailAdmissionSuccessSchema = z.discriminatedUnion("status", [
  z.object({
    ...v2EmailAdmissionShape,
    status: z.literal("ADMITTED"),
    decision_code: z.null(),
  }).strict(),
  z.object({
    ...v2EmailAdmissionShape,
    status: z.literal("DENIED_NO_SEND"),
    decision_code: z.enum([
      "payment_ineligible", "issuance_ineligible", "payload_drift",
      "idempotency_window_expired", "lease_expired",
    ]),
  }).strict(),
]).superRefine((value, context) => {
  if (value.idempotency_key !== "access-email-delivery/" + value.delivery_attempt_id ||
      value.authorization_id !== value.authorization.authorization_id ||
      value.authorized_item_set_revision !== value.authorization.authorized_item_set_revision ||
      value.payment_evidence_revision !== value.authorization.payment_evidence_revision ||
      (value.status === "DENIED_NO_SEND" &&
        value.authorization.fulfillment_authorization_kind !== "APPROVED_PAYMENT" &&
        value.decision_code === "payment_ineligible")) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["authorization"],
      message: "must correlate to the closed admission identity",
    });
  }
});

const emailAdmittedOutcomeErrorSchema = z.object({
  ok: z.literal(false),
  retryable: z.literal(false),
  error: z.union([
    z.object({
      code: z.literal("admission_identity_conflict"),
      message: z.literal("Admission identity conflict"),
    }).strict(),
    z.object({
      code: z.literal("outcome_conflict"),
      message: z.literal("Admitted outcome conflict"),
    }).strict(),
  ]),
}).strict();

const emailOutcomeSuccessSchema = z.union([
  acceptedEmailOutcomeSchema,
  replayedEmailOutcomeSchema,
  recordedEmailOutcomeSchema,
]);

const emailAdmittedOutcomeSuccessSchema = z.object({
  ok: z.literal(true),
  status: z.enum(["SETTLED", "RECEIPT_RECORDED_PENDING_RECONCILIATION"]),
  admission_id: uuidSchema,
  order_id: uuidSchema,
  delivery_attempt_id: uuidSchema,
  outcome: z.enum(["accepted", "failed", "ambiguous"]),
  idempotent: z.boolean(),
  // Exact receipt replay can observe an already projected D after its fence
  // expired. SQL returns SETTLED with null in that case, without a new settlement.
  settlement: emailOutcomeSuccessSchema.nullable(),
}).strict().superRefine((value, context) => {
  if (value.status === "RECEIPT_RECORDED_PENDING_RECONCILIATION" &&
      value.settlement !== null) {
    context.addIssue({
      code: z.ZodIssueCode.custom, path: ["settlement"],
      message: "pending reconciliation cannot claim canonical settlement",
    });
  }
  if (value.settlement !== null && (
    value.settlement.order_id !== value.order_id ||
    value.settlement.delivery_attempt_id !== value.delivery_attempt_id ||
    (value.settlement.status !== value.outcome &&
      !(value.settlement.status === "manual_review" && value.outcome !== "accepted"))
  )) {
    context.addIssue({
      code: z.ZodIssueCode.custom, path: ["settlement"],
      message: "must correlate to the admitted outcome",
    });
  }
});

const freshEmailPreclaimTerminalFailureSchema = z
  .object({
    ok: z.literal(true),
    status: z.literal("manual_review"),
    terminal: z.literal(true),
    order_id: uuidSchema,
    generation: positiveIntegerSchema,
    epoch: positiveIntegerSchema,
    error_code: accessEmailPreclaimTerminalFailureErrorCodeSchema,
    idempotent: z.literal(false),
  })
  .strict();

const resendPreclaimDeniedSchema = freshEmailPreclaimTerminalFailureSchema.extend({
  status: z.literal("resend_denied"), request_id: uuidSchema, idempotent: z.boolean(),
}).strict();

const replayedEmailPreclaimTerminalFailureSchema = z
  .object({
    ok: z.literal(true),
    status: z.literal("manual_review"),
    terminal: z.literal(true),
    order_id: uuidSchema,
    generation: positiveIntegerSchema,
    epoch: positiveIntegerSchema,
    error_code: accessEmailPreclaimTerminalFailureErrorCodeSchema,
    idempotent: z.literal(true),
  })
  .strict();

const emailPreclaimTerminalFailureNoOrderErrorSchema = z
  .object({
    ok: z.literal(false),
    error: z
      .object({
        code: z.enum([
          "invalid_request",
          "invalid_error_code",
          "order_not_found",
          "internal_error",
        ]),
        message: nonEmptyStringSchema,
      })
      .strict(),
  })
  .strict();

const emailPreclaimTerminalFailureOrderErrorSchema = z
  .object({
    ok: z.literal(false),
    order_id: uuidSchema,
    error: z
      .object({
        code: z.enum([
          "fulfillment_not_found",
          "stale_lease",
          "generation_mismatch",
          "provider_outcome_required",
          "delivery_state_conflict",
          "email_already_sent",
        ]),
        message: nonEmptyStringSchema,
      })
      .strict(),
  })
  .strict();

const emailPreclaimTerminalFailureConcurrencyErrorSchema = z
  .object({
    ok: z.literal(false),
    retryable: z.literal(true),
    error: z
      .object({
        code: z.literal("concurrency_conflict"),
        message: nonEmptyStringSchema,
      })
      .strict(),
  })
  .strict();

const terminalLeaseReleaseSchema = z
  .object({
    ok: z.literal(true),
    status: z.literal("released"),
    terminal: z.literal(true),
    order_id: uuidSchema,
    epoch: positiveIntegerSchema,
    retryable: z.literal(false),
  })
  .strict();

const retryableLeaseReleaseSchema = z
  .object({
    ok: z.literal(true),
    status: z.literal("released"),
    order_id: uuidSchema,
    epoch: positiveIntegerSchema,
    retryable: z.literal(true),
  })
  .strict();

const leaseReleaseErrorSchema = z
  .object({
    ok: z.literal(false),
    retryable: z.boolean().optional(),
    order_id: uuidSchema.optional(),
    epoch: positiveIntegerSchema.optional(),
    error: rpcErrorSchema,
  })
  .strict();

const responseDiscriminatorSchema = z
  .object({
    ok: z.unknown().optional(),
    status: z.unknown().optional(),
  })
  .passthrough();

export interface MalformedRpcResponse {
  kind: "malformed_response";
  rpc: AccessFulfillmentRpcName;
  field: string;
  reason: string;
}

export interface UnknownRpcStatus {
  kind: "unknown_status";
  rpc: AccessFulfillmentRpcName;
  field: "status";
  status: string;
}

export interface TransportRpcError {
  kind: "transport_error";
  rpc: AccessFulfillmentRpcName;
  code?: string;
  message: "Supabase RPC transport failed";
}

export interface SuccessfulRpcResponse<Response> {
  kind: "success";
  rpc: AccessFulfillmentRpcName;
  response: Response;
}

export interface BusinessRpcError<Response> {
  kind: "business_error";
  rpc: AccessFulfillmentRpcName;
  response: Response;
}

export type ClaimFulfillmentBatchResponse =
  | SuccessfulRpcResponse<z.infer<typeof claimBatchSuccessSchema> | z.infer<typeof v2ClaimBatchSuccessSchema>>
  | BusinessRpcError<z.infer<typeof claimBatchErrorSchema> | V2FulfillmentError>
  | MalformedRpcResponse;

export type ReconcileFulfillmentResponse =
  | SuccessfulRpcResponse<z.infer<typeof reconcileSuccessResponseSchema>>
  | BusinessRpcError<z.infer<typeof reconcileErrorSchema>>
  | MalformedRpcResponse
  | UnknownRpcStatus;

export type ReconcileAuthorizedFulfillmentResponse =
  | SuccessfulRpcResponse<z.infer<typeof v2ReconcileSuccessSchema>>
  | BusinessRpcError<V2FulfillmentError>
  | MalformedRpcResponse;
export type EmailDeliveryClaimResponse =
  | SuccessfulRpcResponse<
      EmailDeliveryProcessingResponse | z.infer<typeof emailClaimSkippedSchema> | z.infer<typeof v2EmailClaimSkippedSchema>
    >
  | BusinessRpcError<z.infer<typeof emailClaimErrorSchema> | V2FulfillmentError>
  | MalformedRpcResponse
  | UnknownRpcStatus;

export type EmailDeliveryOutcomeResponse =
  | SuccessfulRpcResponse<
      | z.infer<typeof acceptedEmailOutcomeSchema>
      | z.infer<typeof replayedEmailOutcomeSchema>
      | z.infer<typeof recordedEmailOutcomeSchema>
    >
  | BusinessRpcError<z.infer<typeof emailOutcomeErrorSchema>>
  | MalformedRpcResponse
  | UnknownRpcStatus;

export type EmailDeliveryAdmissionResponse =
  | SuccessfulRpcResponse<z.infer<typeof emailAdmissionSuccessSchema> | z.infer<typeof v2EmailAdmissionSuccessSchema>>
  | BusinessRpcError<z.infer<typeof emailAdmissionErrorSchema> | V2FulfillmentError>
  | MalformedRpcResponse;

export type EmailAdmittedOutcomeResponse =
  | SuccessfulRpcResponse<z.infer<typeof emailAdmittedOutcomeSuccessSchema>>
  | BusinessRpcError<z.infer<typeof emailAdmittedOutcomeErrorSchema>>
  | MalformedRpcResponse;

export type EmailPreclaimTerminalFailureResponse =
  | SuccessfulRpcResponse<
      | z.infer<typeof resendPreclaimDeniedSchema>
      | z.infer<typeof freshEmailPreclaimTerminalFailureSchema>
      | z.infer<typeof replayedEmailPreclaimTerminalFailureSchema>
    >
  | BusinessRpcError<
      | z.infer<typeof emailPreclaimTerminalFailureNoOrderErrorSchema>
      | z.infer<typeof emailPreclaimTerminalFailureOrderErrorSchema>
      | z.infer<typeof emailPreclaimTerminalFailureConcurrencyErrorSchema>
    >
  | MalformedRpcResponse
  | UnknownRpcStatus;

export type FulfillmentLeaseReleaseResponse =
  | SuccessfulRpcResponse<
      z.infer<typeof terminalLeaseReleaseSchema> | z.infer<typeof retryableLeaseReleaseSchema>
    >
  | BusinessRpcError<z.infer<typeof leaseReleaseErrorSchema>>
  | MalformedRpcResponse
  | UnknownRpcStatus;

function malformedResponse(
  rpc: AccessFulfillmentRpcName,
  error: z.ZodError,
): MalformedRpcResponse {
  const issue = error.issues[0];
  return {
    kind: "malformed_response",
    rpc,
    field: issue?.path.length ? issue.path.join(".") : "$",
    reason: issue?.message ?? "response does not match the RPC contract",
  };
}

function unknownStatus(
  rpc: AccessFulfillmentRpcName,
  input: unknown,
  knownStatuses: ReadonlySet<string>,
): UnknownRpcStatus | undefined {
  const discriminator = responseDiscriminatorSchema.safeParse(input);
  if (
    discriminator.success &&
    discriminator.data.ok === true &&
    typeof discriminator.data.status === "string" &&
    !knownStatuses.has(discriminator.data.status)
  ) {
    return {
      kind: "unknown_status",
      rpc,
      field: "status",
      status: discriminator.data.status,
    };
  }

  return undefined;
}

export function parseFulfillmentBatchResponse(input: unknown, includeEventResends = false): ClaimFulfillmentBatchResponse {
  const success = z.union([v2ClaimBatchSuccessSchema, claimBatchSuccessSchema]).safeParse(input);
  if (success.success) {
    if (!includeEventResends && success.data.items.some(item => "resend" in item && item.resend !== undefined)) {
      return malformedClosedDeliveryResponse(ACCESS_FULFILLMENT_RPC.claimBatch);
    }
    return { kind: "success", rpc: ACCESS_FULFILLMENT_RPC.claimBatch, response: success.data };
  }

  const businessError = z.union([
    v2ErrorSchema.refine((value) => value.context === "NONE"),
    claimBatchErrorSchema,
  ]).safeParse(input);
  if (businessError.success) {
    return {
      kind: "business_error",
      rpc: ACCESS_FULFILLMENT_RPC.claimBatch,
      response: businessError.data,
    };
  }

  return hasContractVersion(input)
    ? malformedClosedDeliveryResponse(ACCESS_FULFILLMENT_RPC.claimBatch)
    : malformedResponse(ACCESS_FULFILLMENT_RPC.claimBatch, success.error);
}

function parseReconcileResponse(
  input: unknown,
  rpc: typeof ACCESS_FULFILLMENT_RPC.reconcile | typeof ACCESS_FULFILLMENT_RPC.issueEntries,
): ReconcileFulfillmentResponse {
  const success = reconcileSuccessResponseSchema.safeParse(input);
  if (success.success) {
    return { kind: "success", rpc, response: success.data };
  }

  const businessError = reconcileErrorSchema.safeParse(input);
  if (businessError.success) {
    return { kind: "business_error", rpc, response: businessError.data };
  }

  const statusError = unknownStatus(rpc, input, new Set(["issued"]));
  return statusError ?? malformedResponse(rpc, success.error);
}

export function parseReconcileFulfillmentResponse(input: unknown): ReconcileFulfillmentResponse {
  return parseReconcileResponse(input, ACCESS_FULFILLMENT_RPC.reconcile);
}

export function parseIssueAccessEntriesResponse(input: unknown): ReconcileFulfillmentResponse {
  return parseReconcileResponse(input, ACCESS_FULFILLMENT_RPC.issueEntries);
}

export function parseReconcileAuthorizedFulfillmentResponse(
  input: unknown,
  expected?: ReconcileAuthorizedOrderInput,
): ReconcileAuthorizedFulfillmentResponse {
  const rpc = ACCESS_FULFILLMENT_RPC.reconcileAuthorized;
  const success = v2ReconcileSuccessSchema.safeParse(input);
  if (success.success) {
    if (expected && (success.data.order_id !== expected.orderId ||
        success.data.authorization.authorization_id !== expected.authorizationId)) {
      return malformedClosedDeliveryResponse(rpc);
    }
    return { kind: "success", rpc, response: success.data };
  }
  const businessError = v2ErrorSchema.safeParse(input);
  if (businessError.success) {
    const response = businessError.data;
    if (expected && (
      ("order_id" in response && response.order_id !== expected.orderId) ||
      ("authorization_id" in response && response.authorization_id !== expected.authorizationId)
    )) {
      return malformedClosedDeliveryResponse(rpc);
    }
    return { kind: "business_error", rpc, response };
  }
  return malformedClosedDeliveryResponse(rpc);
}

export function parseEmailDeliveryClaimResponse(input: unknown): EmailDeliveryClaimResponse {
  const success = z
    .union([
      v2EmailClaimProcessingSchema,
      v2EmailClaimSkippedSchema,
      f01EmailClaimProcessingSchema,
      correlatedEmailClaimProcessingSchema,
      legacyEmailClaimProcessingSchema,
      emailClaimSkippedSchema,
    ])
    .safeParse(input);
  if (success.success) {
    return { kind: "success", rpc: ACCESS_FULFILLMENT_RPC.claimEmail, response: success.data };
  }

  const businessError = z.union([v2ErrorSchema, emailClaimErrorSchema]).safeParse(input);
  if (businessError.success) {
    return {
      kind: "business_error",
      rpc: ACCESS_FULFILLMENT_RPC.claimEmail,
      response: businessError.data,
    };
  }

  const statusError = unknownStatus(
    ACCESS_FULFILLMENT_RPC.claimEmail,
    input,
    new Set(["processing", "skipped_sent"]),
  );
  return hasContractVersion(input)
    ? malformedClosedDeliveryResponse(ACCESS_FULFILLMENT_RPC.claimEmail)
    : statusError ?? malformedResponse(ACCESS_FULFILLMENT_RPC.claimEmail, success.error);
}

export function parseEmailDeliveryOutcomeResponse(input: unknown): EmailDeliveryOutcomeResponse {
  const success = emailOutcomeSuccessSchema.safeParse(input);
  if (success.success) {
    return {
      kind: "success",
      rpc: ACCESS_FULFILLMENT_RPC.recordEmailOutcome,
      response: success.data,
    };
  }

  const businessError = emailOutcomeErrorSchema.safeParse(input);
  if (businessError.success) {
    return {
      kind: "business_error",
      rpc: ACCESS_FULFILLMENT_RPC.recordEmailOutcome,
      response: businessError.data,
    };
  }

  const statusError = unknownStatus(
    ACCESS_FULFILLMENT_RPC.recordEmailOutcome,
    input,
    new Set(["accepted", "failed", "ambiguous", "manual_review"]),
  );
  return statusError ?? malformedResponse(ACCESS_FULFILLMENT_RPC.recordEmailOutcome, success.error);
}

function hasContractVersion(input: unknown): boolean {
  return typeof input === "object" && input !== null &&
    Object.prototype.hasOwnProperty.call(input, "contract_version");
}
function malformedClosedDeliveryResponse(rpc: AccessFulfillmentRpcName): MalformedRpcResponse {
  // Zod diagnostics may contain an unrecognized key or received enum value.
  // These RPCs must never echo response data, including malformed fields.
  return {
    kind: "malformed_response",
    rpc,
    field: "$",
    reason: "response does not match the closed delivery RPC contract",
  };
}

export function parseEmailDeliveryAdmissionResponse(
  input: unknown,
  expected?: AdmitEmailDeliveryInput,
): EmailDeliveryAdmissionResponse {
  const rpc = ACCESS_FULFILLMENT_RPC.admitEmail;
  const success = z.union([v2EmailAdmissionSuccessSchema, emailAdmissionSuccessSchema]).safeParse(input);
  if (success.success) {
    const response = success.data;
    if (expected && (
      response.admission_id !== expected.admissionId ||
      response.order_id !== expected.orderId ||
      response.delivery_attempt_id !== expected.deliveryAttemptId ||
      response.provider_call_ordinal !== expected.providerCallOrdinal ||
      response.generation !== expected.generation ||
      response.epoch !== expected.reconcileLeaseEpoch ||
      response.request_payload_hash !== expected.requestPayloadHash ||
      response.idempotency_key !== expected.idempotencyKey ||
      (expected.authorization !== undefined &&
        (!("authorization" in response) ||
          !accessFulfillmentAuthorizationsEqual(response.authorization, expected.authorization)))
    )) {
      return malformedClosedDeliveryResponse(rpc);
    }
    return { kind: "success", rpc, response };
  }
  const businessError = z.union([v2ErrorSchema, emailAdmissionErrorSchema]).safeParse(input);
  return businessError.success
    ? { kind: "business_error", rpc, response: businessError.data }
    : malformedClosedDeliveryResponse(rpc);
}

export function parseEmailAdmittedOutcomeResponse(
  input: unknown,
  expected?: RecordEmailAdmittedOutcomeInput,
): EmailAdmittedOutcomeResponse {
  const rpc = ACCESS_FULFILLMENT_RPC.recordEmailAdmittedOutcome;
  const success = emailAdmittedOutcomeSuccessSchema.safeParse(input);
  if (success.success) {
    const response = success.data;
    if (expected && (
      response.admission_id !== expected.admissionId ||
      response.order_id !== expected.orderId ||
      response.delivery_attempt_id !== expected.deliveryAttemptId ||
      response.outcome !== expected.outcome
    )) {
      return malformedClosedDeliveryResponse(rpc);
    }
    return { kind: "success", rpc, response };
  }
  const businessError = emailAdmittedOutcomeErrorSchema.safeParse(input);
  return businessError.success
    ? { kind: "business_error", rpc, response: businessError.data }
    : malformedClosedDeliveryResponse(rpc);
}

export function parseEmailPreclaimTerminalFailureResponse(
  input: unknown,
  resendRequestId?: string,
): EmailPreclaimTerminalFailureResponse {
  if (resendRequestId !== undefined) {
    const denied = resendPreclaimDeniedSchema.safeParse(input);
    if (denied.success && denied.data.request_id === resendRequestId) {
      return { kind: "success", rpc: ACCESS_FULFILLMENT_RPC.recordEmailPreclaimTerminalFailure, response: denied.data };
    }
  }
  const success = z
    .union([
      freshEmailPreclaimTerminalFailureSchema,
      replayedEmailPreclaimTerminalFailureSchema,
    ])
    .safeParse(input);
  if (success.success) {
    return {
      kind: "success",
      rpc: ACCESS_FULFILLMENT_RPC.recordEmailPreclaimTerminalFailure,
      response: success.data,
    };
  }

  const businessError = z
    .union([
      emailPreclaimTerminalFailureNoOrderErrorSchema,
      emailPreclaimTerminalFailureOrderErrorSchema,
      emailPreclaimTerminalFailureConcurrencyErrorSchema,
    ])
    .safeParse(input);
  if (businessError.success) {
    return {
      kind: "business_error",
      rpc: ACCESS_FULFILLMENT_RPC.recordEmailPreclaimTerminalFailure,
      response: businessError.data,
    };
  }

  const statusError = unknownStatus(
    ACCESS_FULFILLMENT_RPC.recordEmailPreclaimTerminalFailure,
    input,
    new Set(["manual_review"]),
  );
  return (
    statusError ??
    malformedResponse(ACCESS_FULFILLMENT_RPC.recordEmailPreclaimTerminalFailure, success.error)
  );
}

export function parseFulfillmentLeaseReleaseResponse(
  input: unknown,
): FulfillmentLeaseReleaseResponse {
  const success = z.union([terminalLeaseReleaseSchema, retryableLeaseReleaseSchema]).safeParse(input);
  if (success.success) {
    return { kind: "success", rpc: ACCESS_FULFILLMENT_RPC.releaseLease, response: success.data };
  }

  const businessError = leaseReleaseErrorSchema.safeParse(input);
  if (businessError.success) {
    return {
      kind: "business_error",
      rpc: ACCESS_FULFILLMENT_RPC.releaseLease,
      response: businessError.data,
    };
  }

  const statusError = unknownStatus(
    ACCESS_FULFILLMENT_RPC.releaseLease,
    input,
    new Set(["released"]),
  );
  return statusError ?? malformedResponse(ACCESS_FULFILLMENT_RPC.releaseLease, success.error);
}

export interface AccessFulfillmentRpcTransportError {
  code?: string;
  message: string;
}

export interface AccessFulfillmentRpcTransportResult {
  data: unknown;
  error: AccessFulfillmentRpcTransportError | null;
}

export interface AccessFulfillmentRpcTransportRequest
  extends PromiseLike<AccessFulfillmentRpcTransportResult> {
  abortSignal(signal: AbortSignal): this;
}

export interface AccessFulfillmentRpcTransport {
  rpc(
    name: AccessFulfillmentRpcName,
    parameters: Readonly<Record<string, unknown>>,
  ): AccessFulfillmentRpcTransportRequest;
}

export interface AccessFulfillmentRpcCallOptions {
  readonly signal?: AbortSignal;
}

export interface ClaimFulfillmentBatchInput {
  reconcileLeaseToken: string;
  limit: number;
  leaseSeconds: number;
}

export interface ReconcileOrderFulfillmentInput {
  orderId: string;
  paymentAttemptId: string;
  reconcileLeaseToken: string | null;
  reconcileLeaseEpoch: number | string | null;
}

export interface ReconcileAuthorizedOrderInput {
  readonly orderId: string;
  readonly authorizationId: string;
  readonly reconcileLeaseToken: string;
  readonly reconcileLeaseEpoch: string;
}
export interface ClaimEmailDeliveryInput {
  readonly resendRequestId?: string;
  orderId: string;
  reconcileLeaseToken: string;
  reconcileLeaseEpoch: number | string;
  entryIds: readonly string[];
  requestPayloadHash: string;
  templateVersion: string;
  provider: string;
}

export interface AdmitEmailDeliveryInput {
  readonly resendRequestId?: string;
  readonly admissionId: string;
  readonly orderId: string;
  readonly deliveryAttemptId: string;
  readonly providerCallOrdinal: number;
  readonly generation: number;
  readonly reconcileLeaseToken: string;
  readonly reconcileLeaseEpoch: string;
  readonly requestPayloadHash: string;
  readonly idempotencyKey: string;
  // Optional expected identity comes from prior SQL/loader evidence; not an RPC selector.
  readonly authorization?: AccessFulfillmentAuthorization;
}

export type EmailDeliveryOutcome = "accepted" | "failed" | "ambiguous";

export interface RecordEmailDeliveryOutcomeInput {
  readonly resendRequestId?: string;
  orderId: string;
  deliveryAttemptId: string;
  reconcileLeaseToken: string;
  reconcileLeaseEpoch: number | string;
  outcome: EmailDeliveryOutcome;
  providerMessageId: string | null;
  errorCode: string | null;
  retryAfterSeconds: number | null;
}

export interface RecordEmailAdmittedOutcomeInput
  extends Omit<RecordEmailDeliveryOutcomeInput, "reconcileLeaseEpoch"> {
  readonly admissionId: string;
  readonly reconcileLeaseEpoch: string;
}

export interface RecordEmailPreclaimTerminalFailureInput {
  readonly resendRequestId?: string;
  readonly orderId: string;
  readonly reconcileLeaseToken: string;
  readonly reconcileLeaseEpoch: number | string;
  readonly emailGeneration: number;
  readonly errorCode: AccessEmailPreclaimTerminalFailureErrorCode;
}

export interface ReleaseFulfillmentLeaseInput {
  readonly resendRequestId?: string;
  orderId: string;
  reconcileLeaseToken: string;
  reconcileLeaseEpoch: number | string;
  retryAfterSeconds: number | null;
  errorCode: string | null;
}

export type ClaimFulfillmentBatchResult = ClaimFulfillmentBatchResponse | TransportRpcError;
export type ReconcileOrderFulfillmentResult = ReconcileFulfillmentResponse | TransportRpcError;
export type ReconcileAuthorizedOrderResult = ReconcileAuthorizedFulfillmentResponse | TransportRpcError;
export type ClaimEmailDeliveryResult = EmailDeliveryClaimResponse | TransportRpcError;
export type AdmitEmailDeliveryResult = EmailDeliveryAdmissionResponse | TransportRpcError;
export type RecordEmailAdmittedOutcomeResult = EmailAdmittedOutcomeResponse | TransportRpcError;
export type RecordEmailDeliveryOutcomeResult = EmailDeliveryOutcomeResponse | TransportRpcError;
export type RecordEmailPreclaimTerminalFailureResult =
  | EmailPreclaimTerminalFailureResponse
  | TransportRpcError;
export type ReleaseFulfillmentLeaseResult = FulfillmentLeaseReleaseResponse | TransportRpcError;

function toTransportError(
  rpc: AccessFulfillmentRpcName,
  error: AccessFulfillmentRpcTransportError,
): TransportRpcError {
  const code = error.code?.trim();
  const isAdmissionRpc = rpc === ACCESS_FULFILLMENT_RPC.admitEmail ||
    rpc === ACCESS_FULFILLMENT_RPC.recordEmailAdmittedOutcome ||
    rpc === ACCESS_FULFILLMENT_RPC.reconcileAuthorized;
  const recognizedCode = code && (!isAdmissionRpc || new Set([
    "22023", "P0002", "55000", "40001", "40P01", "55P03", "22003",
    "25P02", "23505", "23503", "23514", "23502", "42501", "ABORT_ERR",
    "PGRST500",
  ]).has(code));
  return {
    kind: "transport_error",
    rpc,
    ...(recognizedCode ? { code } : {}),
    message: "Supabase RPC transport failed",
  };
}

async function invokeRpc<Response>(
  transport: AccessFulfillmentRpcTransport,
  rpc: AccessFulfillmentRpcName,
  parameters: Readonly<Record<string, unknown>>,
  parse: (input: unknown) => Response,
  options?: AccessFulfillmentRpcCallOptions,
): Promise<Response | TransportRpcError> {
  try {
    const request = transport.rpc(rpc, parameters);
    const result = await (options?.signal
      ? request.abortSignal(options.signal)
      : request);
    return result.error ? toTransportError(rpc, result.error) : parse(result.data);
  } catch {
    return toTransportError(rpc, { message: "RPC invocation threw" });
  }
}

export interface AccessFulfillmentClient {
  claimFulfillmentBatch(
    input: ClaimFulfillmentBatchInput,
    options?: AccessFulfillmentRpcCallOptions,
  ): Promise<ClaimFulfillmentBatchResult>;
  reconcileOrderFulfillment(
    input: ReconcileOrderFulfillmentInput,
    options?: AccessFulfillmentRpcCallOptions,
  ): Promise<ReconcileOrderFulfillmentResult>;
  reconcileAuthorizedOrder(
    input: ReconcileAuthorizedOrderInput,
    options?: AccessFulfillmentRpcCallOptions,
  ): Promise<ReconcileAuthorizedOrderResult>;
  claimEmailDelivery(
    input: ClaimEmailDeliveryInput,
    options?: AccessFulfillmentRpcCallOptions,
  ): Promise<ClaimEmailDeliveryResult>;
  admitEmailDelivery(
    input: AdmitEmailDeliveryInput,
    options?: AccessFulfillmentRpcCallOptions,
  ): Promise<AdmitEmailDeliveryResult>;
  recordEmailAdmittedOutcome(
    input: RecordEmailAdmittedOutcomeInput,
    options?: AccessFulfillmentRpcCallOptions,
  ): Promise<RecordEmailAdmittedOutcomeResult>;
  recordEmailDeliveryOutcome(
    input: RecordEmailDeliveryOutcomeInput,
    options?: AccessFulfillmentRpcCallOptions,
  ): Promise<RecordEmailDeliveryOutcomeResult>;
  recordEmailPreclaimTerminalFailure(
    input: RecordEmailPreclaimTerminalFailureInput,
    options?: AccessFulfillmentRpcCallOptions,
  ): Promise<RecordEmailPreclaimTerminalFailureResult>;
  releaseFulfillmentLease(
    input: ReleaseFulfillmentLeaseInput,
    options?: AccessFulfillmentRpcCallOptions,
  ): Promise<ReleaseFulfillmentLeaseResult>;
}

export function createAccessFulfillmentClient(
  transport: AccessFulfillmentRpcTransport,
  options: Readonly<{ includeEventResends?: boolean }> = {},
): AccessFulfillmentClient {
  const resendEnabled = options.includeEventResends === true;
  return {
    claimFulfillmentBatch(input, options) {
      return invokeRpc(
        transport,
        ACCESS_FULFILLMENT_RPC.claimBatch,
        {
          p_reconcile_lease_token: input.reconcileLeaseToken,
          p_limit: input.limit,
          p_lease_seconds: input.leaseSeconds,
          ...(resendEnabled ? { p_include_event_resends: true } : {}),
        },
        (response) => parseFulfillmentBatchResponse(response, resendEnabled),
        options,
      );
    },

    reconcileOrderFulfillment(input, options) {
      return invokeRpc(
        transport,
        ACCESS_FULFILLMENT_RPC.reconcile,
        {
          p_order_id: input.orderId,
          p_payment_attempt_id: input.paymentAttemptId,
          p_reconcile_lease_token: input.reconcileLeaseToken,
          p_reconcile_lease_epoch: input.reconcileLeaseEpoch,
        },
        parseReconcileFulfillmentResponse,
        options,
      );
    },

    reconcileAuthorizedOrder(input, options) {
      const expected = Object.freeze({ ...input });
      return invokeRpc(
        transport,
        ACCESS_FULFILLMENT_RPC.reconcileAuthorized,
        {
          p_order_id: expected.orderId,
          p_authorization_id: expected.authorizationId,
          p_reconcile_lease_token: expected.reconcileLeaseToken,
          p_reconcile_lease_epoch: expected.reconcileLeaseEpoch,
        },
        (response) => parseReconcileAuthorizedFulfillmentResponse(response, expected),
        options,
      );
    },
    claimEmailDelivery(input, options) {
      return invokeRpc(
        transport,
        ACCESS_FULFILLMENT_RPC.claimEmail,
        {
          ...(input.resendRequestId ? { p_resend_request_id: input.resendRequestId } : {}),
          p_order_id: input.orderId,
          p_reconcile_lease_token: input.reconcileLeaseToken,
          p_reconcile_lease_epoch: input.reconcileLeaseEpoch,
          p_entry_ids: input.entryIds,
          p_request_payload_hash: input.requestPayloadHash,
          p_template_version: input.templateVersion,
          p_provider: input.provider,
        },
        parseEmailDeliveryClaimResponse,
        options,
      );
    },

    recordEmailDeliveryOutcome(input, options) {
      return invokeRpc(
        transport,
        ACCESS_FULFILLMENT_RPC.recordEmailOutcome,
        {
          p_order_id: input.orderId,
          p_delivery_attempt_id: input.deliveryAttemptId,
          p_reconcile_lease_token: input.reconcileLeaseToken,
          p_reconcile_lease_epoch: input.reconcileLeaseEpoch,
          p_outcome: input.outcome,
          p_provider_message_id: input.providerMessageId,
          p_error_code: input.errorCode,
          p_retry_after_seconds: input.retryAfterSeconds,
        },
        parseEmailDeliveryOutcomeResponse,
        options,
      );
    },

    admitEmailDelivery(input, options) {
      // Freeze the request identity independently of subsequent caller mutation.
      const expected = Object.freeze({ ...input,
        ...(input.authorization === undefined ? {} : {
          authorization: Object.freeze({ ...input.authorization }),
        }),
      });
      return invokeRpc(
        transport,
        ACCESS_FULFILLMENT_RPC.admitEmail,
        {
          p_admission_id: expected.admissionId,
          ...(expected.resendRequestId ? { p_resend_request_id: expected.resendRequestId } : {}),
          p_order_id: expected.orderId,
          p_delivery_attempt_id: expected.deliveryAttemptId,
          p_provider_call_ordinal: expected.providerCallOrdinal,
          p_generation: expected.generation,
          p_reconcile_lease_token: expected.reconcileLeaseToken,
          p_reconcile_lease_epoch: expected.reconcileLeaseEpoch,
          p_request_payload_hash: expected.requestPayloadHash,
          p_idempotency_key: expected.idempotencyKey,
        },
        (response) => parseEmailDeliveryAdmissionResponse(response, expected),
        options,
      );
    },

    recordEmailAdmittedOutcome(input, options) {
      const expected = { ...input };
      return invokeRpc(
        transport,
        ACCESS_FULFILLMENT_RPC.recordEmailAdmittedOutcome,
        {
          p_admission_id: expected.admissionId,
          ...(expected.resendRequestId ? { p_resend_request_id: expected.resendRequestId } : {}),
          p_order_id: expected.orderId,
          p_delivery_attempt_id: expected.deliveryAttemptId,
          p_reconcile_lease_token: expected.reconcileLeaseToken,
          p_reconcile_lease_epoch: expected.reconcileLeaseEpoch,
          p_outcome: expected.outcome,
          p_provider_message_id: expected.providerMessageId,
          p_error_code: expected.errorCode,
          p_retry_after_seconds: expected.retryAfterSeconds,
        },
        (response) => parseEmailAdmittedOutcomeResponse(response, expected),
        options,
      );
    },

    recordEmailPreclaimTerminalFailure(input, options) {
      return invokeRpc(
        transport,
        ACCESS_FULFILLMENT_RPC.recordEmailPreclaimTerminalFailure,
        {
          ...(input.resendRequestId ? { p_resend_request_id: input.resendRequestId } : {}),
          p_order_id: input.orderId,
          p_reconcile_lease_token: input.reconcileLeaseToken,
          p_reconcile_lease_epoch: input.reconcileLeaseEpoch,
          p_email_generation: input.emailGeneration,
          p_error_code: input.errorCode,
        },
        (response) => parseEmailPreclaimTerminalFailureResponse(response, input.resendRequestId),
        options,
      );
    },

    releaseFulfillmentLease(input, options) {
      return invokeRpc(
        transport,
        ACCESS_FULFILLMENT_RPC.releaseLease,
        {
          ...(input.resendRequestId ? { p_resend_request_id: input.resendRequestId } : {}),
          p_order_id: input.orderId,
          p_reconcile_lease_token: input.reconcileLeaseToken,
          p_reconcile_lease_epoch: input.reconcileLeaseEpoch,
          p_retry_after_seconds: input.retryAfterSeconds,
          p_error_code: input.errorCode,
        },
        parseFulfillmentLeaseReleaseResponse,
        options,
      );
    },
  };
}
