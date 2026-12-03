import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import type { EventPanelUser } from "../middlewares/eventPanelAuth";
import { activityPageSchema, STAFF_ACTIVITY_ACTIONS, type EventsCanonicalActivityQuery } from "../schemas/eventsCanonicalActivity";

type User = Pick<EventPanelUser,"eventId"|"authUserId"|"role">;
export type CanonicalActivityPage = z.infer<typeof activityPageSchema>;
type Outcome = {ok:true;page:CanonicalActivityPage} | {ok:false;status:400|403|503;error:string};

export async function readCanonicalEventActivity(client:Pick<SupabaseClient,"rpc">,member:User,query:EventsCanonicalActivityQuery):Promise<Outcome> {
  const {page,page_size,...filters}=query;
  const denied = ():Outcome => ({ok:false,status:403,error:"activity_filter_forbidden"});
  const invalid = ():Outcome => ({ok:false,status:503,error:"activity_invalid_snapshot"});
  const unavailable = ():Outcome => ({ok:false,status:503,error:"activity_unavailable"});
  const isStaffAction=(s:string)=>STAFF_ACTIVITY_ACTIONS.some(a=>a===s);
  const isStaffCategory=(s:string)=>s==="issuance"||s==="gate";
  const isStaffSource=(s:string)=>s==="M053_CORE"||s==="ACCESS_ENTRY";
  if (member.role==="staff" && ((filters.action&&!isStaffAction(filters.action)) || (filters.category&&!isStaffCategory(filters.category)) ||
      (filters.source&&!isStaffSource(filters.source)))) return denied();
  try {
    const response=await client.rpc("read_events_organizer_activity",{p_event_id:member.eventId,p_actor_id:member.authUserId,
      p_expected_role:member.role,p_filters:filters,p_page:page,p_page_size:page_size});
    if (response.error) {
      if (response.error.code==="42501") return denied();
      if (response.error.code==="22023") return {ok:false,status:400,error:"invalid_activity_query"};
      return unavailable();
    }
    const parsed=activityPageSchema.safeParse(response.data);
    if (!parsed.success) return invalid();
    const {items,filters:options,pagination}=parsed.data;
    if (pagination.page!==page || pagination.page_size!==page_size || items.length>page_size ||
        pagination.total_pages!==Math.ceil(pagination.total/page_size) ||
        new Set(items.map(i=>i.source+":"+i.id)).size!==items.length) return invalid();
    if (member.role==="staff" && (!options.categories.every(isStaffCategory) || !options.actions.every(isStaffAction) || !options.sources.every(isStaffSource))) return invalid();
    if (items.some(i=>i.eventId.toLowerCase()!==member.eventId.toLowerCase() ||
        !options.categories.includes(i.category)||!options.actions.includes(i.action)||!options.sources.includes(i.source) ||
        (filters.category && i.category!==filters.category)||(filters.action&&i.action!==filters.action)||(filters.source&&i.source!==filters.source) ||
        (i.category==="gate" ? i.entryId!==i.id||!i.method||i.source!=="ACCESS_ENTRY" : i.entryId!==null||i.method!==null))) return invalid();
    return {ok:true,page:parsed.data};
  } catch {return unavailable();}
}
