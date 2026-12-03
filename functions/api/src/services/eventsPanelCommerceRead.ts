import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { EventPanelUser } from "../middlewares/eventPanelAuth";
import { type CommercialCursor, type CommercialFilters, commercialSummarySchema, orderDetailSchema, salesExportSchema, salesPageSchema, organizerResendSchema, type OrganizerResend } from "../schemas/eventsPanelCommerce";

type Reader = Pick<SupabaseClient, "rpc">;
type Result<T> = { ok: true; data: T } | { ok: false; status: 400 | 403 | 413 | 503; error: string };

async function read<T>(
  client: Reader, actor: EventPanelUser, view: "summary" | "detail" | "sales" | "export", filters: CommercialFilters,
  schema: z.ZodType<T>, options: { limit?: number; cursor?: CommercialCursor; orderId?: string } = {},
): Promise<Result<T>> {
  if (actor.role !== "owner") return { ok: false, status: 403, error: "commercial_owner_required" };
  try {
    const result = await client.rpc("read_events_organizer_commercial", {
      p_event_id: actor.eventId, p_actor_id: actor.authUserId, p_view: view, p_filters: filters,
      p_limit: options.limit ?? 25, p_cursor: options.cursor ?? null, p_order_id: options.orderId ?? null,
    });
    if (result.error) {
      if (result.error.code === "42501") return { ok: false, status: 403, error: "commercial_owner_required" };
      if (result.error.code === "22023") return { ok: false, status: 400, error: "invalid_commercial_query" };
      if (view === "export" && result.error.code === "54000") return { ok: false, status: 413, error: "sales_export_too_large" };
      return { ok: false, status: 503, error: "commercial_read_unavailable" };
    }
    const data = schema.safeParse(result.data);
    if (!data.success) return { ok: false, status: 503, error: "invalid_commercial_snapshot" };
    return { ok: true, data: data.data };
  } catch { return { ok: false, status: 503, error: "commercial_read_unavailable" }; }
}

export async function readCommercialSummary(c: Reader, actor: EventPanelUser, filters: CommercialFilters) {
  const result = await read(c, actor, "summary", filters, commercialSummarySchema);
  if (result.ok && result.data.event.id.toLowerCase() !== actor.eventId.toLowerCase()) {
    return { ok: false, status: 503, error: "invalid_commercial_snapshot" } as const;
  }
  return result;
}
export function readSalesPage(c: Reader, actor: EventPanelUser, filters: CommercialFilters, limit: number, cursor?: CommercialCursor) {
  return read(c, actor, "sales", filters, salesPageSchema, { limit, cursor });
}
export async function readSale(c: Reader, actor: EventPanelUser, filters: CommercialFilters, orderId: string) {
  const result = await read(c, actor, "detail", filters, orderDetailSchema, { orderId });
  if (result.ok && result.data.order && result.data.order.orderId.toLowerCase() !== orderId.toLowerCase()) {
    return { ok: false, status: 503, error: "invalid_commercial_snapshot" } as const;
  }
  return result;
}
export function readSalesExport(c: Reader, actor: EventPanelUser, filters: CommercialFilters) {
  return read(c, actor, "export", filters, salesExportSchema);
}

export async function readOrganizerResend(
  c: Reader, actor: EventPanelUser, orderId: string, requestId?: string,
): Promise<Result<OrganizerResend | null>> {
  if (actor.role !== "owner") return { ok: false, status: 403, error: "commercial_owner_required" };
  try {
    const {data,error}=await c.rpc("read_event_organizer_resend",{
      p_event_id:actor.eventId,p_actor_id:actor.authUserId,p_order_id:orderId,p_request_id:requestId ?? null,
    });
    if(error) return error.code === "42501" ? {ok:false,status:403,error:"commercial_owner_required"} : {ok:false,status:503,error:"resend_status_unavailable"};
    if(data===null) return {ok:true,data:null};
    const parsed=organizerResendSchema.safeParse(data);
    if(!parsed.success || parsed.data.orderId.toLowerCase()!==orderId.toLowerCase()
      || (parsed.data.decision && parsed.data.decision.requestId.toLowerCase()!==requestId?.toLowerCase()))
      return {ok:false,status:503,error:"invalid_resend_snapshot"};
    return {ok:true,data:parsed.data};
  } catch { return {ok:false,status:503,error:"resend_status_unavailable"}; }
}
