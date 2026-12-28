import { profileHours, type LocalInfo } from "@/lib/locals";

// Locales de Sanber, M4. Each listing belongs to one night, not to the venue in general.
const papayaTickets: ReadonlyMap<string, `https://www.passline.com/eventos/${string}`> = new Map([
  ["2027-01-02", "https://www.passline.com/eventos/diego-maciel-en-papaya"],
  ["2027-01-09", "https://www.passline.com/eventos/nati-barsotti-en-papaya"],
  ["2027-01-16", "https://www.passline.com/eventos/papaya-night"],
  ["2027-01-23", "https://www.passline.com/eventos/dormun-en-papaya"],
  ["2027-01-30", "https://www.passline.com/eventos/darell-en-papaya"],
  ["2027-02-06", "https://www.passline.com/eventos/lazaro-boldrini-papaya-war-gta"],
]);

// Only this announced opening uses Linke-Arte. The promoter takes table requests separately.
export const openingNight = "2027-01-02";
export function hasOpeningOffer(local: Pick<LocalInfo, "type" | "slug" | "id" | "commercial_mode">) {
  return local.type === "club" && local.commercial_mode === "informational" &&
    local.slug === "sanber-amelia" && local.id === "7dda8372-8623-4866-b03d-ebbe9b08bb14";
}

export function openingOffer(local: LocalInfo, serviceDay: string, date: string) {
  const night = openingNight;
  if (!hasOpeningOffer(local) || !profileHours(local).dates.some(d => d.iso === night)) return;
  return {
    ended: serviceDay > night || (local.operational_date === night && local.is_open_today === false),
    onSale: date >= "2026-12-23",
    url: "https://linke-arte.com/py/es-mx/2027-amelialauta-en-vivo",
  };
}

export function clubTicketLinks(local: Pick<LocalInfo, "id" | "slug" | "type" | "commercial_mode">) {
  if (local.type === "club" && local.commercial_mode === "informational" &&
      local.slug === "sanber-papaya-park" && local.id === "3b498707-8abe-4d25-92f1-9298aac9c762") {
    return papayaTickets;
  }
}

export function availableTicketDates(local: LocalInfo, serviceDay: string, date = serviceDay) {
  const tickets = clubTicketLinks(local);
  if (!tickets) return [];
  const serviceDate = local.operational_date || serviceDay;
  return profileHours(local).dates.flatMap(entry => {
    const url = tickets.get(entry.iso);
    if (!url || entry.iso < serviceDay) return [];
    const current = entry.iso === serviceDate && (serviceDate === date || serviceDate === serviceDay);
    if (current && local.is_open_today === false) return [];
    const override = current && local.is_open_today && local.today_hours?.trim();
    return [{ ...entry, hours: override || entry.hours, url }];
  });
}
