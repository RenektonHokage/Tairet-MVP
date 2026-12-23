import { buildPublicWhatsAppUrl, buildWhatsAppContactMessage } from "./whatsapp";

export const NO_RESERVATIONS = "Sin reservas";

// The reservation number is exclusively local.whatsapp. A phone by itself
// never enables a WhatsApp link or a reservation.
export function profileContacts(lines: string[], phone: string | null, venueName?: string) {
  const notes: string[] = [];
  const noReservations = lines.some(line => line.trim() === NO_RESERVATIONS);
  let fiweex: string | undefined;
  let instagram: string | undefined;
  let inquiries: string | undefined;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line === NO_RESERVATIONS) continue;
    if (line === "Consultas por WhatsApp") {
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
  return { notes, inquiries, fiweex, instagram, noReservations };
}
