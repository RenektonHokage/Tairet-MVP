import { apiGetWithAuth } from "./api";

export const EVENT_ACTIVITY_ACTIONS = [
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

export type EventActivityAction = (typeof EVENT_ACTIVITY_ACTIONS)[number];

export const EVENT_ACTIVITY_SOURCES = [
  "M052",
  "M053_U1",
  "M053_CORE",
  "EVENTS_PANEL_RESEND",
] as const;

export type EventActivitySource = (typeof EVENT_ACTIVITY_SOURCES)[number];

export const EVENT_ACTIVITY_ENTITY_TYPES = [
  "ORDER",
  "FULFILLMENT_AUTHORIZATION",
  "DELIVERY_ATTEMPT",
  "DELIVERY_ADMISSION",
  "REFUND_CASE",
  "RECONCILIATION_CASE",
  "EMAIL_RESEND",
] as const;

export type EventActivityEntityType = (typeof EVENT_ACTIVITY_ENTITY_TYPES)[number];

export type EventActivitySort = "created_at_desc" | "created_at_asc";

export type EventActivityCategory =
  | "emision"
  | "email"
  | "pago"
  | "revision"
  | "sistema";

export type EventActivityBadgeVariant = "neutral" | "success" | "warn" | "danger";

export interface EventActivityActor {
  type: "event_panel_user" | "system" | (string & {});
  role: "owner" | "staff" | null;
  label: string;
}

export type EventActivityMetadataKey =
  | "reason_code"
  | "previous_status"
  | "next_status"
  | "previous_checkin_status"
  | "next_checkin_status"
  | "email_status"
  | "email_error_code"
  | "delivery_mode"
  | "email_attempts"
  | "bundle_entries_count"
  | "entries_count"
  | "sent_count"
  | "failed_count"
  | "skipped_count"
  | "ticket_name"
  | "sales_unit_type"
  | "entries_per_unit"
  | "currency"
  | "total_amount";

export type EventActivityMetadataValue = string | number | boolean | null;

export type EventActivityMetadata = Partial<
  Record<EventActivityMetadataKey, EventActivityMetadataValue>
>;

export interface EventActivityItem {
  id: string;
  created_at: string;
  action: EventActivityAction;
  source: EventActivitySource | null;
  entity_type: EventActivityEntityType;
  message: string;
  actor: EventActivityActor;
  metadata: EventActivityMetadata;
}

export interface EventActivityPagination {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export interface EventActivityResponse {
  items: EventActivityItem[];
  pagination: EventActivityPagination;
  filters: { actions: EventActivityAction[]; sources: EventActivitySource[] };
}

export interface GetEventActivityInput {
  eventId: string;
  action?: EventActivityAction | null;
  source?: EventActivitySource | null;
  page?: number | null;
  pageSize?: number | null;
  sort?: EventActivitySort | null;
}

export const EVENT_ACTIVITY_ACTION_LABELS: Record<EventActivityAction, string> = {
  SYSTEM_CHECKOUT_CREATED: "Orden creada",
  SYSTEM_CHECKOUT_DISPATCH_REJECTED: "Creación de pago detenida",
  SYSTEM_PAYMENT_APPROVED: "Pago aprobado",
  SYSTEM_PAYMENT_REVIEW_OPENED: "Pago en revisión",
  HUMAN_COURTESY_GRANTED: "Cortesía autorizada",
  HUMAN_MANUAL_TRANSFER_GRANTED: "Transferencia autorizada (histórico)",
  SYSTEM_ISSUANCE_COMPLETED: "Emisión completada",
  SYSTEM_REPAIR_COMPLETED: "Recuperación de emisión registrada",
  SYSTEM_EMAIL_PRECLAIM_FAILED: "Preparación de correo fallida",
  SYSTEM_EMAIL_CLAIMED: "Intento de correo reclamado",
  SYSTEM_EMAIL_ADMITTED: "Intento de correo autorizado",
  SYSTEM_EMAIL_DENIED: "Intento de correo no autorizado",
  SYSTEM_EMAIL_RECEIPT_RECORDED: "Respuesta de correo registrada",
  SYSTEM_EMAIL_SETTLED: "Resultado de correo registrado",
  SYSTEM_EMAIL_LEGACY_OUTCOME_RECORDED: "Resultado de correo anterior registrado",
  SYSTEM_FULFILLMENT_REVIEW_OPENED: "Emisión en revisión",
  SYSTEM_FULFILLMENT_REVIEW_RESOLVED: "Revisión de emisión resuelta",
  SYSTEM_DELIVERY_REVIEW_OPENED: "Entrega en revisión",
  REFUND_REQUESTED: "Devolución solicitada",
  REFUND_OUTCOME: "Resultado de devolución registrado",
  REFUND_CONTRADICTION: "Devolución en revisión",
  MANUAL_RETURN_OPENED: "Devolución externa abierta (histórico)",
  MANUAL_RETURN_CONFIRMED: "Devolución externa confirmada (histórico)",
  RECONCILIATION_OPENED: "Revisión abierta",
  RECONCILIATION_RESOLVED: "Revisión resuelta",
  EMAIL_RESEND_REQUESTED: "Reenvío solicitado",
};

export const EVENT_ACTIVITY_SOURCE_LABELS: Record<EventActivitySource, string> = {
  M052: "Gestión administrativa",
  M053_U1: "Pago",
  M053_CORE: "Emisión y entrega",
  EVENTS_PANEL_RESEND: "Panel de Events",
};

export const EVENT_ACTIVITY_ENTITY_TYPE_LABELS: Record<EventActivityEntityType, string> = {
  ORDER: "Orden",
  FULFILLMENT_AUTHORIZATION: "Autorización de emisión",
  DELIVERY_ATTEMPT: "Intento de correo",
  DELIVERY_ADMISSION: "Autorización de envío",
  REFUND_CASE: "Devolución",
  RECONCILIATION_CASE: "Revisión",
  EMAIL_RESEND: "Solicitud de reenvío",
};

export const EVENT_ACTIVITY_CATEGORY_LABELS: Record<EventActivityCategory, string> = {
  emision: "Emisión",
  email: "Email",
  pago: "Pago",
  revision: "Revisión",
  sistema: "Sistema",
};

const EVENT_ACTIVITY_ACTION_CATEGORIES: Record<EventActivityAction, EventActivityCategory> = {
  SYSTEM_CHECKOUT_CREATED: "pago",
  SYSTEM_CHECKOUT_DISPATCH_REJECTED: "pago",
  SYSTEM_PAYMENT_APPROVED: "pago",
  SYSTEM_PAYMENT_REVIEW_OPENED: "revision",
  HUMAN_COURTESY_GRANTED: "emision",
  HUMAN_MANUAL_TRANSFER_GRANTED: "pago",
  SYSTEM_ISSUANCE_COMPLETED: "emision",
  SYSTEM_REPAIR_COMPLETED: "emision",
  SYSTEM_EMAIL_PRECLAIM_FAILED: "email",
  SYSTEM_EMAIL_CLAIMED: "email",
  SYSTEM_EMAIL_ADMITTED: "email",
  SYSTEM_EMAIL_DENIED: "email",
  SYSTEM_EMAIL_RECEIPT_RECORDED: "email",
  SYSTEM_EMAIL_SETTLED: "email",
  SYSTEM_EMAIL_LEGACY_OUTCOME_RECORDED: "email",
  SYSTEM_FULFILLMENT_REVIEW_OPENED: "revision",
  SYSTEM_FULFILLMENT_REVIEW_RESOLVED: "revision",
  SYSTEM_DELIVERY_REVIEW_OPENED: "revision",
  REFUND_REQUESTED: "revision",
  REFUND_OUTCOME: "revision",
  REFUND_CONTRADICTION: "revision",
  MANUAL_RETURN_OPENED: "revision",
  MANUAL_RETURN_CONFIRMED: "revision",
  RECONCILIATION_OPENED: "revision",
  RECONCILIATION_RESOLVED: "revision",
  EMAIL_RESEND_REQUESTED: "email",
};

const EVENT_ACTIVITY_CATEGORY_BADGE_VARIANTS: Record<
  EventActivityCategory,
  EventActivityBadgeVariant
> = {
  emision: "neutral",
  email: "neutral",
  pago: "neutral",
  revision: "warn",
  sistema: "neutral",
};

export function getEventActivityActionLabel(action: EventActivityAction): string {
  return EVENT_ACTIVITY_ACTION_LABELS[action];
}

export function getEventActivitySourceLabel(source: EventActivitySource | null): string {
  return source ? EVENT_ACTIVITY_SOURCE_LABELS[source] : "Sistema";
}

export function getEventActivityEntityTypeLabel(
  entityType: EventActivityEntityType
): string {
  return EVENT_ACTIVITY_ENTITY_TYPE_LABELS[entityType];
}

export function getEventActivityCategory(
  action: EventActivityAction,
  source?: EventActivitySource | null
): EventActivityCategory {
  return EVENT_ACTIVITY_ACTION_CATEGORIES[action];
}

export function getEventActivityCategoryLabel(category: EventActivityCategory): string {
  return EVENT_ACTIVITY_CATEGORY_LABELS[category];
}

export function getEventActivityBadgeVariant(
  action: EventActivityAction,
  source?: EventActivitySource | null
): EventActivityBadgeVariant {
  if (["SYSTEM_EMAIL_PRECLAIM_FAILED", "SYSTEM_EMAIL_DENIED", "SYSTEM_CHECKOUT_DISPATCH_REJECTED"].includes(action)) {
    return "danger";
  }
  if (["SYSTEM_PAYMENT_APPROVED", "SYSTEM_ISSUANCE_COMPLETED", "HUMAN_COURTESY_GRANTED"].includes(action)) return "success";

  return EVENT_ACTIVITY_CATEGORY_BADGE_VARIANTS[
    getEventActivityCategory(action, source)
  ];
}

function appendSearchParam(
  params: URLSearchParams,
  key: string,
  value: string | number | null | undefined
) {
  if (value === null || value === undefined) {
    return;
  }

  const normalizedValue = String(value).trim();
  if (!normalizedValue) {
    return;
  }

  params.set(key, normalizedValue);
}

export async function getEventActivity(
  input: GetEventActivityInput
): Promise<EventActivityResponse> {
  const eventId = input.eventId.trim();
  if (!eventId) {
    throw new Error("eventId is required");
  }

  const params = new URLSearchParams();
  appendSearchParam(params, "action", input.action);
  appendSearchParam(params, "source", input.source);
  appendSearchParam(params, "page", input.page);
  appendSearchParam(params, "page_size", input.pageSize);
  appendSearchParam(params, "sort", input.sort);

  const query = params.toString();
  const path = `/panel/events/${encodeURIComponent(eventId)}/canonical/activity${
    query ? `?${query}` : ""
  }`;

  return apiGetWithAuth<EventActivityResponse>(path);
}
