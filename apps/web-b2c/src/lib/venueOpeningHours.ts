import { monthLine, months } from "./operationalDay";
import type { VenueDetail } from "./publicSeo";
import { summerStart } from "./specialHours";

const labels = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const range = /^((?:[01]\d|2[0-3]):[0-5]\d)[–-]((?:[01]\d|2[0-3]):[0-5]\d)(?: hs)?$/;

// Profiles group nights by service day. Show the civil midnight explicitly
// when a night begins on the following calendar day.
export function midnightNote(dayKey: string) {
  const next = ["martes", "miércoles", "jueves", "viernes", "sábado", "domingo", "lunes"];
  const day = weekdays.findIndex(name => name.slice(0, 3).toLowerCase() === dayKey);
  return day < 0 ? "" : " (madrugada del " + next[day] + ")";
}

export function profileWeekLines(venue: VenueDetail) {
  const start = venue.seasonalHours && summerStart(venue.id);
  if (start) return [start.special, ...venue.regularHours.map(line => "Desde el " + start.from + " · " + line)];
  if (!venue.midnightNextDays?.length) return venue.regularHours;
  return venue.regularHours.map(line => {
    const day = labels.indexOf(line.split(":")[0]);
    const key = weekdays[day]?.slice(0, 3).toLowerCase();
    return key && venue.midnightNextDays?.includes(key) ? line + midnightNote(key) : line;
  });
}

// The public index already validates day groups. Keep the month and year
// attached to every shift so a static page never freezes the build day's week.
const monthShift = /^(?:lun|mar|mi[eé]|jue|vie|s[aá]b|dom)[^:·]*: (.+)$/i;

export function profileSeasonLines(venue: VenueDetail) {
  return [...new Set(venue.editorialHours)].filter(line => {
    const hours = monthShift.exec(monthLine.exec(line)?.[3] ?? "")?.[1];
    return hours?.split(/\s*\/\s*/).every(part =>
      range.test(part) || /^(?:Desde las )?(?:[01]\d|2[0-3]):[0-5]\d(?: hs)?$/.test(part));
  });
}

// A group such as "Mar a Jue y Dom" can contain disjoint weekdays. Reject
// incomplete expressions rather than guessing which days the bar opens.
function dayGroup(label: string) {
  const indices = new Set<number>();
  for (const group of label.split(" y ")) {
    const [first, last = first, extra] = group.split(" a ");
    const start = labels.indexOf(first), end = labels.indexOf(last);
    if (extra !== undefined || start < 0 || end < start) return [];
    for (let n = start; n <= end; n++) indices.add(n);
  }
  return [...indices];
}

// A named month has an explicit end. An unbounded summer schedule, a
// one-off concert or an opening without a close must not become year-round.
export function venueOpeningHours(venue: VenueDetail) {
  const shifts: { "@type": "OpeningHoursSpecification"; dayOfWeek: string[]; opens: string; closes: string;
    validFrom?: string; validThrough?: string }[] = [];
  if (venue.seasonalHours) return shifts;
  const weekly = venue.regularHours.length > 0;
  for (const line of weekly ? venue.regularHours : profileSeasonLines(venue)) {
    const period = weekly ? null : monthLine.exec(line);
    const group = /^([^:]+): (.+)$/.exec(period?.[3] ?? line);
    if (!group) continue;
    const [, days, times] = group;
    const indices = dayGroup(days);
    if (!indices.length) continue;
    const month = period ? months.indexOf(period[1].toLowerCase()) : -1;
    const validity = period && month >= 0 ? {
      validFrom: new Date(Date.UTC(+period[2], month, 1)).toISOString().slice(0, 10),
      validThrough: new Date(Date.UTC(+period[2], month + 1, 0)).toISOString().slice(0, 10),
    } : undefined;
    if (!weekly && !validity) continue;
    for (const shift of times.split(" / ")) {
      const match = range.exec(shift);
      if (!match || match[1] === match[2]) continue;
      const [, opens, closes] = match;
      // Keep overnight ranges together on the civil opening day. Only a
      // confirmed next-day midnight moves the entire shift to the next day.
      const dayOfWeek = indices.map(i =>
        opens === "00:00" && venue.midnightNextDays?.includes(weekdays[i].slice(0, 3).toLowerCase())
          ? weekdays[(i + 1) % 7] : weekdays[i]);
      shifts.push({ "@type": "OpeningHoursSpecification", dayOfWeek, opens: opens + ":00", closes: closes + ":00", ...validity });
    }
  }
  return shifts;
}
