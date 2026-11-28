import { canonicalEventEntryProjectionSchema as entrySchema } from "./eventsCanonicalEntries";
import { searchOperationalEventEntries, type EntrySearchKind } from "./eventsPanelOperationalEntries";
import { z } from "zod";
import { ApiError, apiGetWithAuth, apiPostWithAuth } from "./api";
import { parseAccessPaidCheckinToken } from "./accessCheckin";
import type { EventCheckinResponse as LegacyPresentation } from "./eventCheckin";
export { getEventCheckinStatusLabel, getEventCheckinStatusVariant } from "./eventCheckin";

// Reuse the Access QR payload parser; this is not a Local business operation.
export const parseEventCheckinToken = parseAccessPaidCheckinToken;

const explicitRejection = z.union([
  z.object({ error: z.string().min(1) }).strict(),
  z.object({ ok: z.literal(false), error: z.object({ code: z.string().min(1) }) }).strict(),
]);

export function describeEventQrRequestError(error: unknown): string {
  if (error instanceof ApiError && [400, 401, 403, 409].includes(error.status)
    && explicitRejection.safeParse(error.details).success) {
    return `El servidor rechazó la solicitud (HTTP ${error.status}).`;
  }
  return "No pudimos confirmar el resultado. Consultá el estado de la entrada.";
}

export type EventCheckinResponse = LegacyPresentation & {
  holderDisplayName?: string;
  firstUseMethod: "qr" | "manual" | null;
};
export interface CanonicalEventEntryItem {
  entry: { id: string; ticket_name: string; status: "issued" | "voided"; checkin_status: "unused" | "used"; used_at: string | null };
  holderDisplayName: string;
  publicRef: string;
  unitIndex?: number;
}
const summary = {ticketLabel:z.string(),holderDisplayName:z.string()};
const resultSchema=z.discriminatedUnion("outcome",[
 z.object({outcome:z.literal("checked_in"),...summary,checkedInAt:z.string().datetime({offset:true})}).strict(),
 z.object({outcome:z.literal("already_used"),...summary,checkedInAt:z.string().datetime({offset:true})}).strict(),
 z.object({outcome:z.literal("too_early"),...summary}).strict(),
 z.object({outcome:z.literal("expired"),...summary}).strict(),
 z.object({outcome:z.literal("voided"),...summary}).strict(),
 z.object({outcome:z.literal("invalid")}).strict(),
]);
const envelope=z.object({result:resultSchema,entryId:z.string().uuid().nullable(),firstUseMethod:z.enum(["qr","manual"]).nullable()}).strict();
function present(input:unknown,eventId:string):EventCheckinResponse {
 const parsed=envelope.parse(input),result=parsed.result;
 if(result.outcome==="invalid"){
  if(parsed.entryId!==null||parsed.firstUseMethod!==null)throw Error("invalid_checkin_envelope");
  return {ok:true,status:"invalid",entry:null,attendee:null,event:null,firstUseMethod:null};
 }
 const used=result.outcome==="checked_in"||result.outcome==="already_used";
 if(parsed.entryId===null||(used?parsed.firstUseMethod===null:parsed.firstUseMethod!==null))throw Error("invalid_first_use");
 return {
  ok:true,status:result.outcome==="checked_in"?"valid":result.outcome==="too_early"||result.outcome==="expired"?"outside_window":result.outcome,
  entry:{id:parsed.entryId,ticket_name:result.ticketLabel,status:result.outcome==="voided"?"voided":"issued",checkin_status:used?"used":"unused",used_at:"checkedInAt" in result?result.checkedInAt:null},
  attendee:null,holderDisplayName:result.holderDisplayName,event:{id:eventId,title:null},firstUseMethod:parsed.firstUseMethod,
 };
}
export async function checkInEventEntryByToken(input:{eventId:string;token:string}):Promise<EventCheckinResponse>{
 const data=await apiPostWithAuth<unknown>("/panel/events/"+encodeURIComponent(input.eventId)+"/canonical/checkin/qr",{token:input.token});
 return present(data,input.eventId);
}
export async function checkInEventEntryManually(input:{eventId:string;entryId:string}):Promise<EventCheckinResponse>{
 const data=await apiPostWithAuth<unknown>("/panel/events/"+encodeURIComponent(input.eventId)+"/canonical/checkin/manual",{entryId:input.entryId});
 return present(data,input.eventId);
}
export async function getEventEntries(input:{eventId:string;q:string}):Promise<{items:CanonicalEventEntryItem[]}>{
 if(!/^acc_[0-9a-f]{32}$/.test(input.q))throw Error("invalid_public_ref");
 const data=await apiGetWithAuth<unknown>("/panel/events/"+encodeURIComponent(input.eventId)+"/canonical/entries?public_ref="+encodeURIComponent(input.q));
 const page=z.object({items:z.array(entrySchema).max(100),nextCursor:z.null()}).strict().parse(data);
 if(page.items.some(e=>e.eventId.toLowerCase()!==input.eventId.toLowerCase()))throw Error("entry_scope_mismatch");
 return {items:page.items.map(e=>({
  entry:{id:e.entryId,ticket_name:e.ticketLabel,status:e.issueStatus,checkin_status:e.checkInStatus,used_at:e.checkedInAt},
  holderDisplayName:e.holderDisplayName,publicRef:e.orderPublicRef,
 }))};
}

export async function searchEventEntriesForCheckin(input: {
  eventId: string; kind: EntrySearchKind; value: string; cursor?: string;
}): Promise<{ items: CanonicalEventEntryItem[]; nextCursor: string | null }> {
  if (input.kind === "public_ref") {
    if (input.cursor) throw new Error("invalid_public_ref_cursor");
    const page = await getEventEntries({ eventId: input.eventId, q: input.value });
    return { items: page.items, nextCursor: null };
  }
  const page = await searchOperationalEventEntries({
    eventId: input.eventId, search: { kind: input.kind, value: input.value }, limit: 25, cursor: input.cursor,
  });
  return {
    items: page.items.map(entry => ({
      entry: { id: entry.entryId, ticket_name: entry.ticketLabel, status: entry.issueStatus,
        checkin_status: entry.checkInStatus, used_at: entry.checkedInAt },
      holderDisplayName: entry.holderDisplayName, publicRef: entry.orderPublicRef, unitIndex: entry.unitIndex,
    })),
    nextCursor: page.nextCursor,
  };
}
