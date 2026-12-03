import { Router } from "express";
import { z } from "zod";
import { supabase } from "../services/supabase";
import { readOrganizerEntryDetail, readOrganizerEntryCode } from "../services/eventsPanelOperationalReads";

export const eventsOrganizerOperational = Router({ mergeParams: true });

eventsOrganizerOperational.get("/entries/:entryId/detail", async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.entryId);
  if (!id.success || Object.keys(req.query).length) return res.status(400).json({ error: "invalid_entry_query" });
  const result = await readOrganizerEntryDetail(supabase, req.eventPanelUser!, id.data);
  return result.ok ? res.json(result.data) : res.status(result.status).json({ error: result.error });
});

eventsOrganizerOperational.get("/entries/:entryId/code", async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const id = z.string().uuid().safeParse(req.params.entryId);
  if (!id.success || Object.keys(req.query).length) return res.status(400).json({ error: "invalid_entry_query" });
  const result = await readOrganizerEntryCode(supabase, req.eventPanelUser!, id.data);
  return result.ok ? res.json(result.data) : res.status(result.status).json({ error: result.error });
});
