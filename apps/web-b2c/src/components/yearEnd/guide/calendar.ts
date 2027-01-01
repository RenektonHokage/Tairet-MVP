// A flyer names a civil date in Paraguay, independent of the visitor's time zone.
const month = new Intl.DateTimeFormat("es-PY", { month: "short", timeZone: "UTC" });

// Add only civil start dates whose last overnight closing was confirmed.
// A ticket deadline or the visitor's clock cannot archive a whole night.
const archivedDates = new Set(["2026-12-25", "2026-12-31", "2027-01-01"]);
export function archivedParty(event: { date: string }) {
  return archivedDates.has(event.date);
}

export function hasUpcomingParties(events: readonly { date: string }[], today: string) {
  return events.some(event => nightDate(event.date) >= today && !archivedParty(event));
}

export function when({ date }: { date: string }) {
  const day = new Date(date + "T12:00:00Z");
  return day.getUTCDate() + " " + month.format(day).replace(/\.$/, "");
}

export function season({ date }: { date: string }) {
  const day = date.slice(5);
  if (day === "12-24" || day === "12-25") return "Navidad";
  if (day === "12-31" || day === "01-01") return "Año Nuevo";
  return "Fin de Año";
}

type HolidayIdentity = { title: string; date: string; city: string; place: string };

export const celebrationYear = (date: string) => Number(date.slice(0, 4)) + (date.endsWith("-12-31") ? 1 : 0);

// The guide treats Dec 31 and Jan 1 as one night. This is not a closing
// time: cards, explicit searches and schema keep the published civil date.
export function nightDate(date: string) {
  return date.endsWith("-12-31") ? celebrationYear(date) + "-01-01" : date;
}

export function hasMultipleNights(events: readonly { date: string }[]) {
  const nights = new Set(events.map(({ date }) => nightDate(date)));
  return nights.size > 1;
}

// Keep the original title in the heading and schema. In search results, give
// the celebration and its year only once, including the night of December 31.
export function holidayName(event: HolidayIdentity) {
  const year = celebrationYear(event.date);
  const name = event.title.replace(new RegExp(" " + year + "$"), "")
    .split(" · ")
    .filter(part => !/^(?:The )?New Year(?:['’]s)?(?: Party)?$/i.test(part))
    .join(" · ")
    .replace(/ New Year$/i, "");
  return name || event.place;
}

export function holidayTitle(event: HolidayIdentity) {
  const occasion = season(event);
  const year = celebrationYear(event.date);
  if (occasion !== "Año Nuevo") {
    const night = occasion === "Fin de Año" ? when(event) : occasion;
    return event.title + " | " + night + " " + year + " | TAIRET";
  }
  const name = holidayName(event);
  const heading = name.includes(occasion) ? name : name + " | " + occasion;
  return heading + " " + year + " en " + event.city + " | TAIRET";
}

export function dateOptions(events: readonly { date: string }[]) {
  const days = [...new Set(events.map(e => e.date))].sort();
  return [
    { id: "", label: "Todas las fechas" },
    ...days.map(date => {
      const name = season({ date });
      const label = when({ date });
      return { id: date, label: name === "Fin de Año" ? label : name + " · " + label };
    }),
  ];
}
