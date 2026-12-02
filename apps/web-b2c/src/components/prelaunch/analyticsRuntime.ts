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
import { CONSENT_TTL, getConsentSnapshot, subscribeConsent, type Consent } from "./consent";
import { createAnalytics } from "./analyticsEngine";
import { clearMeasurementCookies, createTransport } from "./analyticsTransport";

const providers = ["ga4", "meta"] as const;
const engines = new Map<Provider, ReturnType<typeof createAnalytics>>();
let rendered = "",
  profile: PublicProfile | null = null;
let entry = { referrer: "", campaign: {} as Record<string, string> };
let prepared = false;
let navigationCut = false;
let publishedPaths = new Set<string>();

export function rememberPublishedVenues(venues: PublicProfile[]) {
  if (engines.size) publishedPaths = new Set(venues.map((venue) => "/" + venue.type + "/" + venue.slug));
}

function permitted(provider: Provider, choice: Consent | null) {
  if (choice?.version !== 3 || choice.savedAt > Date.now() || Date.now() - choice.savedAt >= CONSENT_TTL)
    return false;
  return provider === "ga4" ? choice.analytics : choice.advertising;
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
  };
  subscribeConsent(onConsent);
  onConsent();
  const navigation = (window as Window & { navigation?: EventTarget }).navigation;
  if (!active.length || !navigation || !publicDocument(location.pathname)) return;
  const original = publicLocation(new URL(location.href));
  if (original && (analyticsPage(original.path, null) || /^\/(bar|club)\/[a-z0-9-]+$/.test(original.path))) {
    entry = {
      referrer: safeReferrer(document.referrer, location.origin),
      campaign: safeCampaign(original.params),
    };
  }
  for (const provider of active) {
    const currentPage = (): PublicPage | "pending" | null => {
      if (navigationCut || !permitted(provider, getConsentSnapshot().consent)) return null;
      const route = publicLocation(new URL(location.href));
      if (!route) return null;
      const page = analyticsPage(route.path, profile);
      if (rendered === route.path && page) return page;
      // Keep the clean vendor document for a known public transition. Only the rendered detail
      // can emit the profile view. No SDK is started for a pending or unknown venue.
      return page || publishedPaths.has(route.path) ? "pending" : null;
    };
    const transport = createTransport(provider, () => currentPage() !== null);
    const engine = createAnalytics(transport, currentPage, () => entry);
    engines.set(provider, engine);
  }
  // A HashRouter push can change history without a hashchange, before React commits a lazy route.
  // Cut at the browser's navigation boundary. Without this primitive the providers stay off.
  navigation.addEventListener("navigate", (event) => {
    const destination = (event as Event & { destination: { url: string } }).destination;
    const url = new URL(destination.url);
    const next = publicLocation(url);
    if (
      url.origin !== location.origin ||
      !next ||
      !(analyticsPage(next.path, profile) || publishedPaths.has(next.path))
    ) {
      navigationCut = true;
      engines.forEach((engine) => engine.stop());
    }
  });
  window.addEventListener("hashchange", sync, true);
  window.addEventListener("popstate", sync, true);
  window.addEventListener("pagehide", () => engines.forEach((engine) => engine.stop()));
  window.addEventListener("pageshow", sync);
  document.addEventListener("visibilitychange", sync);
}

function sync() {
  engines.forEach((engine) => engine.sync());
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
