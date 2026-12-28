import { requestedDays } from "./catalogDates";
import { getDayKeyFromOperationalIso, type LocalListItem } from "./locals";
import { getAsuncionOperationalDayIso, months } from "./operationalDay";
import { indexedVenue } from "./publicSeo";
import { normalizeDiscoveryText } from "./search";
import { venueDescriptor } from "./venueCategories";

type SearchVenue = Pick<LocalListItem,
  "id" | "slug" | "name" | "type" | "city" | "location" | "attributes" | "min_age" | "is_open_now" | "is_open_today" | "commercial_mode"
>;

export function catalogCity(city?: string | null) {
  const key = normalizeDiscoveryText(city ?? "").replace(/[-\s]+/g, " ");
  if (key === "sanber" || key === "san ber") return "san bernardino";
  return key === "asu" ? "asuncion" : key;
}

// Sunday is 0. The catalog resolves the requested night in Paraguay, not the
// device's time zone. A named day must never also filter by today's status.
export type CatalogWhen = 0 | 1 | 2 | 3 | 4 | 5 | 6 | "weekend" | "tomorrow" | { date: string };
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
  .replace(/\bculturales\b/g, "cultural")
  .replace(/\bflotantes\b/g, "flotante")
  .replace(/\bcerveceros\b/g, "cervecero")
  .replace(/\bjardines\b/g, "jardin")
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

// Exact dates use the same service day and shift as weekday filters. With no
// year, 02/01 in December refers to the January immediately ahead.
const datePattern = new RegExp(
  "(?:^|\\s)(\\d{1,2})(?:/(\\d{1,2})(?:/(\\d{4}))?| (?:de )?(" + months.join("|") + ")(?: (?:de )?(\\d{4}))?)(?=\\s|$)",
);

function calendarDate(match: RegExpMatchArray, today: string) {
  const [, day, number, year, month, namedYear] = match;
  const m = number ?? String(months.indexOf(month) + 1);
  const md = m.padStart(2, "0") + "-" + day.padStart(2, "0");
  const next = Number(today.slice(0, 4)) + (md < today.slice(5) ? 1 : 0);
  return (year ?? namedYear ?? next) + "-" + md;
}

export function catalogQuery(raw: string, now?: Date) {
  const text = queryText(raw);
  const exact = text.match(datePattern);
  const today = exact || now ? getAsuncionOperationalDayIso(now) : "";
  const date = exact && calendarDate(exact, today);
  const words = (exact ? text.replace(exact[0], "").trim() : text).split(/\s+/);
  const day = words.findIndex(word => calendarDays.has(word));
  const named = day < 0 ? undefined : calendarDays.get(words[day]);
  if (named !== undefined) {
    words.splice(day, 1);
    if (/^(este|estos|proximo)$/.test(words[day - 1])) words.splice(day - 1, 1);
  }
  const open = text.match(opening)?.[1];
  const when = date ? { date } : named;
  const hours = named !== undefined && !date ? undefined
    : words.includes("ahora") ? "now"
    : words.includes("hoy") ? "today"
    : !date && open?.startsWith("abiert") ? "now" : undefined;
  const invalidDate = date && (
    !getDayKeyFromOperationalIso(date) || date < today || (hours && date !== today) ||
    (typeof named === "number" ? new Date(date).getUTCDay() !== named
      : named !== undefined && !requestedDays(named, today).includes(date))
  );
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
    type, hours, today, acceptsReservations, ...(when !== undefined && { when }), ...(invalidDate && { invalidDate: true }),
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
  artistShifts?: Map<string, string>,
) {
  if (query.invalidDate) return false;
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
  const descriptor = venueDescriptor(profile?.description);
  const text = searchText([
    venue.name, venue.location, reference, city, city === "san bernardino" && "sanber",
    category, descriptor, ...venue.attributes,
  ].filter(Boolean).join(" "));
  const remaining: string[] = [];
  for (const word of query.terms) {
    if (/^\+\d+$/.test(word)) {
      if (word !== "+" + venue.min_age) return false;
    } else if (word === "paraguay") {
      if (city !== "asuncion" && city !== "san bernardino") return false;
    } else if (!text.includes(word)) remaining.push(word);
  }
  if (!remaining.length) return true;

  // A guest is searchable only on the corresponding published night. Never
  // combine artists from different dates or search arbitrary profile copy.
  if (venue.type !== "club" || venue.commercial_mode !== "informational" || !profile?.dates.length ||
    remaining.some(word => word.length < 3)) return false;
  return profile.dates.some(({ iso, artist, announcement, hours }) => {
    const label = searchText(artist || announcement || "");
    if (!remaining.every(word => label.includes(word))) return false;
    const today = query.today || getAsuncionOperationalDayIso();
    if (query.when !== undefined && !requestedDays(query.when, today).includes(iso)) return false;
    if (iso < today || (query.hours && iso !== today) || (iso === today && venue.is_open_today === false)) return false;
    // A match by artist must not show the status of another service night.
    if (iso !== today || query.when !== undefined) artistShifts?.set(venue.id, hours);
    return true;
  });
}
