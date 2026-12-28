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

// Sunday is 0. The catalog resolves the requested night in Paraguay, not the
// device's time zone. A named day must never also filter by today's status.
export type CatalogWhen = 0 | 1 | 2 | 3 | 4 | 5 | 6 | "weekend" | "tomorrow";
const calendarDays = new Map<string, CatalogWhen>([
  ["domingo", 0], ["domingos", 0], ["lunes", 1], ["martes", 2], ["miercoles", 3],
  ["jueves", 4], ["viernes", 5], ["sabado", 6], ["sabados", 6],
  ["manana", "tomorrow"], ["finde", "weekend"],
]);
const opening = /\b(?:que )?(?:estan? |hay )?(abiert[oa]s?|abren?)\b/;
const reservationPhrase = /\b(?:(con|sin|para) )?reserv(?:as?|ar)(?: (?:una )?mesas?)?\b/;

const searchText = (text: string) => normalizeDiscoveryText(text)
  .replace(/\bsan-bernardino\b/g, "san bernardino")
  .replace(/\bterrazas\b/g, "terraza")
  .replace(/\brooftops\b/g, "rooftop")
  .replace(/\bpubs\b/g, "pub")
  .replace(/\bpub irlandeses\b/g, "pub irlandes")
  .replace(/\bav\.?(?=\s|$)/g, "avenida");

function queryText(raw: string) {
  return searchText(raw)
    .replace(/^[¿¡]|[?!.]+$/g, "")
    .replace(/^(?:a ?donde|donde) (?:puedo |podemos |se puede |hay )?/, "")
    .replace(/^(?:lugares para )?(?:salir a |ir a )?bailar\b/, "boliches")
    .replace(/^(?:lugares para )?(?:salir a |ir a )?tomar algo\b/, "bares")
    .replace(/^(?:(?:lugares para )?(?:salir|salimos|ir)|que hacer|que hay(?: para hacer)?)\b/, "")
    // Looking up a schedule is useful while the venue is closed too.
    .replace(/\ba que hora (?:abren?|cierran?)\b/, "")
    .replace(/^horarios? (?:de )?/, "")
    .replace(/^que (?=(?:bar(?:es)?|discos?|discotecas?|boliches?|club(?:es|s)?)\b)/, "")
    .replace(/\bsan[ -]ber\b/g, "sanber")
    .replace(/\basu\b/g, "asuncion")
    .replace(/\b(?:fin|fines) de semana\b/g, "finde")
    .replace(/\besta noche\b/g, "hoy")
    .replace(/\bahora mismo\b/g, "ahora")
    .replace(/\b(?:mayores de |desde los )(\d{2})(?: anos)?\b/g, "+$1")
    .replace(/\b(\d{2})\s*\+(?=\s|$)/g, "+$1")
    .replace(/(^|\s)\+\s+(\d{2})\b/g, "$1+$2")
    .replace(/\bmusica (?:de )?(?=reggaeton\b|electronica\b|pop\b)/g, "")
    .trim();
}

export function catalogQuery(raw: string) {
  const text = queryText(raw);
  const words = text.split(/\s+/);
  const day = words.findIndex(word => calendarDays.has(word));
  const when = day < 0 ? undefined : calendarDays.get(words[day]);
  if (when !== undefined) {
    words.splice(day, 1);
    if (/^(este|estos|proximo)$/.test(words[day - 1])) words.splice(day - 1, 1);
  }
  const open = text.match(opening)?.[1];
  const hours = when !== undefined ? undefined
    : words.includes("ahora") ? "now"
    : words.includes("hoy") ? "today"
    : open?.startsWith("abiert") ? "now" : undefined;
  const reservation = text.match(reservationPhrase);
  const acceptsReservations = reservation ? reservation[1] !== "sin" : undefined;
  const phrase = when !== undefined || hours === "today"
    ? words.join(" ").replace(/\b(?:a|por|en) la noche\b/, "")
    : words.join(" ");
  const rest = phrase.replace(opening, "").replace(reservationPhrase, "")
    .replace(/\b(?:hoy|ahora)\b/g, "").trim()
    .replace(/^(?:discos?|club(?:es|s)?)\b/, "discotecas");
  const type = /^(bar|bares)\b/.test(rest) ? "bar"
    : /^(discotecas?|boliches?)\b/.test(rest) ? "club" : undefined;
  // Skip connecting words, but keep a standalone fragment as a partial search.
  const tokens = rest.split(/\s+/).filter(Boolean);
  const terms = tokens.filter(word => !/^(en|con|de|del|el|la|las|los|para|y|zona|barrio)$/.test(word));
  return {
    type, hours, acceptsReservations, ...(when !== undefined && { when }),
    terms: terms.length || reservation || hours || when !== undefined ? terms : tokens,
  } as const;
}

// A category query should land on the existing city page. Keep names and
// ambiguous requests in Explore. A more specific query remains editable.
export function catalogDestination(raw: string, query = catalogQuery(raw)) {
  const q = "?q=" + encodeURIComponent(raw);
  const { type, terms } = query;
  if (!type) return "/explorar" + q;
  const asu = terms.includes("asuncion");
  const sanber = terms.includes("sanber") || terms.join(" ").includes("san bernardino");
  const city = asu === sanber ? "" : asu ? "/asuncion" : "/san-bernardino";
  const path = city + (type === "bar" ? "/bares" : "/discotecas");
  const general = !query.hours && query.when === undefined && query.acceptsReservations === undefined &&
    /^(?:bares|bar|discotecas?|boliches?)(?: (?:asuncion|sanber|san bernardino|paraguay))?$/.test(terms.join(" "));
  return general ? path : city ? path + q : "/explorar" + q;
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
  if (!query.terms.length && query.acceptsReservations === undefined) return true;

  const profile = indexedVenue(
    "/" + venue.type + "/" + encodeURIComponent(venue.slug), venue.id, venue.name, venue.city?.trim() ?? "",
  );
  if (query.acceptsReservations !== undefined) {
    if (venue.type !== "bar") return false;
    // Inquiries alone are not evidence for either "con" or "sin reservas".
    if (profile?.barService?.acceptsReservations !== query.acceptsReservations) return false;
  }
  if (!query.terms.length) return true;

  const city = catalogCity(venue.city);
  const category = venue.type === "club" ? "discotecas boliches" : "bares";
  // Only match a venue's own descriptor, not another club or an artist mentioned in its copy.
  const descriptor = profile?.description.match(/^(rooftops?|bar flotante|pub irland[eé]s)\b/i)?.[0];
  const text = searchText([
    venue.name, venue.location, reference, city, city === "san bernardino" && "sanber",
    category, descriptor, ...venue.attributes,
  ].filter(Boolean).join(" "));
  return query.terms.every(word => {
    if (/^\+\d+$/.test(word)) return word === "+" + venue.min_age;
    if (word === "paraguay") return city === "asuncion" || city === "san bernardino";
    return text.includes(word);
  });
}
