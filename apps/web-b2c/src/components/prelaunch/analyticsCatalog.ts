import { venuePath, yearEndPaths } from "./publicPaths";
import yearEndRoutes from "../yearEnd/guide/routes.json";
// Public page and campaign allowlists adapted from the accepted B3 analytics catalog.
export const GA4_ID = "G-L5DRMC7Z1F";
export const META_ID = "943439322075982";
export const GA_COOKIE_PREFIX = "tairet_b3";
export type Provider = "ga4" | "meta";
export type PublicProfile = { type: "bar" | "club"; slug: string };
export type PublicPage = { key: string; path: string; title: string; profile?: PublicProfile; partySlug?: string };

const partyPaths = new Set(yearEndPaths);
// Bookmarks shared before the COVER date correction still use the 31/12 filter.
const partyDates = new Set(["2026-12-31", ...yearEndRoutes.map(({ date }) => date)]);
const guide = "/fin-de-ano/guia";

const pages = new Map<string, [string, string]>([
  ["/inicio", ["home", "Inicio"]],
  ["/ciudades", ["ciudades", "¿Dónde salimos?"]],
  ["/san-bernardino", ["san_bernardino", "San Bernardino"]],
  ["/san-bernardino/categorias", ["san_bernardino_categorias", "Categorías de San Bernardino"]],
  ["/san-bernardino/bares", ["san_bernardino_bares", "Bares en San Bernardino"]],
  ["/san-bernardino/discotecas", ["san_bernardino_discotecas", "Discotecas en San Bernardino"]],
  ["/mapa/san-bernardino", ["mapa_san_bernardino", "Mapa de San Bernardino"]],
  ["/mapa/asuncion", ["mapa_asuncion", "Mapa de Asunción"]],
  ["/asuncion", ["asuncion", "Asunción"]],
  ["/asuncion/categorias", ["categories", "Categorías de Asunción"]],
  ["/mapa", ["mapa", "Mapa"]],
  ["/bares", ["bars", "Bares"]],
  ["/discotecas", ["clubs", "Discotecas"]],
  ["/asuncion/bares", ["city_bars", "Bares en Asunción"]],
  ["/asuncion/discotecas", ["city_clubs", "Discotecas en Asunción"]],
  ["/explorar", ["explore", "Explorar"]],
  [guide, ["year_end_guide", "Guía de Fin de Año 2026"]],
  ["/fin-de-ano", ["year_end", "Fin de Año 2026"]],
  ["/informacion", ["informacion", "Información"]],
  ["/contacto", ["contact", "Contacto"]],
  ["/sobre/que-es-tairet", ["about", "Qué es TAIRET"]],
  ["/sobre/como-funciona", ["how", "Cómo funciona TAIRET"]],
  ["/sobre/preguntas-frecuentes", ["faq", "Preguntas frecuentes"]],
  ["/legal/cookies", ["cookies", "Cookies"]],
  ["/legal/politica-privacidad", ["privacy", "Política de privacidad"]],
  ["/legal/terminos-condiciones", ["terms", "Términos y condiciones"]],
  ["/para-locales/publica-tu-local", ["venues", "Sumar un local"]],
  ["/para-locales/solicitud", ["lead", "Solicitud de local"]],
  ["/para-locales/bares", ["venue-bar", "Para bares"]],
  ["/para-locales/discotecas", ["venue-club", "Para discotecas"]],
  ["/para-locales/organizadores", ["organizers", "Para organizadores"]],
]);

export function canonicalPath(raw: string) {
  const path = raw.toLowerCase().replace(/\/+$/, "") || "/";
  if (path === "/") return "/inicio";
  return path === "/zona/asuncion" ? "/asuncion" : path;
}

export function analyticsPage(path: string, profile: PublicProfile | null): PublicPage | null {
  const entry = pages.get(path);
  if (entry) return { key: entry[0], path, title: entry[1] };
  if (partyPaths.has(path)) {
    return { key: "year_end_party", path, title: "Fiesta de Fin de Año 2026", partySlug: path.slice(path.lastIndexOf("/") + 1) };
  }
  if (
    profile &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(profile.slug) &&
    profile.slug.length <= 100 &&
    path === "/" + profile.type + "/" + profile.slug
  ) {
    return {
      key: profile.type + "_profile",
      path,
      title: profile.type === "bar" ? "Perfil de bar" : "Perfil de discoteca",
      profile,
    };
  }
  return null;
}

// Read the real document and the hash, including before main.tsx normalizes a public bookmark.
export function publicDocument(pathname: string) {
  const path = canonicalPath(pathname.replace(/\/index\.html$/, "/"));
  return pages.has(path) || venuePath.test(path) || partyPaths.has(path);
}
export function publicLocation(url: URL) {
  const physical = canonicalPath(url.pathname.replace(/\/index\.html$/, "/"));
  if (!publicDocument(url.pathname) || (url.hash && !url.hash.startsWith("#/"))) return null;
  const raw = url.hash.slice(1);
  if (raw.includes("#")) return null;
  const split = raw.indexOf("?");
  const path = raw ? canonicalPath(split < 0 ? raw : raw.slice(0, split)) : physical;
  if (venuePath.test(physical) && path !== physical) return null;
  const params = new URLSearchParams(url.search);
  if (split >= 0) new URLSearchParams(raw.slice(split + 1)).forEach((v, k) => params.append(k, v));
  // Ignore click identifiers in both parts of a public link. Never use them as campaign data.
  for (const key of ignoredClickKeys) params.delete(key);
  // Unknown keys can belong to login/payment callbacks on otherwise public entry URLs.
  for (const [key, value] of params) {
    if (key === "fecha" && path === guide && partyDates.has(value) && params.getAll(key).length === 1) continue;
    if (!publicQueryKeys.has(key)) return null;
  }
  return { path, params };
}

const guideActions = ["party_card_view", "party_guide_click", "party_save"] as const;
const profileActions = ["party_whatsapp", "party_instagram", "party_tickets", "party_directions"] as const;
export type PartyAction = {
  name: (typeof guideActions)[number] | (typeof profileActions)[number];
  party_slug: string;
};

// A guide can reference any published card. A profile can only describe itself.
export function safePartyAction(page: PublicPage, name: PartyAction["name"], slug?: string): PartyAction | null {
  if (page.path === guide && (guideActions as readonly string[]).includes(name) &&
      typeof slug === "string" && partyPaths.has("/fin-de-ano/fiesta/" + slug)) {
    return { name, party_slug: slug };
  }
  if (page.partySlug && !slug && (profileActions as readonly string[]).includes(name)) {
    return { name, party_slug: page.partySlug };
  }
  return null;
}

const campaignFields = [
  [
    "utm_source",
    "campaign_source",
    ["instagram", "facebook", "whatsapp", "tairet", "qr", "tiktok", "google"],
  ],
  [
    "utm_medium",
    "campaign_medium",
    ["social", "organic_social", "paid_social", "referral", "offline", "cpc"],
  ],
  ["utm_campaign", "campaign_name", ["fin_de_ano_2026", "tairet_informativo"]],
  ["utm_content", "campaign_content", ["bio", "story_01", "post_01", "qr_local_01", "feed", "reels"]],
] as const;
const ignoredClickKeys = ["fbclid", "igsh", "igshid", "gclid", "gad_source"];
const publicQueryKeys = new Set<string>([
  ...campaignFields.map(([key]) => key),
  "utm_term",
  "utm_id",
  "q",
  "type",
  "city",
  "tags",
  "zones",
  "sort",
  "openToday",
  "openNow",
  "promos",
  "mapType",
  "pin",
]);
export function safeCampaign(params?: URLSearchParams) {
  const campaign: Record<string, string> = {};
  for (const [key, field, allowed] of campaignFields) {
    const values = new Set(params?.getAll(key).map((code) =>
      key === "utm_source" && code === "ig" ? "instagram" : code,
    ));
    const [value] = values;
    if (values.size === 1 && (allowed as readonly string[]).includes(value)) campaign[field] = value;
  }
  // Do not override referral attribution with a partial or contradictory source/medium pair.
  return campaign.campaign_source && campaign.campaign_medium ? campaign : {};
}

// Only these public origins are admitted for their suffixes. Never forward a subdomain.
const referralDomains = ["flow.page", "visitparaguay.travel", "senatur.gov.py"];

export function safeReferrer(raw: string, origin: string) {
  try {
    const ref = new URL(raw);
    // Only a public DNS origin. Never send credentials, custom ports, private hosts, path or query.
    if (!/^https?:$/.test(ref.protocol) || ref.origin === origin || ref.username || ref.password || ref.port)
      return "";
    const host = ref.hostname.toLowerCase();
    if (host === "tairet.com.py" || host.endsWith(".tairet.com.py")) return "";
    const domain = referralDomains.find((name) => host === name || host.endsWith("." + name));
    if (domain) return ref.protocol + "//" + domain + "/";
    if (host === "gov.py" || host.endsWith(".gov.py")) return "";
    // Keep a registrable-looking public domain; discard arbitrary subdomains (they may contain user IDs).
    const match = host.match(
      /(?:^|\.)([a-z][a-z0-9-]{0,39}\.(?:com\.py|com\.ar|com\.br|co\.uk|com|org|net|edu|gov|py|io|me|app|es))$/,
    );
    return match ? ref.protocol + "//" + match[1] + "/" : "";
  } catch {
    return "";
  }
}

export const measurementOrigin =
  import.meta.env.MODE === "measurement-qa" ? "https://tairet-qa.test" : "https://www.tairet.com.py";
export function providerEnabled(provider: Provider) {
  if (
    !import.meta.env.PROD ||
    !["production", "measurement-qa"].includes(import.meta.env.MODE) ||
    location.origin !== measurementOrigin
  )
    return false;
  const approved =
    provider === "ga4"
      ? import.meta.env.VITE_GA4_ENABLED === "true" &&
        import.meta.env.VITE_GA4_REMOTE_CONFIGURATION_APPROVED === "true"
      : import.meta.env.VITE_META_PIXEL_ENABLED === "true" &&
        import.meta.env.VITE_META_PIXEL_REMOTE_CONFIGURATION_APPROVED === "true";
  const origins: string | undefined =
    provider === "ga4"
      ? import.meta.env.VITE_GA4_ALLOWED_ORIGINS
      : import.meta.env.VITE_META_PIXEL_ALLOWED_ORIGINS;
  return approved && (origins ?? "").split(",").some((value) => value.trim() === measurementOrigin);
}

export type Placement =
  | "profile_location"
  | "map"
  | "bar_reservation"
  | "club_table"
  | "profile_contact"
  | "venue_promo"
  | "contact_page"
  | "local_review"
  | "header"
  | "hero"
  | "intro"
  | "footer"
  | "year_end_review";
export type Action =
  | {
      name: "contact_channel_click";
      channel: "whatsapp";
      placement: Placement;
      flow: "venue" | "general" | "local" | "fin_de_ano_2026";
    }
  | { name: "directions_click" | "promo_open"; placement: Placement }
  | { name: "venue_ticket_click" }
  | { name: "convocation_open"; flow: "fin_de_ano_2026"; placement: Placement }
  | { name: "convocation_step"; flow: "fin_de_ano_2026"; form_step: "paso_2" | "paso_3" | "paso_4" }
  | { name: "convocation_draft_ready"; flow: "fin_de_ano_2026" };

const placementCodes: readonly Placement[] = [
  "profile_location",
  "map",
  "bar_reservation",
  "club_table",
  "profile_contact",
  "venue_promo",
  "contact_page",
  "local_review",
  "header",
  "hero",
  "intro",
  "footer",
  "year_end_review",
];

// Build the actual wire shape explicitly, including before putting an action in a pending queue.
export function safeAction(input: Action): Action | null {
  if ("placement" in input && !placementCodes.includes(input.placement)) return null;
  switch (input.name) {
    case "venue_ticket_click":
      return { name: input.name };
    case "contact_channel_click":
      return input.channel === "whatsapp" &&
        ["venue", "local", "general", "fin_de_ano_2026"].includes(input.flow)
        ? { name: input.name, channel: "whatsapp", placement: input.placement, flow: input.flow }
        : null;
    case "promo_open":
    case "directions_click":
      return { name: input.name, placement: input.placement };
    case "convocation_open":
      return { name: input.name, flow: "fin_de_ano_2026", placement: input.placement };
    case "convocation_step":
      return ["paso_2", "paso_3", "paso_4"].includes(input.form_step)
        ? { name: input.name, flow: "fin_de_ano_2026", form_step: input.form_step }
        : null;
    case "convocation_draft_ready":
      return { name: input.name, flow: "fin_de_ano_2026" };
    default:
      return null;
  }
}

export const metaEvents = {
  contact_channel_click: "WhatsAppClick",
  directions_click: "DirectionsClick",
  promo_open: "PromoOpen",
  convocation_open: "ConvocationOpen",
  convocation_draft_ready: "ConvocationDraftReady",
} as const;
