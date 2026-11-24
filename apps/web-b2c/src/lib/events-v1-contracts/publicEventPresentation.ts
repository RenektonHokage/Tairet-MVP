import type {
  EventsV1Money,
  EventsV1ProductAvailability,
} from "./index";

export function formatPygAmount(price: EventsV1Money): string {
  const amount = new Intl.NumberFormat("es-PY", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
    useGrouping: true,
  }).format(price.amountMinor);

  return amount + " PYG";
}

export function formatEventStart(
  startAt: string,
  timeZone: string,
): string {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(startAt));

    const part = (type: Intl.DateTimeFormatPartTypes): string =>
      parts.find((candidate) => candidate.type === type)?.value ?? "";

    return (
      part("day") +
      "/" +
      part("month") +
      "/" +
      part("year") +
      " · " +
      part("hour") +
      ":" +
      part("minute") +
      " (" +
      timeZone +
      ")"
    );
  } catch {
    return "Fecha y hora no disponibles";
  }
}

export function getProductAvailabilityLabel(
  availability: EventsV1ProductAvailability,
): string {
  switch (availability) {
    case "available":
      return "Disponible";
    case "not_started":
      return "Disponibilidad no iniciada";
    case "sold_out":
      return "Agotado";
    case "unavailable":
      return "No disponible";
  }
}

export function formatAgePolicy(agePolicyLabel: string | null): string {
  return agePolicyLabel ?? "Política de edad no informada";
}

export function formatEntriesPerUnit(entriesPerUnit: number): string {
  return entriesPerUnit === 1
    ? "1 acceso por unidad"
    : String(entriesPerUnit) + " accesos por unidad";
}
