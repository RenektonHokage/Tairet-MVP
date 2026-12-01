// Adapted from B3. One consent gate, bounded queue and canonical-view key per provider.
import type { Action, PublicPage } from "./analyticsCatalog";
import type { Context, createTransport } from "./analyticsTransport";
export function createAnalytics(
  transport: ReturnType<typeof createTransport>,
  current: () => PublicPage | "pending" | null,
  entry: () => Pick<Context, "referrer" | "campaign">,
) {
  let state: "idle" | "loading" | "ready" | "failed" = "idle";
  let epoch = 0,
    route = "",
    lastView = "";
  let firstView = true;
  let pending: Action[] = [];
  let context: Context | undefined;
  function stop() {
    epoch++;
    pending = [];
    route = "";
    lastView = "";
    context = undefined;
    if (state === "idle") return;
    if (state !== "failed") state = "idle";
    try {
      transport.stop();
    } catch {
      /* The optional SDK must never interrupt the app. */
    }
  }
  function fail() {
    state = "failed";
    stop();
  }
  function sync() {
    const page = current();
    if (page === "pending") {
      route = "";
      context = undefined;
      pending = [];
      return;
    }
    if (!page) {
      if (route || state === "loading" || state === "ready") stop();
      return;
    }
    if (state === "failed") return;
    if (page.path !== route || !context) {
      pending = [];
      context = {
        page,
        ...(firstView
          ? entry()
          : { referrer: lastView ? location.origin + "/#" + lastView : "", campaign: {} }),
      };
      route = page.path;
    }
    try {
      if (state === "ready" && lastView !== route) {
        lastView = route;
        transport.view(context);
        firstView = false;
      } else if (state === "idle") {
        state = "loading";
        const started = ++epoch;
        transport.load(
          page,
          () => {
            if (epoch !== started || state !== "loading") return;
            state = "ready";
            sync(); // Recheck consent, route and identity after the asynchronous load.
            if (epoch !== started || !context) return;
            const queued = pending;
            pending = [];
            for (const event of queued) send(event);
          },
          () => {
            if (epoch === started) fail();
          },
        );
      }
    } catch {
      fail();
    }
  }
  function send(action: Action) {
    sync();
    if (!context) return;
    if (state === "loading" && pending.length < 20) pending.push(action);
    if (state === "ready") {
      try {
        transport.event(context, action);
      } catch {
        fail();
      }
    }
  }
  return { sync, send, stop };
}
