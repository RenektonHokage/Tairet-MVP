import { siteOrigin } from "../../../lib/publicSeo";
import { parties, season, when, type Holiday } from "./program";
import { partyCode, partyName, planPath } from "./planLinks";

export const MAX_FAVORITES = 5;
export const FAVORITES_KEY = "tairet:fin-2026:guardadas";

const code = (event: Holiday) => partyCode(event.slug);
const byCode = new Map(parties.map(event => [code(event), event]));
const byId = new Map(parties.map(event => [event.id, event]));

export function validFavorites(raw: string | null): string[] {
  try {
    const ids: unknown = JSON.parse(raw || "[]");
    // Keep earlier saves even when they exceed the new limit.
    return Array.isArray(ids) ? [...new Set<string>(ids.filter(id => byId.has(id)))] : [];
  } catch {
    return [];
  }
}

export function readSharedPlan(value: string): Holiday[] {
  return [...new Set(value.split(".", MAX_FAVORITES))].flatMap(key => byCode.get(key) ?? []);
}

export function planMessage(events: readonly Holiday[], whatsapp = false): string {
  if (!events.length || events.length > MAX_FAVORITES) return "";
  const first = events[0];
  const oneDate = events.every(e => e.date === first.date);
  const oneCity = events.every(e => e.city === first.city);
  const bold = (s: string) => whatsapp ? "*" + s + "*" : s;
  const occasion = oneDate ? season(first) : "Fin de Año";
  const heading = [occasion + (oneCity ? " en " + first.city : ""), oneDate && when(first)].filter(Boolean).join(" · ");
  const url = siteOrigin + planPath + "?f=" + events.map(code).join(".");
  if (events.length === 1) {
    return [bold(first.title), [heading, first.start].filter(Boolean).join(" · "), "", url].join("\n");
  }
  const lines = events.map((e, i) => {
    const name = partyName(e);
    const detail = [name, !oneDate && when(e), e.start, !oneCity && e.city].filter(Boolean).join(" · ");
    return (i + 1) + ". " + detail;
  });
  return [bold("¿A cuál vamos?"), heading, "", ...lines, "", "Ver el plan en TAIRET", url].join("\n");
}

export function whatsappPlan(events: readonly Holiday[]) {
  const text = planMessage(events, true);
  return text ? "https://wa.me/?text=" + encodeURIComponent(text) : undefined;
}
