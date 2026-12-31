import { useEffect, useState } from "react";
import { linkedVenues } from "../../../lib/holidayVenues";
import { addDaysToIso } from "../../../lib/operationalDay";
import { normalizeDiscoveryText } from "../../../lib/search";
import program from "./program.json";
import { archivedParty, celebrationYear, dateOptions, nightDate, season, when } from "./calendar";
import { partyCode } from "./planLinks";
export { season, when };

export type Holiday = (typeof program)[number] & { paymentNotice?: string };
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
    let timer: number;
    const tick = () => {
      window.clearTimeout(timer);
      setNow(localTime());
      timer = window.setTimeout(tick, 60_000 - Date.now() % 60_000);
    };
    tick();
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("pageshow", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("pageshow", tick);
    };
  }, []);
  return now;
}

// finalizedAsOf records when the sheet confirmed completion, never a guessed closing hour.
export function finished(e: Holiday, now: string) {
  if (e.finalizedAsOf && now >= e.finalizedAsOf) return true;
  // A rate's deadline never sets the closing time of the party.
  if (!e.end) return now.slice(0, 10) > nightDate(e.date);
  const closingDay = e.start && e.end < e.start ? addDaysToIso(e.date, 1) : e.date;
  return now >= closingDay + " " + e.end;
}
export function currentEntries(e: Holiday, now: string) {
  if (finished(e, now)) return [];
  return e.entries.filter(
    (t) => !t.until || (t.untilTime ? now < t.until + " " + t.untilTime : now.slice(0, 10) <= t.until),
  );
}
export function tablePickupNotice(e: Holiday, now: string) {
  const pickup = e.tablePickup;
  if (!pickup || now >= pickup.date + " " + pickup.end) return null;
  return `Retiro de vouchers de mesas el ${when(pickup)}, de ${pickup.start} a ${pickup.end}, en ${pickup.place}. ${pickup.requirement}`;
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
  const paid = entries.filter(row => !row.reference && row.price > 0);
  if (paid.length) {
    const minimum = Math.min(...paid.map(row => row.price));
    const from = paid.some(row => row.price !== minimum) ? "Desde " : "";
    // The flyer can advertise open bar even when the lowest price excludes it.
    const withoutBar = paid.every(row => row.price !== minimum || row.batch === "Sin barra libre");
    return from + money(minimum) + (withoutBar ? " sin barra libre" : "");
  }
  if (e.doorAfterAdvance && !entries.length) return "Venta en puerta";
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

export function mapParties(query: string, filter: MapFilter, date = "") {
  // Keep the selected day until the user switches occasions on the map.
  const day = filter === mapFilterForDate(date) ? date : "";
  const matches = query.trim() || day ? filterParties(query, day, listedParties) : listedParties;
  return filter === "Todas" ? matches : matches.filter(e => season(e) === filter);
}

// "31/12/2026" is a civil date, while "Año Nuevo 2027" includes that night.
const civilDate = /\b(\d{1,2})(?:\/(\d{1,2})| (?:de )?(dic(?:iembre)?|ene(?:ro)?))\b\.?(?:(?:\/| (?:del? )?)(\d{4}|\d{2})\b(?!:))?/;
const edition = /\bfin de ano(?: (20\d{2}))?\b/;
const partySearchText = (value: string) => normalizeDiscoveryText(value
  .replace(/×/g, " x ")
  .replace(/\b(\d{1,2})\s*[:.]\s*(\d{2})(?:\s*(?:hs?|horas?))?\b/gi, "$1:$2")
  .replace(/[·•|.,;–—-]|\s+\/\s+/g, " "));

export function filterParties(query: string, date: string, source: readonly Holiday[] = parties) {
  const text = partySearchText(query);
  const match = text.match(civilDate);
  const month = match && (match[2] || (match[3].startsWith("dic") ? "12" : "01"));
  const day = match && month && month.padStart(2, "0") + "-" + match[1].padStart(2, "0");
  const editionYear = text.match(edition)?.[1];
  const words = text.replace(civilDate, "").replace(edition, "").split(/\s+/).filter(Boolean);
  const terms = words.filter(word => !/^(fiestas?|de|del|el|en)$/.test(word));
  const byMonth = terms.includes("diciembre") || terms.includes("enero");
  return source.filter((e) => {
    if (date && e.date !== date) return false;
    if (day && e.date.slice(5) !== day) return false;
    const year = e.date.slice(0, 4);
    if (match?.[4] && !year.endsWith(match[4])) return false;
    // January belongs to the edition that started the previous December.
    if (editionYear && Number(editionYear) !== Number(year) - (e.date.slice(5, 7) === "01" ? 1 : 0)) return false;
    if (!terms.length) return true;
    const { venue, series } = linkedVenues(e);
    const haystack = partySearchText([
      e.title, e.searchAlias, e.city, e.place,
      venue?.name, series?.name, season(e), when(e), e.address, e.artists, e.desc, e.genre,
    ].join(" "));
    return terms.every(term => {
      // An artist's set time, last admission or closing time is not the opening.
      if (/^\d{1,2}:\d{2}$/.test(term)) return e.start === term.padStart(5, "0");
      if (term === "enero" || term === "diciembre") return e.date.slice(5, 7) === (term === "enero" ? "01" : "12");
      if (/^20\d{2}$/.test(term)) return byMonth ? term === year : Number(term) === celebrationYear(e.date);
      if (term === "paraguay") return true;
      if (terms.length === 1 && /^\d{1,2}$/.test(term)) return Number(term) === Number(e.date.slice(8));
      return partyCode(e.slug) === term || haystack.includes(term);
    });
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
