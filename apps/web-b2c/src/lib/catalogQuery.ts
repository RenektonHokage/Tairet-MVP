import type { LocalListItem } from "./locals";
import { normalizeDiscoveryText } from "./search";

type SearchVenue = Pick<LocalListItem,
  "name" | "type" | "city" | "location" | "attributes" | "min_age" | "is_open_now" | "is_open_today"
>;

export function catalogCity(city?: string | null) {
  const key = normalizeDiscoveryText(city ?? "").replace(/[-\s]+/g, " ");
  if (key === "sanber" || key === "san ber") return "san bernardino";
  return key === "asu" ? "asuncion" : key;
}

const openPhrase = /\babiert[oa]s? (hoy|ahora)\b/;

const searchText = (text: string) => normalizeDiscoveryText(text)
  .replace(/\bsan-bernardino\b/g, "san bernardino")
  .replace(/\bav\.?(?=\s|$)/g, "avenida");

export function catalogQuery(raw: string) {
  const text = searchText(raw);
  const type = /^(bar|bares)\b/.test(text) ? "bar"
    : /^(discotecas?|boliches?)\b/.test(text) ? "club" : undefined;
  const when = text.match(openPhrase)?.[1];
  const hours = when === "ahora" ? "now" : when === "hoy" ? "today" : undefined;
  const words = text.replace(openPhrase, "").split(/\s+/).filter(Boolean);
  // Skip connecting words, but keep a standalone fragment as a partial search.
  const terms = words.filter(word => !/^(en|con|de|del|el|la|las|los)$/.test(word));
  return { type, hours, terms: terms.length ? terms : words } as const;
}

export function matchesCatalogQuery(
  venue: SearchVenue,
  query: ReturnType<typeof catalogQuery>,
  reference: string,
  editorialToday = false,
) {
  if (query.type && query.type !== venue.type) return false;
  if (query.hours === "now" && venue.is_open_now !== true) return false;
  if (query.hours === "today" && !(venue.is_open_today ?? editorialToday)) return false;
  if (!query.terms.length) return true;

  const city = catalogCity(venue.city);
  const category = venue.type === "club" ? "discotecas boliches" : "bares";
  const text = searchText([
    venue.name, venue.location, reference, city, city === "san bernardino" && "sanber",
    category, ...venue.attributes,
  ].filter(Boolean).join(" "));
  return query.terms.every(word => {
    if (/^\+\d+$/.test(word)) return word === "+" + venue.min_age;
    if (word === "paraguay") return city === "asuncion" || city === "san bernardino";
    return text.includes(word);
  });
}
