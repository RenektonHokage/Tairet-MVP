import { z } from "zod";
import { ApiError, apiGetWithAuth, apiPostWithAuth, getApiBase, getAuthHeaders } from "./api";
import { canonicalEventEntryProjectionSchema, type CanonicalEntriesSort,
  type CanonicalEntryStatus, type CanonicalEntryCheckinStatus } from "./eventsCanonicalEntries";

export type EntrySearchKind = "q" | "public_ref" | "name" | "last_name" | "document" | "email" | "phone";
export const ENTRY_SEARCH_PLACEHOLDER = "Nombre, apellido, cédula, correo, celular o referencia";
export const entrySearchLabels: Record<EntrySearchKind,string> = {
  q:"Buscar entradas", public_ref:"Referencia de compra", name:"Nombre", last_name:"Apellido",
  document:"Cédula", email:"Correo", phone:"Celular",
};

export function entrySearchError(kind:EntrySearchKind, input:string): string | null {
  const s=input.trim();
  if (/[\u0000-\u001f\u007f]/u.test(s)) return "Revisá el texto de búsqueda.";
  if (kind==="public_ref") return /^acc_[0-9a-f]{32}$/.test(s) ? null : "Ingresá la referencia completa acc_…";
  if (kind==="email" && (!s.includes("@") || s.length>254)) return "Ingresá el correo completo.";
  if (kind==="phone" && (!/^[0-9+().\s-]+$/.test(s) || !s.replace(/\D/g,"").length)) return "Ingresá el celular completo.";
  const max=kind==="document"?80:kind==="name"||kind==="last_name"?120:254;
  return s.length<(kind==="name"||kind==="last_name"?2:1) || s.length>max ? "Revisá la longitud de la búsqueda." : null;
}

const decimal=z.string().regex(/^(0|[1-9][0-9]*)$/);
const identity=z.object({name:z.string(),lastName:z.string()}).strict();
const full=identity.extend({document:z.string(),phone:z.string(),email:z.string()}).strict();
const suffix=identity.extend({documentSuffix:z.string().max(4).nullable()}).strict();
const common=canonicalEventEntryProjectionSchema.extend({
  unitIndex:z.number().int().positive(),ticketTypeId:z.string().uuid(),issuedAt:z.string().datetime({offset:true}),
  productCode:z.string().nullable(),batchCode:z.string().nullable(),accessDate:z.string().date(),
  firstUseMethod:z.enum(["qr","manual"]).nullable(),
}).strict();
const owner=common.extend({registered:full,buyer:full}).strict();
const staff=common.extend({registered:suffix,buyer:z.null()}).strict();
const row=z.union([owner,staff]);
const counts=z.object({live:decimal,pending:decimal,used:decimal,voided:decimal}).strict();
const pageSchema=z.object({
  items:z.array(row).max(100),nextCursor:z.string().max(320).regex(/^[A-Za-z0-9_-]+$/).nullable(),
  total:decimal,editionCounts:counts.extend({issued:decimal}).strict(),filterCounts:counts,
  options:z.array(z.object({ticketTypeId:z.string().uuid(),label:z.string(),productCode:z.string().nullable(),batchCode:z.string().nullable()}).strict()),
}).strict();
const gateCounts=z.object({usedCount:decimal,liveCount:decimal,pendingCount:decimal}).strict();
const detailSchema=z.object({
  entry:row,position:decimal,issuedInOrder:decimal,operatorName:z.string().nullable(),voidedAt:z.string().datetime({offset:true}).nullable(),
  sale:z.object({orderId:z.string().uuid(),orderItemId:z.string().uuid(),unitPriceGs:decimal,entriesPerUnit:decimal}).strict().nullable(),
}).strict();

export type OperationalEventEntry=z.infer<typeof row>;
export type OrganizerEntryDetail=z.infer<typeof detailSchema>;
export type OperationalEntryPage=z.infer<typeof pageSchema>;
export type GateCounts=z.infer<typeof gateCounts>;
export interface OperationalSearchInput {
  eventId:string; search?:{kind:EntrySearchKind;value:string}; limit:number; cursor?:string; sort?:CanonicalEntriesSort;
  status?:CanonicalEntryStatus;checkinStatus?:CanonicalEntryCheckinStatus;productCode?:string;batchCode?:string;
  expectedRole?:"owner"|"staff";
}

function entryFilters(input:OperationalSearchInput) {
  const search=input.search;
  if (search && entrySearchError(search.kind,search.value)) throw Error("invalid_entry_search");
  return {...(search?{[search.kind]:search.value.trim()}:{}),sort:input.sort,status:input.status,
    checkin_status:input.checkinStatus,product_code:input.productCode,batch_code:input.batchCode};
}
function base(eventId:string) {
  return "/panel/events/"+z.string().uuid().parse(eventId)+"/canonical";
}
export async function searchOperationalEventEntries(input:OperationalSearchInput) {
  const response=await apiPostWithAuth<unknown>(base(input.eventId)+"/entries/search",{
    ...entryFilters(input),limit:input.limit,cursor:input.cursor,
  });
  const page=pageSchema.parse(response);
  if (page.items.length>input.limit || page.items.some(i=>i.eventId.toLowerCase()!==input.eventId.toLowerCase()||
    (input.expectedRole==="staff" && i.buyer!==null)) ||
    (page.nextCursor && page.items.length!==input.limit) ||
    new Set(page.items.map(i=>i.entryId)).size!==page.items.length) throw Error("invalid_entry_page");
  return page;
}

export async function getOrganizerEntryDetail(eventId:string,entryId:string,role:"owner"|"staff") {
  const data=detailSchema.parse(await apiGetWithAuth<unknown>(base(eventId)+"/entries/"+z.string().uuid().parse(entryId)+"/detail"));
  if (data.entry.eventId.toLowerCase()!==eventId.toLowerCase() || data.entry.entryId!==entryId ||
    (role==="staff" && (data.sale!==null || data.entry.buyer!==null))) throw Error("invalid_entry_detail");
  return data;
}
export async function getOrganizerEntryCode(eventId:string,entryId:string) {
  const res=await fetch(getApiBase()+base(eventId)+"/entries/"+z.string().uuid().parse(entryId)+"/code",
    {credentials:"include",cache:"no-store",headers:await getAuthHeaders()});
  if (!res.ok) throw new ApiError(res.status,"Código no disponible.");
  return z.object({code:z.string().uuid()}).strict().parse(await res.json()).code;
}
export async function getOperationalGateCounts(eventId:string) {
  return gateCounts.parse(await apiGetWithAuth<unknown>(base(eventId)+"/checkin/count"));
}
export async function getOperationalCheckinCount(eventId:string): Promise<string> {
  return (await getOperationalGateCounts(eventId)).usedCount;
}
export async function downloadOrganizerEntries(input:OperationalSearchInput) {
  const res=await fetch(getApiBase()+base(input.eventId)+"/entries/export",{
    method:"POST",credentials:"include",cache:"no-store",headers:await getAuthHeaders(),body:JSON.stringify(entryFilters(input)),
  });
  if (!res.ok) {
    const body:unknown=await res.json().catch(()=>null);
    const code=z.object({error:z.string()}).safeParse(body);
    throw new ApiError(res.status,code.success?code.data.error:"export_unavailable");
  }
  if (!res.headers.get("content-type")?.includes("spreadsheetml")) throw Error("export_unavailable");
  const blob=await res.blob();
  if (!blob.size) throw Error("export_unavailable");
  return blob;
}
export function operationalError(err:unknown, context:string) {
  if (err instanceof ApiError) {
    if (err.status===401) return "La sesión venció. Volvé a iniciar sesión.";
    if (err.status===403) return "Tu membresía no permite esta operación.";
    if (err.status===404) return "La entrada ya no está disponible en esta edición.";
    if (err.status===413) return err.message==="export_cell_exceeds_32767" ? "Una celda supera el límite de Excel de 32.767 caracteres." : "La exportación supera 10.000 entradas. Acotá los filtros.";
  }
  return context;
}
