// Adapted from B3. One consent gate, bounded queue and canonical-view key per provider.
import type { Action, PartyAction, PublicPage } from "./analyticsCatalog";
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
  const pending: { context: Context; action?: Action | PartyAction }[] = [];
  let context: Context | undefined;
  function stop() {
    epoch++;
    pending.length = 0;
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
  function partyPage(page: PublicPage) {
    return page.key === "year_end_guide" || !!page.partySlug;
  }
  function view(target: Context) {
    if (lastView === target.page.path) return;
    lastView = target.page.path;
    transport.view(target);
    firstView = false;
  }
  function sync() {
    const page = current();
    if (page === "pending") {
      route = "";
      context = undefined;
      return;
    }
    if (!page) {
      if (route || state === "loading" || state === "ready") stop();
      return;
    }
    if (state === "failed") return;
    if (page.path !== route || !context) {
      // A fast guide → party navigation may finish before GA4 loads. Keep only
      // committed holiday activity across public routes, with its original context.
      while (pending.length && !partyPage(pending[pending.length - 1].context.page)) pending.pop();
      const previous = pending.at(-1)?.context.page.path || lastView;
      context = {
        page,
        ...(firstView && !previous
          ? entry()
          : { referrer: previous ? location.origin + "/#" + previous : "", campaign: {} }),
      };
      route = page.path;
    }
    try {
      if (state === "idle") {
        state = "loading";
        const started = ++epoch;
        transport.load(
          page,
          () => {
            if (epoch !== started || state !== "loading") return;
            state = "ready";
            sync(); // Recheck consent, route and identity after the asynchronous load.
          },
          () => {
            if (epoch === started) fail();
          },
        );
      }
      if (state === "loading" && partyPage(page) && pending.length < 20 && pending.at(-1)?.context !== context) {
        pending.push({ context });
      }
      if (state === "ready") {
        for (const item of pending.splice(0)) {
          view(item.context);
          if (item.action) transport.event(item.context, item.action);
        }
        view(context);
      }
    } catch {
      fail();
    }
  }
  function send(action: Action | PartyAction) {
    sync();
    if (!context) return;
    if (state === "loading" && pending.length < 20) pending.push({ context, action });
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
