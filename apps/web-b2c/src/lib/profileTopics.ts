import { buildOpeningHoursWeekRows, type ClubAccessCatalog, type ClubCatalog, type LocalInfo } from "./locals";
import type { VenueDetail } from "./publicSeo";
import type { clubProfileNotes } from "./clubConditions";
import { clubTicketLinks, hasOpeningOffer, openingNight } from "../components/club-profile/clubTicketLinks";

const weekdays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

// Keep the service day for display and the civil midnight for structured data.
// A partial week may have gaps, so only combine consecutive weekdays.
export function summarizeWeek(
  rows: ReturnType<typeof buildOpeningHoursWeekRows>,
  clubHours: LocalInfo["opening_hours"],
) {
  const midnightNextDays = rows.length && clubHours
    ? Object.entries(clubHours.days).filter(([, day]) => !day.closed &&
        day.ranges.some(range => range.start === "00:00" && range.start_day_offset === 1))
      .map(([key]) => key) : [];
  const regularHours: string[] = [];
  for (let first = 0; first < rows.length;) {
    let last = first;
    while (rows[last + 1]?.hours === rows[first].hours &&
      !midnightNextDays.includes(rows[last].dayKey) && !midnightNextDays.includes(rows[last + 1].dayKey) &&
      weekdays.indexOf(rows[last + 1].dayKey) === weekdays.indexOf(rows[last].dayKey) + 1) last++;
    const days = first === last ? rows[first].label : rows[first].label + " a " + rows[last].label;
    regularHours.push(days + ": " + rows[first].hours);
    first = last + 1;
  }
  return { regularHours, midnightNextDays };
}

// A venue can switch modes before the next static build. Never advertise an
// old editorial opening, age or schedule once the managed profile is loaded.
export function managedVenueFacts(local: Pick<LocalInfo,
  "commercial_mode" | "type" | "description" | "min_age" | "opening_hours"
>) {
  if (local.commercial_mode !== "affiliated" && local.commercial_mode !== "affiliated_active") return;
  return {
    ...summarizeWeek(buildOpeningHoursWeekRows(local.opening_hours), local.type === "club" ? local.opening_hours : null),
    dates: [], editorialHours: undefined,
    description: local.description?.trim() ?? "",
    minAge: local.min_age ?? null,
  };
}

// The public gallery carries URLs. Offline exports can contain just storage paths.
export function barMenuTopic(gallery: { kind: string; path: string; url?: string }[]): VenueDetail["topics"] {
  return gallery.some(item => item.kind === "menu" && ("url" in item ? item.url : item.path)?.trim())
    ? { menu: true } : undefined;
}

// Project section names only. A catalog is evidence for its own venue, never
// permission to sell, and an editorial price is not a commercial product.
export function clubProfileTopics(
  local: { id: string; slug: string; commercial_mode?: string | null; ticket_price?: number | null },
  notes: ReturnType<typeof clubProfileNotes>,
  dates: readonly { iso: string }[],
  catalog?: ClubCatalog | null,
  accessCatalog?: ClubAccessCatalog | null,
): VenueDetail["topics"] {
  if (local.commercial_mode === "informational") {
    const tickets = notes.tickets.length > 0 || (local.ticket_price ?? 0) > 0;
    if (!tickets && !notes.tables.length) return;
    const club = { ...local, type: "club", commercial_mode: local.commercial_mode } as const;
    const opening = hasOpeningOffer(club);
    const links = clubTicketLinks(club);
    const until = links && dates.map(d => d.iso).filter(iso => links.has(iso)).sort().at(-1);
    if (links && !until) return;
    const tables = notes.tables.length > 0 && (!opening || dates.some(d => d.iso === openingNight));
    return {
      ...(tickets && { tickets: true }), ...(tables && { tables: true }),
      ...(until && { until }), ...(opening && tables && { tablesUntil: openingNight }),
    };
  }
  if (local.commercial_mode !== "affiliated_active" || !local.id) return;
  const products = catalog?.local_id === local.id ? catalog : null;
  const access = accessCatalog?.local_id === local.id ? accessCatalog : null;
  const tickets = products?.tickets?.some(t => t.is_free_pass === true && t.id && t.name?.trim()) ||
    access?.tickets?.some(t => t.payment_kind === "paid" && t.access_ticket_type_id && t.name?.trim());
  const tables = products?.tables?.some(t => t.id && t.name?.trim());
  if (!tickets && !tables) return;
  return { ...(tickets && { tickets: true }), ...(tables && { tables: true }) };
}
