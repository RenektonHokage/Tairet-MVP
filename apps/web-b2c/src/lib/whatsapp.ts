/**
 * Single source of truth para mensajes y URLs de WhatsApp en reservas B2C.
 */

export type VenueType = "club" | "bar";

export interface WhatsAppReservationArgs {
  venueType: VenueType;
  venueName: string;
  tableType?: string | null;
  reservationPlace?: string | null;
  dateText?: string | null;
  timeText?: string | null;
  peopleText?: string | null;
}

type ContactLike = {
  whatsapp?: string | null;
  phone?: string | null;
} | null | undefined;

const clean = (value?: string | null): string => value?.trim() ?? "";

export function normalizeWhatsAppNumber(input: string): string {
  return input.replace(/[^\d]/g, "");
}

export function resolveWhatsAppNumber(contact: ContactLike): string | null {
  const preferred = contact?.whatsapp || contact?.phone || "";
  const normalized = normalizeWhatsAppNumber(preferred);
  return normalized || null;
}

export function hasWhatsAppNumber(contact: ContactLike): boolean {
  return !!resolveWhatsAppNumber(contact);
}

// Only messages addressed to a venue or organizer. Shared plans and TAIRET forms
// have their own recipients and must not get this greeting.
export function venueWhatsAppMessage(request: string): string {
  return "¡Hola! Vengo de TAIRET.\n" + request;
}

export function buildWhatsAppContactMessage(venueName?: string): string {
  const name = clean(venueName);
  return venueWhatsAppMessage("Quisiera hacerles una consulta" + (name ? " sobre " + name : "") + ".");
}

export function buildWhatsAppReservationMessage(args: WhatsAppReservationArgs & { ticketType?: string }): string {
  const venue = clean(args.venueName) || (args.venueType === "club" ? "el club" : "el bar");
  const ticket = clean(args.ticketType);
  const table = clean(args.tableType) || clean(args.reservationPlace);
  const option = table && !/^mesa$/i.test(table) ? `la opción «${table}»` : "una mesa";
  const date = clean(args.dateText);
  const time = clean(args.timeText);
  const people = clean(args.peopleText);
  const when = (date ? " el " + date : "") + (time ? " a las " + time : "");
  const group = people ? ` para ${people} ${people === "1" ? "persona" : "personas"}` : "";
  const request = ticket
    ? `Quisiera consultar por entradas «${ticket}» para ${venue}`
    : `Quisiera reservar ${option} en ${venue}`;
  return venueWhatsAppMessage(request + when + group + ". ¿Tienen disponibilidad?");
}

type PartyRequest =
  | { kind: "reservation" | "tables" }
  | { kind: "admission"; hasPrices?: boolean }
  | { kind: "package"; option: string }
  | { kind: "entrada" | "mesa"; option: string; count: number };

export function buildPartyWhatsAppMessage(party: { title: string; date: string }, request: PartyRequest): string {
  // Keep the advertised civil date even when the sender is in another time zone.
  const event = party.title + " del " + party.date.split("-").reverse().join("/");
  switch (request.kind) {
    case "reservation":
      return venueWhatsAppMessage(`Quisiera hacer una reserva para ${event}. ¿Tienen disponibilidad?`);
    case "admission":
      return venueWhatsAppMessage(request.hasPrices
        ? `¿Me indican cómo ingresar a ${event} y si hay disponibilidad?`
        : `¿Cómo es el ingreso a ${event} y cuánto cuesta la entrada?`);
    case "tables":
      return venueWhatsAppMessage(`¿Tienen mesas disponibles para ${event}?`);
    case "package":
      return venueWhatsAppMessage(`¿Me cuentan qué incluye «${request.option}» para ${event} y si hay disponibilidad?`);
    default: {
      const quantity = request.count + " " + request.kind + (request.count === 1 ? "" : "s");
      const option = request.option ? " (" + request.option + ")" : "";
      return venueWhatsAppMessage(`Me interesa ${event}.\n¿Me confirman disponibilidad y precio total por ${quantity}${option}?`);
    }
  }
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const normalizedPhone = normalizeWhatsAppNumber(phone);
  if (!normalizedPhone) return "";
  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
}

export function buildPublicWhatsAppUrl(number: string | null | undefined, message?: string): string | null {
  if (!number || !/^\+?[1-9]\d{7,14}$/.test(number)) return null;
  return message === undefined ? "https://wa.me/" + normalizeWhatsAppNumber(number) : buildWhatsAppUrl(number, message);
}
