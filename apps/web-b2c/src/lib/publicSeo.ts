import yearEnd from "../components/yearEnd/guide/routes.json";
import { archivedParty, holidayTitle, season, when } from "../components/yearEnd/guide/calendar";
import venueNames from "../content/venues.public.json";
import venueDetails from "../content/venueDetails.public.json";
import { venuePath } from "../components/prelaunch/publicPaths";
import type { holidaySeo } from "./holidaySeo";

export const siteOrigin = "https://www.tairet.com.py";
const publishedNames: Record<string, string> = venueNames;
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
  dates: { iso: string; hours: string; announcement?: string }[];
};
const details: Record<string, VenueDetail> = venueDetails;
const cityPaths: Record<string, string> = { "Asunción": "/asuncion", "San Bernardino": "/san-bernardino" };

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
  "/san-bernardino/bares": ["Bares en San Bernardino", "Buscá un bar en Sanber para tomar algo frente al lago o probar cervezas artesanales. Consultá cartas, horarios y ubicación de cada local."],
  "/san-bernardino/discotecas": ["Discotecas en San Bernardino", "Consultá las fechas de los boliches de Sanber, los artistas anunciados, la edad de ingreso y las opciones de entradas y mesas."],
  "/mapa/san-bernardino": ["Mapa de San Bernardino", "Ubicá los bares y discotecas de San Bernardino."],
  "/mapa/asuncion": ["Mapa de Asunción", "Ubicá los bares y discotecas de Asunción."],
  "/asuncion": ["Bares y discotecas en Asunción", "¿Dónde salir en Asunción? Explorá el mapa, buscá un bar o boliche por nombre y consultá horarios y ubicaciones."],
  "/bares": ["Bares en Paraguay", "Compará bares de Asunción y San Bernardino por zona, horarios, ambiente y carta. Mirá dónde queda cada bar y cómo contactarlo."],
  "/discotecas": ["Discotecas en Paraguay", "Compará discotecas y boliches de Asunción y San Bernardino por música, ubicación y condiciones de ingreso."],
  "/fin-de-ano/guia": ["Guía de fiestas de Año Nuevo 2027 en Asunción y Luque", "Fiestas de fin de año en Paraguay para la noche del 31 de diciembre y la madrugada del 1 de enero. Compará horarios, precios de entradas, mesas y ubicaciones."],
  "/fin-de-ano": ["Sumá tu fiesta de fin de año a TAIRET", "¿Organizás una fiesta de Año Nuevo en Paraguay? Enviá los datos y el flyer para que TAIRET revise tu propuesta. Si buscás dónde salir, abrí la guía de fiestas."],
  "/eventos": ["Eventos en Paraguay", "Consultá los eventos publicados en TAIRET y abrí cada ficha para ver la fecha, el lugar y las opciones de acceso disponibles."],
  "/asuncion/bares": ["Bares en Asunción", "Encontrá bares con terraza, música en vivo o coctelería en Asunción. Consultá la carta, los horarios y cómo llegar a cada local."],
  "/asuncion/discotecas": ["Discotecas en Asunción", "Compará boliches de Asunción por zona, música y edad de ingreso. Consultá los horarios, las opciones de entradas y mesas y cómo llegar."],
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
      ? "Consultá horarios" + (club ? ", entradas" : "") + " y ubicación" + location + "."
      : "Mirá cómo llegar.";
  return text.length + detail.length < 160 ? text + " " + detail : text;
}

export function publicSeo(pathname: string, profileName?: string, profileId?: string): PublicSeo | undefined {
  const entry = pathname.toLowerCase().replace(/\/+$/, "").replace(/\/index\.html$/, "") || "/";
  const path = entry === "/inicio" ? "/" : entry === "/zona/san-bernardino" ? "/san-bernardino" : entry === "/zona/asuncion" ? "/asuncion" : entry;
  const canonical = siteOrigin + path;
  if (path.startsWith("/fin-de-ano/fiesta/")) {
    const event = yearEnd.find(row => "/fin-de-ano/fiesta/" + row.slug === path);
    if (!event) return;
    const occasion = season(event);
    const year = Number(event.date.slice(0, 4)) + (event.date.endsWith("-12-31") ? 1 : 0);
    const night = (occasion === "Fin de Año" ? when(event) : occasion) + " " + year;
    return { heading:event.title, title: holidayTitle(event), canonical, archived:archivedParty(event),
      description:night + " en " + event.place + ", " + event.city + ". Consultá los detalles de " + event.title + ", la ubicación y las condiciones de ingreso." };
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
    const venue = details[path];
    if (venue && publishedNames[path] === profileName && (!profileId || venue.id === profileId)) {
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
  return {
    "@context": "https://schema.org", "@id": page.canonical + "#local",
    "@type": page.canonical.startsWith(siteOrigin + "/club/") ? "NightClub" : "BarOrPub",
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
