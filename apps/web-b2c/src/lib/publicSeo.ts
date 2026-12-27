import yearEnd from "../components/yearEnd/guide/routes.json";
import { archivedParty, holidayTitle, season, when } from "../components/yearEnd/guide/calendar";
import venueNames from "../content/venues.public.json";
import venueDetails from "../content/venueDetails.public.json";
import { venuePath } from "../components/prelaunch/publicPaths";
import type { holidaySeo } from "./holidaySeo";
import { venueCategoryPage } from "./venueCategories";
import type { BarService } from "./profileContacts";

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
  geo: number[] | null;
  attributes: string[];
  minAge: number | null;
  regularHours: string[];
  barService?: BarService | null;
  dates: { iso: string; hours: string; announcement?: string }[];
};
const details: Record<string, VenueDetail> = venueDetails;
const cityPaths: Record<string, string> = { "Asunción": "/asuncion", "San Bernardino": "/san-bernardino" };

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
  "/san-bernardino": ["Bares y discotecas en San Bernardino", "¿Dónde salir en Sanber? Explorá el mapa de San Bernardino, Paraguay. Consultá bares frente al lago, boliches, fechas y horarios."],
  "/san-bernardino/categorias": ["Categorías de San Bernardino", "Elegí bares o discotecas de San Bernardino."],
  "/mapa/san-bernardino": ["Mapa de San Bernardino", "Ubicá los bares y discotecas de San Bernardino."],
  "/mapa/asuncion": ["Mapa de Asunción", "Ubicá los bares y discotecas de Asunción."],
  "/asuncion": ["Bares y discotecas en Asunción", "¿Dónde salir en Asunción? Explorá el mapa, buscá un bar o boliche por nombre y consultá horarios y ubicaciones."],
  "/fin-de-ano/guia": ["Guía de fiestas de Año Nuevo 2027 en Asunción y Luque", "Fiestas de fin de año en Paraguay para la noche del 31 de diciembre y la madrugada del 1 de enero. Compará horarios, precios de entradas, mesas y ubicaciones."],
  "/fin-de-ano": ["Sumá tu fiesta de fin de año a TAIRET", "¿Organizás una fiesta de Año Nuevo en Paraguay? Enviá los datos y el flyer para que TAIRET revise tu propuesta. " + (guideArchived ? "Si buscás dónde salir, consultá los eventos." : "Si buscás dónde salir, abrí la guía de fiestas.")],
  "/eventos": ["Eventos en Paraguay", "Consultá los eventos publicados en TAIRET y abrí cada ficha para ver la fecha, el lugar y las opciones de acceso disponibles."],
  "/asuncion/categorias": ["Categorías de Asunción", "Elegí bares o discotecas para explorar los locales de Asunción."],
  "/mapa": ["Mapa de bares y discotecas", "Ubicá en el mapa los bares y discotecas publicados en TAIRET."],
  "/contacto": ["Contacto", "Contactá al equipo de TAIRET por consultas, correcciones de información o solicitudes de privacidad."],
  "/informacion": ["Información de TAIRET", "Conocé el servicio, encontrá ayuda y consultá las políticas de TAIRET."],
  "/sobre/que-es-tairet": ["Qué es TAIRET", "Conocé la guía que conecta a quienes buscan dónde salir con bares, discotecas y organizadores de eventos de Paraguay."],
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

// Describe the venue, not a sale or a particular night's availability.
function describeVenue(v: VenueDetail, club: boolean) {
  const text = v.description.trim();
  const where = v.city === "San Bernardino" ? "Sanber" : v.area || v.city;
  const location = text.toLowerCase().includes(where.toLowerCase()) ? "" : " en " + where;
  const detail = v.dates.length
    ? "Consultá fechas, entradas y mesas" + location + "."
    : v.regularHours.length
      ? (club ? "Consultá horarios, entradas" : "Mirá horarios") + " y ubicación" + location + "."
      : "Mirá cómo llegar.";
  const service = !club && v.barService ? " " + v.barService.label + "." : "";
  const full = text + " " + detail + service;
  if (full.length <= 160) return full;
  return (text + service).length <= 160 ? text + service : text;
}

export function publicSeo(pathname: string, profileName?: string, profileId?: string, barService?: BarService | null): PublicSeo | undefined {
  const entry = pathname.toLowerCase().replace(/\/+$/, "").replace(/\/index\.html$/, "") || "/";
  const path = entry === "/inicio" ? "/" : entry === "/zona/san-bernardino" ? "/san-bernardino" : entry === "/zona/asuncion" ? "/asuncion" : entry;
  const canonical = siteOrigin + path;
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
    const [heading, description] = section;
    const title = path === "/" ? "TAIRET | " + heading
      : path === "/fin-de-ano" ? heading : heading + " | TAIRET";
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
      const venue = kind === "bar" && barService !== undefined ? { ...indexed, barService } : indexed;
      const city = profileName.endsWith(venue.city) ? "" : " en " + venue.city;
      const bar = /\bbar\b/i.test(profileName) && venue.regularHours.length ? "Horarios" : "Bar";
      const club = path === "/club/anormal" || path === "/club/qmas" ? "Boliche" : "Discoteca";
      const type = kind === "bar" ? bar : venue.dates.length ? "Fechas y entradas" : club;
      return {
        heading: profileName, title: profileName + " – " + type + city + " | TAIRET",
        description: describeVenue(venue, kind === "discoteca"),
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
  return {
    "@context": "https://schema.org", "@id": page.canonical + "#local",
    "@type": club ? "NightClub" : "BarOrPub",
    ...(typeof acceptsReservations === "boolean" && { acceptsReservations }),
    name: page.heading, url: page.canonical, mainEntityOfPage: page.canonical, address,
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
