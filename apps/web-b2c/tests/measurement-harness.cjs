// QA-only network fixture. No browser request is ever continued to the Internet.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const QA = "https://tairet-qa.test";
const KEY = "tairet-privacy-v1";
const google = "G-L5DRMC7Z1F",
  meta = "943439322075982";
const aBar = { id: "00000000-0000-4000-a000-000000000001", type: "bar", slug: "bar-uno", name: "Bar Uno" };
const venues = [
  aBar,
  { ...aBar, id: "00000000-0000-4000-a000-000000000002", slug: "bar-dos", name: "Bar Dos" },
  { ...aBar, id: "00000000-0000-4000-a000-000000000003", type: "club", slug: "club-uno", name: "Club Uno" },
].map((v) => ({
  ...v,
  commercial_mode: v.slug === "bar-dos" ? "affiliated_active" : "informational",
  is_published: true,
  city: "Asunción",
  location: "Centro",
  address: "Dirección QA",
  latitude: -25.29,
  longitude: -57.61,
  attributes: [],
  additional_info: [],
  hours: [],
  gallery: [],
  opening_hours:
    v.slug === "bar-dos"
      ? {
          version: 1,
          timezone: "America/Asuncion",
          days: Object.fromEntries(
            ["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((day) => [
              day,
              { closed: false, ranges: [{ start: "18:00", end: "02:00" }] },
            ]),
          ),
        }
      : null,
  min_age: 18,
  phone: "+595991000111",
  whatsapp: "+595991000111",
  promotions: [{ id: "00000000-0000-4000-a000-000000000004", title: "Promo QA" }],
}));

// B3.1 ga4-audit: decode both URL parameters and newline-batched POST events before auditing.
function payloads(url, body) {
  const common = Object.fromEntries(new URL(url).searchParams);
  return (body || "")
    .split(/\r?\n/)
    .filter((v, i) => v || !i)
    .map((row) => ({ ...common, ...Object.fromEntries(new URLSearchParams(row)) }));
}
function decoded(raw) {
  let text = raw;
  for (let i = 0; i < 3; i++) {
    try {
      text = decodeURIComponent(text);
    } catch {
      break;
    }
  }
  return text;
}
const unsafe =
  /QA_PRIVATE|qa\.private|595991000111|QA_ACCESS|QA_ORDER|QA_REF|QA_AD_ID|wa\.me\/|mailto:|privado@|\/access\/checkin|\/auth\/login|\/payments\/access/i;
async function harness(
  browser,
  {
    dist,
    assets,
    choice,
    block = false,
    delay = 0,
    pixelConfigDelay = 0,
    referrer = "",
    origin = QA,
    pixelFixture = false,
    holdEvents = false,
  },
) {
  dist = path.resolve(dist);
  const context = await browser.newContext({
    serviceWorkers: "block",
    reducedMotion: "reduce",
    viewport: { width: 1280, height: 900 },
  });
  const records = [],
    own = [],
    unexpected = [],
    missing = [],
    errors = [];
  // Seed storage only on the very first visit. Other tabs and reloads read real browser storage.
  await context.addInitScript(
    ({ key, choice, origin }) => {
      if (window === top && location.origin === origin && !localStorage.getItem("qa-seeded")) {
        localStorage.setItem("qa-seeded", "1");
        if (choice) localStorage.setItem(key, JSON.stringify(choice));
      }
    },
    { key: KEY, choice, origin },
  );
  if (context.routeWebSocket) await context.routeWebSocket("**/*", (ws) => ws.close());
  await context.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      body = req.postData() || "",
      headers = req.headers();
    const empty = () =>
      route.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, body: "" });
    const asset = (name, type) => {
      const file = path.join(assets, name);
      if (!fs.existsSync(file)) {
        missing.push(name);
        return route.abort();
      }
      return route.fulfill({
        path: file,
        contentType: type,
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    };
    if (url.origin === origin) {
      // Other provider suites keep the optional Web Analytics script blocked.
      if (url.pathname.startsWith("/_vercel/insights/")) return route.abort();
      if (holdEvents && /\/Eventos-[^/]+\.js$/.test(url.pathname))
        await new Promise((resolve) => setTimeout(resolve, 1300));
      if (url.pathname.startsWith("/api/")) {
        const endpoint = url.pathname.slice(4);
        if (req.method() === "POST") {
          own.push({ endpoint, data: JSON.parse(body || "{}") });
          return route.fulfill({ json: { ok: true } });
        }
        if (endpoint === "/public/locals") return route.fulfill({ json: venues });
        if (endpoint.startsWith("/public/locals/by-slug/")) {
          const venue = venues.find((v) => v.slug === endpoint.split("/").pop());
          return route.fulfill(venue ? { json: venue } : { status: 404, json: { error: "unknown" } });
        }
        if (endpoint === "/reviews") return route.fulfill({ json: { items: [], total: 0, average: 0 } });
        return route.fulfill({ status: 200, json: [] });
      }
      const file = path.resolve(dist, "." + url.pathname);
      assert(file === dist || file.startsWith(dist + path.sep));
      return route.fulfill({
        path: fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(dist, "index.html"),
      });
    }
    if (url.hostname === "wa.me" || (url.hostname === "www.google.com" && url.pathname.startsWith("/maps"))) {
      return route.fulfill({ contentType: "text/html", body: "<title>QA</title>" });
    }
    const host = url.hostname;
    const vendor =
      /(^|\.)google-analytics\.com$/.test(host) ||
      /(^|\.)googletagmanager\.com$/.test(host) ||
      host === "analytics.google.com"
        ? "ga4"
        : /(^|\.)(facebook\.com|facebook\.net)$/.test(host)
          ? "meta"
          : null;
    if (!vendor) {
      unexpected.push(host + url.pathname);
      return route.abort();
    }
    let topUrl = "";
    try {
      topUrl = req.frame().page().url();
    } catch {
      /* navigation request */
    }
    const rec = {
      vendor,
      path: url.pathname,
      url: req.url(),
      body,
      referer: (vendor === "meta" ? await req.headerValue("referer") : headers.referer) || "",
      topUrl,
      time: Date.now(),
    };
    records.push(rec);
    if (
      (host === "www.googletagmanager.com" &&
        url.pathname === "/gtag/js" &&
        url.searchParams.get("id") === google) ||
      (host === "connect.facebook.net" && url.pathname === "/en_US/fbevents.js")
    ) {
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      if (block) return route.abort();
      if (vendor === "meta" && pixelFixture)
        return route.fulfill({
          contentType: "text/javascript",
          body: `
        window.qaPixel = [];
        window.fbq.callMethod = (...args) => {
          window.qaPixel.push(args);
          if (args[0] === "init") {
            const config = document.createElement("script");
            config.src = "https://connect.facebook.net/signals/config/" + args[1];
            document.head.append(config);
          }
        };
        for (const args of window.fbq.queue.splice(0)) window.fbq.callMethod(...args);`,
        });
      return asset(vendor === "ga4" ? "google-sdk.js" : "meta-sdk.js", "text/javascript");
    }
    if (host === "connect.facebook.net" && url.pathname === "/signals/config/" + meta) {
      if (pixelConfigDelay) await new Promise((resolve) => setTimeout(resolve, pixelConfigDelay));
      if (pixelFixture) return route.fulfill({ contentType: "text/javascript", body: "/* local Pixel fixture */" });
      return asset("meta-config.js", "text/javascript");
    }
    if (host === "connect.facebook.net" && /^\/signals\/plugins\/[a-z0-9_-]+$/i.test(url.pathname))
      return asset("plugin-" + path.basename(url.pathname) + ".js", "text/javascript");
    // Official tags also send diagnostics. Their payloads, referer and top-level route
    // are audited with all other captured requests. They are not counted as events.
    if (host === "www.googletagmanager.com" && url.pathname === "/td") return empty();
    if (host === "connect.facebook.net" && /^\/+log\/error$/.test(url.pathname)) return empty();
    if (
      (vendor === "ga4" && (/\/g\/collect$/.test(url.pathname) || url.pathname === "/a")) ||
      (vendor === "meta" && (url.pathname === "/tr/" || url.pathname === "/tr"))
    )
      return empty();
    unexpected.push(host + url.pathname);
    return route.abort();
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  function hits(provider) {
    return records
      .filter((r) => r.vendor === provider && (r.path.endsWith("/g/collect") || /^\/tr\/?$/.test(r.path)))
      .flatMap((r) => payloads(r.url, r.body));
  }
  async function go(route) {
    await page.goto(origin + "/#" + route);
    await page.locator("main").first().waitFor();
  }
  async function visit(url) {
    await page.goto(url, referrer ? { referer: referrer } : {});
    await page.locator("main").first().waitFor();
  }
  async function queues() {
    const out = [];
    for (const frame of page.frames().slice(1)) {
      try {
        out.push(
          await frame.evaluate(() =>
            JSON.stringify([window.dataLayer || [], window.fbq?.queue || [], window.qaPixel || []], (k, v) =>
              v instanceof Node ? "[DOM]" : v,
            ),
          ),
        );
      } catch {
        /* frame retired */
      }
    }
    return out;
  }
  return { context, page, go, visit, hits, queues, records, missing, unexpected, errors, own };
}
module.exports = { harness, QA, KEY, unsafe, decoded, venues };
