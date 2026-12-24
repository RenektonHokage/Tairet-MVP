import type { PartyAction, PublicPage } from "./analyticsCatalog";

type EventPayload = { name: PartyAction["name"]; data: { party_slug: string } };
type View = { type: string; url: string; payload?: EventPayload };
type Packet = { path: string; event?: EventPayload };
const maxPending = 64;
type InsightsWindow = Window & {
  va?: {
    (command: "pageview", page: { path: string; route: string }): void;
    (command: "event", event: EventPayload): void;
  };
  vaq?: [["beforeSend", (view: View) => View | null]];
};

// Use Vercel's hosted Web Analytics script with explicit HashRouter pageviews. Its
// document has no referrer, URL parameters, application forms or history listeners.
export function createVercelPageviews(current: () => PublicPage | "pending" | null, allowEvents: () => boolean) {
  let frame: HTMLIFrameElement | undefined;
  let deliver: ((packet: Packet) => void) | undefined;
  let lastPath = "";
  let pending: Packet[] = [];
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
        let dispatch: Packet | undefined;
        const approved: Packet[] = [];
        win.vaq = [["beforeSend", (view) => {
          if (!allowed() || !dispatch || approved.length >= maxPending ||
              view.url !== location.origin + dispatch.path) return null;
          const { event } = dispatch;
          if (event) {
            if (!allowEvents() || view.type !== "event" || view.payload?.name !== event.name ||
                view.payload.data?.party_slug !== event.data.party_slug) return null;
          } else if (view.type !== "pageview") return null;
          approved.push(dispatch);
          dispatch = undefined;
          return view;
        }]];

        // The official script finishes each request asynchronously. Check permission at
        // dispatch too, and keep application cookies and optional identity traits off the wire.
        const fetchView = win.fetch.bind(win);
        win.fetch = (input, init) => {
          const action = input === "/_vercel/insights/event";
          if (allowed() && (action ? allowEvents() : input === "/_vercel/insights/view") &&
              init?.method === "POST" && typeof init.body === "string") {
            const { o, dp, sv, en, ed } = JSON.parse(init.body);
            const index = approved.findIndex(({ path, event }) => path === dp && (action
              ? event && en === event.name && ed?.party_slug === event.data.party_slug
              : !event));
            if (index >= 0 && o === location.origin + dp && typeof sv === "string" && /^\d+\.\d+\.\d+$/.test(sv)) {
              const [{ event }] = approved.splice(index, 1);
              const body = event ? { o, dp, sv, en, ed: { party_slug: ed.party_slug } } : { o, dp, sv };
              return fetchView(input, {
                ...init, body: JSON.stringify(body), credentials: "omit", referrerPolicy: "no-referrer",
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
          deliver = (packet) => {
            const { path, event } = packet;
            if (!allowed() || (event && !allowEvents())) return;
            dispatch = packet;
            try {
              if (event) win.va!("event", event);
              else win.va!("pageview", { path, route: path });
            } catch {
              fail();
            } finally {
              dispatch = undefined;
            }
          };
          for (const packet of pending) deliver?.(packet);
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
    if (pending.length && !allowEvents()) pending = pending.filter(packet => !packet.event);
    if (failed || page === "pending" || page.path === lastPath) return;
    lastPath = page.path;
    if (deliver) deliver({ path: page.path });
    else {
      // Keep the next view and never replay an action without the view that sets its path.
      if (pending.length >= maxPending) {
        const nextView = pending.findIndex((packet, i) => i > 0 && !packet.event);
        pending = nextView < 0 ? [] : pending.slice(nextView);
      }
      pending.push({ path: page.path });
      if (!frame) start();
    }
  }
  function send({ name, party_slug }: PartyAction) {
    if (failed || !allowEvents()) return;
    const page = current();
    if (!page || page === "pending" || page.path !== lastPath) return;
    const packet = { path: page.path, event: { name, data: { party_slug } } };
    if (deliver) deliver(packet);
    else if (pending.length < maxPending) pending.push(packet);
  }
  return { sync, stop, send };
}
