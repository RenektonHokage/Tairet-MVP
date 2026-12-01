import { z } from "zod";

const text = (max: number) => z.string().trim().min(1).max(max).refine(value => !/[<>]/u.test(value) && [...value].every(c => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127));
const lines = (count: number, length: number) => z.array(text(length)).max(count);
const table = z.object({
  id: z.string().max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: text(100), capacity: z.number().int().min(1).max(100),
  priceGs: z.number().int().nonnegative().safe().nullable(),
  priceBasis: z.enum(["table", "person"]).nullable(),
  benefits: lines(10, 160), conditions: lines(10, 240),
}).strict().refine(v => (v.priceGs === null) === (v.priceBasis === null));
const publicProfile = z.object({
  state: z.enum(["available", "partial", "absent", "unavailable"]),
  endAt: z.string().datetime({ offset: true }).nullable(),
  coordinates: z.object({
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
  }).strict().nullable(),
  contactWhatsapp: z.string().regex(/^\+[1-9]\d{7,14}$/).nullable(),
  agePolicyLabel: text(160).nullable(), tags: lines(5, 40), conditions: lines(12, 240),
  tables: z.array(table).max(16).refine(rows => new Set(rows.map(t => t.id)).size === rows.length),
}).strict();
export type EventPublicProfile = z.infer<typeof publicProfile>;

export function parseEventPublicProfile(raw: unknown): EventPublicProfile {
  const result = publicProfile.safeParse(raw);
  return result.success ? result.data : {
    state: "unavailable", endAt: null, coordinates: null, contactWhatsapp: null,
    agePolicyLabel: null, tags: [], conditions: [], tables: [],
  };
}

// Synthetic media may be served over HTTP only by the local laboratory itself.
export function publicEventCoverUrl(value: string | null, origin: string): string | null {
  if (!value || value.length > 2000) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    if (url.protocol === "https:") return url.href;
    if (url.protocol === "http:" && url.origin === origin &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return url.href;
  } catch { /* The event remains readable without a valid image. */ }
  return null;
}
