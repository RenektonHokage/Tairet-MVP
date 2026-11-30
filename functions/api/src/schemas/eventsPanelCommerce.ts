import { z } from "zod";

const id = z.string().uuid();
const instant = z.string().datetime({ offset: true });
const day = z.string().date();
const code = z.string().min(1).max(64);
const integerText = z.string().regex(/^(0|[1-9][0-9]*)$/);
const percent = z.string().regex(/^\d+(\.\d+)?$/).nullable();
const paymentClass = z.literal("recognized");
const orderStatus = z.literal("paid");
export const deliveryStatusSchema = z.enum(["not_started","pending","processing","accepted","failed","denied","ambiguous","review"]);
export const issuanceStatusSchema = z.enum(["not_started","pending","partial","complete","manual_review"]);
const dateField = z.literal("paidAt");
export const commercialFiltersSchema = z.object({
  dateFrom: day.optional(), dateTo: day.optional(), dateField: dateField.default("paidAt"),
  ticketTypeId: id.optional(), productCode: code.optional(), batchCode: code.optional(),
  issuanceStatus: issuanceStatusSchema.optional(), deliveryStatus: deliveryStatusSchema.optional(),
  paymentClass: z.literal("recognized").optional(),
  search: z.string().trim().min(1).max(200).regex(/^[^\u0000-\u001f\u007f]+$/u).optional(),
}).strict().refine(f => !f.dateFrom || !f.dateTo || f.dateFrom <= f.dateTo, "invalid_date_range");
export type CommercialFilters = z.infer<typeof commercialFiltersSchema>;

// The scope is bound in PostgreSQL to the event, verified actor and complete normalized filters.
export const commercialCursorSchema = z.object({
  scope: z.string().regex(/^[0-9a-f]{64}$/), paidAt: instant, orderId: id,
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
  quantity: integerText, unitPriceGs: integerText, subtotalGs: integerText, entriesPerUnit: integerText, expectedEntries: integerText, matchesFilter: z.boolean(),
}).strict();
export const commercialOrderSchema = z.object({
  orderId: id, publicRef: z.string().regex(/^acc_[a-f0-9]{32}$/), orderSource: z.literal("electronic_checkout"),
  createdAt: instant, paidAt: instant, buyer, orderStatus, paymentClass,
  issuanceStatus: issuanceStatusSchema, emailStatus: z.string().nullable(),
  latestDeliveryStatus: deliveryStatusSchema, latestDeliveryOrigin: z.enum(["first","resend"]), currency: z.literal("PYG"),
  orderTotalGs: integerText, filteredSubtotalGs: integerText, recognizedGrossGs: integerText,
  units: integerText, expectedEntries: integerText, issuedEntries: integerText, usedEntries: integerText, voidedEntries: integerText,
  items: z.array(commercialItem),
}).strict();
export type CommercialOrder = z.infer<typeof commercialOrderSchema>;

const totals = z.object({
  paidOrders: integerText, grossGs: integerText, filteredItemSubtotalGs: integerText,
  soldUnits: integerText, soldAccesses: integerText,
}).strict();
export const commercialSummarySchema = z.object({
  dateField, asOf: instant,
  event: z.object({
    id, slug: z.string(), title: z.string(), status: z.string(), startsAt: instant, endsAt: instant.nullable(),
    timezone: z.string(), locationName: z.string().nullable(), address: z.string().nullable(), organizerName: z.string().nullable(),
  }).strict(),
  metrics: totals,
  scope: z.object({commercial:z.literal("payment_period"),availability:z.literal("edition"),attendance:z.literal("edition")}).strict(),
  attendance: z.object({issued:integerText,used:integerText,live:integerText,voided:integerText,percent}).strict(),
  distribution: z.array(z.object({ticketTypeId:id,productCode:code.nullable(),batchCode:code.nullable(),name:z.string(),
    units:integerText,accesses:integerText,grossGs:integerText}).strict()),
  availability: z.array(z.object({
    ticketTypeId: id, productCode: code.nullable(), batchCode: code.nullable(), name: z.string(), accessDate: day,
    stockMode: z.enum(["limited","unlimited"]).nullable(), capacityUnits: integerText.nullable(), occupiedUnits: integerText,
    editionUnits:integerText, editionAccesses:integerText, editionGrossGs:integerText,
    consumedUnits:integerText, committedUnits:integerText, currentPriceGs:integerText, entriesPerUnit:integerText,
    remainingUnits: integerText.nullable(), availableUnits: integerText.nullable(), availableAccesses: integerText.nullable(),
    state: z.enum(["available","inactive","unavailable","not_started","ended","sold_out","event_closed"]), soldUnits: integerText, salesPercent: percent,
  }).strict()),
  daily: z.array(z.object({date:day,orders:integerText,units:integerText,accesses:integerText,grossGs:integerText}).strict()),
  productDaily: z.array(z.object({date:day,productCode:code.nullable(),name:z.string(),units:integerText,accesses:integerText,grossGs:integerText}).strict()),
}).strict();
export type OrganizerSummary = z.infer<typeof commercialSummarySchema>;
export type OrganizerDelivery = z.infer<typeof deliveryStatusSchema>;
export type OrganizerIssuance = z.infer<typeof issuanceStatusSchema>;
export const organizerResendSchema = z.object({
  orderId:id,publicRef:z.string().regex(/^acc_[a-f0-9]{32}$/),recipient:z.string(),
  firstDeliveryStatus:z.string().nullable(),firstRecordedAt:instant.nullable(),entryCount:z.number().int().nonnegative(),eligibleCount:z.number().int().nonnegative(),
  allowed:z.boolean(),blockingReason:z.enum(["held","previous_resend_unresolved","first_delivery_unavailable","no_eligible_entries","rate_limited"]).nullable(),
  entries:z.array(z.object({entryId:id,ticketName:z.string(),position:z.number().int().positive(),status:z.enum(["issued","voided"]),
    checkInStatus:z.enum(["unused","used"])}).strict()).max(100),remainingQuota:z.number().int().min(0).max(3),
  latest:z.object({requestId:id,state:z.enum(["requested","leased","claimed","admitted","accepted","denied","failed","ambiguous","review"]),
    createdAt:instant,entryIds:z.array(id).max(100),entryCount:z.number().int().positive(),
    providerOutcome:z.enum(["accepted","failed","ambiguous"]).nullable(),observedAt:instant.nullable(),generation:z.number().int().positive()}).strict().nullable(),
  decision:z.object({requestId:id,status:z.enum(["requested","no_eligible_entries","first_delivery_unavailable","previous_resend_unresolved","rate_limited"]),
    eligibleCount:z.number().int().nonnegative().nullable()}).strict().nullable(),
}).strict();
export type OrganizerResend = z.infer<typeof organizerResendSchema>;

export const salesPageSchema = z.object({ orders: z.array(commercialOrderSchema).max(100), nextCursor: commercialCursorSchema.nullable(), totals }).strict();
export const orderDetailSchema = z.object({ order: commercialOrderSchema.nullable() }).strict();
export const salesExportSchema = z.object({ orders: z.array(commercialOrderSchema).max(5000), totals }).strict();
export type SalesExport = z.infer<typeof salesExportSchema>;

export type OrganizerSalesPage = z.infer<typeof salesPageSchema>;
