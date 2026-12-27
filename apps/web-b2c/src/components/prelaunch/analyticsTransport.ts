import {
  GA4_ID,
  GA_COOKIE_PREFIX,
  META_ID,
  metaEvents,
  type Action,
  type PartyAction,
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

function pixelAction(action: Action | PartyAction): action is Extract<Action, { name: keyof typeof metaEvents }> {
  return !("party_slug" in action) && action.name !== "convocation_step" && action.name !== "venue_ticket_click";
}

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
export function createTransport(provider: Provider, pixelAllowed: () => boolean) {
  let frame: HTMLIFrameElement | null = null;
  let win: TagWindow | null = null;
  let replaceLocation: ((data: unknown, unused: string, url?: string | URL | null) => void) | undefined;
  let timer: number | undefined;
  let script: HTMLScriptElement | null = null;
  let initialized = false;
  let removeConfigListeners: (() => void) | undefined;

  function setPage(page: PublicPage) {
    if (!win) return;
    if (win.location.hash !== "#" + page.path) replaceLocation?.(null, "", "/#" + page.path);
    win.document.title = page.title + " — TAIRET";
  }

  function stop() {
    clearTimeout(timer);
    removeConfigListeners?.();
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

  function configurePixel(tag: TagWindow, el: HTMLIFrameElement, ready: () => void, failed: () => void) {
    const expected = "https://connect.facebook.net/signals/config/" + META_ID;
    const onConfig = (event: Event) => {
      const source = event.target as HTMLScriptElement | null;
      if (frame !== el || source?.tagName !== "SCRIPT" || source.src.split("?")[0] !== expected) return;
      removeConfigListeners?.();
      if (!pixelAllowed()) return;
      clearTimeout(timer);
      if (event.type === "error") failed();
      else ready();
    };
    // The SDK installs its per-pixel configuration asynchronously after init.
    tag.document.addEventListener("load", onConfig, true);
    tag.document.addEventListener("error", onConfig, true);
    removeConfigListeners = () => {
      tag.document.removeEventListener("load", onConfig, true);
      tag.document.removeEventListener("error", onConfig, true);
      removeConfigListeners = undefined;
    };
    const fbq = tag.fbq!;
    fbq("set", "autoConfig", false, META_ID);
    fbq("consent", "grant");
    initialized = true;
    fbq("init", META_ID);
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
      if (frame !== el || (!google && !pixelAllowed())) return;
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
          if (google) {
            clearTimeout(timer);
            if (frame === el) ready();
          } else if (frame === el && pixelAllowed()) {
            try {
              configurePixel(tag, el, ready, failed);
            } catch {
              failed();
            }
          }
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
      fbq("trackSingle", META_ID, "PageView", fields(context));
      if (context.page.profile) fbq("trackSingle", META_ID, "ViewContent", fields(context));
    }
    initialized = true;
  }
  function event(context: Context, action: Action | PartyAction) {
    if (!initialized || !win) return;
    const { name, ...params } = action;
    if (provider === "ga4") {
      win.gtag!("event", name, { ...pageData(context), ...fields(context), ...params, send_to: GA4_ID });
    } else if (pixelAction(action)) {
      win.fbq!("trackSingleCustom", META_ID, metaEvents[action.name], { ...fields(context), ...params });
    }
  }
  const transport = { load, stop, view, event };
  if (provider !== "meta") return transport;

  // Before the configuration arrives, fbq applies the current document URL to every
  // queued command. Hold only validated public pages/actions here to preserve their origin.
  type Entry = { page: PublicPage; action?: Action };
  const pending: Entry[] = [];
  let configured = false;
  function deliver(item: Entry) {
    if (!pixelAllowed()) return;
    const context = { page: item.page, referrer: "", campaign: {} };
    if (item.action) {
      setPage(item.page);
      event(context, item.action);
    } else view(context);
  }
  function record(item: Entry) {
    if (configured) deliver(item);
    else if (pending.length < 20) pending.push(item);
  }
  return {
    load(page, accept, failed) {
      load(
        page,
        () => {
          configured = true;
          try {
            for (const item of pending.splice(0)) deliver(item);
          } catch {
            failed();
          }
        },
        failed,
      );
      // Accept public activity from the first rendered view, including while the SDK downloads.
      // The engine invalidates this callback if starting the transport failed synchronously.
      accept();
    },
    stop() {
      configured = false;
      pending.length = 0;
      stop();
    },
    view: ({ page }) => record({ page }),
    event: ({ page }, action) => {
      if (pixelAction(action)) record({ page, action });
    },
  } satisfies typeof transport;
}
