import type { VenueDetail } from "./publicSeo";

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
  if (!venue.midnightNextDays?.length) return venue.regularHours;
  return venue.regularHours.map(line => {
    const day = labels.indexOf(line.split(":")[0]);
    const key = weekdays[day]?.slice(0, 3).toLowerCase();
    return key && venue.midnightNextDays?.includes(key) ? line + midnightNote(key) : line;
  });
}

// Read only the confirmed weekly ranges displayed on the profile. A single
// night, a seasonal calendar or an opening without an end is not a weekly pair.
export function venueOpeningHours(venue: VenueDetail) {
  const shifts: { "@type": "OpeningHoursSpecification"; dayOfWeek: string[]; opens: string; closes: string }[] = [];
  if (venue.seasonalHours) return shifts;
  for (const line of venue.regularHours) {
    const group = /^(\S+)(?: a (\S+))?: (.+)$/.exec(line);
    if (!group) continue;
    const [, first, last = first, times] = group;
    const start = labels.indexOf(first), end = labels.indexOf(last);
    if (start < 0 || end < start) continue;
    for (const shift of times.split(" / ")) {
      const match = range.exec(shift);
      if (!match || match[1] === match[2]) continue;
      const [, opens, closes] = match;
      // Keep overnight ranges together on the civil opening day. Only a
      // confirmed next-day midnight moves the entire shift to the next day.
      const dayOfWeek = weekdays.slice(start, end + 1).map((day, index) =>
        opens === "00:00" && venue.midnightNextDays?.includes(day.slice(0, 3).toLowerCase())
          ? weekdays[(start + index + 1) % 7] : day);
      shifts.push({ "@type": "OpeningHoursSpecification", dayOfWeek, opens: opens + ":00", closes: closes + ":00" });
    }
  }
  return shifts;
}
