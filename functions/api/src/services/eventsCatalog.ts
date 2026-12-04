import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { projectEventProfile, safeProfileCover, unavailableEventProfile, type PublicProfile } from "../schemas/eventPublicProfile";
import { eventsV1PublicEventProjectionSchema } from "../schemas/eventsV1Contracts";
import type { EventsV1PublicEventProjection, EventsV1ReadResult } from "../contracts/events-v1";

export const CERTIFICATION_SLUG = "certificacion-pago-ocasional";
export const EVENT_CATALOG_SELECT =
  "id,slug,title,status,starts_at,timezone,location_name,address,organizer_name,description,cover_image_url";
const date = z.string().refine(v => Number.isFinite(Date.parse(v)));
const eventRow = z.object({
  id: z.string().uuid(), slug: z.string(), title: z.string(), status: z.literal("published"),
  starts_at: date, timezone: z.string(), location_name: z.string(), address: z.string().nullable(),
  organizer_name: z.string(), description: z.string().nullable(), cover_image_url: z.string().nullable(),
});
const productRow = z.object({
  id: z.string().uuid(), display_name: z.string(), event_product_code: z.string(),
  commercial_batch_code: z.string(), price_gs: z.union([z.string(), z.number()]),
  currency: z.literal("PYG"), entries_per_unit: z.number().int().positive(),
  sales_activation_mode: z.literal("scheduled_window"), sales_start_at: date, sales_end_at: date,
});
const stockRow = z.object({
  access_ticket_type_id: z.string().uuid(), stock_mode: z.enum(["limited", "unlimited"]),
  capacity: z.number().int().nonnegative().nullable(),
});
const reservationRow = z.object({
  access_ticket_type_id: z.string().uuid(), quantity: z.number().int().positive(),
  status: z.enum(["reserved", "consumed", "manual_hold", "released"]),
  expires_at: date.nullable(),
});
export type EventCatalogResult = {
  result: EventsV1ReadResult<EventsV1PublicEventProjection>;
  accessDate?: string;
  profile?: PublicProfile;
};

// Matches the accepted date derivation from starts_at in the Event's time zone.
// This read does not admit a checkout: SQL revalidates scope, date, price and stock.
export function eventAccessDate(start: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(start));
  const part = (key: string) => parts.find(p => p.type === key)?.value;
  const value = part("year") + "-" + part("month") + "-" + part("day");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("invalid_event_date");
  return value;
}

export function createEventsCatalogReader(client: SupabaseClient, now = Date.now) {
  return {
    async list() {
      const { data, error } = await client.from("events")
        .select("slug,title,starts_at,timezone,location_name")
        .eq("status", "published").neq("slug", CERTIFICATION_SLUG).order("starts_at", { ascending: true }).limit(100);
      if (error) throw new Error("event_catalog_unavailable");
      return z.array(z.object({
        slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), title: z.string(),
        starts_at: date, timezone: z.string(), location_name: z.string(),
      }).strict()).parse(data);
    },
    async read(slug: string, withProfile = false, scope?: { eventId: string; productId: string }): Promise<EventCatalogResult> {
      if ((slug === CERTIFICATION_SLUG) !== !!scope) return { result: { kind: "not_found" } };
      try {
        const eventResponse = await client.from("events").select(EVENT_CATALOG_SELECT)
          .eq("slug", slug).eq("status", "published").maybeSingle();
        if (eventResponse.error) return { result: { kind: "unavailable" } };
        if (!eventResponse.data) return { result: { kind: "not_found" } };
        const event = eventRow.parse(eventResponse.data);
        if (scope && event.id !== scope.eventId) return { result: { kind: "not_found" } };
        const accessDate = eventAccessDate(event.starts_at, event.timezone);
        let productQuery = client.from("access_ticket_types")
          .select("id,display_name,event_product_code,commercial_batch_code,price_gs,currency,entries_per_unit,sales_activation_mode,sales_start_at,sales_end_at")
          .eq("source_type", "event").eq("event_id", event.id).is("local_id", null)
          .eq("active", true).eq("payment_kind", "paid");
        if (scope) productQuery = productQuery.eq("id", scope.productId);
        const productsResponse = await productQuery.order("sort_order").order("id").limit(101);
        if (productsResponse.error) return { result: { kind: "unavailable" } };
        const products = z.array(productRow).max(100).parse(productsResponse.data);
        if (!products.length) return { result: { kind: "unavailable" } };
        const ids = products.map(p => p.id);
        const [stocksResponse, reservationsResponse] = await Promise.all([
          client.from("access_stock_limits").select("access_ticket_type_id,stock_mode,capacity")
            .eq("source_type", "event").eq("event_id", event.id).eq("access_date", accessDate)
            .in("access_ticket_type_id", ids).limit(101),
          client.from("access_stock_reservations").select("access_ticket_type_id,quantity,status,expires_at", { count: "exact" })
            .eq("source_type", "event").eq("event_id", event.id).eq("access_date", accessDate)
            .in("access_ticket_type_id", ids).in("status", ["consumed", "manual_hold", "reserved"]).limit(1000),
        ]);
        if (stocksResponse.error || reservationsResponse.error)
          return { result: { kind: "unavailable" } };
        const stocks = z.array(stockRow).max(100).parse(stocksResponse.data);
        const reservations = z.array(reservationRow).parse(reservationsResponse.data);
        // A capped PostgREST result must never be interpreted as spare capacity.
        const complete = reservationsResponse.count !== null && reservationsResponse.count === reservations.length;
        const sampledAt = now();
        const invalidCover = withProfile && event.cover_image_url !== null && !safeProfileCover(event.cover_image_url);
        const projection = eventsV1PublicEventProjectionSchema.parse({
          id: event.id, slug: event.slug, title: event.title, lifecycle: "published",
          organizerName: event.organizer_name, venueName: event.location_name,
          locationLabel: event.address ?? event.location_name, startAt: event.starts_at,
          timeZone: event.timezone, description: event.description, imageUrl: invalidCover ? null : event.cover_image_url,
          policy: { agePolicyLabel: null },
          products: products.map(p => {
            const stock = stocks.find(s => s.access_ticket_type_id === p.id);
            const blocked = reservations.filter(r => r.access_ticket_type_id === p.id &&
              (r.status === "consumed" || r.status === "manual_hold" ||
                (r.status === "reserved" && r.expires_at !== null && Date.parse(r.expires_at) > sampledAt)))
              .reduce((sum, r) => sum + r.quantity, 0);
            const start = Date.parse(p.sales_start_at), end = Date.parse(p.sales_end_at);
            const availability = !complete || !stock || !(start < end) || sampledAt >= end
              ? "unavailable" : sampledAt < start ? "not_started"
                : stock.stock_mode === "limited" && (stock.capacity === null || stock.capacity <= blocked)
                  ? "sold_out" : "available";
            return { id: p.id, eventProductCode: p.event_product_code, commercialBatchCode: p.commercial_batch_code,
              displayName: p.display_name, price: { amountMinor: Number(p.price_gs), currency: p.currency },
              entriesPerUnit: p.entries_per_unit, availability };
          }),
        });
        const found: EventCatalogResult = { result: { kind: "found", value: projection }, accessDate };
        if (!withProfile) return found;
        // A vanished row during the second read cannot disclose an unpublished event.
        // An optional editorial read failure can still present the canonical offer.
        try {
          const editorial = await client.rpc("read_event_public_profile", { p_event_id: event.id, p_slug: slug });
          if (!editorial.error && editorial.data === null) return { result: { kind: "not_found" } };
          found.profile = editorial.error ? unavailableEventProfile() : projectEventProfile(editorial.data);
          if (invalidCover && found.profile.state !== "unavailable") found.profile.state = "partial";
        } catch {
          found.profile = unavailableEventProfile();
        }
        return found;
      } catch {
        return { result: { kind: "invalid_data" } };
      }
    },
  };
}
