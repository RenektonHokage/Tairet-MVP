import { buildPublicWhatsAppUrl, venueWhatsAppMessage } from "../../lib/whatsapp";
import type { EventPublicProfile } from "../../lib/eventsCatalog";

export type EditorialTable = EventPublicProfile["tables"][number];

const guarani = new Intl.NumberFormat("es-PY", { maximumFractionDigits: 0 });
export const money = (amount: number | bigint) => "Gs. " + guarani.format(amount);

function localDay(date: Date, zone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const get = (part: Intl.DateTimeFormatPartTypes) => Number(parts.find(value => value.type === part)?.value);
  return Date.UTC(get("year"), get("month") - 1, get("day"));
}

export function profileSchedule(startAt: string, endAt: string | null, zone: string) {
  try {
    const start = new Date(startAt);
    const date = new Intl.DateTimeFormat("es-PY", {
      timeZone: zone, weekday: "long", day: "numeric", month: "long", year: "numeric",
    });
    const clock = new Intl.DateTimeFormat("es-PY", {
      timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    });
    const day = date.format(start);
    const startTime = clock.format(start);
    const end = endAt ? new Date(endAt) : null;
    if (!end || !(end > start)) return { day, hours: startTime, endNote: "" };
    const dayDistance = (localDay(end, zone) - localDay(start, zone)) / 86_400_000;
    const endNote = dayDistance === 1 ? "Termina el día siguiente" : dayDistance > 1 ? "Termina el " + date.format(end) : "";
    return { day, hours: startTime + " — " + clock.format(end), endNote };
  } catch {
    return { day: "", hours: "", endNote: "" };
  }
}

export function tableInquiry(number: string | null, event: string, date: string, table: EditorialTable, people: number) {
  if (!date) return null;
  const group = people === 1 ? "1 persona" : people + " personas";
  const message = venueWhatsAppMessage(
    `Me interesa «${table.name}» para ${event} del ${date}.\n¿Me confirman disponibilidad y condiciones para ${group}?`,
  );
  return buildPublicWhatsAppUrl(number, message);
}
