import { z } from "zod";
import { apiGetWithAuth, apiPostWithAuth } from "./api";
import { canonicalEventEntryProjectionSchema, type CanonicalEntriesSort,
  type CanonicalEntryStatus, type CanonicalEntryCheckinStatus } from "./eventsCanonicalEntries";

export type EntrySearchKind = "public_ref" | "name" | "document";
export const entrySearchLabels: Record<EntrySearchKind, string> = {
  public_ref: "Referencia de compra", name: "Nombre o apellido", document: "Documento exacto",
};

export function entrySearchError(kind: EntrySearchKind, raw: string): string | null {
  const value = raw.trim();
  if (kind === "public_ref" && !/^acc_[0-9a-f]{32}$/.test(value)) return "Ingresá la referencia completa acc_…";
  if (kind === "name" && (value.length < 2 || value.length > 120)) return "Ingresá un nombre de 2 a 120 caracteres.";
  if (kind === "document" && (!value.length || value.length > 80)) return "Ingresá el documento completo.";
  return /[\u0000-\u001f\u007f]/u.test(value) ? "Revisá el texto de búsqueda." : null;
}

const registeredName = z.object({ name: z.string(), lastName: z.string() }).strict();
const fullIdentity = registeredName.extend({ document: z.string() }).strict();
const docSuffix = registeredName.extend({ documentSuffix: z.string().max(4).nullable() }).strict();
const common = canonicalEventEntryProjectionSchema.extend({ unitIndex: z.number().int().positive(),
  productCode: z.string(), batchCode: z.string(), accessDate: z.string().date(),
  firstUseMethod: z.enum(["qr","manual"]).nullable(),
}).strict();
const entrySchema = z.union([
  common.extend({ registered: fullIdentity, buyer: fullIdentity }).strict(),
  common.extend({ registered: docSuffix, buyer: z.null() }).strict(),
]);
const responseSchema = z.object({ items: z.array(entrySchema).max(100),
  nextCursor: z.string().max(320).regex(/^[A-Za-z0-9_-]+$/).nullable(),
}).strict();

export type OperationalEventEntry = z.infer<typeof entrySchema>;
export interface OperationalSearchInput {
  eventId: string;
  search?: { kind: EntrySearchKind; value: string };
  limit: number; cursor?: string; sort?: CanonicalEntriesSort;
  status?: CanonicalEntryStatus; checkinStatus?: CanonicalEntryCheckinStatus;
}
export async function searchOperationalEventEntries(input: OperationalSearchInput) {
  const { eventId, search, limit, cursor, sort, status, checkinStatus } = input;
  if (search && entrySearchError(search.kind, search.value)) throw new Error("invalid_entry_search");
  const response = await apiPostWithAuth<unknown>(
    "/panel/events/" + encodeURIComponent(eventId) + "/canonical/entries/search",
    { ...(search ? { [search.kind]: search.value.trim() } : {}), limit, cursor, sort, status, checkin_status: checkinStatus },
  );
  const page = responseSchema.parse(response);
  if (page.items.length > limit || page.items.some(row => row.eventId.toLowerCase() !== eventId.toLowerCase()) ||
      (page.nextCursor !== null && page.items.length !== limit) ||
      new Set(page.items.map(row => row.entryId)).size !== page.items.length) throw new Error("invalid_entry_page");
  return page;
}

export async function getOperationalCheckinCount(eventId: string): Promise<string> {
  const data = await apiGetWithAuth<unknown>(
    "/panel/events/" + encodeURIComponent(eventId) + "/canonical/checkin/count",
  );
  return z.object({ usedCount: z.string().regex(/^(0|[1-9][0-9]*)$/) }).strict().parse(data).usedCount;
}
