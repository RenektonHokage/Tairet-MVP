import { ApiError, getApiBase, getAuthHeaders } from "./api";
import type {
  CommercialCursor, CommercialFilters, CommercialOrder, OrganizerDelivery, OrganizerIssuance, OrganizerResend,
  OrganizerSalesPage, OrganizerSummary,
} from "../../../functions/api/src/schemas/eventsPanelCommerce";

export type { CommercialCursor, CommercialFilters, CommercialOrder, OrganizerDelivery, OrganizerIssuance, OrganizerResend, OrganizerSalesPage, OrganizerSummary };

export const issueLabels: Record<OrganizerIssuance,string> = {
  not_started:"Sin iniciar", pending:"Emisión pendiente", partial:"Emisión parcial", complete:"Entradas disponibles", manual_review:"Emisión en revisión",
};
export const deliveryLabels: Record<OrganizerDelivery,string> = {
  not_started:"Sin iniciar", pending:"Pendiente", processing:"En proceso", accepted:"Envío registrado",
  failed:"Fallo de entrega", denied:"Denegado antes del envío", ambiguous:"Resultado incierto", review:"Entrega en revisión",
};
export const quotaLabels = {
  available:"Disponible", inactive:"Inactiva", unavailable:"Sin disponibilidad acreditada", not_started:"Próxima venta",
  ended:"Venta finalizada", sold_out:"Agotada", event_closed:"Edición cerrada",
} as const;
export const resendLabels: Record<NonNullable<OrganizerResend["latest"]>["state"],string> = {
  requested:"Solicitud registrada",leased:"En preparación",claimed:"Intento reclamado",admitted:"Envío admitido",
  accepted:"Aceptado por el proveedor",denied:"Denegado antes del envío",failed:"Fallo registrado",
  ambiguous:"Resultado incierto",review:"En revisión",
};
export const reasonLabels: Record<NonNullable<OrganizerResend["blockingReason"]>,string> = {
  first_delivery_unavailable:"La primera entrega o la emisión aún no habilita un reenvío.",
  held:"La obligación de correo tiene una retención administrativa.",
  previous_resend_unresolved:"La obligación anterior sigue pendiente de resolución.",
  no_eligible_entries:"No quedan entradas emitidas sin usar.", rate_limited:"Se alcanzaron tres solicitudes aceptadas en las últimas 24 horas.",
};
export function numberText(v:string) { return new Intl.NumberFormat("es-PY").format(BigInt(v)); }
export function gs(v:string) { return "₲ " + numberText(v); }
export function percentage(v:string|null) { return v===null ? "No calculable" : v.replace(/\.00$/,"").replace(".",",")+"%"; }
export function eventDate(v:string, zone:string, options:Intl.DateTimeFormatOptions={dateStyle:"medium",timeStyle:"short"}) {
  return new Intl.DateTimeFormat("es-PY",{...options,timeZone:zone}).format(new Date(v));
}
export function commerceError(err:unknown) {
  if(err instanceof ApiError) {
    if(err.status===401) return "Tu sesión venció. Volvé a iniciar sesión.";
    if(err.status===403) return "Tu cuenta no tiene permiso para esta consulta.";
    if(err.status===404) return "Esta compra no está disponible en esta edición.";
    if(err.status===413) return err.message==="export_cell_exceeds_32767"
      ? "Una celda supera los 32.767 caracteres admitidos por Excel." : "La exportación supera el límite. Acotá los filtros.";
    if(err.status===400) return "Revisá los filtros y el intervalo de fechas.";
    if(err.message in reasonLabels) return reasonLabels[err.message as keyof typeof reasonLabels];
  }
  return "No se pudo completar la consulta. Volvé a intentar.";
}
function url(eventId:string,path:string) {
  return getApiBase()+"/panel/events/"+encodeURIComponent(eventId)+"/canonical/"+path;
}
export async function organizerFetch<T>(eventId:string,path:string,body:unknown,signal?:AbortSignal):Promise<T> {
  const response=await fetch(url(eventId,path),{method:"POST",headers:await getAuthHeaders(),credentials:"include",cache:"no-store",
    signal,body:JSON.stringify(body)});
  if(!response.ok) {
    const message=await response.json().catch(()=>null);
    throw new ApiError(response.status,typeof message?.error==="string"?message.error:"organizer_read_failed");
  }
  return response.json() as Promise<T>;
}
export async function downloadOrganizerSales(eventId:string,filters:CommercialFilters,signal?:AbortSignal) {
  const res=await fetch(url(eventId,"sales/export"),{method:"POST",headers:await getAuthHeaders(),credentials:"include",
    cache:"no-store",signal,body:JSON.stringify({filters})});
  if(!res.ok) {
    const data=await res.json().catch(()=>null);throw new ApiError(res.status,data?.error ?? "export_unavailable");
  }
  if(!res.headers.get("content-type")?.includes("spreadsheetml")) throw new Error("unexpected_workbook");
  const blob=await res.blob();
  if(signal?.aborted) return;
  const objectUrl=URL.createObjectURL(blob);
  const link=document.createElement("a");link.href=objectUrl;link.download="events-ventas.xlsx";link.click();
  setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
}
