import {
  analyticsPage,
  canonicalPath,
  measurementOrigin,
  providerEnabled,
  publicDocument,
  publicLocation,
  safeAction,
  safePartyAction,
  safeCampaign,
  safeReferrer,
  type Action,
  type PartyAction,
  type Placement,
  type Provider,
  type PublicPage,
  type PublicProfile,
} from "./analyticsCatalog";
import { CONSENT_TTL, getConsentSnapshot, STATISTICS_NOTICE_VERSION, subscribeConsent, type Consent } from "./consent";
import { createAnalytics } from "./analyticsEngine";
import { clearMeasurementCookies, createTransport } from "./analyticsTransport";
import { createVercelPageviews } from "./vercelPageviews";
import { planPath } from "../yearEnd/guide/planLinks";

const providers = ["ga4", "meta"] as const;
const engines = new Map<Provider, ReturnType<typeof createAnalytics>>();
let vercel: ReturnType<typeof createVercelPageviews> | undefined;
let rendered = "",
  profile: PublicProfile | null = null;
let renderedParty: string | undefined;
let entry = { referrer: "", campaign: {} as Record<string, string> };
let prepared = false;
let navigationCut = false;
let publishedPaths = new Set<string>();

export function rememberPublishedVenues(venues: PublicProfile[]) {
  if (engines.size || vercel) publishedPaths = new Set(venues.map((venue) => "/" + venue.type + "/" + venue.slug));
}

function permitted(provider: Provider | "vercel", choice: Consent | null) {
  if (choice?.version !== 3 || choice.savedAt > Date.now() || Date.now() - choice.savedAt >= CONSENT_TTL)
    return false;
  if (provider === "vercel") return choice.analytics &&
    (choice.statisticsNotice === 2 || choice.statisticsNotice === STATISTICS_NOTICE_VERSION);
  return provider === "meta" ? choice.advertising : choice.analytics;
}

function vercelActionsAllowed() {
  const { consent } = getConsentSnapshot();
  return permitted("vercel", consent) && consent?.statisticsNotice === STATISTICS_NOTICE_VERSION;
}

// While leaving a rendered venue, HashRouter changes the hash before PageHead
// clears the old document path. Validate the same destination PageHead will use.
// Bookmarks, unresolved venues and callbacks keep the strict publicLocation check.
function navigationLocation(url: URL) {
  if (!navigationCut && profile && url.origin === location.origin && url.pathname === rendered &&
      rendered === "/" + profile.type + "/" + profile.slug && url.hash.startsWith("#/")) {
    const target = new URL(url);
    target.pathname = "/";
    return publicLocation(target);
  }
  return publicLocation(url);
}

function currentPage(provider: Provider | "vercel"): PublicPage | "pending" | null {
  if (navigationCut || !permitted(provider, getConsentSnapshot().consent)) return null;
  const route = navigationLocation(new URL(location.href));
  if (!route) return null;
  const page = analyticsPage(route.path, profile);
  if (page?.partySlug) {
    if (provider === "meta") return null;
    if (page.partySlug !== renderedParty) return "pending";
  }
  if (rendered === route.path && page) return page;
  // A known destination can keep an existing frame while React renders. Only its actual
  // public page or resolved venue identity can emit a view.
  return page || publishedPaths.has(route.path) ? "pending" : null;
}

// Called before resolvePublicEntry rewrites a bookmark. Retain only admitted campaign codes in memory.
export function prepareMeasurement() {
  if (prepared || location.origin !== measurementOrigin) return;
  prepared = true;
  const active = providers.filter((provider) => providerEnabled(provider));
  const onConsent = () => {
    for (const provider of providers) {
      engines.get(provider)?.sync();
      if (!permitted(provider, getConsentSnapshot().consent)) clearMeasurementCookies(provider);
    }
    vercel?.sync();
  };
  subscribeConsent(onConsent);
  onConsent();
  const navigation = (window as Window & { navigation?: EventTarget }).navigation;
  const webAnalytics = import.meta.env.PROD && ["production", "measurement-qa"].includes(import.meta.env.MODE);
  // /plan is never measured. Only its resolved public destination can emit a view.
  const sharedLink = location.pathname === planPath && !location.hash && /^\?f=[a-z0-9.-]+$/.test(location.search);
  if ((!webAnalytics && (!active.length || !navigation)) || !(publicDocument(location.pathname) || sharedLink)) return;
  if (webAnalytics) vercel = createVercelPageviews(() => currentPage("vercel"), vercelActionsAllowed);
  const original = publicLocation(new URL(location.href));
  if (original && (analyticsPage(original.path, null) || /^\/(bar|club)\/[a-z0-9-]+$/.test(original.path))) {
    entry = {
      referrer: safeReferrer(document.referrer, location.origin),
      campaign: safeCampaign(original.params),
    };
  }
  for (const provider of navigation ? active : []) {
    const current = () => currentPage(provider);
    const transport = createTransport(provider, () => current() !== null);
    const engine = createAnalytics(transport, current, () => entry);
    engines.set(provider, engine);
  }
  // A HashRouter push can change history without a hashchange, before React commits a lazy route.
  // GA4 and Meta require this boundary. Vercel only accepts explicit measurements and
  // rechecks the actual top-level route immediately before its network request.
  navigation?.addEventListener("navigate", (event) => {
    const destination = (event as Event & { destination: { url: string } }).destination;
    const url = new URL(destination.url);
    const next = navigationLocation(url);
    const destinationPage = next && analyticsPage(next.path, profile);
    if (destinationPage?.partySlug) engines.get("meta")?.stop();
    if (
      url.origin !== location.origin ||
      !next ||
      !(destinationPage || publishedPaths.has(next.path))
    ) {
      navigationCut = true;
      stop();
    }
  });
  window.addEventListener("hashchange", sync, true);
  window.addEventListener("popstate", sync, true);
  window.addEventListener("pagehide", stop);
  window.addEventListener("pageshow", sync);
  document.addEventListener("visibilitychange", sync);
}

function sync() {
  engines.forEach((engine) => engine.sync());
  vercel?.sync();
}
function stop() {
  engines.forEach((engine) => engine.stop());
  vercel?.stop();
}
export function observeAnalyticsRoute(pathname: string) {
  rendered = canonicalPath(pathname);
  navigationCut = false;
  sync();
}
export function observeParty(slug: string) {
  renderedParty = slug;
  sync();
  return () => {
    if (renderedParty === slug) renderedParty = undefined;
  };
}

export function canMeasurePartyActions() {
  const { consent } = getConsentSnapshot();
  return (engines.has("ga4") && permitted("ga4", consent)) || (!!vercel && vercelActionsAllowed());
}

export function measureParty(name: PartyAction["name"], slug?: string) {
  if (!canMeasurePartyActions()) return false;
  const page = currentPage(vercelActionsAllowed() ? "vercel" : "ga4");
  if (!page || page === "pending") return false;
  const action = safePartyAction(page, name, slug);
  if (!action) return false;
  engines.get("ga4")?.send(action);
  vercel?.send(action);
  return true;
}
export function observePublicProfile(slug: string, type: PublicProfile["type"]) {
  const current = { slug, type };
  profile = current;
  sync();
  return () => {
    if (profile === current) profile = null;
    // React may replace a layout with the same validated venue in the same commit.
    queueMicrotask(sync);
  };
}
export function measure(action: Action) {
  if (!engines.size) return;
  const safe = safeAction(action);
  if (safe?.name === "venue_ticket_click") {
    if (profile?.type === "club") engines.get("ga4")?.send(safe);
    return;
  }
  if (safe) engines.forEach((engine) => engine.send(safe));
}
export function measureWhatsApp(
  placement: Placement,
  flow: "general" | "venue" | "local" | "fin_de_ano_2026" = "venue",
) {
  measure({ name: "contact_channel_click", channel: "whatsapp", placement, flow });
}
