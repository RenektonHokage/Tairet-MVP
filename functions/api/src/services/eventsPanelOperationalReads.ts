import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { EventPanelUser } from "../middlewares/eventPanelAuth";
import {
  checkinCountSchema, entryPositionSchema, ownerOperationalEntrySchema, staffOperationalEntrySchema,
  type OperationalEntryFilters, type OperationalEntrySearch, type OwnerOperationalEntry,
  type StaffOperationalEntry, type PageTotals, pageTotalsSchema, ownerEntryDetailSchema, staffEntryDetailSchema,
} from "../schemas/eventsPanelOperationalReads";

type Client = Pick<SupabaseClient, "rpc">;
type User = Pick<EventPanelUser, "eventId" | "authUserId" | "role">;
type Row = OwnerOperationalEntry | StaffOperationalEntry;
type Position = z.infer<typeof entryPositionSchema>;
type Failure = { ok: false; status: 400 | 403 | 404 | 413 | 503; error: string };
type Result<T> = { ok: true; data: T } | Failure;
const rpc = "read_events_organizer_entries";
const invalid = (): Failure => ({ ok: false, status: 503, error: "entries_invalid_snapshot" });
const unavailable = (): Failure => ({ ok: false, status: 503, error: "entries_unavailable" });
const forbidden = (): Failure => ({ ok: false, status: 403, error: "entry_read_forbidden" });
const cursorSchema = z.tuple([z.literal(1), z.string().regex(/^[a-f0-9]{64}$/), entryPositionSchema]);

function fingerprint(user: User, filters: OperationalEntryFilters): string {
  // A cursor only establishes the position; every RPC verifies live membership again.
  const values = Object.entries(filters).filter(([, value]) => value !== undefined);
  values.sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
  return createHash("sha256").update(JSON.stringify([user.eventId.toLowerCase(), user.authUserId.toLowerCase(), user.role, values])).digest("hex");
}

function parseCursor(encoded: string, hash: string): Position | null {
  try {
    const raw = Buffer.from(encoded, "base64url");
    if (raw.toString("base64url") !== encoded) return null;
    const [, filterHash, pos] = cursorSchema.parse(JSON.parse(raw.toString("utf8")));
    return filterHash === hash ? pos : null;
  } catch {
    return null;
  }
}

async function read(client: Client, user: User, mode: "page" | "export" | "count" | "detail" | "code",
  filters: OperationalEntryFilters | Record<string, never>, after: Position | null, limit: number, entryId?: string,
): Promise<Result<unknown>> {
  try {
    const { data, error } = await client.rpc(rpc, {
      p_event_id: user.eventId, p_actor_auth_user_id: user.authUserId, p_expected_role: user.role,
      p_mode: mode, p_filters: filters, p_after_created_at: after?.createdAt ?? null,
      p_after_id: after?.id ?? null, p_limit: limit, p_entry_id: entryId ?? null,
    });
    if (!error) return { ok: true, data };
    if (error.code === "42501") return forbidden();
    if (error.code === "22023") return { ok: false, status: 400, error: "invalid_entries_query" };
    if (error.code === "54000" && mode === "export") {
      return { ok: false, status: 413, error: "entries_export_exceeds_10000" };
    }
    return unavailable();
  } catch {
    return unavailable();
  }
}

function parsePage<T extends Row>(input: unknown, schema: z.ZodType<T>, eventId: string, limit: number) {
  const parsed = pageTotalsSchema.extend({ items: z.array(schema).max(limit), nextPosition: entryPositionSchema.nullable() })
    .strict().safeParse(input);
  if (!parsed.success) return null;
  const { items, nextPosition } = parsed.data;
  if (items.some(item => item.eventId.toLowerCase() !== eventId.toLowerCase() ||
      (item.issueStatus === "voided" && item.checkInStatus === "used") ||
      (item.checkInStatus === "used") !== (item.checkedInAt !== null) ||
      (item.checkInStatus === "used") !== (item.firstUseMethod !== null)) ||
      new Set(items.map(item => item.entryId)).size !== items.length ||
      (nextPosition && (items.length !== limit || items[items.length - 1]?.entryId !== nextPosition.id))) return null;
  const { total, editionCounts, filterCounts, options } = parsed.data;
  return { items, nextPosition, total, editionCounts, filterCounts, options };
}

export async function searchOperationalEntries(client: Client, user: User, query: OperationalEntrySearch):
  Promise<Result<PageTotals & { items: Row[]; nextCursor: string | null }>> {
  const { cursor, limit, ...filters } = query;
  const hash = fingerprint(user, filters);
  const after = cursor ? parseCursor(cursor, hash) : null;
  if (cursor && !after) return { ok: false, status: 400, error: "invalid_entries_cursor" };
  const result = await read(client, user, "page", filters, after, limit);
  if (!result.ok) return result;
  const page = user.role === "owner"
    ? parsePage(result.data, ownerOperationalEntrySchema, user.eventId, limit)
    : parsePage(result.data, staffOperationalEntrySchema, user.eventId, limit);
  if (!page) return invalid();
  const nextCursor = page.nextPosition ?
    Buffer.from(JSON.stringify([1, hash, page.nextPosition])).toString("base64url") : null;
  const { nextPosition: _position, ...values } = page;
  return { ok: true, data: { ...values, nextCursor } };
}

export async function exportOperationalEntries(client: Client, user: User, filters: OperationalEntryFilters):
  Promise<Result<{ items: OwnerOperationalEntry[] }>> {
  if (user.role !== "owner") return forbidden();
  const result = await read(client, user, "export", filters, null, 25);
  if (!result.ok) return result;
  const page = parsePage(result.data, ownerOperationalEntrySchema, user.eventId, 10000);
  if (!page || page.nextPosition !== null) return invalid();
  return { ok: true, data: { items: page.items } };
}

export async function countOperationalCheckins(client: Client, user: User):
  Promise<Result<z.infer<typeof checkinCountSchema>>> {
  const result = await read(client, user, "count", {}, null, 25);
  if (!result.ok) return result;
  const parsed = checkinCountSchema.safeParse(result.data);
  return parsed.success ? { ok: true, data: parsed.data } : invalid();
}

export async function readOrganizerEntryDetail(client: Client, user: User, entryId: string) {
  const result = await read(client,user,"detail",{},null,1,entryId);
  if (!result.ok) return result;
  if (result.data === null) return { ok:false, status:404, error:"entry_not_found" } as const;
  const parsed = (user.role === "owner" ? ownerEntryDetailSchema : staffEntryDetailSchema).safeParse(result.data);
  if (!parsed.success || parsed.data.entry.entryId.toLowerCase() !== entryId.toLowerCase() ||
    parsed.data.entry.eventId.toLowerCase() !== user.eventId.toLowerCase() ||
    BigInt(parsed.data.position)<1n || BigInt(parsed.data.position)>BigInt(parsed.data.issuedInOrder)) return invalid();
  return { ok:true, data:parsed.data } as const;
}

export async function readOrganizerEntryCode(client: Client, user: User, entryId: string) {
  const result = await read(client,user,"code",{},null,1,entryId);
  if (!result.ok) return result;
  if (result.data === null) return { ok:false, status:404, error:"entry_not_found" } as const;
  const parsed = z.object({code:z.string().uuid()}).strict().safeParse(result.data);
  return parsed.success ? { ok:true, data:parsed.data } as const : invalid();
}
