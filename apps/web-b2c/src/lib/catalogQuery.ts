import { requestedDays } from "./catalogDates";
import { getDayKeyFromOperationalIso, type LocalListItem } from "./locals";
import { getAsuncionOperationalDayIso, months } from "./operationalDay";
import { indexedVenue, venueTopics } from "./publicSeo";
import { normalizeDiscoveryText } from "./search";
import { sanberBarPlans, venueDescriptor } from "./venueCategories";

type SearchVenue = Pick<LocalListItem,
  "id" | "slug" | "name" | "type" | "city" | "location" | "attributes" | "min_age" | "is_open_now" | "is_open_today" | "operational_date" | "commercial_mode"
> & { district?: string };

export function catalogCity(city?: string | null) {
  const key = normalizeDiscoveryText(city ?? "").replace(/[-\s]+/g, " ");
  if (key === "sanber" || key === "san ber") return "san bernardino";
  return key === "asu" ? "asuncion" : key;
}

// Sunday is 0. The catalog resolves the requested night in Paraguay, not the
// device's time zone. A named day must never also filter by today's status.
export type CatalogWhen = 0 | 1 | 2 | 3 | 4 | 5 | 6 | "weekend" | "tomorrow"
  | { date: string; text?: string } | { month: string; weekday?: number };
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
  .replace(/\bcervezas\b/g, "cerveza")
  .replace(/\bartesanales\b/g, "artesanal")
  .replace(/\bcafes\b/g, "cafe")
  .replace(/\bjardines\b/g, "jardin")
  .replace(/\bpubs\b/g, "pub")
  .replace(/\bpub irlandeses\b/g, "pub irlandes")
  .replace(/\bav\.?(?=\s|$)/g, "avenida");

function queryText(raw: string) {
  return searchText(raw)
    .replace(/^[¿¡]|[?!.]+$/g, "")
    .replace(/\b(?:como (?:puedo )?llegar(?: al?)?|donde (?:queda|esta))\b/g, "ubicacion")
    .replace(/^(?:a ?donde|donde) (?:puedo |podemos |se puede |hay )?/, "")
    .replace(/^(?:lugares para )?(?:salir a |ir a )?bailar\b/, "boliches")
    .replace(/^(?:lugares para )?(?:salir a |ir a )?tomar algo\b/, "bares")
    .replace(/\b(?:lugares para |salir a |ir a )+(?=merendar\b|cenar\b)/, "")
    .replace(/\bmerendar\b/g, "merienda")
    .replace(/\bcenar\b/g, "cena")
    .replace(/\bver (?:el )?atardecer\b/g, "atardecer")
    .replace(/\b(?:pet[ -]?friendly|(?:que )?(?:admiten?|aceptan?) mascotas?|mascota)\b/g, "mascotas")
    .replace(/\bmesas? de pool\b/g, "pool")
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
const monthPattern = new RegExp("(?:^|\\s)(" + months.join("|") + ")(?: (?:de )?(\\d{4}))?(?=\\s|$)");
const agendaPattern = /\b(?:(?:proximas? )?fechas?|programacion|agenda)\b/;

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
  const monthMatch = exact ? null : text.match(monthPattern);
  const today = exact || monthMatch || now ? getAsuncionOperationalDayIso(now) : "";
  const date = exact && calendarDate(exact, today);
  const number = monthMatch && String(months.indexOf(monthMatch[1]) + 1).padStart(2, "0");
  const month = monthMatch && number && (monthMatch[2] ?? Number(today.slice(0, 4)) +
    (number < today.slice(5, 7) ? 1 : 0)) + "-" + number;
  const agenda = !!month || agendaPattern.test(text);
  const calendar = exact ?? monthMatch;
  const words = (calendar ? text.replace(calendar[0], "") : text).replace(agendaPattern, "").trim().split(/\s+/);
  const day = words.findIndex(word => calendarDays.has(word));
  const named = day < 0 ? undefined : calendarDays.get(words[day]);
  if (named !== undefined) {
    words.splice(day, 1);
    if (/^(este|estos|proximo)$/.test(words[day - 1])) words.splice(day - 1, 1);
  }
  const open = text.match(opening)?.[1];
  const when: CatalogWhen | undefined = date ? { date, text }
    : month && (named === undefined || typeof named === "number") ? { month, weekday: named } : named;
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
    type, hours, today, acceptsReservations, agenda, month, ...(when !== undefined && { when }), ...(invalidDate && { invalidDate: true }),
    terms: terms.length || agenda || reservation || hours || when !== undefined ? terms : tokens,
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
  const general = !query.hours && !query.agenda && query.when === undefined && query.acceptsReservations === undefined &&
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
  if (!query.terms.length && !query.agenda && query.acceptsReservations === undefined) return true;

  const profile = indexedVenue(
    "/" + venue.type + "/" + encodeURIComponent(venue.slug), venue.id, venue.name, venue.city?.trim() ?? "",
  );
  const name = searchText(venue.name);
  const compact = name.replaceAll(" ", "");
  // A named request can refer to a club's table information. A generic
  // reservation filter must still return only bars that take reservations.
  const named = query.terms.some(word => word.length >= 3 &&
    !/^(bar|pub|club|asuncion|san|bernardino|sanber|paraguay)$/.test(word) && compact.includes(word));
  let needsTickets = false;
  let needsTables = false;
  // A menu can filter bars by itself. Tickets and tables still need a name.
  const hasTopic = (topic: "menu" | "tickets" | "tables") => {
    if (topic === "tickets") needsTickets = true;
    if (topic === "tables") needsTables = true;
    return (topic === "menu" ? venue.type === "bar" : named) && profile && venue.commercial_mode === "informational" &&
      venueTopics(profile, query.today || undefined)[topic];
  };
  if (query.acceptsReservations !== undefined) {
    // Inquiries alone are not evidence for either "con" or "sin reservas".
    if (venue.type === "club") {
      if (!query.acceptsReservations || !hasTopic("tables")) return false;
    } else if (profile?.barService?.acceptsReservations !== query.acceptsReservations) return false;
  }
  if (!query.terms.length && !query.agenda) return true;

  const city = catalogCity(venue.city);
  const category = venue.type === "club" ? "discotecas boliches" : "bares";
  const descriptor = venueDescriptor(profile?.description);
  const sanberBar = city === "san bernardino" && venue.type === "bar" &&
    venue.commercial_mode === "informational" && profile;
  const plans = sanberBar ? sanberBarPlans(sanberBar.description) : [];
  const text = searchText([
    name, venue.location, venue.district, reference, city, city === "san bernardino" && "sanber",
    category, descriptor, ...plans, ...venue.attributes,
  ].filter(Boolean).join(" "));
  const remaining: string[] = [];
  for (const word of query.terms) {
    if (/^\+\d+$/.test(word)) {
      if (word !== "+" + venue.min_age) return false;
    } else if (word === "paraguay") {
      if (city !== "asuncion" && city !== "san bernardino") return false;
    } else if (/^(bar|bares|discotecas?|boliches?)$/.test(word)) {
      // An artist surname (e.g. Barrios) does not make a club a bar.
      if (!category.includes(word)) return false;
    } else if (/^(entradas?|mesas?|cartas?|menus?)$/.test(word)) {
      const topic = word.startsWith("entrada") ? "tickets" : word.startsWith("mesa") ? "tables" : "menu";
      if (!hasTopic(topic)) return false;
    } else if (/^coctel(?:es|erias?)?$/.test(word)) {
      if (!venue.attributes.some(tag => normalizeDiscoveryText(tag) === "cocteles")) return false;
    } else if (word === "mascotas" || word === "pool") {
      const fact = word === "mascotas" ? "Admite mascotas." : "Tiene mesa de pool.";
      if (!sanberBar || !sanberBar.amenities?.includes(fact)) return false;
    } else if (/^patios?$/.test(word)) {
      // Only a patio described as part of the bar, never a street or a host.
      if (venue.type !== "bar" || venue.commercial_mode !== "informational" ||
        !/\b(?:con|y) (?:un )?patio\b/i.test(profile?.description ?? "")) return false;
    } else if (/^(ubicacion|direccion|horarios?|consultas?)$/.test(word)) {
      if (!named || !profile) return false;
      if (word.startsWith("consulta") && !profile.barService?.label.startsWith("Consultas")) return false;
      if (word.startsWith("horario") && !profile.regularHours.length &&
        !profile.editorialHours?.length && !profile.dates.some(d => d.hours)) return false;
    } else if (!text.includes(word) && !(word.length >= 3 && compact.includes(word))) remaining.push(word);
  }
  if (!remaining.length && !query.agenda && !((needsTickets || needsTables) && profile?.dates.length)) return true;

  // A guest is searchable only on the corresponding published night. Never
  // combine artists from different dates or search arbitrary profile copy.
  if (venue.type !== "club" || venue.commercial_mode !== "informational" || !profile?.dates.length ||
    remaining.some(word => word.length < 3)) return false;
  const today = query.today || getAsuncionOperationalDayIso();
  const days = query.when !== undefined ? requestedDays(query.when, today, profile) : null;
  return profile.dates.some(({ iso, artist, announcement, hours, showArtist, showDate }) => {
    if (days && !days.includes(iso)) return false;
    if (query.month && !iso.startsWith(query.month)) return false;
    const byShow = typeof query.when === "object" && "date" in query.when && query.when.date === showDate;
    const performers = [artist || announcement?.split(" · ")[0], showArtist].filter(Boolean);
    const label = searchText(byShow ? showArtist ?? "" : performers.join(" "));
    if (!remaining.every(word => label.includes(word))) return false;
    if (iso < today || (query.hours && iso !== today) ||
      (iso === (venue.operational_date || today) && venue.is_open_today === false)) return false;
    if ((needsTickets && !venueTopics(profile, iso).tickets) || (needsTables && !venueTopics(profile, iso).tables)) return false;
    // A match by artist must not show the status of another service night.
    if (iso !== today || query.when !== undefined) artistShifts?.set(venue.id, hours);
    return true;
  });
}
