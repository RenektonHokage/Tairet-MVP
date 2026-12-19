import { profileHours, type LocalInfo } from "@/lib/locals";

// Locales de Sanber, M4. Each listing belongs to one night, not to the venue in general.
const papayaTickets: ReadonlyMap<string, `https://www.allingressos.com.py/${string}`> = new Map([
  ["2027-01-02", "https://www.allingressos.com.py/diego-maciel-papaya-park-5"],
  ["2027-01-09", "https://www.allingressos.com.py/nati-barsotti-papaya-park-67"],
  ["2027-01-16", "https://www.allingressos.com.py/papaya-night-ale-barrios"],
  ["2027-01-23", "https://www.allingressos.com.py/dormun-papaya-park-66"],
  ["2027-01-30", "https://www.allingressos.com.py/darell-papaya-park-18"],
  ["2027-02-06", "https://www.allingressos.com.py/lazaro-boldrini-papaya-park-66"],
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
