import { datedHoursParts, profileHours, type LocalInfo } from "@/lib/locals";
import { calendarPoster, clubPosterDates } from "@/lib/clubPosterDates";

// Locales de Sanber, M4. Each listing belongs to one night, not to the venue in general.
const papayaTickets: ReadonlyMap<string, `https://www.passline.com/eventos/${string}`> = new Map([
  ["2027-01-02", "https://www.passline.com/eventos/diego-maciel-en-papaya"],
  ["2027-01-09", "https://www.passline.com/eventos/nati-barsotti-en-papaya"],
  ["2027-01-16", "https://www.passline.com/eventos/papaya-night"],
  ["2027-01-23", "https://www.passline.com/eventos/dormun-en-papaya"],
  ["2027-01-30", "https://www.passline.com/eventos/darell-en-papaya"],
  ["2027-02-06", "https://www.passline.com/eventos/lazaro-boldrini-papaya-war-gta"],
]);

// Otras fechas, enero de 2027. The table packages only cover the opening.
export const openingNight = "2027-01-02";
const ameliaSaleStart = "2026-12-23";
const ameliaTickets: ReadonlyMap<string, `https://linke-arte.com/py/es-mx/${string}`> = new Map([
  [openingNight, "https://linke-arte.com/py/es-mx/2027-amelialauta-en-vivo"],
  ["2027-01-09", "https://linke-arte.com/py/es-mx/live-kchiporros-en-amelia"],
  ["2027-01-16", "https://linke-arte.com/py/es-mx/2027-fmk-en-amelia"],
  ["2027-01-23", "https://linke-arte.com/py/es-mx/cele-arrabal-en-amelia"],
  ["2027-01-30", "https://linke-arte.com/py/es-mx/evento-japiaguar-cande-gariso-2027"],
]);

export function hasOpeningOffer(local: Pick<LocalInfo, "type" | "slug" | "id" | "commercial_mode">) {
  return local.type === "club" && local.commercial_mode === "informational" &&
    local.slug === "sanber-amelia" && local.id === "7dda8372-8623-4866-b03d-ebbe9b08bb14";
}

export function openingOffer(local: LocalInfo, serviceDay: string, date: string) {
  const night = openingNight;
  if (!hasOpeningOffer(local) || !profileHours(local).dates.some(d => d.iso === night)) return;
  return {
    ended: serviceDay > night || ((local.operational_date || serviceDay) === night && local.is_open_today === false),
    onSale: date >= ameliaSaleStart,
    url: ameliaTickets.get(night)!,
  };
}

export function clubTicketLinks(local: Pick<LocalInfo, "id" | "slug" | "type" | "commercial_mode">) {
  if (hasOpeningOffer(local)) return ameliaTickets;
  if (local.type === "club" && local.commercial_mode === "informational" &&
      local.slug === "sanber-papaya-park" && local.id === "3b498707-8abe-4d25-92f1-9298aac9c762") {
    return papayaTickets;
  }
}

export function availableTicketDates(local: LocalInfo, serviceDay: string, date = serviceDay) {
  const tickets = clubTicketLinks(local);
  if (!tickets || (tickets === ameliaTickets && date < ameliaSaleStart)) return [];
  const serviceDate = local.operational_date || serviceDay;
  return profileHours(local).dates.flatMap(entry => {
    const url = tickets.get(entry.iso);
    if (!url || entry.iso < serviceDay) return [];
    const current = entry.iso === serviceDate && (serviceDate === date || serviceDate === serviceDay);
    if (current && local.is_open_today === false) return [];
    const override = current && local.is_open_today && local.today_hours?.trim();
    // An updated opening time must not erase the advertised artist or show time.
    const announcement = datedHoursParts(entry.hours).announcement;
    const hours = override && announcement && !datedHoursParts(override).announcement
      ? override + " · " + announcement : override || entry.hours;
    return [{ ...entry, hours, url }];
  });
}

// The gallery, schedule and offers turn over together at the end of the
// operating night. Preserve the venue, its contacts and all undated media.
export function clubSeason(local: LocalInfo, serviceDay: string, date: string) {
  const poster = clubPosterDates(local);
  if (!clubTicketLinks(local) && !poster) return;
  const opening = openingOffer(local, serviceDay, date);
  const dates = availableTicketDates(local, serviceDay, date);
  const closed = local.is_open_today === false ? local.operational_date || serviceDay : null;
  const visible = (iso: string) => iso >= serviceDay && iso !== closed;
  const calendar = profileHours(local);
  const announced = new Set((calendar.dates.length ? calendar.dates : poster ?? []).map(row => row.iso).filter(visible));
  const gallery = (local.gallery ?? []).filter(image => {
    if (image.path === calendarPoster) return announced.size > 0;
    const poster = image.kind === "carousel" && /^(\d{4}-\d{2}-\d{2})-/.exec(image.id);
    return !poster || announced.has(poster[1]);
  });
  const hours = (local.hours ?? []).filter(line => {
    const dated = /^(\d\d)\/(\d\d)\/(\d{4}): /.exec(line.trim());
    return !dated || visible([dated[3], dated[2], dated[1]].join("-"));
  });
  const tables = hasOpeningOffer(local) ? !!opening && !opening.ended
    : poster ? announced.size > 0 : dates.length > 0;
  return {
    dates, tables, opening, gallery, hours,
    provider: poster ? undefined : hasOpeningOffer(local) ? "Linke-Arte" : "Passline",
  };
}

export type ClubSeason = NonNullable<ReturnType<typeof clubSeason>>;
