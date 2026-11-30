import { z } from "zod";

export const STAFF_ACTIVITY_ACTIONS = ["SYSTEM_ISSUANCE_COMPLETED","SYSTEM_REPAIR_COMPLETED","FIRST_CHECKIN"] as const;
export const EVENTS_CANONICAL_ACTIVITY_ACTIONS = [...STAFF_ACTIVITY_ACTIONS,"SYSTEM_PAYMENT_APPROVED","EMAIL_RESEND_REQUESTED",
  "SYSTEM_EMAIL_ADMITTED","SYSTEM_EMAIL_DENIED","SYSTEM_EMAIL_RECEIPT_RECORDED","SYSTEM_EMAIL_SETTLED",
  "SYSTEM_EMAIL_PRECLAIM_FAILED","SYSTEM_EMAIL_LEGACY_OUTCOME_RECORDED"] as const;
export const EVENTS_CANONICAL_ACTIVITY_SOURCES = ["ACCESS_ORDER","M053_CORE","EVENTS_PANEL_RESEND","ACCESS_ENTRY"] as const;
const categories = ["sale","issuance","delivery","gate"] as const;
const positiveInt = (max:number, fallback:number) => z.preprocess(v=> v === undefined ? fallback :
  typeof v === "string" && /^[0-9]+$/.test(v) ? Number(v) : v,z.number().int().min(1).max(max));
const fields = {
  action:z.enum(EVENTS_CANONICAL_ACTIVITY_ACTIONS).optional(),source:z.enum(EVENTS_CANONICAL_ACTIVITY_SOURCES).optional(),
  category:z.enum(categories).optional(),from:z.string().date().optional(),to:z.string().date().optional(),
  page:positiveInt(10000,1),page_size:positiveInt(100,12),sort:z.enum(["created_at_desc","created_at_asc"]).default("created_at_desc"),
};
const validRange = (v:{from?:string;to?:string})=>!v.from||!v.to||v.from<=v.to;
export const eventsCanonicalActivityQuerySchema=z.object(fields).strict().refine(validRange);
export const eventsOrganizerActivitySearchSchema=z.object({...fields,search:z.string().trim().min(1).max(160).regex(/^[^\x00-\x1f\x7f]+$/u).optional()}).strict().refine(validRange);
export type EventsCanonicalActivityQuery=z.infer<typeof eventsOrganizerActivitySearchSchema>;
export type EventsCanonicalActivityAction=typeof EVENTS_CANONICAL_ACTIVITY_ACTIONS[number];

export const activityPageSchema=z.object({
  items:z.array(z.object({
    id:z.string().uuid(),eventId:z.string().uuid(),created_at:z.string().datetime({offset:true}),category:z.enum(categories),
    action:z.enum(EVENTS_CANONICAL_ACTIVITY_ACTIONS),source:z.enum(EVENTS_CANONICAL_ACTIVITY_SOURCES),
    entity_type:z.enum(["ORDER","ENTRY","FULFILLMENT_AUTHORIZATION","DELIVERY_ATTEMPT","DELIVERY_ADMISSION","EMAIL_RESEND"]),
    message:z.string(),publicRef:z.string().regex(/^acc_[a-f0-9]{32}$/),entryId:z.string().uuid().nullable(),
    method:z.enum(["qr","manual"]).nullable(), metadata:z.object({}).strict(),
    actor:z.object({type:z.enum(["event_panel_user","system"]),role:z.enum(["owner","staff"]).nullable(),
      label:z.string(),nameSource:z.enum(["system","current_membership","unavailable"])}).strict(),
  }).strict()).max(100),
  pagination:z.object({page:z.number().int().positive(),page_size:z.number().int().positive(),total:z.number().int().nonnegative().safe(),total_pages:z.number().int().nonnegative()}).strict(),
  filters:z.object({categories:z.array(z.enum(categories)),actions:z.array(z.enum(EVENTS_CANONICAL_ACTIVITY_ACTIONS)),sources:z.array(z.enum(EVENTS_CANONICAL_ACTIVITY_SOURCES))}).strict(),
}).strict();
