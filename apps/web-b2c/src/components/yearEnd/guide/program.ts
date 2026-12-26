import { useEffect, useState } from "react";
import { addDaysToIso } from "../../../lib/operationalDay";
import { normalizeForSearch } from "../../../lib/search";
import program from "./program.json";
import { archivedParty, dateOptions, season, when } from "./calendar";
export { season, when };

export type Holiday = (typeof program)[number];
export type Table = Holiday["tables"][number];
export const parties: Holiday[] = program;
export const listedParties = parties.filter(event => !archivedParty(event));
export const guidePath = "/fin-de-ano/guia";
export const eventUrl = (e: Holiday) => "/fin-de-ano/fiesta/" + e.slug;
export const money = (n: number) => "Gs. " + n.toLocaleString("es-PY");
export const dateAndTime = (e: Holiday) => [when(e), e.start].filter(Boolean).join(" · ");
const clock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Asuncion",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const localTime = () => clock.format(new Date()).replace("T", " ").replace(",", "");
export function useLocalTime() {
  const [now, setNow] = useState(localTime);
  useEffect(() => {
    const tick = () => setNow(localTime());
    const timer = window.setInterval(tick, 10000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return now;
}

// finalizedAsOf records when the sheet confirmed completion, never a guessed closing hour.
export function finished(e: Holiday, now: string) {
  if (e.finalizedAsOf && now >= e.finalizedAsOf) return true;
  if (!e.end) {
    // A published overnight rate keeps the party available past midnight.
    // Its cutoff ends the price, not reservations for the rest of that day.
    const day = now.slice(0, 10);
    return day > e.date && !e.entries.some(t => t.until >= day && t.untilTime > "00:00");
  }
  const closingDay = e.start && e.end < e.start ? addDaysToIso(e.date, 1) : e.date;
  return now >= closingDay + " " + e.end;
}
export function currentEntries(e: Holiday, now: string) {
  return e.entries.filter(
    (t) => !t.until || (t.untilTime ? now < t.until + " " + t.untilTime : now.slice(0, 10) <= t.until),
  );
}
export function freeAdmission(entries: ReturnType<typeof currentEntries>) {
  const free = entries.find(t => t.price === 0);
  const paid = entries.find(t => !t.reference && t.price > 0);
  if (!free) {
    return paid
      ? { label: money(paid.price), title: "Entrada " + money(paid.price), detail: null }
      : { label: "Consultar ingreso", title: "Ingreso a consultar", detail: null };
  }
  const limit = free.untilTime === "00:00" ? " hasta medianoche"
    : free.untilTime ? " hasta la " + free.untilTime : "";
  if (free.url) return {
    label: "Lista gratis" + limit,
    title: "Lista gratuita" + limit,
    detail: paid ? "Inscribite en el formulario. Después, " + money(paid.price) + "." : "Inscribite en el formulario para ingresar sin cargo.",
  };
  return {
    label: "Libre" + limit,
    title: "Entrada libre" + limit,
    detail: paid ? "Después, " + money(paid.price) + "." : "Para ingresar después, consultá con el local.",
  };
}
export function hasTables(e: Holiday) {
  return !!e.tableUrl || e.tables.length > 0;
}

export function upcomingSale(e: Holiday, now: string) {
  return e.salesFrom && now.slice(0, 10) < e.salesFrom
    ? "Venta desde el " + when({ date: e.salesFrom })
    : null;
}

export function priceLabel(e: Holiday, now: string) {
  if (finished(e, now)) return "Finalizada";
  const entries = currentEntries(e, now);
  const announcement = upcomingSale(e, now);
  if (announcement) return announcement;
  if (e.mode === "reservas" && !entries.length) return "Consultas y reservas";
  if (e.mode === "libre") return freeAdmission(entries).label;
  const prices = entries.filter((row) => !row.reference && row.price > 0).map((row) => row.price);
  if (prices.length) return (prices.length > 1 ? "Desde " : "") + money(Math.min(...prices));
  if (e.mode === "ticketera") return "Ver en " + e.provider;
  if (e.entries.length) return "A consultar";
  return hasTables(e) ? "Mesas" : "Consultas";
}
export const dates = dateOptions(listedParties);
const occasions = ["Todas", "Navidad", "Año Nuevo"] as const;
export type MapFilter = (typeof occasions)[number];
export const mapFilters = occasions.filter(option =>
  option === "Todas" || listedParties.some(event => season(event) === option));

export function mapFilterForDate(date: string): MapFilter {
  const occasion = season({ date });
  return occasion === "Fin de Año" ? "Todas" : occasion;
}

export function mapParties(query: string, filter: MapFilter) {
  const matches = query.trim() ? filterParties(query, "", listedParties) : listedParties;
  return filter === "Todas" ? matches : matches.filter(e => season(e) === filter);
}

export function filterParties(query: string, date: string, source: readonly Holiday[] = parties) {
  const terms = normalizeForSearch(query).split(/\s+/);
  return source.filter((e) => {
    if (date && e.date !== date) return false;
    const haystack = normalizeForSearch([e.title, e.city, e.place, season(e), when(e), e.address, e.artists, e.desc].join(" "));
    return terms.every((t) => haystack.includes(t));
  });
}

// Rotate the full catalog before filtering, so a search or a return from a
// profile preserves the relative order. Favorites and map pins have their own order.
export function editorialOrder(now: string, source: readonly Holiday[] = parties): Holiday[] {
  const day = now.slice(0, 10); // useLocalTime supplies Paraguay's civil date.
  const offset = (Date.parse(day + "T00:00:00Z") - Date.UTC(2026, 11, 22)) / 86_400_000;
  const preferred = day <= "2026-12-25" ? "Navidad" : "Año Nuevo";
  const groups: Holiday[][] = Array.from({ length: 6 }, () => []);
  for (const event of source) {
    const tier = event.priority === "Alta" ? 0 : event.priority === "Normal" ? 1 : 2;
    groups[tier * 2 + (season(event) === preferred ? 0 : 1)].push(event);
  }
  const active: Holiday[] = [], ended: Holiday[] = [];
  for (const group of groups) {
    if (!group.length) continue;
    const first = offset % group.length;
    for (const event of [...group.slice(first), ...group.slice(0, first)]) {
      (finished(event, now) ? ended : active).push(event);
    }
  }
  return [...active, ...ended];
}
