import {
  analyticsPage,
  canonicalPath,
  measurementOrigin,
  providerEnabled,
  publicDocument,
  publicLocation,
  safeAction,
  safeCampaign,
  safeReferrer,
  type Action,
  type Placement,
  type Provider,
  type PublicPage,
  type PublicProfile,
} from "./analyticsCatalog";
import { CONSENT_TTL, getConsentSnapshot, STATISTICS_NOTICE_VERSION, subscribeConsent, type Consent } from "./consent";
import { createAnalytics } from "./analyticsEngine";
import { clearMeasurementCookies, createTransport } from "./analyticsTransport";
import { createVercelPageviews } from "./vercelPageviews";

const providers = ["ga4", "meta"] as const;
const engines = new Map<Provider, ReturnType<typeof createAnalytics>>();
let vercel: ReturnType<typeof createVercelPageviews> | undefined;
let rendered = "",
  profile: PublicProfile | null = null;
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
  if (provider === "vercel") return choice.analytics && choice.statisticsNotice === STATISTICS_NOTICE_VERSION;
  return provider === "meta" ? choice.advertising : choice.analytics;
}

function currentPage(provider: Provider | "vercel"): PublicPage | "pending" | null {
  if (navigationCut || !permitted(provider, getConsentSnapshot().consent)) return null;
  const route = publicLocation(new URL(location.href));
  if (!route) return null;
  const page = analyticsPage(route.path, profile);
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
  if ((!webAnalytics && (!active.length || !navigation)) || !publicDocument(location.pathname)) return;
  if (webAnalytics) vercel = createVercelPageviews(() => currentPage("vercel"));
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
  // GA4 and Meta require this boundary. Vercel only accepts explicit views and also
  // rechecks the actual top-level route immediately before its network request.
  navigation?.addEventListener("navigate", (event) => {
    const destination = (event as Event & { destination: { url: string } }).destination;
    const url = new URL(destination.url);
    const next = publicLocation(url);
    if (
      url.origin !== location.origin ||
      !next ||
      !(analyticsPage(next.path, profile) || publishedPaths.has(next.path))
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
  if (safe) engines.forEach((engine) => engine.send(safe));
}
export function measureWhatsApp(
  placement: Placement,
  flow: "general" | "venue" | "local" | "fin_de_ano_2026" = "venue",
) {
  measure({ name: "contact_channel_click", channel: "whatsapp", placement, flow });
}
