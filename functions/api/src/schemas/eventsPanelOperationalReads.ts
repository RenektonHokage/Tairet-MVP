import { z } from "zod";

const sort = z.enum(["created_at_desc", "created_at_asc"]);
const date = z.string().date();
const instant = z.string().datetime({ offset: true });
const code = z.string().max(64).regex(/^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/);
const reference = z.string().regex(/^acc_[0-9a-f]{32}$/);
const searchText = (min: number, max: number) =>
  z.string().trim().min(min).max(max).regex(/^[^\u0000-\u001f\u007f]+$/u);
const filters = z.object({
  q: searchText(1, 254).optional(),
  name: searchText(2, 120).optional(),
  last_name: searchText(2, 120).optional(),
  email: searchText(3, 254).optional(),
  phone: searchText(1, 64).regex(/^[+()0-9.\s-]+$/).optional(),
  document: searchText(1, 80).optional(),
  public_ref: reference.optional(),
  status: z.enum(["issued", "voided"]).optional(),
  checkin_status: z.enum(["unused", "used"]).optional(),
  ticket_type_id: z.string().uuid().optional(),
  product_code: code.optional(),
  batch_code: code.optional(),
  access_date_from: date.optional(),
  access_date_to: date.optional(),
  sort: sort.default("created_at_desc"),
}).strict();

const validDateRange = (q: { access_date_from?: string; access_date_to?: string }) =>
  !q.access_date_from || !q.access_date_to || q.access_date_from <= q.access_date_to;

export const operationalEntryFiltersSchema = filters.refine(validDateRange);
export const operationalEntrySearchSchema = filters.extend({
  limit: z.number().int().min(1).max(100).default(25),
  cursor: z.string().max(320).regex(/^[A-Za-z0-9_-]+$/).optional(),
}).strict().refine(validDateRange);

export type OperationalEntryFilters = z.infer<typeof operationalEntryFiltersSchema>;
export type OperationalEntrySearch = z.infer<typeof operationalEntrySearchSchema>;

const registeredName = z.object({ name: z.string(), lastName: z.string() }).strict();
const fullIdentity = registeredName.extend({ document: z.string(), email: z.string(), phone: z.string() }).strict();
const row = z.object({
  eventId: z.string().uuid(), entryId: z.string().uuid(), orderPublicRef: reference,
  unitIndex: z.number().int().positive(), ticketLabel: z.string(), holderDisplayName: z.string(),
  issueStatus: z.enum(["issued", "voided"]), checkInStatus: z.enum(["used", "unused"]),
  checkedInAt: instant.nullable(), firstUseMethod: z.enum(["qr", "manual"]).nullable(),
  accessDate: date, productCode: code.nullable(), batchCode: code.nullable(), ticketTypeId: z.string().uuid(), issuedAt: instant,
}).strict();
export const ownerOperationalEntrySchema = row.extend({ registered: fullIdentity, buyer: fullIdentity }).strict();
export const staffOperationalEntrySchema = row.extend({
  registered: registeredName.extend({ documentSuffix: z.string().max(4).nullable() }).strict(),
  buyer: z.null(),
}).strict();
export type OwnerOperationalEntry = z.infer<typeof ownerOperationalEntrySchema>;
export type StaffOperationalEntry = z.infer<typeof staffOperationalEntrySchema>;

export const entryPositionSchema = z.object({ createdAt: instant.max(64), id: z.string().uuid() }).strict();
const decimal = z.string().regex(/^(0|[1-9][0-9]*)$/);
export const checkinCountSchema = z.object({ usedCount: decimal, liveCount: decimal, pendingCount: decimal }).strict();
export const filterCountsSchema = z.object({ live: decimal, pending: decimal, used: decimal, voided: decimal }).strict();
export const pageTotalsSchema = z.object({
  total: decimal, filterCounts: filterCountsSchema, editionCounts: filterCountsSchema.extend({ issued: decimal }).strict(),
  options: z.array(z.object({ ticketTypeId: z.string().uuid(), label: z.string(), productCode:code.nullable(), batchCode:code.nullable() }).strict()),
});
export type PageTotals = z.infer<typeof pageTotalsSchema>;
export const saleForEntrySchema = z.object({ orderId: z.string().uuid(), orderItemId: z.string().uuid(), unitPriceGs: decimal, entriesPerUnit: decimal }).strict();
export const entryDetailBase = z.object({ position: decimal, issuedInOrder: decimal, operatorName: z.string().nullable(), voidedAt: instant.nullable() });
export const ownerEntryDetailSchema = entryDetailBase.extend({ entry: ownerOperationalEntrySchema, sale: saleForEntrySchema.nullable() }).strict();
export const staffEntryDetailSchema = entryDetailBase.extend({ entry: staffOperationalEntrySchema, sale: z.null() }).strict();
