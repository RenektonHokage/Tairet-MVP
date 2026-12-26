// A flyer names a civil date in Paraguay, independent of the visitor's time zone.
const month = new Intl.DateTimeFormat("es-PY", { month: "short", timeZone: "UTC" });

// Editorial archive after the final overnight closing. Keep the original
// documents, IDs and shared plan codes accessible by their existing URLs.
export function archivedParty(event: { date: string }) {
  return event.date === "2026-12-25";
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
