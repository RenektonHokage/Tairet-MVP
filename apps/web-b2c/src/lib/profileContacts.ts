import { buildPublicWhatsAppUrl, buildWhatsAppContactMessage } from "./whatsapp";
import { hasReservationSchedule } from "./barReservationTime";
import { allowsCommercialTools, type LocalInfo } from "./locals";

export const NO_RESERVATIONS = "Sin reservas";

// The reservation number is exclusively local.whatsapp. A phone by itself
// never enables a WhatsApp link or a reservation.
export function profileContacts(lines: string[], phone: string | null, venueName?: string) {
  const notes: string[] = [];
  const noReservations = lines.some(line => line.trim() === NO_RESERVATIONS);
  let fiweex: string | undefined;
  let instagram: string | undefined;
  let inquiries: string | undefined;
  let group: { minimum: number; phone: string } | undefined;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line === NO_RESERVATIONS) continue;
    const minGroup = /^Reservas para grupos: ([1-9]\d{0,2})$/.exec(line);
    if (minGroup) {
      // A group phone is not a WhatsApp booking channel for individual tables.
      if (!noReservations && phone && /^\+?[1-9]\d{7,14}$/.test(phone)) {
        group = { minimum: Number(minGroup[1]), phone };
      }
    } else if (line === "Consultas por WhatsApp") {
      inquiries = buildPublicWhatsAppUrl(phone, buildWhatsAppContactMessage(venueName)) ?? undefined;
    } else if (line.startsWith("Reservas por Fiweex:")) {
      const url = line.slice("Reservas por Fiweex:".length).trim();
      if (/^https:\/\/fiweex\.com\/reservas_portal_bienvenida\/[a-zA-Z0-9%_-]+$/.test(url)) fiweex = url;
    } else if (line.startsWith("Instagram:")) {
      const url = line.slice("Instagram:".length).trim();
      if (/^https:\/\/(?:www\.)?instagram\.com\/[\w.]+\/?$/.test(url)) instagram = url;
    } else {
      notes.push(line);
    }
  }
  return { notes, inquiries, fiweex, instagram, noReservations, group };
}

// Only the public label and an explicitly known policy belong in the static index.
export type BarService = { label: string; acceptsReservations?: boolean };
const services = {
  online: { label: "Solicitá tu reserva en TAIRET", acceptsReservations: true },
  whatsapp: { label: "Reservas por WhatsApp", acceptsReservations: true },
  fiweex: { label: "Reservas por Fiweex", acceptsReservations: true },
  inquiries: { label: "Consultas por WhatsApp" },
  none: { label: NO_RESERVATIONS, acceptsReservations: false },
};

export function barReservationOptions(local: Pick<LocalInfo,
  "commercial_mode" | "opening_hours" | "additional_info" | "whatsapp" | "phone"
> & { name?: string }) {
  const informational = local.commercial_mode === "informational";
  const contacts = profileContacts(local.additional_info ?? [], local.phone, local.name);
  const online = allowsCommercialTools(local.commercial_mode) && hasReservationSchedule(local.opening_hours)
    && Object.values(local.opening_hours.days).some(day => !day.closed && day.ranges.length > 0);
  const fiweex = informational ? contacts.fiweex : undefined;
  const whatsapp = buildPublicWhatsAppUrl(local.whatsapp);
  const disabled = informational && contacts.noReservations;
  let service: BarService | null = null;
  if (disabled) service = services.none;
  else if (online) service = services.online;
  else if (whatsapp) service = services.whatsapp;
  else if (fiweex) service = services.fiweex;
  else if (contacts.inquiries) service = services.inquiries;
  return {
    online, fiweex, service, disabled,
    inquiries: informational && service === services.inquiries ? contacts.inquiries : undefined,
    group: informational ? contacts.group : undefined,
  };
}
