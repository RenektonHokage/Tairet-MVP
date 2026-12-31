import type { Holiday } from "../components/yearEnd/guide/program";
import { archivedParty, holidayName, season } from "../components/yearEnd/guide/calendar";
import { addDaysToIso } from "./operationalDay";
import { normalizeForSearch } from "./search";
import { linkedVenues } from "./holidayVenues";
import { publicSeo, siteOrigin, type PublicSeo } from "./publicSeo";

const dayFormat = new Intl.DateTimeFormat("es-PY", {
  weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "America/Asuncion",
});

export function holidayDateLabel(e: Holiday, capitalized = true) {
  const day = dayFormat.format(new Date(e.date + "T12:00:00Z"));
  return capitalized ? day.charAt(0).toUpperCase() + day.slice(1) : day;
}

// Lineups include stage names, times and b2b sets. Preserve the published text
// instead of guessing separate people or groups from punctuation.
export function holidayArtists(e: Holiday) {
  const normalized = (s: string) => normalizeForSearch(s).replace(/·/g, "");
  return e.artists && !normalized(e.desc).includes(normalized(e.artists))
    ? e.artists.split("\n")
    : [];
}

// The guide publishes civil dates in Paraguay (UTC−03:00). A date without a
// confirmed time must remain date-only, including when an artist has a set time.
export const localDateTime = (date: string, time: string) => time ? date + "T" + time + ":00-03:00" : date;

// Only describe a channel when the public access panel routes there.
// Prices, links, stock and deadlines stay in the interactive profile.
function accessSummary(e: Holiday) {
  const tickets = e.entries.length > 0;
  const tableOptions = e.tables.filter(t => t.state !== "Agotado");
  const tables = tableOptions.length > 0;
  const topics = [tickets && "entradas", tables && "mesas"].filter(Boolean).join(" y ");
  const contact = (url: string) => url.startsWith("https://wa.me/") ? "WhatsApp"
    : url.startsWith("https://www.instagram.com/") ? "Instagram" : "";
  if (!topics) {
    if (contact(e.tableUrl) === "WhatsApp") return "Consultas y reservas por WhatsApp.";
    return e.ask ? "Consultas y ubicación." : "Cómo llegar.";
  }
  const direct = e.mode === "consultas" || e.mode === "presencial" ? contact(e.ask)
    : e.mode === "whatsapp" && e.entries.every(t => contact(t.url || e.entryUrl) === "WhatsApp") ? "WhatsApp" : "";
  const sameChannel = (channel: string) => tableOptions.length > 0 &&
    tableOptions.every(t => contact(t.primary || (channel === "Instagram" ? e.ask : "")) === channel);
  if (direct && (!tables || sameChannel(direct))) return "Consultá " + topics + " por " + direct + ".";
  if (tickets && e.mode === "ticketera" && e.provider && e.entryUrl) {
    if (tableOptions.length && tableOptions.every(t => t.primary === e.entryUrl)) {
      return "Consultá " + topics + " en " + e.provider + ".";
    }
    const tableInfo = !tables ? "" : sameChannel("WhatsApp") ? " y mesas por WhatsApp" : " y opciones de mesas";
    if (e.doorAfterAdvance) return "Consultá entradas en puerta tras la preventa" + tableInfo + ".";
    return "Consultá entradas en " + e.provider + tableInfo + ".";
  }
  return "Consultá " + topics + ".";
}

function searchDescription(e: Holiday, date: string) {
  if (archivedParty(e) || season(e) !== "Año Nuevo") {
    return e.title + " en " + e.place + ", " + e.city + ". " + date + ".";
  }
  // Some flyers include the venue as a separate part of the event name.
  // Keep the location supplied for this date, even when the venue also has a profile.
  const name = holidayName(e);
  // Match whole words so a short brand such as OX is not lost inside "Box".
  const phrase = (value: string) => " " + normalizeForSearch(value) + " ";
  const place = phrase(e.place);
  const distinct = name.split(" · ").filter(part => !place.includes(phrase(part))).join(" · ");
  const label = phrase(name).includes(place) && !name.includes(" · ")
    ? name
    : [distinct, e.place].filter(Boolean).join(" en ");
  const lead = label + ", " + e.city + ". ";
  const info = accessSummary(e);
  const complete = lead + date + ". " + info;
  // Drop only the weekday on longer descriptions. Keep the full age qualifier.
  if (complete.length <= 160) return complete;
  return lead + date.replace(/^[^,]+, /, "") + ". " + info;
}

// Called by the static renderer and by the lazy profile with the same record.
// Keep offers, status and contact destinations in the live access panel.
export function holidaySeo(e: Holiday, origin: string, local?: { path: string; name: string }) {
  const url = origin + "/fin-de-ano/fiesta/" + e.slug;
  const image = origin + e.art;
  const venue = local && origin + local.path;
  const closingDay = e.end && e.end < e.start ? addDaysToIso(e.date, 1) : e.date;
  const age = e.age ? "+" + e.age + " años" + (e.ageFromProfile ? " según el perfil" : "") : "";
  const hours = e.start && [e.start, e.end].filter(Boolean).join(" — ");
  const date = [holidayDateLabel(e), hours, age].filter(Boolean).join(" · ");
  const artists = holidayArtists(e);
  const address = e.address.endsWith(e.city) ? e.address : [e.address, e.city].filter(Boolean).join(", ");
  const summary = [date, e.place + " · " + address, e.desc, ...artists].filter(Boolean);
  const schema = {
    "@context": "https://schema.org",
    "@type": "Event",
    "@id": url + "#event",
    url,
    mainEntityOfPage: url,
    name: e.title,
    description: [e.desc, ...artists].filter(Boolean).join("\n"),
    image,
    startDate: localDateTime(e.date, e.start),
    ...(e.start && e.end ? { endDate: localDateTime(closingDay, e.end) } : {}),
    ...(e.age && !e.ageFromProfile && /^\d+$/.test(e.age)
      ? { audience: { "@type": "PeopleAudience", requiredMinAge: Number(e.age) } }
      : {}),
    location: {
      "@type": "Place",
      ...(venue ? { "@id": venue + "#local", url: venue } : {}),
      name: local?.name ?? e.place,
      address: {
        "@type": "PostalAddress",
        streetAddress: e.address,
        addressLocality: e.city,
        addressCountry: "PY",
      },
      // A meeting point or the corner used for entry is not a venue coordinate.
      ...(e.geoRef === "Sede"
        ? { geo: { "@type": "GeoCoordinates", latitude: e.geo[0], longitude: e.geo[1] } }
        : {}),
    },
  };
  return { schema, summary, image, width: e.width, height: e.height,
    description: searchDescription(e, date) };
}

// Imported by the build and the lazy holiday route, never by the home page.
export function holidayDocument(e: Holiday): PublicSeo {
  const base = publicSeo("/fin-de-ano/fiesta/" + e.slug);
  if (!base) throw new Error("Falta la ruta de " + e.slug);
  const holiday = holidaySeo(e, siteOrigin, linkedVenues(e).venue);
  const description = base.archived ? "Evento finalizado. " + holiday.description : holiday.description;
  return { ...base, holiday, description };
}
