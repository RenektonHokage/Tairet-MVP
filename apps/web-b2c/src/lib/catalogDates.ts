import type { CatalogWhen } from "./catalogQuery";
import { addDaysToIso, getAsuncionOperationalDayIso } from "./operationalDay";
import {
  calendarHours, getDayKeyFromOperationalIso, OPENING_DAY_LABELS,
  profileHours, publishedCalendar, type LocalListItem,
} from "./locals";
import { specialSchedule } from "./specialHours";
import { normalizeDiscoveryText } from "./search";
import type { VenueDetail } from "./publicSeo";

// Parse the published week once, not once per venue, keystroke and day.
const calendars = new WeakMap<VenueDetail, ReturnType<typeof profileHours>>();

function hoursFor(venue: LocalListItem, index: VenueDetail, day: string, today: string) {
  const exact = index.dates.find(d => d.iso === day);
  if (exact) return exact.hours;
  let week = calendars.get(index);
  if (!week) {
    week = profileHours({
      type: venue.type, commercial_mode: "informational", opening_hours: null,
      hours: index.editorialHours ?? index.regularHours,
    });
    calendars.set(index, week);
  }
  // A seasonal week with no confirmed end supports the same near-term
  // choices as the weekday picker, never an arbitrary date months away.
  if (index.seasonalHours && day > addDaysToIso(today, 7) &&
    !week.weeks.some(w => w.month === day.slice(0, 7))) return null;
  return calendarHours(week, day);
}

// Keep the selected date in the filter. The card only shows the shift itself.
// A placeholder or future announcement is not evidence of today's hours.
export function cardHours(value?: string | null) {
  if (!value) return null;
  const parts = value.replace(/^Hoy:\s*/, "").split(" · ");
  const status = parts[0] === "Abierto" || parts[0] === "Cerrado" ? parts.shift() : undefined;
  const shift = parts[0];
  if (shift === "Solo eventos privados") return "Cerrado";
  const time = shift && /^(?:Desde las )?\d\d:\d\d/.test(shift) ? shift : null;
  return [status, time].filter(Boolean).join(" · ") || null;
}

// "Este finde" includes the remaining service nights from Friday through Sunday.
// At 01:00 on Saturday, Friday's night still belongs to Friday.
export function requestedDays(when: CatalogWhen, today: string, venue?: VenueDetail) {
  if (typeof when === "object") {
    // A month means the confirmed programme, not projected weekly openings.
    if ("month" in when) return (venue?.dates ?? []).filter(d =>
      d.iso >= today && d.iso.startsWith(when.month) &&
      (when.weekday === undefined || new Date(d.iso).getUTCDay() === when.weekday)
    ).map(d => d.iso);
    // A post-midnight performance can be found by its civil date and artist.
    // The venue alone must not be advertised as opening again the next night.
    const show = venue?.dates.find(d => d.showDate === when.date && d.showArtist &&
      (" " + when.text + " ").includes(" " + normalizeDiscoveryText(d.showArtist) + " "));
    return [show?.iso ?? when.date];
  }
  if (when === "tomorrow") return [addDaysToIso(today, 1)];
  const weekday = new Date(today).getUTCDay();
  if (when !== "weekend") return [addDaysToIso(today, (when - weekday + 7) % 7)];
  const end = (7 - weekday) % 7;
  return [end - 2, end - 1, end].filter(i => i >= 0).map(i => addDaysToIso(today, i));
}

// The same date and shift must be used in the search box, hero and results.
// Only intersect the public index with the live list of visible venues.
export function requestedOpenings(venues: LocalListItem[], when?: CatalogWhen, now = new Date()) {
  if (when === undefined) return;
  const today = getAsuncionOperationalDayIso(now);
  return matchingDays(venues, when, today);
}

function matchingDays(venues: LocalListItem[], when: CatalogWhen, today: string) {
  const matches = new Map<string, string>();
  const shared = typeof when !== "object" ? requestedDays(when, today) : undefined;
  for (const venue of venues) {
    const index = publishedCalendar(venue);
    if (!index) continue;
    const specials = specialSchedule(venue, today);
    for (const day of shared ?? requestedDays(when, today, index)) {
      if (day < today) continue;
      const current = day === today && (!venue.operational_date || venue.operational_date === day);
      if (current && venue.is_open_today === false) continue;
      const special = specials.find(s => s.day === day);
      if (special?.closed) continue;
      const live = current && venue.is_open_today ? venue.today_hours : null;
      const hours = special?.label ?? live ?? hoursFor(venue, index, day, today);
      // Match confirmed dates without claiming an opening time or availability.
      if (hours === "" && index.dates.some(d => d.iso === day && !d.hours && d.artist)) {
        matches.set(venue.id, "");
        break;
      }
      if (!hours || hours === "Cerrado" || hours === "Solo eventos privados") continue;
      // A confirmed opening without a public time still matches. An empty
      // label deliberately prevents falling back to a different day's shift.
      matches.set(venue.id, cardHours(hours) ?? "");
      break;
    }
  }
  return matches;
}

// Only used when today's list is empty. Leave the filters intact and give
// the next confirmed date, without counting it among today's results.
export function nextOpeningDay(
  venues: LocalListItem[], now = new Date(),
  eligible?: (venue: LocalListItem, date: string) => boolean,
) {
  const today = getAsuncionOperationalDayIso(now);
  for (let i = 1; i <= 7; i++) {
    const day = addDaysToIso(today, i);
    // An artist on a later night does not make an earlier opening a match.
    const matches = matchingDays(venues, { date: day }, today);
    if (matches.size && (!eligible || venues.some(v => matches.has(v.id) && eligible(v, day)))) {
      const key = getDayKeyFromOperationalIso(day)!;
      return OPENING_DAY_LABELS[key] + " " + day.slice(8) + "/" + day.slice(5, 7);
    }
  }
}
