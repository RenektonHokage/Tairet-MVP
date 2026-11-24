import { z } from "zod";

const optionalPageLimit = z.preprocess((value) => {
  if (value === undefined) return undefined;
  if (typeof value !== "string") return value;
  return /^[0-9]+$/.test(value) ? Number(value) : Number.NaN;
}, z.number().int().min(1).max(100).optional());

// An explicit mode preserves the exact public_ref lookup used by check-in.
export const eventsCanonicalEntriesListQuerySchema = z.object({
  mode: z.literal("list"),
  limit: optionalPageLimit,
  sort: z.enum(["created_at_desc", "created_at_asc"]).optional(),
  status: z.enum(["issued", "voided"]).optional(),
  checkin_status: z.enum(["unused", "used"]).optional(),
  public_ref: z.string().regex(/^acc_[0-9a-f]{32}$/).optional(),
  cursor: z.string().min(1).max(200).regex(/^[A-Za-z0-9_-]+$/).optional(),
}).strict().transform(query => ({
  ...query,
  limit: query.limit ?? 25,
  sort: query.sort ?? "created_at_desc" as const,
}));

export type EventsCanonicalEntriesListQuery =
  z.infer<typeof eventsCanonicalEntriesListQuerySchema>;
