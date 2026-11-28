import { z } from "zod";

const id = z.string().uuid();
const instant = z.string().datetime({ offset: true });
const day = z.string().date();
const code = z.string().min(1).max(64);
const integerText = z.string().regex(/^(0|[1-9][0-9]*)$/);
const percent = z.string().regex(/^\d+(\.\d+)?$/).nullable();
const paymentClass = z.enum(["recognized", "approved_review", "other"]);
const orderStatus = z.enum(["pending_payment", "paid", "authorized", "cancelled", "expired", "manual_review"]);
const dateField = z.enum(["createdAt", "paidAt"]);
export const commercialFiltersSchema = z.object({
  dateFrom: day.optional(), dateTo: day.optional(), dateField: dateField.default("createdAt"),
  ticketTypeId: id.optional(), productCode: code.optional(), batchCode: code.optional(),
  status: orderStatus.optional(), paymentClass: paymentClass.optional(),
  search: z.string().trim().min(1).max(200).regex(/^[^\u0000-\u001f\u007f]+$/u).optional(),
}).strict().refine(f => !f.dateFrom || !f.dateTo || f.dateFrom <= f.dateTo, "invalid_date_range");
export type CommercialFilters = z.infer<typeof commercialFiltersSchema>;

// The scope is bound in PostgreSQL to the event, verified actor and complete normalized filters.
export const commercialCursorSchema = z.object({
  scope: z.string().regex(/^[0-9a-f]{64}$/), createdAt: instant, orderId: id,
}).strict();
export const commercialPageRequestSchema = z.object({
  filters: commercialFiltersSchema.default({}), limit: z.number().int().min(1).max(100).default(25),
  cursor: commercialCursorSchema.optional(),
}).strict();
export const commercialRequestSchema = z.object({ filters: commercialFiltersSchema.default({}) }).strict();
export type CommercialCursor = z.infer<typeof commercialCursorSchema>;

const buyer = z.object({
  firstName: z.string(), lastName: z.string(), document: z.string(), email: z.string(), phone: z.string(),
}).strict();
const commercialItem = z.object({
  orderItemId: id, ticketTypeId: id, name: z.string(), productCode: code.nullable(), batchCode: code.nullable(),
  quantity: integerText, unitPriceGs: integerText, subtotalGs: integerText, entriesPerUnit: integerText, expectedEntries: integerText,
}).strict();
export const commercialOrderSchema = z.object({
  orderId: id, publicRef: z.string().regex(/^acc_[a-f0-9]{32}$/), orderSource: z.literal("electronic_checkout"),
  createdAt: instant, paidAt: instant.nullable(), buyer, orderStatus, paymentClass,
  issuanceStatus: z.string().nullable(), emailStatus: z.string().nullable(), currency: z.literal("PYG"),
  orderTotalGs: integerText, filteredSubtotalGs: integerText, recognizedGrossGs: integerText,
  units: integerText, expectedEntries: integerText, issuedEntries: integerText, usedEntries: integerText, voidedEntries: integerText,
  latestAttemptStatus: z.string().nullable(), refundStatuses: z.array(z.string()), items: z.array(commercialItem),
}).strict();
export type CommercialOrder = z.infer<typeof commercialOrderSchema>;

const totals = z.object({
  paidOrders: integerText, grossGs: integerText, filteredItemSubtotalGs: integerText,
  soldUnits: integerText, soldAccesses: integerText, approvedReviewOrders: integerText,
}).strict();
const groupCounts = { orders: integerText, units: integerText, accesses: integerText, subtotalGs: integerText,
  salesDenominatorUnits: integerText.nullable(), salesPercent: percent };
export const commercialSummarySchema = z.object({
  dateField,
  event: z.object({
    id, slug: z.string(), title: z.string(), status: z.string(), startsAt: instant, endsAt: instant.nullable(),
    timezone: z.string(), locationName: z.string().nullable(), address: z.string().nullable(), organizerName: z.string().nullable(),
  }).strict(),
  metrics: totals.extend({
    issuedAccesses: integerText, usedAccesses: integerText, voidedAccesses: integerText, liveIssuedAccesses: integerText,
    nonSaleIssuedAccesses: integerText, unclassifiedIssuedAccesses: integerText, attendanceNumerator: integerText,
    attendanceDenominator: integerText, attendancePercent: percent, salesNumeratorUnits: integerText,
    salesDenominatorUnits: integerText.nullable(), salesPercent: percent,
  }).strict(),
  products: z.array(z.object({ productCode: code.nullable(), names: z.array(z.string()), ...groupCounts }).strict()),
  batches: z.array(z.object({ ticketTypeId: id, productCode: code.nullable(), batchCode: code.nullable(), name: z.string(), names: z.array(z.string()), ...groupCounts }).strict()),
  availability: z.array(z.object({
    ticketTypeId: id, productCode: code.nullable(), batchCode: code.nullable(), name: z.string(), accessDate: day,
    stockMode: z.enum(["limited","unlimited"]).nullable(), capacityUnits: integerText.nullable(), occupiedUnits: integerText,
    remainingUnits: integerText.nullable(), availableUnits: integerText.nullable(), availableAccesses: integerText.nullable(),
    state: z.enum(["available","inactive","unavailable","not_started","ended","sold_out","event_closed"]), soldUnits: integerText, salesPercent: percent,
  }).strict()),
  evolution: z.object({
    sales: z.array(z.object({ date: day, orders: integerText, units: integerText, accesses: integerText, grossGs: integerText }).strict()),
    checkins: z.array(z.object({ date: day, usedAccesses: integerText }).strict()),
  }).strict(),
}).strict();

export const salesPageSchema = z.object({ orders: z.array(commercialOrderSchema).max(100), nextCursor: commercialCursorSchema.nullable(), totals }).strict();
export const orderDetailSchema = z.object({ order: commercialOrderSchema.nullable() }).strict();
export const salesExportSchema = z.object({ orders: z.array(commercialOrderSchema).max(5000), totals }).strict();
export type SalesExport = z.infer<typeof salesExportSchema>;
