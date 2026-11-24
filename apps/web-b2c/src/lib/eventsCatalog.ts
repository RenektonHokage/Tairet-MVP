import { z } from "zod";
import { getApiBase } from "./api";
import type { EventsV1PublicEventProjection, EventsV1ReadResult } from "./events-v1-contracts";

const product = z.object({
  id: z.string().uuid(), eventProductCode: z.string(), commercialBatchCode: z.string(),
  displayName: z.string(), price: z.object({amountMinor:z.number().int().nonnegative().safe(),currency:z.literal("PYG")}).strict(),
  entriesPerUnit: z.number().int().positive(), availability:z.enum(["available","not_started","sold_out","unavailable"]),
}).strict();
const event = z.object({
  id:z.string().uuid(),slug:z.string(),title:z.string(),lifecycle:z.literal("published"),
  organizerName:z.string(),venueName:z.string(),locationLabel:z.string(),startAt:z.string(),
  timeZone:z.string(),description:z.string().nullable(),imageUrl:z.string().nullable(),
  policy:z.object({agePolicyLabel:z.string().nullable()}).strict(),products:z.array(product).min(1).max(100),
}).strict();
export type EventCatalogResponse = {
  result: EventsV1ReadResult<EventsV1PublicEventProjection>; accessDate?: string;
};
export async function readEventCatalog(slug:string, signal:AbortSignal):Promise<EventCatalogResponse> {
  const response = await fetch(getApiBase()+"/events/catalog/"+encodeURIComponent(slug), {signal});
  if (!response.ok) throw new Error("catalog_unavailable");
  const payload = await response.json();
  if (payload?.result?.kind === "found") return {
    result:{kind:"found",value:event.parse(payload.result.value)},
    accessDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(payload.accessDate),
  };
  return {result:{kind:payload?.result?.kind === "not_found" ? "not_found" : "unavailable"}};
}
export async function listEvents(signal:AbortSignal) {
  const response=await fetch(getApiBase()+"/events/catalog", {signal});
  if(!response.ok) throw new Error("catalog_unavailable");
  return z.array(z.object({slug:z.string(),title:z.string(),starts_at:z.string(),timezone:z.string(),location_name:z.string()}).strict())
    .parse((await response.json()).items);
}
