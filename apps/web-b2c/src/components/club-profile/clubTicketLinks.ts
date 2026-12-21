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
