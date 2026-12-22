import { siteOrigin } from "../../../lib/publicSeo";
import { eventUrl, guidePath, parties, season, when, type Holiday } from "./program";

export const MAX_FAVORITES = 5;
export const FAVORITES_KEY = "tairet:fin-2026:guardadas";

// These aliases are public bookmarks. Never derive them from position or reuse
// one for another event. New parties can use their existing slug without an alias.
const aliases = new Map<string, [string, string]>([
  ["mccarthys-grinchmas", ["mg", "McCarthy’s"]],
  ["navikilk", ["nk", "NAVIKILK · Kilkenny"]],
  ["liv-xmas", ["lx", "LIV"]],
  ["space-xmas", ["sx", "Space"]],
  ["saoko-xmas", ["ax", "SAOKO"]],
  ["q-house-merry-xmas", ["qh", "Q House"]],
  ["la-dulceria-xmas", ["ld", "La Dulcería"]],
  ["spinoel", ["sp", "SPINOEL"]],
  ["volantis-xmas-trip", ["vo", "Volantis"]],
  ["the-last-of-anormal", ["an", "aNormal"]],
  ["after-navi-capitao", ["cp", "After Navi · Capitão"]],
  ["ox-grupo-flo", ["ox", "OX × Grupo Flo"]],
  ["wynwood-starlight", ["wy", "Starlight · Wynwood"]],
  ["jacks-ologram-groovers", ["jk", "JACK’S"]],
  ["boticario", ["bo", "Boticario"]],
  ["dlirio-noche-blanca", ["dl", "Noche Blanca · D’Lirio"]],
  ["vertigo-austria", ["ve", "Vértigo"]],
  ["space-new-year", ["sn", "Space"]],
  ["liv-new-year", ["ln", "LIV"]],
  ["oleary", ["ol", "O’Leary"]],
  ["ce-la-vie", ["cl", "Cé La Vie"]],
  ["zazil", ["za", "Zazil"]],
  ["mccarthys-first-night", ["mc", "McCarthy’s"]],
  ["saoko-the-first-night", ["sa", "SAOKO"]],
  ["la-ferneteria", ["lf", "La Fernetería"]],
]);

const code = (event: Holiday) => aliases.get(event.slug)?.[0] ?? event.slug;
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
  if (events.length === 1) {
    return [bold(first.title), [heading, first.start].filter(Boolean).join(" · "), "", siteOrigin + eventUrl(first)].join("\n");
  }
  const lines = events.map((e, i) => {
    const name = aliases.get(e.slug)?.[1] ?? e.title;
    const detail = [name, !oneDate && when(e), e.start, !oneCity && e.city].filter(Boolean).join(" · ");
    return (i + 1) + ". " + detail;
  });
  const url = siteOrigin + guidePath + "?plan=" + events.map(code).join(".");
  return ["🥂 " + bold("¿A cuál vamos?"), heading, "", ...lines, "", "Ver el plan en TAIRET", url].join("\n");
}

export function whatsappPlan(events: readonly Holiday[]) {
  const text = planMessage(events, true);
  return text ? "https://wa.me/?text=" + encodeURIComponent(text) : undefined;
}
