import { z } from "zod";

// Persisted Access actions only. Reading this list never invokes their writers.
export const EVENTS_CANONICAL_ACTIVITY_ACTIONS = [
  "SYSTEM_CHECKOUT_CREATED",
  "SYSTEM_CHECKOUT_DISPATCH_REJECTED",
  "SYSTEM_PAYMENT_APPROVED",
  "SYSTEM_PAYMENT_REVIEW_OPENED",
  "HUMAN_COURTESY_GRANTED",
  "HUMAN_MANUAL_TRANSFER_GRANTED",
  "SYSTEM_ISSUANCE_COMPLETED",
  "SYSTEM_REPAIR_COMPLETED",
  "SYSTEM_EMAIL_PRECLAIM_FAILED",
  "SYSTEM_EMAIL_CLAIMED",
  "SYSTEM_EMAIL_ADMITTED",
  "SYSTEM_EMAIL_DENIED",
  "SYSTEM_EMAIL_RECEIPT_RECORDED",
  "SYSTEM_EMAIL_SETTLED",
  "SYSTEM_EMAIL_LEGACY_OUTCOME_RECORDED",
  "SYSTEM_FULFILLMENT_REVIEW_OPENED",
  "SYSTEM_FULFILLMENT_REVIEW_RESOLVED",
  "SYSTEM_DELIVERY_REVIEW_OPENED",
  "REFUND_REQUESTED",
  "REFUND_OUTCOME",
  "REFUND_CONTRADICTION",
  "MANUAL_RETURN_OPENED",
  "MANUAL_RETURN_CONFIRMED",
  "RECONCILIATION_OPENED",
  "RECONCILIATION_RESOLVED",
  "EMAIL_RESEND_REQUESTED",
] as const;

export const EVENTS_CANONICAL_ACTIVITY_SOURCES = ["M052", "M053_U1", "M053_CORE", "EVENTS_PANEL_RESEND"] as const;
export const STAFF_ACTIVITY_ACTIONS = ["SYSTEM_ISSUANCE_COMPLETED", "SYSTEM_REPAIR_COMPLETED"] as const;

const positiveInt = (maximum: number, fallback: number) => z.preprocess(
  value => value === undefined ? fallback :
    typeof value === "string" && /^[0-9]+$/.test(value) ? Number(value) : Number.NaN,
  z.number().int().min(1).max(maximum),
);

// Event scope comes only from eventPanelAuth, not query parameters.
export const eventsCanonicalActivityQuerySchema = z.object({
  action: z.enum(EVENTS_CANONICAL_ACTIVITY_ACTIONS).optional(),
  source: z.enum(EVENTS_CANONICAL_ACTIVITY_SOURCES).optional(),
  page: positiveInt(10000, 1),
  page_size: positiveInt(100, 25),
  sort: z.enum(["created_at_desc", "created_at_asc"]).default("created_at_desc"),
}).strict();

export type EventsCanonicalActivityQuery = z.infer<typeof eventsCanonicalActivityQuerySchema>;
export type EventsCanonicalActivityAction = typeof EVENTS_CANONICAL_ACTIVITY_ACTIONS[number];
