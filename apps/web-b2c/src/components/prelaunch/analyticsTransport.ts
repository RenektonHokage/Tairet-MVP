import {
  GA4_ID,
  GA_COOKIE_PREFIX,
  META_ID,
  metaEvents,
  type Action,
  type Provider,
  type PublicPage,
} from "./analyticsCatalog";

const deniedConsent = {
  analytics_storage: "denied",
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
} as const;
const gaDisableKey = `ga-disable-${GA4_ID}` as const;
type Gtag = (...args: unknown[]) => void;
type Pixel = Gtag & { callMethod?: Gtag; queue: unknown[]; push: Gtag; loaded: boolean; version: string };
type TagWindow = Window & {
  dataLayer?: unknown[];
  gtag?: Gtag;
  fbq?: Pixel;
  _fbq?: Pixel;
  [gaDisableKey]?: boolean;
};
export type Context = { page: PublicPage; referrer: string; campaign: Record<string, string> };

export function clearMeasurementCookies(provider: Provider) {
  const names =
    provider === "ga4"
      ? [GA_COOKIE_PREFIX + "_ga", GA_COOKIE_PREFIX + "_ga_" + GA4_ID.slice(2)]
      : ["_fbp", "_fbc"];
  try {
    const current = document.cookie.split(";").map((cookie) => cookie.trim().split("=")[0]);
    for (const name of names.filter((name) => current.includes(name))) {
      const expired = name + "=; Max-Age=0; Path=/; SameSite=Lax; Secure";
      document.cookie = expired;
      document.cookie = expired + "; Domain=" + location.hostname;
      if (provider === "meta" && location.hostname === "www.tairet.com.py")
        document.cookie = expired + "; Domain=tairet.com.py";
    }
  } catch {
    /* Storage may be unavailable. The network gate remains closed. */
  }
}

// A disposable document keeps vendor history/click listeners off the app and its forms.
// Preserve first-party cookie semantics; present only a canonical URL and no document referrer.
export function createTransport(provider: Provider) {
  let frame: HTMLIFrameElement | null = null;
  let win: TagWindow | null = null;
  let replaceLocation: ((data: unknown, unused: string, url?: string | URL | null) => void) | undefined;
  let timer: number | undefined;
  let script: HTMLScriptElement | null = null;
  let initialized = false;

  function setPage(page: PublicPage) {
    if (!win) return;
    if (win.location.hash !== "#" + page.path) replaceLocation?.(null, "", "/#" + page.path);
    win.document.title = page.title + " — TAIRET";
  }

  function stop() {
    clearTimeout(timer);
    if (script) {
      script.onload = null;
      script.onerror = null;
    }
    if (frame) frame.onload = null;
    try {
      if (win && provider === "ga4") win[gaDisableKey] = true;
      if (win && provider === "meta" && initialized) win.fbq?.("consent", "revoke");
    } finally {
      frame?.remove();
      frame = null;
      win = null;
      replaceLocation = undefined;
      script = null;
      initialized = false;
    }
  }

  function load(page: PublicPage, ready: () => void, failed: () => void) {
    const google = provider === "ga4";
    const parent = window as TagWindow;
    if (
      google
        ? parent.gtag || document.querySelector('script[src*="googletagmanager.com/gtag/js"]')
        : parent.fbq || document.querySelector('script[src*="connect.facebook.net"][src*="fbevents"]')
    ) {
      failed();
      return;
    }
    const el = document.createElement("iframe");
    el.hidden = true;
    el.tabIndex = -1;
    el.setAttribute("aria-hidden", "true");
    el.title = "Medición " + provider;
    el.referrerPolicy = "no-referrer";
    el.src = "/tairet-measurement.html";
    frame = el;
    timer = window.setTimeout(failed, 8000);
    el.onload = () => {
      if (frame !== el) return;
      try {
        win = el.contentWindow as TagWindow | null;
        if (!win || !win.document.body || win.location.pathname !== "/tairet-measurement.html") {
          failed();
          return;
        }
        replaceLocation = win.history.replaceState.bind(win.history);
        setPage(page);
        const tag = win;
        if (google) {
          tag[gaDisableKey] = true;
          tag.dataLayer = [];
          // B3 uses the official Arguments-object queue, including denied defaults before config.
          tag.gtag = function () {
            // eslint-disable-next-line prefer-rest-params
            tag.dataLayer!.push(arguments);
          };
          tag.gtag("consent", "default", deniedConsent);
        } else {
          // Official Pixel stub, confined to this frame and installed only after advertising opt-in.
          const fbq = function (...args: unknown[]) {
            if (fbq.callMethod) fbq.callMethod(...args);
            // eslint-disable-next-line prefer-rest-params
            else fbq.queue.push(arguments);
          } as Pixel;
          fbq.queue = [];
          fbq.loaded = true;
          fbq.version = "2.0";
          fbq.push = fbq;
          tag.fbq = tag._fbq = fbq;
          fbq("consent", "revoke");
        }
        script = tag.document.createElement("script");
        script.async = true;
        script.referrerPolicy = "no-referrer";
        script.src = google
          ? "https://www.googletagmanager.com/gtag/js?id=" + GA4_ID
          : "https://connect.facebook.net/en_US/fbevents.js";
        script.onerror = failed;
        script.onload = () => {
          clearTimeout(timer);
          if (frame === el) ready();
        };
        tag.document.head.append(script);
      } catch {
        failed();
      }
    };
    document.body.append(el);
  }

  function fields(context: Context) {
    const { page } = context;
    return page.profile
      ? { page_key: page.key, venue_type: page.profile.type, venue_slug: page.profile.slug }
      : { page_key: page.key };
  }
  function pageData({ page, referrer }: Context) {
    return {
      page_location: location.origin + "/#" + page.path,
      page_title: page.title + " — TAIRET",
      page_referrer: referrer,
    };
  }

  function view(context: Context) {
    if (!win) return;
    setPage(context.page);
    if (provider === "ga4") {
      const gtag = win.gtag!;
      const page = pageData(context);
      gtag("set", page);
      if (!initialized) {
        gtag("consent", "update", { ...deniedConsent, analytics_storage: "granted" });
        gtag("set", { ads_data_redaction: true, url_passthrough: false });
        gtag("js", new Date());
        gtag("config", GA4_ID, {
          ...page,
          ...context.campaign,
          send_page_view: false,
          allow_google_signals: false,
          allow_ad_personalization_signals: false,
          cookie_prefix: GA_COOKIE_PREFIX,
          cookie_domain: "none",
          cookie_path: "/",
          cookie_expires: 180 * 86400,
          cookie_update: false,
        });
        win[gaDisableKey] = false;
      }
      gtag("event", "page_view", { ...page, ...context.campaign, ...fields(context), send_to: GA4_ID });
    } else {
      const fbq = win.fbq!;
      if (!initialized) {
        fbq("set", "autoConfig", false, META_ID);
        fbq("consent", "grant");
        fbq("init", META_ID);
      }
      fbq("trackSingle", META_ID, "PageView", fields(context));
      if (context.page.profile) fbq("trackSingle", META_ID, "ViewContent", fields(context));
    }
    initialized = true;
  }
  function event(context: Context, action: Action) {
    if (!initialized || !win) return;
    const { name, ...params } = action;
    if (provider === "ga4") {
      win.gtag!("event", name, { ...pageData(context), ...fields(context), ...params, send_to: GA4_ID });
    } else if (name !== "convocation_step") {
      win.fbq!("trackSingleCustom", META_ID, metaEvents[name], { ...fields(context), ...params });
    }
  }
  return { load, stop, view, event };
}
