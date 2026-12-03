import { z } from "zod";

// Public organizer copy is plain text. URLs for maps and WhatsApp are generated
// from bounded scalar data, never supplied as HTML or arbitrary links.
const text = (max: number) => z.string().trim().min(1).max(max).refine(
  value => !/[<>]/u.test(value) && [...value].every(c => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127), "expected_plain_text",
);
const list = (count: number, length: number) => z.array(text(length)).max(count);
const coordinates = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
}).strict();
const whatsapp = z.string().regex(/^\+[1-9]\d{7,14}$/);
const age = text(160);
const tags = list(5, 40);
const conditions = list(12, 240);
const table = z.object({
  id: z.string().min(1).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: text(100),
  capacity: z.number().int().min(1).max(100),
  priceGs: z.number().int().safe().nonnegative().nullish(),
  priceBasis: z.enum(["table", "person"]).nullish(),
  benefits: list(10, 160).optional(),
  conditions: list(10, 240).optional(),
}).strict().refine(
  v => (v.priceGs == null) === (v.priceBasis == null),
  "price_and_basis_must_be_provided_together",
).transform(v => ({
  ...v, priceGs: v.priceGs ?? null, priceBasis: v.priceBasis ?? null,
  benefits: v.benefits ?? [], conditions: v.conditions ?? [],
}));
const tables = z.array(table).max(16).refine(
  rows => new Set(rows.map(row => row.id)).size === rows.length, "duplicate_table_id",
);

// Used by the private administrative procedure before setting this single
// metadata key. The public reader handles legacy malformed fields independently.
export const eventProfileEditorialInput = z.object({
  coordinates: coordinates.nullish(), contactWhatsapp: whatsapp.nullish(),
  agePolicyLabel: age.nullish(), tags: tags.optional(),
  conditions: conditions.optional(), tables: tables.optional(),
}).strict();

const rpcRow = z.object({ endAt: z.string().datetime({ offset: true }).nullable(), editorial: z.unknown() }).strict();
type State = "available" | "absent" | "partial" | "unavailable";
export interface PublicProfile {
  state: State;
  endAt: string | null;
  coordinates: z.infer<typeof coordinates> | null;
  contactWhatsapp: string | null;
  agePolicyLabel: string | null;
  tags: string[];
  conditions: string[];
  tables: z.infer<typeof table>[];
}
function empty(state: State, endAt: string | null = null): PublicProfile {
  return { state, endAt, coordinates: null, contactWhatsapp: null, agePolicyLabel: null,
    tags: [], conditions: [], tables: [] };
}
export function unavailableEventProfile(): PublicProfile { return empty("unavailable"); }

export function safeProfileCover(value: string): boolean {
  if (value.length > 2000) return false;
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    return url.protocol === "https:" || (url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  } catch {
    return false;
  }
}

export function projectEventProfile(value: unknown): PublicProfile {
  const row = rpcRow.safeParse(value);
  if (!row.success || !("editorial" in row.data)) return unavailableEventProfile();
  const raw = row.data.editorial;
  const out = empty("absent", row.data.endAt);
  if (raw === null) return out;
  const block = z.record(z.unknown()).safeParse(raw);
  if (!block.success) { out.state = "partial"; return out; }
  const fields = block.data;
  if (!Object.keys(fields).length) return out;
  out.state = "available";
  function field<T>(name: string, schema: z.ZodType<T>, fallback: T): T {
    if (fields[name] == null) return fallback;
    const parsed = schema.safeParse(fields[name]);
    if (parsed.success) return parsed.data;
    out.state = "partial";
    return fallback;
  }
  out.coordinates = field("coordinates", coordinates.nullable(), null);
  out.contactWhatsapp = field("contactWhatsapp", whatsapp.nullable(), null);
  out.agePolicyLabel = field("agePolicyLabel", age.nullable(), null);
  out.tags = field("tags", tags, []);
  out.conditions = field("conditions", conditions, []);
  const rows = field("tables", z.array(z.unknown()).max(16), []);
  const seen = new Set<string>();
  const ambiguous = new Set<string>();
  for (const rawTable of rows) {
    // Even a malformed second definition makes its identity ambiguous.
    if (rawTable && typeof rawTable === "object" && "id" in rawTable && typeof rawTable.id === "string") {
      if (seen.has(rawTable.id)) ambiguous.add(rawTable.id);
      seen.add(rawTable.id);
    }
    const parsed = table.safeParse(rawTable);
    if (parsed.success) out.tables.push(parsed.data);
    else out.state = "partial";
  }
  if (ambiguous.size) {
    out.state = "partial";
    out.tables = out.tables.filter(t => !ambiguous.has(t.id));
  }
  return out;
}
