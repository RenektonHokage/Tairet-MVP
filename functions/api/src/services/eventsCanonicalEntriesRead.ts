import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { EventsV1EntryProjection } from "../contracts/events-v1";
import { eventsV1EntryProjectionSchema } from "../schemas/eventsV1Contracts";
import type { EventsCanonicalEntriesListQuery } from "../schemas/eventsCanonicalEntries";

type ReadClient = Pick<SupabaseClient, "from">;
export interface CanonicalEntriesPage {
  items: EventsV1EntryProjection[];
  nextCursor: string | null;
}
type ReadResult =
  | { ok: true; page: CanonicalEntriesPage }
  | { ok: false; status: 400 | 503; error: "invalid_entries_cursor" | "entries_unavailable" | "entries_invalid_snapshot" };

const entryRowSchema = z.object({
  id: z.string().uuid(),
  order_id: z.string().uuid(),
  order_item_id: z.string().uuid(),
  attendee_name: z.string(),
  attendee_last_name: z.string(),
  status: z.enum(["issued", "voided"]),
  checkin_status: z.enum(["unused", "used"]),
  used_at: z.string().nullable(),
  created_at: z.string().datetime({ offset: true }).max(64),
}).strict();
const orderRowSchema = z.object({ id: z.string().uuid(), public_ref: z.string() }).strict();
const itemRowSchema = z.object({
  id: z.string().uuid(), order_id: z.string().uuid(), name_snapshot: z.string(),
}).strict();
const cursorSchema = z.tuple([
  z.literal(1), z.string().datetime({ offset: true }).max(64),
  z.string().uuid(), z.string().regex(/^[0-9a-f]{16}$/),
]);

const emptyPage = (): ReadResult => ({ ok: true, page: { items: [], nextCursor: null } });
const unavailable = (): ReadResult => ({ ok: false, status: 503, error: "entries_unavailable" });
const invalidSnapshot = (): ReadResult => ({ ok: false, status: 503, error: "entries_invalid_snapshot" });

function filterIdentity(eventId: string, query: EventsCanonicalEntriesListQuery): string {
  return createHash("sha256").update(JSON.stringify([
    eventId.toLowerCase(), query.sort, query.status ?? null,
    query.checkin_status ?? null, query.public_ref ?? null,
  ])).digest("hex").slice(0, 16);
}

// The cursor is a position/filter consistency token, never an authority token.
// Preserve the database timestamp verbatim: do not round it through JS Date.
export async function readCanonicalEventEntries(
  client: ReadClient,
  eventId: string,
  query: EventsCanonicalEntriesListQuery,
): Promise<ReadResult> {
  const filterId = filterIdentity(eventId, query);
  let after: z.infer<typeof cursorSchema> | undefined;
  if (query.cursor) {
    try {
      const raw = Buffer.from(query.cursor, "base64url");
      if (raw.toString("base64url") !== query.cursor) throw new Error("cursor_encoding");
      after = cursorSchema.parse(JSON.parse(raw.toString("utf8")));
      if (after[3] !== filterId) throw new Error("cursor_filter_mismatch");
    } catch {
      return { ok: false, status: 400, error: "invalid_entries_cursor" };
    }
  }

  try {
    let orderId: string | undefined;
    if (query.public_ref) {
      const order = await client.from("access_orders").select("id,public_ref")
        .eq("source_type", "event").eq("event_id", eventId).is("local_id", null)
        .eq("public_ref", query.public_ref).maybeSingle();
      if (order.error) return unavailable();
      if (order.data === undefined) return unavailable();
      if (order.data === null) return emptyPage();
      const parsed = orderRowSchema.safeParse(order.data);
      if (!parsed.success || parsed.data.public_ref !== query.public_ref) return invalidSnapshot();
      orderId = parsed.data.id;
    }

    const ascending = query.sort === "created_at_asc";
    let entriesQuery = client.from("access_entries")
      .select("id,order_id,order_item_id,attendee_name,attendee_last_name,status,checkin_status,used_at,created_at")
      .eq("source_type", "event").eq("event_id", eventId).is("local_id", null);
    if (orderId) entriesQuery = entriesQuery.eq("order_id", orderId);
    if (query.status) entriesQuery = entriesQuery.eq("status", query.status);
    if (query.checkin_status) entriesQuery = entriesQuery.eq("checkin_status", query.checkin_status);
    if (after) {
      const comparison = ascending ? "gt" : "lt";
      entriesQuery = entriesQuery.or(
        "created_at." + comparison + "." + after[1] +
        ",and(created_at.eq." + after[1] + ",id." + comparison + "." + after[2] + ")",
      );
    }
    const entries = await entriesQuery.order("created_at", { ascending })
      .order("id", { ascending }).limit(query.limit + 1);
    if (entries.error || entries.data === null) return unavailable();
    const parsedEntries = z.array(entryRowSchema).max(query.limit + 1).safeParse(entries.data);
    if (!parsedEntries.success) return invalidSnapshot();
    const rows = parsedEntries.data;
    if (new Set(rows.map(row => row.id)).size !== rows.length) return invalidSnapshot();
    if (!rows.length) return emptyPage();

    const visible = rows.slice(0, query.limit);
    const orderIds = [...new Set(visible.map(row => row.order_id))];
    const itemIds = [...new Set(visible.map(row => row.order_item_id))];
    const [orders, items] = await Promise.all([
      client.from("access_orders").select("id,public_ref")
        .eq("source_type", "event").eq("event_id", eventId).is("local_id", null)
        .in("id", orderIds).limit(orderIds.length + 1),
      client.from("access_order_items").select("id,order_id,name_snapshot")
        .eq("source_type", "event").eq("event_id", eventId).is("local_id", null)
        .in("id", itemIds).in("order_id", orderIds).limit(itemIds.length + 1),
    ]);
    if (orders.error || items.error || orders.data === null || items.data === null) return unavailable();
    const parsedOrders = z.array(orderRowSchema).max(orderIds.length).safeParse(orders.data);
    const parsedItems = z.array(itemRowSchema).max(itemIds.length).safeParse(items.data);
    if (!parsedOrders.success || !parsedItems.success) return invalidSnapshot();
    const ordersById = new Map(parsedOrders.data.map(row => [row.id, row]));
    const itemsById = new Map(parsedItems.data.map(row => [row.id, row]));
    if (ordersById.size !== orderIds.length || parsedOrders.data.length !== orderIds.length ||
        itemsById.size !== itemIds.length || parsedItems.data.length !== itemIds.length) return invalidSnapshot();

    const projected: EventsV1EntryProjection[] = [];
    for (const entry of visible) {
      const order = ordersById.get(entry.order_id);
      const item = itemsById.get(entry.order_item_id);
      if (!order || !item || item.order_id !== entry.order_id) return invalidSnapshot();
      const projection = eventsV1EntryProjectionSchema.safeParse({
        eventId, entryId: entry.id, orderPublicRef: order.public_ref,
        ticketLabel: item.name_snapshot,
        holderDisplayName: (entry.attendee_name + " " + entry.attendee_last_name).trim(),
        issueStatus: entry.status, checkInStatus: entry.checkin_status, checkedInAt: entry.used_at,
      });
      if (!projection.success) return invalidSnapshot();
      projected.push(projection.data);
    }
    const last = visible[visible.length - 1];
    const nextCursor = rows.length > query.limit
      ? Buffer.from(JSON.stringify([1, last.created_at, last.id, filterId])).toString("base64url")
      : null;
    return { ok: true, page: { items: projected, nextCursor } };
  } catch {
    return unavailable();
  }
}
