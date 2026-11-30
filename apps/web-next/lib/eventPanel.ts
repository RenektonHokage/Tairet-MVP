import { apiGetWithAuth } from "./api";

export type EventPanelRole = "owner" | "staff";
export interface EventPanelEvent {
  id: string; slug: string | null; title: string; status: string;
  startsAt: string; endsAt: string | null; timezone: string;
  locationName: string | null; organizerName: string | null; address: string | null;
  checkinValidFrom: string | null; checkinValidTo: string | null; publicUrl: string | null;
}
export interface EventPanelMembership { role: EventPanelRole; displayName: string | null }
export interface EventPanelMeResponse { event: EventPanelEvent; membership: EventPanelMembership }

export async function getEventPanelMe(eventId: string): Promise<EventPanelMeResponse> {
  const normalized = eventId.trim().toLowerCase();
  if (!normalized) throw new Error("Se requiere una edición.");
  const data = await apiGetWithAuth<{event: EventPanelEvent; membership: {role: EventPanelRole; display_name: string | null}}>(
    "/panel/events/" + encodeURIComponent(normalized) + "/me",
  );
  if (data.event?.id?.toLowerCase() !== normalized || !["owner","staff"].includes(data.membership?.role)) {
    throw new Error("La membresía no corresponde a la edición.");
  }
  return { event: data.event, membership: { role: data.membership.role, displayName: data.membership.display_name } };
}
