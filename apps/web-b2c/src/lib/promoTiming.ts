import type { ApiPromotion } from "./types";

const dateFormat = new Intl.DateTimeFormat("es-PY", {
  timeZone: "America/Asuncion", day: "numeric", month: "short", year: "numeric",
});
const day = "(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[áa]bados?|domingos?)";
const days = "(?:todos los d[ií]as|" + day + "(?:\\s+(?:a|al|y)\\s+" + day + ")*)";
const clock = "(?:[01]?\\d|2[0-3]):[0-5]\\d";
const weekly = new RegExp("^(?:los\\s+)?(" + days + ")(?:\\s*[,·:]?\\s+(?:de(?:sde)?\\s+)?(" + clock +
  ")\\s*(?:a(?:\\s+las)?|hasta(?:\\s+las)?|[-–])\\s*(" + clock + ")(?:\\s*(?:h|hs))?)?$", "iu");
const hoursOnly = new RegExp("^(?:de\\s+)?(" + clock + ")\\s*(?:a|[-–])\\s*(" + clock + ")(?:\\s*(?:h|hs))?$", "i");

function dateLabel(value?: string | null) {
  if (!value) return "";
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value + "T12:00:00-03:00" : value);
  return Number.isNaN(date.getTime()) ? "" : dateFormat.format(date);
}

export function promoTiming(promo: ApiPromotion) {
  const start = dateLabel(promo.start_date), end = dateLabel(promo.end_date);
  const period = start && end ? (start === end ? start : start + " – " + end)
    : start ? "Desde " + start : end ? "Hasta " + end : "";
  // Older promotions store recurring hours in a sentence alongside the offer conditions.
  for (const fragment of (promo.description || "").split(/[.;\n]|,(?!\s*(?:(?:de|desde)\s+)?\d{1,2}:\d{2})/)) {
    const text = fragment.trim();
    const match = weekly.exec(text);
    if (match) {
      const label = match[1][0].toLocaleUpperCase("es") + match[1].slice(1).toLocaleLowerCase("es");
      return [period, label, match[2] && match[2] + "–" + match[3]].filter(Boolean).join(" · ");
    }
    const hours = hoursOnly.exec(text);
    if (hours) return [period, hours[1] + "–" + hours[2]].filter(Boolean).join(" · ");
  }
  return period;
}
