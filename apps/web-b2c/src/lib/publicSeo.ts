import yearEnd from "../components/yearEnd/guide/routes.json";
import { archivedParty, holidayTitle, season, when } from "../components/yearEnd/guide/calendar";
import venueNames from "../content/venues.public.json";
import venueDetails from "../content/venueDetails.public.json";
import { aboutDescription, aboutHeading, aboutName, aboutPath, tairetProfiles } from "../content/tairet";
import { venuePath } from "../components/prelaunch/publicPaths";
import type { holidaySeo } from "./holidaySeo";
import { cityPaths, venueCategoryPage } from "./venueCategories";
import { profileWeekLines, venueOpeningHours } from "./venueOpeningHours";
import type { BarService } from "./profileContacts";
import { getAsuncionOperationalDayIso } from "./operationalDay";

export const siteOrigin = "https://www.tairet.com.py";
const publishedNames: Record<string, string> = venueNames;
export const guideArchived = yearEnd.length > 0 && yearEnd.every(archivedParty);
// The index can include both recurring schedules and individual nights, even
// when a particular batch has no examples of one of those shapes.
export type VenueDetail = {
  id: string;
  city: string;
  address: string;
  description: string;
  image: string;
  area: string | null;
  // Confirmed catalog label when the profile editor lacks this zone.
  discoveryArea?: string;
  // A verified neighborhood may differ from the label used to go out.
  district?: string;
  geo: number[] | null;
  attributes: string[];
  minAge: number | null;
  regularHours: string[];
  editorialHours?: string[];
  midnightNextDays?: string[];
  seasonalHours?: boolean;
  barService?: BarService | null;
  amenities?: string[];
  topics?: { menu?: boolean; tickets?: boolean; tables?: boolean; until?: string; tablesUntil?: string };
  dates: { iso: string; hours: string; announcement?: string; artist?: string; showDate?: string; showArtist?: string }[];
};
export type ManagedVenueFacts = Pick<VenueDetail,
  "description" | "minAge" | "dates" | "editorialHours" | "regularHours" | "midnightNextDays"
>;
// Sections with published information, never a claim of stock or online sales.
export function venueTopics(venue: VenueDetail, today?: string): NonNullable<VenueDetail["topics"]> {
  const topics = venue.topics;
  if (!topics) return {};
  if (topics.until || topics.tablesUntil) {
    const day = today ?? getAsuncionOperationalDayIso();
    if (topics.until && day > topics.until) return {};
    if (topics.tablesUntil && day > topics.tablesUntil) return { tickets: topics.tickets };
  }
  return topics;
}
const details: Record<string, VenueDetail> = venueDetails;

// The list omits street addresses and reservation channels. Reuse the
// published facts only while the listing still identifies the same venue.
export function indexedVenue(path: string, id: string, name: string, city: string) {
  const venue = details[path];
  if (venue && id && venue.id === id && publishedNames[path] === name && venue.city === city) {
    return venue;
  }
}

export function indexedVenueAddress(path: string, id: string, name: string, city: string) {
  return indexedVenue(path, id, name, city)?.address;
}

export function venueCategory(path: string) {
  const venue = details[path];
  if (!venue || !publishedNames[path]) return;
  return cityPaths[venue.city] + (path.startsWith("/club/") ? "/discotecas" : "/bares");
}
const homeHeading = "Bares, discotecas y eventos en Paraguay";
const homeDescription = "Elegí dónde salir en Asunción y San Bernardino. Encontrá bares, boliches y fiestas, consultá horarios y ubicaciones y compará opciones de ingreso.";

const sections: Record<string, [string, string]> = {
  "/": [homeHeading, homeDescription],
  "/ciudades": ["¿Dónde salimos?", "Elegí Asunción o San Bernardino para explorar bares y discotecas."],
  "/san-bernardino": ["Bares y discotecas en San Bernardino", "Descubrí dónde salir en Sanber. Explorá bares, terrazas y discotecas de San Bernardino, consultá horarios, reservas y fechas de verano."],
  "/san-bernardino/categorias": ["Categorías de San Bernardino", "Elegí bares o discotecas de San Bernardino."],
  "/mapa/san-bernardino": ["Mapa de San Bernardino", "Ubicá los bares y discotecas de San Bernardino."],
  "/mapa/asuncion": ["Mapa de Asunción", "Ubicá los bares y discotecas de Asunción."],
  "/asuncion": ["Bares y discotecas en Asunción", "¿Dónde salir en Asunción? Explorá el mapa de la ciudad, encontrá locales por nombre o zona y mirá cómo llegar."],
  "/fin-de-ano/guia": ["Guía de fiestas de Año Nuevo 2027 en Asunción y Luque", "Encontrá fiestas de fin de año en Paraguay la noche del 31 de diciembre y la madrugada del 1 de enero de 2027. Compará horarios, entradas, mesas y ubicaciones."],
  "/fin-de-ano": ["Sumá tu fiesta de fin de año a TAIRET", "¿Organizás una fiesta de Año Nuevo en Paraguay? Enviá los datos y el flyer para que TAIRET revise tu propuesta. " + (guideArchived ? "Si buscás dónde salir, consultá los eventos." : "Si buscás dónde salir, abrí la guía de fiestas.")],
  "/eventos": ["Eventos en Paraguay", "Explorá la agenda de eventos en Paraguay. Consultá fechas, lugares y opciones de ingreso en cada ficha publicada."],
  "/asuncion/categorias": ["Categorías de Asunción", "Elegí bares o discotecas para explorar los locales de Asunción."],
  "/mapa": ["Mapa de bares y discotecas", "Ubicá en el mapa los bares y discotecas publicados en TAIRET."],
  "/contacto": ["Contacto", "Contactá al equipo de TAIRET por consultas, correcciones de información o solicitudes de privacidad."],
  "/informacion": ["Información de TAIRET", "Conocé el servicio, encontrá ayuda y consultá las políticas de TAIRET."],
  "/sobre/como-funciona": ["Cómo funciona TAIRET", "Conocé cómo consultar locales, promociones y eventos, y cómo presentar tu local o tu fiesta."],
  "/sobre/preguntas-frecuentes": ["Preguntas frecuentes", "Encontrá respuestas sobre los locales, los eventos, los canales de acceso y la privacidad en TAIRET."],
  "/para-locales/publica-tu-local": ["Publicá tu local", "Conocé cómo presentar tu bar, discoteca o evento al equipo de TAIRET."],
  "/para-locales/bares": ["TAIRET para bares", "Consultá la propuesta de TAIRET para bares y cómo solicitar la incorporación de tu local."],
  "/para-locales/discotecas": ["TAIRET para discotecas", "Conocé la propuesta de TAIRET para discotecas y cómo presentar tu local."],
  "/para-locales/organizadores": ["TAIRET para organizadores", "Conocé cómo presentar tu evento y publicar la información de cada fecha en TAIRET."],
  "/para-locales/solicitud": ["Sumá tu local o evento", "Prepará tu consulta de incorporación para el equipo de TAIRET."],
  "/legal/terminos-condiciones": ["Términos y condiciones", "Consultá las condiciones de uso de TAIRET."],
  "/legal/politica-privacidad": ["Política de privacidad", "Consultá cómo TAIRET trata tus datos y cómo ejercer tus derechos."],
  "/legal/cookies": ["Cookies y preferencias", "Consultá qué cookies utiliza TAIRET y cómo administrar tus preferencias."],
};

export const discoveryLinks = [
  ["/", "Inicio"], ["/asuncion", "Asunción"], ["/san-bernardino", "San Bernardino"],
  ["/bares", "Bares"], ["/discotecas", "Discotecas"],
  ["/fin-de-ano/guia", "Fin de Año 2026"], ["/fin-de-ano", "Sumar mi fiesta"], ["/eventos", "Eventos"],
] as const;

export type PublicSeo = {
  title: string;
  heading: string;
  description: string;
  canonical: string;
  archived: boolean;
  venue?: VenueDetail;
  holiday?: ReturnType<typeof holidaySeo>;
};

export function venueHighlights(v: VenueDetail) {
  return [...v.attributes, v.minAge == null ? "" : "+" + v.minAge].filter(Boolean).join(" · ");
}

// Public profile titles keep the venue name first and the registered city once.
// Only name sections that the visitor can actually consult.
function venueTitle(name: string, v: VenueDetail, club: boolean) {
  const city = name.endsWith(v.city) ? "" : " en " + v.city;
  const topics = v.topics;
  const titled = (subject: string) => name + " – " + subject + city + " | TAIRET";
  const hours = v.regularHours.length || v.editorialHours?.length;
  if (!club) {
    if (!hours) return titled(topics?.menu ? "Carta y ubicación" : "Bar");
    if (!city && topics?.menu) return titled(v.barService?.acceptsReservations ? "Carta y reservas" : "Carta y horarios");
    const typeInName = /\b(?:bar|pub)\b/i.test(name);
    const service = !typeInName && v.barService?.acceptsReservations ? "Horarios y reservas"
      : topics?.menu ? "Carta y horarios" : "Horarios";
    const title = titled(service);
    return title.length > 60 ? titled("Horarios") : title;
  }
  if (v.dates.length) {
    // The approved heading belongs to the profile, not to a particular ticket tier.
    if (v.id === "7dda8372-8623-4866-b03d-ebbe9b08bb14" && v.city === "San Bernardino") return titled("Fecha de apertura");
    return titled(topics?.tickets ? "Fechas y entradas" : "Fechas y ubicación");
  }
  const type = name === "aNormal" || name === "Qmas" ? "Boliche" : "Discoteca";
  const subject = type + city;
  const extra = topics?.tickets && topics.tables ? " · Entradas y mesas" : topics?.tickets ? " · Entradas" : "";
  const full = name + " – " + subject + extra + " | TAIRET";
  return full.length > 62 ? titled(type) : full;
}

function clubSections(v: VenueDetail) {
  const topics = v.topics;
  if (!topics || topics.until) return "";
  return [topics.tickets && "entradas", topics.tables && "mesas"].filter(Boolean).join(" y ");
}

const dayNames: Record<string, string> = {
  Lun: "lunes", Mar: "martes", Mié: "miércoles", Jue: "jueves", Vie: "viernes", Sáb: "sábados", Dom: "domingos",
};

function regularNight(shift: string, description: string) {
  const match = /^(\S+)(?: a (\S+))?: (.+)$/.exec(shift);
  if (!match || !dayNames[match[1]] || match[3].includes("/")) return;
  const [, first, last, hours] = match;
  if (last && !dayNames[last]) return;
  const singular = (day: string) => dayNames[day].replace(/^(sábado|domingo)s$/, "$1");
  const days = last ? "De " + singular(first) + " a " + singular(last)
    : description.toLowerCase().includes(dayNames[first]) ? "Horario habitual" : "Los " + dayNames[first];
  const range = /^(\d\d:\d\d)–(\d\d:\d\d) hs$/.exec(hours);
  if (range) return days + " de " + range[1] + " a " + range[2] + ".";
  if (/^Desde las \d\d:\d\d$/.test(hours)) return days + " " + hours.toLowerCase() + ".";
  // The following calendar day is explicit for midnight openings such as Space.
  const midnight = /^00:00–(\d\d:\d\d) hs \((madrugada del [^)]+)\)$/.exec(hours);
  if (midnight) return "En la " + midnight[2] + ", de 00:00 a " + midnight[1] + ".";
}

// Enable only reviewed descriptions. A route selects the format, never the
// services or availability. Keep the full copy in the page and business schema.
const descriptionBudget = 160;
const profileLeads: Partial<Record<string, "menu" | "rooftop" | "night">> = {
  "/bar/chinchilla": "menu",
  "/bar/koape-rooftop": "rooftop",
  "/club/ce-la-vie": "night",
};

function serviceLead(path: string, name: string, v: VenueDetail, shifts: string[]) {
  const style = profileLeads[path];
  if (!style || v.dates.length || v.topics?.until || v.seasonalHours || v.editorialHours?.length || !shifts.length) return;
  if (style === "night") {
    const sections = clubSections(v);
    const place = v.address.split(",")[0].trim();
    if (!sections || !place || !v.description.includes(place)) return;
    const single = shifts.length === 1 && /^(\S+): \d\d:\d\d–\d\d:\d\d hs$/.exec(shifts[0]);
    const day = single && dayNames[single[1]] ? "el horario de los " + dayNames[single[1]] : "los horarios";
    const age = v.minAge == null ? "" : ", la edad mínima";
    return `Consultá ${sections} para ${name} en ${place}, ${v.city}. Mirá ${day}${age} y cómo llegar.`;
  }
  if (!v.topics?.menu || !v.barService?.acceptsReservations || v.barService.label !== "Reservas por WhatsApp") return;
  if (style === "menu" && v.area) {
    return `Consultá la carta de ${name} y reservá por WhatsApp con el bar. Mirá los horarios y cómo llegar a ${v.area}, ${v.city}.`;
  }
  if (style === "rooftop") {
    const [building, , zone] = v.address.split(", ");
    if (!zone?.startsWith("zona ") || !v.description.includes("azotea del " + building)) return;
    return `Mirá la carta de ${name} y consultá horarios y reservas por WhatsApp. Fijate cómo llegar a la terraza del ${building}, ${zone}.`;
  }
}

function describeVenue(path: string, name: string, v: VenueDetail, title: string, managed: boolean) {
  const club = path.startsWith("/club/");
  const text = v.description.trim();
  const shifts = profileWeekLines(v).filter(line => !line.endsWith(": Cerrado"));
  const lead = !managed && serviceLead(path, name, v, shifts);
  if (lead && lead.length <= descriptionBudget) return lead;
  const hours = shifts.length || v.editorialHours?.length;
  const service = !club && v.barService ? " " + v.barService.label + "." : "";
  const sections = clubSections(v);
  const parts: string[] = [];
  if (club) {
    if (v.topics?.tablesUntil) {
      // The closing announcement can extend beyond the last ticketed night.
      // Keep the confirmed door time separate from the show after midnight.
      const opening = v.dates.find(d => d.iso === v.topics?.tablesUntil);
      if (opening?.showArtist && opening.showDate) {
        const show = opening.announcement?.split(" · ").at(-1);
        if (show && text.length + show.length < descriptionBudget - 1) parts.push(show + ".");
      }
    } else if (v.dates.length > 1) {
      const dates = v.dates.map(d => d.iso).sort();
      const label = (iso: string) => iso.split("-").reverse().join("/");
      parts.push("Del " + label(dates[0]) + " al " + label(dates[dates.length - 1]) + ".");
    } else if (shifts.length === 1 && !v.seasonalHours && !v.dates.length) {
      const night = regularNight(shifts[0], text);
      if (night) parts.push(night);
    }
    if (v.minAge != null) parts.push("Ingreso +" + v.minAge + ".");
    if (sections && !title.toLowerCase().includes(sections)) parts.push("Consultá " + sections + ".");
    if (!parts.length) parts.push(hours ? "Consultá horarios y ubicación." : "Mirá cómo llegar.");
  } else {
    const fields = [v.topics?.menu && !/\bcarta\b/i.test(text) && "la carta", hours && "los horarios"].filter(Boolean);
    const action = fields.length ? "Mirá " + fields.join(", ") + " y cómo llegar." : "Mirá cómo llegar.";
    // Do not drop a confirmed menu or booking policy when the intro is long.
    if (v.topics?.menu && fields.includes("la carta") && text.length + 1 + action.length + service.length > descriptionBudget) {
      const summary = "Consultá " + fields.join(" y ") + " de " + name + ".";
      return summary + service;
    }
    parts.push(action);
  }
  let snippet = text;
  for (const part of parts) {
    if ((snippet + " " + part + service).length <= descriptionBudget) snippet += " " + part;
  }
  return snippet + service;
}

export function publicSeo(
  pathname: string, profileName?: string, profileId?: string,
  barService?: BarService | null, topics?: VenueDetail["topics"] | null,
  liveFacts?: ManagedVenueFacts,
): PublicSeo | undefined {
  const entry = pathname.toLowerCase().replace(/\/+$/, "").replace(/\/index\.html$/, "") || "/";
  const path = entry === "/inicio" ? "/" : entry === "/zona/san-bernardino" ? "/san-bernardino" : entry === "/zona/asuncion" ? "/asuncion" : entry;
  const canonical = siteOrigin + path;
  if (path === aboutPath) {
    return {
      heading: aboutHeading, title: aboutName + " | Guía de bares, discotecas y eventos en Paraguay",
      description: aboutDescription, canonical, archived: false,
    };
  }
  if (path === "/fin-de-ano/guia" && guideArchived) {
    const heading = "Fin de Año 2026 · Edición finalizada";
    return { heading, title: heading + " | TAIRET", canonical, archived: true,
      description: "Las fiestas de Navidad 2026 y Año Nuevo 2027 finalizaron. Podés consultar los planes compartidos y explorar los próximos eventos." };
  }
  if (path.startsWith("/fin-de-ano/fiesta/")) {
    const event = yearEnd.find(row => "/fin-de-ano/fiesta/" + row.slug === path);
    if (!event) return;
    const occasion = season(event);
    const year = Number(event.date.slice(0, 4)) + (event.date.endsWith("-12-31") ? 1 : 0);
    const night = (occasion === "Fin de Año" ? when(event) : occasion) + " " + year;
    return { heading:event.title, title: holidayTitle(event), canonical, archived:archivedParty(event),
      description:night + " en " + event.place + ", " + event.city + ". Consultá los detalles de " + event.title + ", la ubicación y las condiciones de ingreso." };
  }
  const category = venueCategoryPage(path);
  if (category) {
    return {
      heading: category.heading, title: category.title + " | TAIRET",
      description: category.description, canonical, archived: false,
    };
  }
  const section = sections[path];
  if (section) {
    const [label, description] = section;
    const title = path === "/" ? "TAIRET | " + label
      : path === "/fin-de-ano" ? label : label + " | TAIRET";
    const heading = path === "/" ? "¿Dónde salimos hoy?" : path === "/eventos" ? "Eventos" : label;
    return { heading, title, description, canonical, archived: false };
  }
  if (path === "/halloween" || /^\/halloween\/fiesta\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path)) {
    const heading = path === "/halloween" ? "Halloween 2026" : profileName || "Fiesta de Halloween 2026";
    return { heading, title: heading + " | Archivo de TAIRET", canonical, archived: true,
      description: "Archivo de Halloween 2026 en Paraguay. La edición finalizó. Los horarios, precios y condiciones publicados corresponden a esa fecha." };
  }
  if (venuePath.test(path)) {
    profileName = profileName || publishedNames[path];
    if (!profileName) return;
    const kind = path.startsWith("/bar/") ? "bar" : "discoteca";
    const indexed = details[path];
    if (indexed && publishedNames[path] === profileName && (!profileId || indexed.id === profileId)) {
      // Before the detail loads, use the published index. A live null clears a former channel.
      const venue = {
        ...indexed,
        ...liveFacts,
        ...(kind === "bar" && barService !== undefined && { barService }),
        ...(topics !== undefined && { topics: topics ?? undefined }),
      };
      const title = venueTitle(profileName, venue, kind === "discoteca");
      return {
        heading: profileName, title,
        description: describeVenue(path, profileName, venue, title, !!liveFacts),
        canonical, archived: false, venue,
      };
    }
    return { heading: profileName, title: profileName + " | TAIRET", canonical, archived: false,
      description: "Consultá la ubicación, los horarios y la información de " + profileName + " en su perfil de " + kind + " en TAIRET." };
  }
}

// Shared by the static document and client navigation. Only describe public,
// stable facts. Verification, prices and the right to sell are runtime decisions.
export function venueSchema(page?: PublicSeo) {
  const v = page?.venue;
  if (!page || !v) return;
  const street = v.address.replace(", " + v.city, "");
  const address = {
    "@type": "PostalAddress", addressCountry: "PY", addressLocality: v.city,
    ...(/^(?:Frente al |Zona de |[A-Z0-9]+\+)/i.test(street) ? {} : { streetAddress: street }),
  };
  const club = page.canonical.startsWith(siteOrigin + "/club/");
  const acceptsReservations = club ? undefined : v.barService?.acceptsReservations;
  const openingHoursSpecification = venueOpeningHours(v);
  return {
    "@context": "https://schema.org", "@id": page.canonical + "#local",
    "@type": club ? "NightClub" : "BarOrPub",
    ...(typeof acceptsReservations === "boolean" && { acceptsReservations }),
    ...(openingHoursSpecification.length > 0 && { openingHoursSpecification }),
    name: page.heading, url: page.canonical, address,
    mainEntityOfPage: {
      "@type": "WebPage", "@id": page.canonical, url: page.canonical, name: page.title,
      inLanguage: "es-PY", isPartOf: { "@id": siteOrigin + "/#website" },
    },
    ...(v.geo ? { geo: { "@type": "GeoCoordinates", latitude: v.geo[0], longitude: v.geo[1] } } : {}),
    description: v.description, image: siteOrigin + v.image,
  };
}

export function socialImage(page?: PublicSeo) {
  const flyer = page?.holiday?.image;
  const image = page?.venue?.image;
  return {
    "og:image": flyer ?? siteOrigin + (image ?? "/tairet-social-512.png"),
    "og:image:type": flyer ? "image/jpeg" : image ? "image/webp" : "image/png",
    "og:image:width": page?.holiday ? String(page.holiday.width) : image ? undefined : "512",
    "og:image:height": page?.holiday ? String(page.holiday.height) : image ? undefined : "512",
    "og:image:alt": flyer ? "Flyer de " + page?.heading : image ? page?.heading : "Símbolo de TAIRET en blanco sobre fondo oscuro",
    "twitter:image": flyer ?? siteOrigin + (image ?? "/tairet-mark.png"),
  };
}

// Use the same public hierarchy on first load, reload and client-side navigation.
// Filters, the referrer and the user's selected plan never define a new page.
function breadcrumbs(page: PublicSeo) {
  const path = page.canonical.slice(siteOrigin.length);
  const trail: [string, string][] = [["/", "TAIRET"]];
  let name = page.heading;
  const categoryName = (href: string) => href.endsWith("/bares") ? "Bares" : "Discotecas";
  if (path === aboutPath) {
    name = aboutName;
  } else if (page.venue) {
    const category = venueCategory(path);
    if (!category) return;
    trail.push([cityPaths[page.venue.city], page.venue.city], [category, categoryName(category)]);
  } else if (path === "/fin-de-ano/guia" || page.holiday) {
    trail.push(["/eventos", "Eventos"]);
    if (page.holiday) trail.push(["/fin-de-ano/guia", sections["/fin-de-ano/guia"][0]]);
  } else {
    const city = Object.entries(cityPaths).find(([, url]) => path === url || path.startsWith(url + "/"));
    if (city && city[1] === path) name = city[0];
    else if (venueCategoryPage(path)) {
      if (city) trail.push([city[1], city[0]]);
      name = categoryName(path);
    } else if (path !== "/eventos" && path !== "/fin-de-ano") return;
  }
  trail.push([path, name]);
  return {
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: trail.map(([href, name], index) => ({
      "@type": "ListItem", position: index + 1, name, item: siteOrigin + href,
    })),
  };
}

export const schemaIds = {
  site: "tairet-site-schema", about: "tairet-about-schema", venue: "tairet-venue-schema",
  event: "tairet-event-schema", trail: "tairet-breadcrumb-schema",
} as const;

const publisher = {
  "@type": "Organization", "@id": siteOrigin + "/#organization", name: "TAIRET",
  url: siteOrigin + "/", logo: siteOrigin + "/tairet-social-512.png",
  sameAs: Object.values(tairetProfiles),
};

export function publicSchemas(page?: PublicSeo): [string, object][] {
  if (!page || page.archived) return [];
  if (page.canonical === siteOrigin + "/") {
    const url = page.canonical;
    return [[schemaIds.site, {
      "@context": "https://schema.org", "@type": "WebSite", "@id": url + "#website",
      url, name: "TAIRET", description: page.description, inLanguage: "es-PY",
      publisher,
    }]];
  }
  const blocks: [string, object][] = [];
  if (page.canonical === siteOrigin + aboutPath) {
    blocks.push([schemaIds.about, {
      "@context": "https://schema.org", "@type": "AboutPage", "@id": page.canonical,
      url: page.canonical, name: aboutName, description: page.description, inLanguage: "es-PY",
      isPartOf: { "@id": siteOrigin + "/#website" }, mainEntity: publisher,
    }]);
  }
  const entity = page.holiday?.schema ?? venueSchema(page);
  if (entity) blocks.push([page.holiday ? schemaIds.event : schemaIds.venue, entity]);
  const trail = breadcrumbs(page);
  if (trail) blocks.push([schemaIds.trail, trail]);
  return blocks;
}
