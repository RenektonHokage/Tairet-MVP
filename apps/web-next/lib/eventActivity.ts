import { apiPostWithAuth } from "./api";

export const ACTIVITY_CATEGORIES = { sale:"Ventas", issuance:"Emisión", delivery:"Entrega", gate:"Puerta" } as const;
export type EventActivityCategory = keyof typeof ACTIVITY_CATEGORIES;
export interface EventActivityItem {
  id:string; eventId:string; created_at:string; category:EventActivityCategory;
  action:string; source:string; message:string; publicRef:string; entryId:string|null; method:"manual"|"qr"|null;
  actor:{type:"system"|"event_panel_user";role:"owner"|"staff"|null;label:string;nameSource:"current_membership"|"system"|"unavailable"};
}
export interface EventActivityResponse {
  items:EventActivityItem[];
  pagination:{page:number;page_size:number;total:number;total_pages:number};
  filters:{categories:EventActivityCategory[];actions:string[];sources:string[]};
}
export interface ActivityFilters { search?:string; category?:EventActivityCategory; from?:string; to?:string }
export function getEventActivity(eventId:string,filters:ActivityFilters,page=1) {
  return apiPostWithAuth<EventActivityResponse>("/panel/events/"+encodeURIComponent(eventId)+"/canonical/activity/search",
    {...filters,page,page_size:12,sort:"created_at_desc"});
}
