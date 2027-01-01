import type { LocalListItem } from "./locals";
import { addDaysToIso, getAsuncionOperationalDayIso } from "./operationalDay";

type Venue = Pick<LocalListItem, "slug" | "commercial_mode" | "type"> & { id?: string };
type Shift = {
  day: string;
  closed?: boolean;
  start?: string;
  end?: string;
  nextDay?: boolean;
  note?: string;
};

// Dates identify the night in Paraguay. A show after midnight may belong to the previous service day.
const holidays: Record<string, { id: string; shifts: Shift[]; unconfirmedDay?: string }> = {
  "sanber-la-carossa": {
    id: "9876e847-ed9d-4681-ae06-ca97afa89df0",
    // The uninterrupted summer schedule starts on 2 January.
    shifts: [
      { day: "2026-12-31", start: "12:00", end: "16:00" },
      { day: "2027-01-01", start: "19:00", end: "00:00" },
    ],
  },
  "sanber-villa-aurora": {
    id: "ac0080ec-683e-42b6-a3e7-5f768549705f",
    shifts: [
      { day: "2026-12-25", closed: true },
      { day: "2026-12-26", start: "16:00", end: "00:00" },
    ],
  },
  "sanber-purapinta": {
    id: "fed7dbf2-f67f-49fb-9997-acadfde9ccf8",
    unconfirmedDay: "2026-12-25",
    shifts: [
      { day: "2026-12-26", start: "18:00" },
      { day: "2026-12-27", start: "18:00" },
    ],
  },
  chinchilla: {
    id: "7524584a-710b-5c66-964f-cd2bc235e81c",
    shifts: [
      { day: "2026-12-22", note: "Apertura especial" },
      { day: "2026-12-24", closed: true },
      { day: "2026-12-28", note: "Apertura especial" },
      { day: "2026-12-29", note: "Apertura especial" },
      { day: "2026-12-30", note: "Fiesta de cierre" },
      { day: "2026-12-31", closed: true },
      { day: "2027-01-01", closed: true },
    ],
  },
  "koape-rooftop": {
    id: "b982bf19-b6d2-562b-b68c-8bbf45b43239",
    shifts: [
      { day: "2026-12-24", closed: true },
      { day: "2026-12-25", closed: true },
      { day: "2026-12-28", start: "17:00", end: "20:00", note: "After office" },
      { day: "2026-12-31", closed: true },
      { day: "2027-01-01", closed: true },
    ],
  },
};

// Static pages keep the effective date rather than freezing today's status.
export function summerStart(id: string) {
  const slug = "sanber-la-carossa";
  if (holidays[slug].id !== id) return;
  const [first] = specialSchedule({ slug, id, type: "bar", commercial_mode: "informational" }, "2027-01-01");
  if (!first) return;
  const label = (day: string) => day.split("-").reverse().join("/");
  return { special: label(first.day) + " · " + first.label, from: label(addDaysToIso(first.day, 1)) };
}

export function specialSchedule(local: Venue, serviceDay: string) {
  const schedule = holidays[local.slug];
  if (!schedule || local.id !== schedule.id || local.type !== "bar" || local.commercial_mode !== "informational") return [];
  return schedule.shifts.filter(s => s.day >= serviceDay).map(s => {
    const date = s.nextDay ? addDaysToIso(s.day, 1) : s.day;
    const hours = s.start && (s.end ? s.start + "–" + s.end + " hs" : "Desde las " + s.start);
    const label = s.closed ? ["Cerrado", s.note].filter(Boolean).join(" ") : [hours, s.note].filter(Boolean).join(" · ");
    return { ...s, date, label };
  });
}

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Asuncion", hourCycle: "h23", hour: "2-digit", minute: "2-digit",
});

export function shiftOpen(now: Date, date: string, start: string, end?: string) {
  const at = getAsuncionOperationalDayIso(now, 0) + " " + clock.format(now);
  if (at < date + " " + start) return false;
  // An opening without a closing time does not prove the doors are still open.
  if (!end) return null;
  const closingDay = end < start ? addDaysToIso(date, 1) : date;
  return at < closingDay + " " + end;
}

export function specialToday(local: Venue, now: Date, day = getAsuncionOperationalDayIso(now)) {
  const specials = specialSchedule(local, day);
  const shift = specials.find(s => s.day === day);
  if (!shift && specials.length && holidays[local.slug].unconfirmedDay === day) {
    const next = specials[0];
    return { label: next.date.slice(8) + "/" + next.date.slice(5, 7) + " · " + next.label, open: null, closed: null };
  }
  if (!shift) return;
  const date = getAsuncionOperationalDayIso(now, 0);
  const open = shift.closed ? false : shift.start ? shiftOpen(now, shift.date, shift.start, shift.end) : null;
  const label = (date < shift.date ? shift.date.slice(8) + "/" + shift.date.slice(5, 7) + " · " : "") + shift.label;
  return { label, open, closed: !!shift.closed };
}

export function applySpecialHours(venue: LocalListItem, now: Date, day = getAsuncionOperationalDayIso(now)) {
  const shift = specialToday(venue, now, day);
  if (!shift) return venue;
  return { ...venue, is_open_today: shift.closed === null ? null : !shift.closed,
    is_open_now: shift.open, today_hours: shift.label, operational_date: day };
}
