import { z } from "zod";
import { certificationFetch } from "./certificationAccess";
import { getApiBase } from "./api";
import { parseEventPublicProfile, publicEventCoverUrl, type EventPublicProfile } from "./eventPublicProfile";
export type { EventPublicProfile } from "./eventPublicProfile";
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
export type EventProfileResponse = {
  result: { kind: "found"; value: EventsV1PublicEventProjection };
  accessDate: string;
  profile: EventPublicProfile;
  certificationContext?: string;
} | {
  result: Exclude<EventsV1ReadResult<EventsV1PublicEventProjection>, { kind: "found" }>;
  accessDate?: undefined;
  profile?: undefined;
  certificationContext?: undefined;
};

async function fetchCatalog(slug: string, signal: AbortSignal, withProfile: boolean, token?: string) {
  const path = "/events/catalog/" + encodeURIComponent(slug) + (withProfile ? "?view=profile" : "");
  const response = token ? await certificationFetch(path, token, { signal }) : await fetch(getApiBase() + path, { signal });
  if (!response.ok) throw new Error("catalog_unavailable");
  return response.json();
}
export function parseEventCatalog(payload: unknown): EventCatalogResponse {
  const envelope = z.object({
    result: z.object({ kind: z.string(), value: z.unknown().optional() }),
    accessDate: z.unknown().optional(),
  }).safeParse(payload);
  if (!envelope.success) return { result: { kind: "unavailable" } };
  const outcome = envelope.data;
  if (outcome.result.kind === "found") return {
    result: {kind:"found", value: event.parse(outcome.result.value)},
    accessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(outcome.accessDate),
  };
  return { result: { kind: outcome.result.kind === "not_found" ? "not_found" : "unavailable" } };
}
export async function readEventCatalog(slug: string, signal: AbortSignal): Promise<EventCatalogResponse> {
  return parseEventCatalog(await fetchCatalog(slug, signal, false));
}
export async function readEventProfile(slug: string, signal: AbortSignal, token?: string): Promise<EventProfileResponse> {
  const payload = await fetchCatalog(slug, signal, true, token);
  if (payload?.result?.kind === "invalid_data") return { result: { kind: "invalid_data" } };
  let catalog: EventCatalogResponse;
  try { catalog = parseEventCatalog(payload); }
  catch (error) {
    if (error instanceof z.ZodError) return { result: { kind: "invalid_data" } };
    throw error;
  }
  if (catalog.result.kind !== "found") return { result: catalog.result };
  // parseEventCatalog requires a validated date for every found response.
  const profile = parseEventPublicProfile(payload.profile);
  const event = catalog.result.value;
  const cover = publicEventCoverUrl(event.imageUrl, window.location.origin);
  if (event.imageUrl && !cover && profile.state !== "unavailable") profile.state = "partial";
  if (token && !/^[0-9a-f]{64}$/.test(payload.certificationContext ?? "")) return { result: { kind: "unavailable" } };
  return { ...(token ? { certificationContext: payload.certificationContext } : {}), result: {kind: "found", value: {...event, imageUrl: cover}}, accessDate: catalog.accessDate!, profile };
}
export async function listEvents(signal:AbortSignal) {
  const response=await fetch(getApiBase()+"/events/catalog", {signal});
  if(!response.ok) throw new Error("catalog_unavailable");
  return z.array(z.object({slug:z.string(),title:z.string(),starts_at:z.string(),timezone:z.string(),location_name:z.string()}).strict())
    .parse((await response.json()).items);
}
