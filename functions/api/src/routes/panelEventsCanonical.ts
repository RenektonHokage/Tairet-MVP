import { eventsCanonicalEntriesListQuerySchema } from "../schemas/eventsCanonicalEntries";
import { readCanonicalEventEntries } from "../services/eventsCanonicalEntriesRead";
import { eventsCanonicalQrRequestSchema, eventsCanonicalManualRequestSchema, eventsCanonicalCheckinResponseSchema } from "../schemas/eventsCanonicalCheckin";
import { Router } from "express";
import { z } from "zod";
import { eventPanelAuth } from "../middlewares/eventPanelAuth";
import { supabase } from "../services/supabase";
import { generateAccessEntryQrPng } from "../services/accessQr";
import { eventsV1EntryProjectionSchema } from "../schemas/eventsV1Contracts";
import { eventsCanonicalActivityQuerySchema, eventsOrganizerActivitySearchSchema } from "../schemas/eventsCanonicalActivity";
import { eventsOrganizerOperational } from "./eventsOrganizerOperational";
import { readCanonicalEventActivity } from "../services/eventsCanonicalActivityRead";
import { eventsPanelOperations } from "./eventsPanelOperations";

// Canonical Access subtree scoped by the verified event membership.
export const panelEventsCanonicalRouter = Router({ mergeParams: true });
panelEventsCanonicalRouter.use(eventPanelAuth);
panelEventsCanonicalRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});
panelEventsCanonicalRouter.use(eventsPanelOperations);
panelEventsCanonicalRouter.use(eventsOrganizerOperational);
panelEventsCanonicalRouter.get("/activity", async (req, res) => {
  const query = eventsCanonicalActivityQuerySchema.safeParse(req.query);
  if (!query.success) return res.status(400).json({ error: "invalid_activity_query" });
  const member = req.eventPanelUser!;
  const result = await readCanonicalEventActivity(supabase, member, query.data);
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  return res.json(result.page);
});
panelEventsCanonicalRouter.post("/activity/search", async (req, res) => {
  if (Object.keys(req.query).length) return res.status(400).json({error:"query_parameters_not_accepted"});
  const query=eventsOrganizerActivitySearchSchema.safeParse(req.body);
  if (!query.success) return res.status(400).json({error:"invalid_activity_query"});
  const result=await readCanonicalEventActivity(supabase,req.eventPanelUser!,query.data);
  return result.ok ? res.json(result.page) : res.status(result.status).json({error:result.error});
});
panelEventsCanonicalRouter.get("/entries", async (req, res) => {
  if (req.query.mode === "list") {
    const query = eventsCanonicalEntriesListQuerySchema.safeParse(req.query);
    if (!query.success) return res.status(400).json({ error: "invalid_entries_query" });
    const result = await readCanonicalEventEntries(supabase, req.eventPanelUser!.eventId, query.data);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.json(result.page);
  }
  const parsed = z.object({ public_ref: z.string().regex(/^acc_[0-9a-f]{32}$/) }).strict().safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: "invalid_public_ref" });
  const eventId = req.eventPanelUser!.eventId;
  const order = await supabase.from("access_orders").select("id,public_ref")
    .eq("source_type", "event").eq("event_id", eventId).is("local_id", null)
    .eq("public_ref", parsed.data.public_ref).maybeSingle();
  if (order.error) return res.status(503).json({ error: "entries_unavailable" });
  if (!order.data) return res.json({ items: [], nextCursor: null });
  const publicRef = order.data.public_ref;
  const [entries, items] = await Promise.all([
    supabase.from("access_entries").select("id,order_item_id,attendee_name,attendee_last_name,status,checkin_status,used_at")
      .eq("event_id", eventId).eq("source_type", "event").eq("order_id", order.data.id).order("id").limit(101),
    supabase.from("access_order_items").select("id,name_snapshot")
      .eq("event_id", eventId).eq("source_type", "event").eq("order_id", order.data.id).limit(101),
  ]);
  if (entries.error || items.error || !entries.data || !items.data || entries.data.length > 100 || items.data.length > 100)
    return res.status(503).json({ error: "entries_unavailable" });
  try {
    const projected = entries.data.map(entry => eventsV1EntryProjectionSchema.parse({
      eventId, entryId: entry.id, orderPublicRef: publicRef,
      ticketLabel: items.data.find(item => item.id === entry.order_item_id)?.name_snapshot,
      holderDisplayName: (entry.attendee_name + " " + entry.attendee_last_name).trim(),
      issueStatus: entry.status, checkInStatus: entry.checkin_status, checkedInAt: entry.used_at,
    }));
    return res.json({ items: projected, nextCursor: null });
  } catch { return res.status(503).json({ error: "entries_invalid_snapshot" }); }
});
panelEventsCanonicalRouter.get("/entries/:entryId/qr", async (req, res) => {
  if (!z.string().uuid().safeParse(req.params.entryId).success)
    return res.status(400).json({ error: "invalid_entry_id" });
  const entry = await supabase.from("access_entries").select("checkin_token,status")
    .eq("source_type", "event").eq("event_id", req.eventPanelUser!.eventId)
    .is("local_id", null).eq("id", req.params.entryId).maybeSingle();
  if (entry.error) return res.status(503).json({ error: "entry_unavailable" });
  if (!entry.data || entry.data.status !== "issued") return res.status(404).json({ error: "entry_not_found" });
  try {
    const png = await generateAccessEntryQrPng(entry.data.checkin_token);
    return res.type("image/png").send(png);
  } catch { return res.status(503).json({ error: "qr_unavailable" }); }
});

// Actor, event and method come exclusively from the verified route context.
// No caller-controlled clock, actor, event override or arbitrary method is accepted.
panelEventsCanonicalRouter.post("/checkin/qr", async (req, res) => {
  const parsed = eventsCanonicalQrRequestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "invalid_checkin_request" });
  const { data, error } = await supabase.rpc("check_in_access_event_by_token", {
    p_event_id: req.eventPanelUser!.eventId,
    p_actor_auth_user_id: req.eventPanelUser!.authUserId,
    p_checkin_token: parsed.data.token,
  });
  if (error) return res.status(error.code === "42501" ? 403 : 503).json({ error: "checkin_unavailable" });
  const result = eventsCanonicalCheckinResponseSchema.safeParse(data);
  if (!result.success) return res.status(503).json({ error: "checkin_invalid_response" });
  return res.json(result.data);
});
panelEventsCanonicalRouter.post("/checkin/manual", async (req, res) => {
  const parsed = eventsCanonicalManualRequestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "invalid_checkin_request" });
  const { data, error } = await supabase.rpc("check_in_access_event_manually", {
    p_event_id: req.eventPanelUser!.eventId,
    p_actor_auth_user_id: req.eventPanelUser!.authUserId,
    p_entry_id: parsed.data.entryId,
  });
  if (error) return res.status(error.code === "42501" ? 403 : 503).json({ error: "checkin_unavailable" });
  const result = eventsCanonicalCheckinResponseSchema.safeParse(data);
  if (!result.success) return res.status(503).json({ error: "checkin_invalid_response" });
  return res.json(result.data);
});
