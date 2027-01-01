import { getAsuncionOperationalDayIso } from "../src/lib/operationalDay";
import { siteOrigin } from "../src/lib/publicSeo";

// Fechas civiles de cambios sustanciales publicados, según REGISTRO_TANDAS_B2C.md.
// Sin fecha comprobada se conserva solo loc (p. ej. la agenda dinámica de /eventos).
const lastModified: Readonly<Record<string, string>> = {
  // Convocatoria f6da390, portada y ciudades 90e95f9/d4e1866/9f31899,
  // Fin de edición y altas informativas de Sanber (14.5.4) el 01/01.
  "/": "2027-01-01",
  "/sobre/que-es-tairet": "2026-12-28",
  "/asuncion": "2026-12-28",
  "/bares": "2027-01-01",
  "/discotecas": "2027-01-01",
  "/fin-de-ano": "2027-01-01",
  "/asuncion/bares": "2026-12-31",
  "/asuncion/discotecas": "2026-12-30",
  "/san-bernardino": "2027-01-01",
  "/san-bernardino/bares": "2027-01-01",
  "/san-bernardino/discotecas": "2027-01-01",
  "/fin-de-ano/guia": "2026-12-31",

  // Fichas y marcado 8717b6b. Horario de Chinchilla ef7868e y barrio de Mala Vecina 14.4.
  "/bar/chinchilla": "2026-12-28",
  "/bar/koape-rooftop": "2026-12-28",
  "/bar/los-lopez-bar-de-rio": "2026-12-28",
  "/bar/mala-vecina": "2026-12-31",
  "/bar/recoleto": "2026-12-28",
  "/bar/sanber-hetu": "2026-12-31",
  "/bar/sanber-kessel": "2026-12-28",
  "/bar/sanber-la-carossa": "2027-01-01",
  "/bar/sanber-purapinta": "2026-12-31",
  "/bar/sanber-villa-aurora": "2026-12-31",
  "/club/anormal": "2026-12-28",
  "/club/ce-la-vie": "2026-12-28",
  "/club/constitucion": "2026-12-28",
  "/club/dobleve": "2026-12-28",
  "/club/mccarthys-irish-pub": "2026-12-28",
  "/club/odo-downtown": "2026-12-28",
  "/club/qmas": "2026-12-28",
  "/club/sanber-amelia": "2026-12-31",
  "/club/sanber-papaya-park": "2026-12-31",
  "/club/sanber-tao": "2027-01-01",
  "/club/space": "2026-12-28",
  "/club/wynwood-asuncion": "2026-12-28",

  // Fiestas f6da390, 056c241, 5dcb0ec, 27d985c y la tanda del 31/12.
  "/fin-de-ano/fiesta/cover-new-year": "2026-12-29",
  "/fin-de-ano/fiesta/ox-grupo-flo": "2026-12-31",
  "/fin-de-ano/fiesta/wynwood-starlight": "2026-12-31",
  "/fin-de-ano/fiesta/jacks-ologram-groovers": "2026-12-29",
  "/fin-de-ano/fiesta/boticario": "2026-12-31",
  "/fin-de-ano/fiesta/dlirio-noche-blanca": "2026-12-31",
  "/fin-de-ano/fiesta/vertigo-austria": "2026-12-31",
  "/fin-de-ano/fiesta/space-new-year": "2026-12-26",
  "/fin-de-ano/fiesta/liv-new-year": "2026-12-26",
  "/fin-de-ano/fiesta/oleary": "2026-12-31",
  "/fin-de-ano/fiesta/ce-la-vie": "2026-12-31",
  "/fin-de-ano/fiesta/zazil": "2026-12-31",
  "/fin-de-ano/fiesta/mccarthys-first-night": "2026-12-31",
  "/fin-de-ano/fiesta/saoko-the-first-night": "2026-12-31",
  "/fin-de-ano/fiesta/kova-kream": "2026-12-31",
  "/fin-de-ano/fiesta/mamba-carmelitas": "2026-12-27",
};

// Enriquecer solo las URLs que sobrevivieron a los retiros y al archivo de temporada.
export function withSitemapDates(xml: string, dates = lastModified, now = new Date()) {
  if (xml.includes("<lastmod>")) throw new Error("No duplicar lastmod en el sitemap base");
  const today = getAsuncionOperationalDayIso(now, 0);
  return xml.replace(/<loc>([^<]+)<\/loc>/g, (tag, url: string) => {
    if (!url.startsWith(siteOrigin + "/")) throw new Error("Dominio inesperado en sitemap: " + url);
    const path = url.slice(siteOrigin.length);
    const date = dates[path];
    if (date === undefined) return tag;
    const timestamp = Date.parse(date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(timestamp)
      || new Date(timestamp).toISOString().slice(0, 10) !== date || date > today) {
      throw new Error("lastmod inválido o futuro para " + path + ": " + date);
    }
    return tag + "<lastmod>" + date + "</lastmod>";
  });
}
