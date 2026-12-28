import yearEndRoutes from "../yearEnd/guide/routes.json";
import publishedVenues from "../../content/venues.public.json";
import { partyCode, planPath } from "../yearEnd/guide/planLinks";

// Old HashRouter bookmarks bypass the temporary redirects in vercel.json.
export const withdrawnAsuncionBars = [
  "bar-nacional", "capitao-bar-carmelitas", "kilkenny", "la-ferneteria", "mokai",
] as const;

// Public destinations linked by the October edition. Operational routes keep their HashRouter URLs.
export const linkedPaths = [
  "/ciudades", "/san-bernardino", "/san-bernardino/categorias", "/mapa/asuncion", "/mapa/san-bernardino",
  "/asuncion", "/asuncion/categorias", "/mapa", "/contacto", "/para-locales/bares", "/para-locales/discotecas", "/para-locales/organizadores",
] as const;

export const octoberPaths = [
  "/zona/san-bernardino", "/san-bernardino/bares", "/san-bernardino/discotecas", "/inicio", "/fin-de-ano", "/fin-de-ano/guia", "/bares", "/discotecas", "/asuncion/bares", "/asuncion/discotecas", ...linkedPaths, "/halloween", "/zona/asuncion", "/eventos", "/informacion",
  "/sobre/que-es-tairet", "/sobre/como-funciona", "/sobre/preguntas-frecuentes",
  "/para-locales/publica-tu-local", "/para-locales/solicitud",
  "/legal/terminos-condiciones", "/legal/politica-privacidad", "/legal/cookies",
] as const;

export const yearEndPaths = yearEndRoutes.map(({slug}) => "/fin-de-ano/fiesta/" + slug);
const publicPaths = new Set<string>([...octoberPaths, ...yearEndPaths]);
export const venuePath = /^\/(bar|club)\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
const partyPath = /^\/halloween\/fiesta\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Resolve a public bookmark before the existing HashRouter reads the location. */
export function resolvePublicEntry({ pathname, search, hash }: { pathname: string; search: string; hash: string }, keepDocumentPath = false): string | undefined {
  const path = pathname.replace(/\/(?:index\.html)?$/, "");
  // Resolve only the published catalog. Never trust a shared string as a destination.
  if (path === planPath && !hash) {
    const codes = new URLSearchParams(search).get("f");
    const single = yearEndRoutes.find(event => partyCode(event.slug) === codes);
    const target = single ? "/fin-de-ano/fiesta/" + single.slug : "/fin-de-ano/guia";
    const query = !single && codes !== null ? "?plan=" + encodeURIComponent(codes) : "";
    return (keepDocumentPath ? target : "/") + "#" + target + query;
  }
  if (!publicPaths.has(path) && !partyPath.test(path) && !venuePath.test(path)) return;
  if (venuePath.test(path) && hash && hash.slice(1).split(/[?#]/, 1)[0].replace(/\/$/, "") !== path) return;
  const route = path === "/inicio" ? "/" : path;
  const hashPath = hash.startsWith("#/") ? hash.slice(1).split(/[?#]/, 1)[0].replace(/\/$/, "") || "/" : route;
  // Keep the canonical document on published profiles. New slugs without HTML
  // continue to use the neutral entry until the next catalog build.
  const hasDocument = !venuePath.test(path) || Object.hasOwn(publishedVenues, path);
  const documentPath = keepDocumentPath && hasDocument && hashPath === route ? route : "/";
  if (hash.startsWith("#/")) return documentPath + search + hash;
  return documentPath + "#" + route + search + hash;
}
