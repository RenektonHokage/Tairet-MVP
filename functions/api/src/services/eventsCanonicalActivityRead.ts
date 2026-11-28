import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  EVENTS_CANONICAL_ACTIVITY_ACTIONS,
  EVENTS_CANONICAL_ACTIVITY_SOURCES,
  STAFF_ACTIVITY_ACTIONS,
  type EventsCanonicalActivityAction,
  type EventsCanonicalActivityQuery,
} from "../schemas/eventsCanonicalActivity";

type ReadClient = Pick<SupabaseClient, "from">;

const rowSchema = z.object({
  id: z.string().uuid(),
  event_id: z.string().uuid(),
  order_id: z.string().uuid(),
  entity_type: z.enum(["ORDER", "FULFILLMENT_AUTHORIZATION", "DELIVERY_ATTEMPT", "DELIVERY_ADMISSION", "REFUND_CASE", "RECONCILIATION_CASE", "EMAIL_RESEND"]),
  action: z.enum(EVENTS_CANONICAL_ACTIVITY_ACTIONS),
  source: z.enum(EVENTS_CANONICAL_ACTIVITY_SOURCES),
  actor_kind: z.enum(["EVENT_OWNER", "SYSTEM_PAYMENT", "SYSTEM_FULFILLMENT", "SYSTEM_DELIVERY"]),
  actor_id: z.string().uuid().nullable(),
  created_at: z.string().datetime({ offset: true }).max(64),
}).strict();

const descriptions: Record<EventsCanonicalActivityAction, string> = {
  SYSTEM_CHECKOUT_CREATED: "Se creó una orden pendiente de pago.",
  SYSTEM_CHECKOUT_DISPATCH_REJECTED: "La creación del pago se detuvo antes de enviarla al proveedor.",
  SYSTEM_PAYMENT_APPROVED: "Se registró una aprobación de pago.",
  SYSTEM_PAYMENT_REVIEW_OPENED: "Se abrió una revisión del pago.",
  HUMAN_COURTESY_GRANTED: "Un Owner autorizó una cortesía.",
  HUMAN_MANUAL_TRANSFER_GRANTED: "Se conserva una autorización administrativa de transferencia.",
  SYSTEM_ISSUANCE_COMPLETED: "Se completó la emisión canónica de la orden.",
  SYSTEM_REPAIR_COMPLETED: "Se registró una recuperación de emisión.",
  SYSTEM_EMAIL_PRECLAIM_FAILED: "La preparación del correo terminó antes de iniciar un envío.",
  SYSTEM_EMAIL_CLAIMED: "Se reclamó un intento de entrega de correo; no acredita un envío.",
  SYSTEM_EMAIL_ADMITTED: "Se autorizó un intento de entrega; no acredita recepción en el buzón.",
  SYSTEM_EMAIL_DENIED: "El intento de entrega no obtuvo autorización de envío.",
  SYSTEM_EMAIL_RECEIPT_RECORDED: "Se guardó la respuesta de un intento de correo; no acredita recepción en el buzón.",
  SYSTEM_EMAIL_SETTLED: "Se registró el resultado de un intento de entrega; no acredita recepción en el buzón.",
  SYSTEM_EMAIL_LEGACY_OUTCOME_RECORDED: "Se conservó el resultado de un intento anterior de correo.",
  SYSTEM_FULFILLMENT_REVIEW_OPENED: "Se abrió una revisión de emisión.",
  SYSTEM_FULFILLMENT_REVIEW_RESOLVED: "Se resolvió una revisión de emisión.",
  SYSTEM_DELIVERY_REVIEW_OPENED: "Se abrió una revisión de entrega.",
  REFUND_REQUESTED: "Se registró una solicitud de devolución; no acredita la devolución bancaria.",
  REFUND_OUTCOME: "Se registró un resultado de devolución.",
  REFUND_CONTRADICTION: "Se abrió una revisión por resultados de devolución contradictorios.",
  MANUAL_RETURN_OPENED: "Se conserva un caso administrativo de devolución externa.",
  MANUAL_RETURN_CONFIRMED: "Se conserva una confirmación administrativa de devolución externa.",
  RECONCILIATION_OPENED: "Se abrió un caso de revisión.",
  RECONCILIATION_RESOLVED: "Se resolvió un caso de revisión.",
  EMAIL_RESEND_REQUESTED: "El Owner solicitó el reenvío de las entradas elegibles.",
};

const actorLabels = {
  EVENT_OWNER: "Owner",
  SYSTEM_PAYMENT: "Sistema de pagos",
  SYSTEM_FULFILLMENT: "Sistema de emisión",
  SYSTEM_DELIVERY: "Sistema de correo",
} as const;

export interface CanonicalActivityPage {
  items: Array<{
    id: string;
    created_at: string;
    action: EventsCanonicalActivityAction;
    source: typeof EVENTS_CANONICAL_ACTIVITY_SOURCES[number];
    entity_type: z.infer<typeof rowSchema>["entity_type"];
    message: string;
    actor: { type: "event_panel_user" | "system"; role: "owner" | null; label: string };
    metadata: Record<string, never>;
  }>;
  pagination: { page: number; page_size: number; total: number; total_pages: number };
  filters: { actions: readonly EventsCanonicalActivityAction[]; sources: readonly (typeof EVENTS_CANONICAL_ACTIVITY_SOURCES)[number][] };
}

type ReadResult = { ok: true; page: CanonicalActivityPage } |
  { ok: false; status: 403; error: "activity_filter_forbidden" } |
  { ok: false; status: 503; error: "activity_unavailable" | "activity_invalid_snapshot" };

// Uses the existing service_role SELECT grant. No SQL, RPC or writer is added.
// Do not fetch metadata, request/operation digests, tokens, provider identifiers
// or buyer details merely to discard them later in the public DTO.
export async function readCanonicalEventActivity(
  client: ReadClient,
  eventId: string,
  query: EventsCanonicalActivityQuery,
  role: "owner" | "staff",
): Promise<ReadResult> {
  const unavailable = (): ReadResult => ({ ok: false, status: 503, error: "activity_unavailable" });
  const invalid = (): ReadResult => ({ ok: false, status: 503, error: "activity_invalid_snapshot" });
  const isStaffAction = (action: EventsCanonicalActivityAction) => STAFF_ACTIVITY_ACTIONS.some(allowed => allowed === action);
  if (role !== "owner" && (role !== "staff" || (query.action && !isStaffAction(query.action)) ||
    (query.source && query.source !== "M053_CORE"))) {
    return { ok: false, status: 403, error: "activity_filter_forbidden" };
  }
  try {
    let request = client.from("access_activity_events")
      .select("id,event_id,order_id,entity_type,action,source,actor_kind,actor_id,created_at", { count: "exact" })
      .eq("event_id", eventId);
    if (role === "staff") request = request.in("action", [...STAFF_ACTIVITY_ACTIONS]).eq("source", "M053_CORE");
    if (query.action) request = request.eq("action", query.action);
    if (query.source) request = request.eq("source", query.source);
    const offset = (query.page - 1) * query.page_size;
    const ascending = query.sort === "created_at_asc";
    const result = await request.order("created_at", { ascending })
      .order("id", { ascending }).range(offset, offset + query.page_size - 1);
    if (result.error) return unavailable();
    const parsed = z.array(rowSchema).max(query.page_size).safeParse(result.data);
    if (!parsed.success || !Number.isSafeInteger(result.count) || result.count === null || result.count < 0) return invalid();
    const rows = parsed.data;
    if (new Set(rows.map(row => row.id)).size !== rows.length || rows.some(row =>
      row.event_id.toLowerCase() !== eventId.toLowerCase() ||
      (role === "staff" && (!isStaffAction(row.action) || row.source !== "M053_CORE" || row.actor_kind !== "SYSTEM_FULFILLMENT")) ||
      ((row.source === "EVENTS_PANEL_RESEND" || row.action === "EMAIL_RESEND_REQUESTED" || row.entity_type === "EMAIL_RESEND") &&
        !(row.source === "EVENTS_PANEL_RESEND" && row.action === "EMAIL_RESEND_REQUESTED" &&
          row.entity_type === "EMAIL_RESEND" && row.actor_kind === "EVENT_OWNER")) ||
      (query.action !== undefined && row.action !== query.action) ||
      (query.source !== undefined && row.source !== query.source) ||
      (row.actor_kind === "EVENT_OWNER") !== (row.actor_id !== null)
    )) return invalid();

    return { ok: true, page: {
      filters: {
        actions: role === "staff" ? STAFF_ACTIVITY_ACTIONS : EVENTS_CANONICAL_ACTIVITY_ACTIONS,
        sources: role === "staff" ? ["M053_CORE"] : EVENTS_CANONICAL_ACTIVITY_SOURCES,
      },
      items: rows.map(row => ({
        id: row.id,
        created_at: row.created_at,
        action: row.action,
        source: row.source,
        entity_type: row.entity_type,
        message: descriptions[row.action],
        actor: {
          type: row.actor_kind === "EVENT_OWNER" ? "event_panel_user" : "system",
          role: row.actor_kind === "EVENT_OWNER" ? "owner" : null,
          label: actorLabels[row.actor_kind],
        },
        metadata: {},
      })),
      pagination: {
        page: query.page,
        page_size: query.page_size,
        total: result.count,
        total_pages: Math.ceil(result.count / query.page_size),
      },
    }};
  } catch { return unavailable(); }
}
