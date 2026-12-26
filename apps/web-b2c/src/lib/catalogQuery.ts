import type { LocalListItem } from "./locals";
import { indexedVenue } from "./publicSeo";
import { normalizeDiscoveryText } from "./search";

type SearchVenue = Pick<LocalListItem,
  "id" | "slug" | "name" | "type" | "city" | "location" | "attributes" | "min_age" | "is_open_now" | "is_open_today"
>;

export function catalogCity(city?: string | null) {
  const key = normalizeDiscoveryText(city ?? "").replace(/[-\s]+/g, " ");
  if (key === "sanber" || key === "san ber") return "san bernardino";
  return key === "asu" ? "asuncion" : key;
}

const openPhrase = /\babiert[oa]s? (hoy|ahora)\b/;
const reservationPhrase = /\b(?:(con|sin) )?reserv(?:as?|ar)\b/;

const searchText = (text: string) => normalizeDiscoveryText(text)
  .replace(/\bsan-bernardino\b/g, "san bernardino")
  .replace(/\bterrazas\b/g, "terraza")
  .replace(/\bav\.?(?=\s|$)/g, "avenida");

export function catalogQuery(raw: string) {
  const text = searchText(raw);
  const type = /^(bar|bares)\b/.test(text) ? "bar"
    : /^(discotecas?|boliches?)\b/.test(text) ? "club" : undefined;
  const when = text.match(openPhrase)?.[1];
  const hours = when === "ahora" ? "now" : when === "hoy" ? "today" : undefined;
  const reservation = text.match(reservationPhrase);
  const acceptsReservations = reservation ? reservation[1] !== "sin" : undefined;
  const words = text.replace(openPhrase, "").replace(reservationPhrase, "").split(/\s+/).filter(Boolean);
  // Skip connecting words, but keep a standalone fragment as a partial search.
  const terms = words.filter(word => !/^(en|con|de|del|el|la|las|los)$/.test(word) && !(reservation && word === "y"));
  return { type, hours, acceptsReservations, terms: terms.length || reservation ? terms : words } as const;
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
  if (query.acceptsReservations !== undefined) {
    if (venue.type !== "bar") return false;
    const bar = indexedVenue("/bar/" + encodeURIComponent(venue.slug), venue.id, venue.name, venue.city?.trim() ?? "");
    // Inquiries alone are not evidence for either "con" or "sin reservas".
    if (bar?.barService?.acceptsReservations !== query.acceptsReservations) return false;
  }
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
