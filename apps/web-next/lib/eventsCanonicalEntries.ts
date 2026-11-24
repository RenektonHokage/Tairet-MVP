import { z } from "zod";
import { ApiError, apiGetWithAuth, getApiBase, getAuthHeaders } from "./api";

// Extracted without changing the check-in lookup's existing projection validator.
export const canonicalEventEntryProjectionSchema = z.object({
  eventId: z.string().uuid(), entryId: z.string().uuid(),
  orderPublicRef: z.string().regex(/^acc_[0-9a-f]{32}$/),
  ticketLabel: z.string(), holderDisplayName: z.string(),
  issueStatus: z.enum(["issued", "voided"]),
  checkInStatus: z.enum(["unused", "used"]), checkedInAt: z.string().nullable(),
}).strict();

export type CanonicalEventEntry = z.infer<typeof canonicalEventEntryProjectionSchema>;
export type CanonicalEntriesSort = "created_at_desc" | "created_at_asc";
export type CanonicalEntryStatus = CanonicalEventEntry["issueStatus"];
export type CanonicalEntryCheckinStatus = CanonicalEventEntry["checkInStatus"];

const listInputSchema = z.object({
  eventId: z.string().trim().uuid(),
  limit: z.number().int().min(1).max(100).default(25),
  sort: z.enum(["created_at_desc", "created_at_asc"]).default("created_at_desc"),
  status: z.enum(["issued", "voided"]).optional(),
  checkinStatus: z.enum(["unused", "used"]).optional(),
  publicRef: z.string().regex(/^acc_[0-9a-f]{32}$/).optional(),
  cursor: z.string().min(1).max(200).regex(/^[A-Za-z0-9_-]+$/).optional(),
}).strict();
const listResponseSchema = z.object({
  items: z.array(canonicalEventEntryProjectionSchema).max(100),
  nextCursor: z.string().min(1).max(200).regex(/^[A-Za-z0-9_-]+$/).nullable(),
}).strict();
export type CanonicalEntriesListInput = z.input<typeof listInputSchema>;
export type CanonicalEntriesPage = z.infer<typeof listResponseSchema>;

export async function listCanonicalEventEntries(
  input: CanonicalEntriesListInput,
): Promise<CanonicalEntriesPage> {
  const query = listInputSchema.parse(input);
  const params = new URLSearchParams({
    mode: "list", limit: String(query.limit), sort: query.sort,
  });
  if (query.status) params.set("status", query.status);
  if (query.checkinStatus) params.set("checkin_status", query.checkinStatus);
  if (query.publicRef) params.set("public_ref", query.publicRef);
  if (query.cursor) params.set("cursor", query.cursor);
  const response = await apiGetWithAuth<unknown>(
    "/panel/events/" + encodeURIComponent(query.eventId) + "/canonical/entries?" + params.toString(),
  );
  const page = listResponseSchema.parse(response);
  if (page.items.length > query.limit ||
      (page.nextCursor !== null && page.items.length !== query.limit) ||
      page.items.some(entry => entry.eventId !== query.eventId) ||
      new Set(page.items.map(entry => entry.entryId)).size !== page.items.length) {
    throw new Error("invalid_entries_response");
  }
  return page;
}

export async function getCanonicalEventEntryQrBlob(
  input: { eventId: string; entryId: string },
): Promise<Blob> {
  const ids = z.object({
    eventId: z.string().trim().uuid(), entryId: z.string().trim().uuid(),
  }).strict().parse(input);
  const response = await fetch(
    getApiBase() + "/panel/events/" + encodeURIComponent(ids.eventId) +
    "/canonical/entries/" + encodeURIComponent(ids.entryId) + "/qr",
    { method: "GET", credentials: "include", cache: "no-store", headers: await getAuthHeaders() },
  );
  if (!response.ok) {
    const details: unknown = await response.json().catch(() => null);
    throw new ApiError(response.status, "No se pudo cargar el QR.", details);
  }
  if (!(response.headers.get("content-type") ?? "").toLowerCase().startsWith("image/png")) {
    throw new ApiError(502, "La respuesta del QR no es válida.");
  }
  const blob = await response.blob();
  if (!blob.size) throw new ApiError(502, "La respuesta del QR está vacía.");
  return blob;
}
