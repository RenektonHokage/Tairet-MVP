import yearEnd from "../components/yearEnd/guide/routes.json";
import { season, when } from "../components/yearEnd/guide/calendar";
import venueNames from "../content/venues.public.json";
import venueDetails from "../content/venueDetails.public.json";
import { venuePath } from "../components/prelaunch/publicPaths";

export const siteOrigin = "https://www.tairet.com.py";
const publishedNames: Record<string, string> = venueNames;
type VenueDetail = (typeof venueDetails)[keyof typeof venueDetails];
const details: Record<string, VenueDetail> = venueDetails;
const cityPaths: Record<string, string> = { "Asunción": "/asuncion", "San Bernardino": "/san-bernardino" };

export function venueCategory(path: string) {
  const venue = details[path];
  if (!venue || !publishedNames[path]) return;
  return cityPaths[venue.city] + (path.startsWith("/club/") ? "/discotecas" : "/bares");
}
const homeHeading = "Bares, discotecas y eventos en Paraguay";
const homeDescription = "Descubrí bares, discotecas, eventos y promociones en Paraguay. Próximamente, reservá mesas, conseguí Free Pass y comprá tus entradas.";

const sections: Record<string, [string, string]> = {
  "/": [homeHeading, homeDescription],
  "/ciudades": ["¿Dónde salimos?", "Elegí Asunción o San Bernardino para explorar bares y discotecas."],
  "/san-bernardino": ["San Bernardino", "Descubrí bares y discotecas en San Bernardino, Paraguay. Explorá el mapa de Sanber."],
  "/san-bernardino/categorias": ["Categorías de San Bernardino", "Elegí bares o discotecas de San Bernardino."],
  "/san-bernardino/bares": ["Bares en San Bernardino", "Elegí dónde tomar algo en Sanber. Compará propuestas, cartas, horarios y ubicaciones de los bares de San Bernardino."],
  "/san-bernardino/discotecas": ["Discotecas en San Bernardino", "Conocé los boliches de Sanber. Consultá las fechas anunciadas, la edad de ingreso y cómo llegar a cada discoteca."],
  "/mapa/san-bernardino": ["Mapa de San Bernardino", "Ubicá los bares y discotecas de San Bernardino."],
  "/mapa/asuncion": ["Mapa de Asunción", "Ubicá los bares y discotecas de Asunción."],
  "/asuncion": ["Asunción no duerme", "Descubrí bares, discotecas y promociones en Asunción. Explorá el mapa y consultá horarios y ubicaciones para planear tu salida."],
  "/bares": ["Bares en Paraguay", "Explorá bares de Paraguay y consultá su ubicación, horarios, carta y promociones disponibles."],
  "/discotecas": ["Discotecas en Paraguay", "Compará discotecas y boliches de Asunción y San Bernardino por música, ubicación y condiciones de ingreso."],
  "/fin-de-ano/guia": ["Guía de fiestas de Navidad 2026 y Año Nuevo 2027 en Paraguay", "Elegí dónde celebrar Navidad y recibir el 2027 en Asunción y Luque. Consultá fiestas, horarios, entradas, mesas y ubicaciones de la guía de TAIRET."],
  "/fin-de-ano": ["Fin de Año 2026 en Paraguay", "¿Organizás una fiesta de Navidad o Año Nuevo en Paraguay? Presentá tu propuesta para la guía de Fin de Año 2026 de TAIRET."],
  "/eventos": ["Eventos en Paraguay", "Consultá los eventos publicados en TAIRET y abrí cada ficha para ver la fecha, el lugar y las opciones de acceso disponibles."],
  "/asuncion/bares": ["Bares en Asunción", "Encontrá bares en Asunción y consultá sus cartas, horarios y ubicaciones."],
  "/asuncion/discotecas": ["Discotecas en Asunción", "Elegí un boliche en Asunción por zona, música y edad de ingreso. Consultá los horarios y cómo llegar a cada discoteca."],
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
};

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
    return { heading:event.title, title:event.title + " | " + night + " | TAIRET", canonical, archived:false,
      description:night + " en " + event.place + ", " + event.city + ". Consultá los detalles de " + event.title + ", la ubicación y las condiciones de ingreso." };
  }
  const section = sections[path];
  if (section) {
    const [heading, description] = section;
    const title = path === "/" ? "TAIRET | " + heading : heading + " | TAIRET";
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
      const type = kind === "bar" ? "Bar" : "Discoteca";
      return {
        heading: profileName, title: profileName + " – " + type + city + " | TAIRET",
        description: profileName + ". " + venue.description, canonical, archived: false, venue,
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
    name: page.heading, mainEntityOfPage: page.canonical, address,
    description: v.description, image: siteOrigin + v.image,
  };
}

export function socialImage(page?: PublicSeo) {
  const image = page?.venue?.image;
  return {
    "og:image": siteOrigin + (image ?? "/tairet-social-512.png"),
    "og:image:type": image ? "image/webp" : "image/png",
    "og:image:width": image ? undefined : "512",
    "og:image:height": image ? undefined : "512",
    "og:image:alt": image ? page?.heading : "Símbolo de TAIRET en blanco sobre fondo oscuro",
    "twitter:image": siteOrigin + (image ?? "/tairet-mark.png"),
  };
}
