import type { PublicPage } from "./analyticsCatalog";

type View = { type: string; url: string };
type InsightsWindow = Window & {
  va?: (command: "pageview", page: { path: string; route: string }) => void;
  vaq?: [["beforeSend", (view: View) => View | null]];
};

// Use Vercel's hosted Web Analytics script with explicit HashRouter pageviews. Its
// document has no referrer, URL parameters, application forms or history listeners.
export function createVercelPageviews(current: () => PublicPage | "pending" | null) {
  let frame: HTMLIFrameElement | undefined;
  let deliver: ((path: string) => void) | undefined;
  let lastPath = "";
  let pending: string[] = [];
  let failed = false;

  function stop() {
    if (frame) {
      frame.onload = null;
      frame.remove();
    }
    frame = undefined;
    deliver = undefined;
    lastPath = "";
    pending = [];
  }

  function start() {
    const el = document.createElement("iframe");
    frame = el;
    el.hidden = true;
    el.tabIndex = -1;
    el.setAttribute("aria-hidden", "true");
    el.title = "Vercel Web Analytics";
    el.referrerPolicy = "no-referrer";
    el.src = "/tairet-measurement.html";
    const allowed = () => frame === el && current() !== null;
    const fail = () => {
      if (frame !== el) return;
      failed = true;
      stop();
    };
    el.onerror = fail;
    el.onload = () => {
      if (!allowed()) return;
      try {
        const win = el.contentWindow as InsightsWindow | null;
        if (!win || win.location.href !== el.src || win.document.referrer) return fail();
        let dispatchPath = "";
        const approved = new Map<string, number>();
        win.vaq = [["beforeSend", (view) => {
          if (!allowed() || !dispatchPath || view.type !== "pageview" || view.url !== location.origin + dispatchPath)
            return null;
          approved.set(view.url, (approved.get(view.url) ?? 0) + 1);
          return view;
        }]];

        // The official script finishes each request asynchronously. Check permission at
        // dispatch too, and keep application cookies and optional identity traits off the wire.
        const fetchView = win.fetch.bind(win);
        win.fetch = (input, init) => {
          if (allowed() && input === "/_vercel/insights/view" && init?.method === "POST" && typeof init.body === "string") {
            const { o, dp, sv } = JSON.parse(init.body);
            const remaining = approved.get(o);
            if (remaining && o === location.origin + dp && typeof sv === "string" && /^\d+\.\d+\.\d+$/.test(sv)) {
              if (remaining === 1) approved.delete(o);
              else approved.set(o, remaining - 1);
              return fetchView(input, {
                ...init, body: JSON.stringify({ o, dp, sv }), credentials: "omit", referrerPolicy: "no-referrer",
              });
            }
          }
          return Promise.reject(new Error("Web Analytics view excluded"));
        };
        const script = win.document.createElement("script");
        script.async = true;
        script.referrerPolicy = "no-referrer";
        script.dataset.disableAutoTrack = "1";
        script.src = "/_vercel/insights/script.js";
        script.onerror = fail;
        script.onload = () => {
          if (!allowed() || typeof win.va !== "function") return fail();
          deliver = (path) => {
            dispatchPath = path;
            try {
              win.va!("pageview", { path, route: path });
            } catch {
              fail();
            } finally {
              dispatchPath = "";
            }
          };
          for (const path of pending) deliver?.(path);
          pending = [];
        };
        win.document.head.append(script);
      } catch {
        fail();
      }
    };
    const attach = () => { if (allowed()) document.body.append(el); };
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(attach, { timeout: 1200 });
    else window.setTimeout(attach, 0);
  }

  function sync() {
    const page = current();
    if (!page) return stop();
    if (failed || page === "pending" || page.path === lastPath) return;
    lastPath = page.path;
    if (deliver) deliver(page.path);
    else {
      if (pending.length < 32) pending.push(page.path);
      if (!frame) start();
    }
  }
  return { sync, stop };
}
