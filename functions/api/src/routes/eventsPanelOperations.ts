import { Router, type Response } from "express";
import { z } from "zod";
import { requireEventRole } from "../middlewares/requireEventRole";
import { commercialRequestSchema, commercialPageRequestSchema } from "../schemas/eventsPanelCommerce";
import { operationalEntryFiltersSchema, operationalEntrySearchSchema } from "../schemas/eventsPanelOperationalReads";
import { readCommercialSummary, readSale, readOrganizerResend, readSalesExport, readSalesPage } from "../services/eventsPanelCommerceRead";
import { countOperationalCheckins, exportOperationalEntries, searchOperationalEntries } from "../services/eventsPanelOperationalReads";
import { salesWorkbook, entriesWorkbook, WorkbookCellLimitError } from "../services/eventsPanelWorkbook";
import { supabase } from "../services/supabase";

const owner = requireEventRole(["owner"]);
const uuid = z.string().uuid();
const resendRequest = z.object({ requestId: uuid }).strict();
const resendReceipt = z.object({
  status: z.enum(["requested","no_eligible_entries","first_delivery_unavailable","previous_resend_unresolved",
    "rate_limited","not_found","forbidden","request_conflict"]),
  requestId: uuid.optional(),
  eligibleCount: z.number().int().nonnegative().optional(),
}).strict();
const workbookType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
function sendWorkbook(res: Response, subject: "ventas" | "entradas", data: Buffer) {
  return res.set("Content-Disposition", 'attachment; filename="events-' + subject + '.xlsx"')
    .set("X-Content-Type-Options", "nosniff").type(workbookType).send(data);
}
function exportFailure(res: Response, error: unknown) {
  if (error instanceof WorkbookCellLimitError) return res.status(413).json({ error: "export_cell_exceeds_32767" });
  return res.status(503).json({ error: "export_unavailable" });
}

// Mounted only after eventPanelAuth. Sensitive filters travel in a JSON body, outside URL/history.
export const eventsPanelOperations = Router({ mergeParams: true });
function bodyOnly(req: import("express").Request, res: Response, next: import("express").NextFunction) {
  if (Object.keys(req.query).length) return res.status(400).json({ error: "query_parameters_not_accepted" });
  return next();
}
eventsPanelOperations.post("/summary", owner, bodyOnly, async (req, res) => {
  const query = commercialRequestSchema.safeParse(req.body);
  if (!query.success) return res.status(400).json({ error: "invalid_commercial_query" });
  const result = await readCommercialSummary(supabase, req.eventPanelUser!, query.data.filters);
  return result.ok ? res.json(result.data) : res.status(result.status).json({ error: result.error });
});
eventsPanelOperations.post("/sales/search", owner, bodyOnly, async (req, res) => {
  const query = commercialPageRequestSchema.safeParse(req.body);
  if (!query.success) return res.status(400).json({ error: "invalid_commercial_query" });
  const { filters, limit, cursor } = query.data;
  const result = await readSalesPage(supabase, req.eventPanelUser!, filters, limit, cursor);
  return result.ok ? res.json(result.data) : res.status(result.status).json({ error: result.error });
});
eventsPanelOperations.post("/sales/:orderId/detail", owner, bodyOnly, async (req, res) => {
  const id = uuid.safeParse(req.params.orderId), query = commercialRequestSchema.safeParse(req.body);
  if (!id.success || !query.success) return res.status(400).json({ error: "invalid_commercial_query" });
  const result = await readSale(supabase, req.eventPanelUser!, query.data.filters, id.data);
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  if (!result.data.order) return res.status(404).json({ error: "sale_not_found" });
  return res.json(result.data);
});
eventsPanelOperations.post("/sales/export", owner, bodyOnly, async (req, res) => {
  const query = commercialRequestSchema.safeParse(req.body);
  if (!query.success) return res.status(400).json({ error: "invalid_commercial_query" });
  const result = await readSalesExport(supabase, req.eventPanelUser!, query.data.filters);
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  try { return sendWorkbook(res, "ventas", salesWorkbook(result.data)); }
  catch (error) { return exportFailure(res, error); }
});

eventsPanelOperations.post("/entries/search", bodyOnly, async (req, res) => {
  const query = operationalEntrySearchSchema.safeParse(req.body);
  if (!query.success) return res.status(400).json({ error: "invalid_entries_query" });
  const result = await searchOperationalEntries(supabase, req.eventPanelUser!, query.data);
  return result.ok ? res.json(result.data) : res.status(result.status).json({ error: result.error });
});
eventsPanelOperations.post("/entries/export", owner, bodyOnly, async (req, res) => {
  const query = operationalEntryFiltersSchema.safeParse(req.body);
  if (!query.success) return res.status(400).json({ error: "invalid_entries_query" });
  const result = await exportOperationalEntries(supabase, req.eventPanelUser!, query.data);
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  try { return sendWorkbook(res, "entradas", entriesWorkbook(result.data.items)); }
  catch (error) { return exportFailure(res, error); }
});
eventsPanelOperations.get("/checkin/count", bodyOnly, async (req, res) => {
  const result = await countOperationalCheckins(supabase, req.eventPanelUser!);
  return result.ok ? res.json(result.data) : res.status(result.status).json({ error: result.error });
});

const readResendBody = z.object({ requestId: uuid.optional() }).strict();
eventsPanelOperations.post("/orders/:orderId/email-resends/status", owner, bodyOnly, async (req,res) => {
  const id=uuid.safeParse(req.params.orderId), query=readResendBody.safeParse(req.body);
  if(!id.success || !query.success) return res.status(400).json({error:"invalid_resend_query"});
  const result=await readOrganizerResend(supabase,req.eventPanelUser!,id.data,query.data.requestId);
  if(!result.ok) return res.status(result.status).json({error:result.error});
  return result.data ? res.json(result.data) : res.status(404).json({error:"sale_not_found"});
});
eventsPanelOperations.get("/orders/:orderId/email-resends/status", owner, bodyOnly, async (req,res) => {
  const id=uuid.safeParse(req.params.orderId);
  if(!id.success) return res.status(400).json({error:"invalid_resend_query"});
  const result=await readOrganizerResend(supabase,req.eventPanelUser!,id.data);
  if(!result.ok) return res.status(result.status).json({error:result.error});
  return result.data ? res.json(result.data) : res.status(404).json({error:"sale_not_found"});
});

eventsPanelOperations.post("/orders/:orderId/email-resends", owner, bodyOnly, async (req, res) => {
  const id = uuid.safeParse(req.params.orderId), input = resendRequest.safeParse(req.body);
  if (!id.success || !input.success) return res.status(400).json({ error: "invalid_resend_request" });
  const actor = req.eventPanelUser!;
  const sale = await readSale(supabase, actor, {dateField:"paidAt"}, id.data);
  if (!sale.ok) return res.status(sale.status).json({error:sale.error});
  if (!sale.data.order) return res.status(404).json({error:"sale_not_found"});
  try {
    const { data, error } = await supabase.rpc("request_access_event_email_resend", {
      p_event_id: actor.eventId, p_actor_id: actor.authUserId, p_order_id: id.data, p_request_id: input.data.requestId,
    });
    if (error) {
      return error.code === "42501" ? res.status(403).json({ error: "forbidden" })
        : res.status(503).json({ error: "resend_outcome_unknown" });
    }
    const parsed = resendReceipt.safeParse(data);
    if (!parsed.success) return res.status(503).json({ error: "resend_outcome_unknown" });
    const receipt = parsed.data;
    if (receipt.status === "requested") {
      if (receipt.requestId?.toLowerCase() !== input.data.requestId.toLowerCase() || !receipt.eligibleCount) {
        return res.status(503).json({ error: "resend_outcome_unknown" });
      }
      return res.status(202).json(receipt);
    }
    const statuses = { forbidden:403, not_found:404, rate_limited:429, request_conflict:409,
      no_eligible_entries:409, first_delivery_unavailable:409, previous_resend_unresolved:409 } as const;
    return res.status(statuses[receipt.status]).json({ error: receipt.status });
  } catch { return res.status(503).json({ error: "resend_outcome_unknown" }); }
});
