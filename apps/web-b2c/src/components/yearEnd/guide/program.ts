import { useEffect, useState } from "react";
import { addDaysToIso } from "../../../lib/operationalDay";
import program from "./program.json";

export type Holiday = (typeof program)[number];
export type Table = Holiday["tables"][number];
export const parties: Holiday[] = program;
export const guidePath = "/fin-de-ano/guia";
export const eventUrl = (e: Holiday) => "/fin-de-ano/fiesta/" + e.slug;
export const season = (e: Holiday) => (e.date === "2026-12-25" ? "Navidad" : "Año Nuevo");
export const money = (n: number) => "Gs. " + n.toLocaleString("es-PY");
export const when = (e: Holiday) => (e.date.endsWith("12-25") ? "25 dic" : "1 ene");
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

// A missing start is not midnight. Only a confirmed closing time ends an event during its local day.
export function finished(e: Holiday, now: string) {
  if (!e.end) return now.slice(0, 10) > e.date;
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
  return {
    label: "Libre" + limit,
    title: "Entrada libre" + limit,
    detail: paid ? "Después, " + money(paid.price) + "." : "Para ingresar después, consultá con el local.",
  };
}
export function priceLabel(e: Holiday, now: string) {
  if (finished(e, now)) return "Finalizada";
  const entries = currentEntries(e, now);
  if (e.mode === "libre") return freeAdmission(entries).label;
  const prices = entries.filter((row) => !row.reference).map((row) => row.price);
  if (prices.length) return (prices.length > 1 ? "Desde " : "") + money(Math.min(...prices));
  if (e.mode === "ticketera") return "Ver en " + e.provider;
  return e.entries.length ? "A consultar" : "Mesas";
}
export const dates = [
  { id: "", label: "Todas las fechas" },
  { id: "2026-12-25", label: "Navidad · 25 dic" },
  { id: "2027-01-01", label: "Año Nuevo · 1 ene" },
];
const normal = (s: string) =>
  s
    .toLocaleLowerCase("es")
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’]/g, "");
export function filterParties(query: string, date: string) {
  const terms = normal(query).trim().split(/\s+/);
  return parties.filter((e) => {
    if (date && e.date !== date) return false;
    const haystack = normal([e.title, e.city, e.place, season(e), e.address, e.artists, e.desc].join(" "));
    return terms.every((t) => haystack.includes(t));
  });
}
