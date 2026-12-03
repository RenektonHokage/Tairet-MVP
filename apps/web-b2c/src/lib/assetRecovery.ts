import { canonicalPath, publicLocation } from "../components/prelaunch/analyticsCatalog";
import { resolvePublicEntry, venuePath } from "../components/prelaunch/publicPaths";

const catalogs = new Set([
  "/inicio", "/asuncion", "/asuncion/categorias", "/asuncion/bares", "/asuncion/discotecas",
  "/bares", "/discotecas", "/explorar", "/mapa", "/eventos",
]);
const reloadKey = "tairet-b2c-asset-reload";
let pending = false;
let probe: Promise<string | null> | undefined;

function mayReload() {
  const url = new URL(location.href);
  const physical = canonicalPath(url.pathname.replace(/\/index\.html$/, "/"));
  if (!catalogs.has(physical) && !venuePath.test(physical)) return false;
  // Apply the same rules for bookmarks, fragments and callback parameters as the public site.
  const bookmark = resolvePublicEntry(url);
  const route = publicLocation(bookmark ? new URL(bookmark, url.origin) : url)?.path;
  if (!route || (!catalogs.has(route) && !venuePath.test(route))) return false;

  // During a lazy transition the URL can already be public while the old checkout is still visible.
  if (document.querySelector('dialog[open], [role="dialog"], [contenteditable="true"], input:focus, textarea:focus, select:focus, input[type="search"][placeholder]:not(:placeholder-shown)')) return false;
  const page = document.querySelector<HTMLElement>("[data-app-page]");
  if (!page) return catalogs.has(route) && !!document.getElementById("app-startup");
  if (page.hasAttribute("data-preserve-session")) return false;
  const rendered = canonicalPath(page.dataset.appPage!);
  if (venuePath.test(route) && rendered !== route) return false;
  return catalogs.has(rendered) || (venuePath.test(rendered) &&
    !!page.querySelector("[data-informational-profile], [data-route-load-error]"));
}

function entryFile(root: ParentNode) {
  const src = root.querySelector('script[type="module"][src^="/assets/index-"]')?.getAttribute("src");
  return src && /^\/assets\/index-[\w-]+\.js$/.test(src) ? src : null;
}

async function publishedEntry() {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch("/", {
      cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
      signal: controller.signal,
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) return null;
    // A template is inert. None of the new document's scripts or resources are mounted.
    const template = document.createElement("template");
    template.innerHTML = await response.text();
    return entryFile(template.content);
  } finally {
    window.clearTimeout(timeout);
  }
}

function reserveReload(target: string) {
  const last = JSON.parse(sessionStorage.getItem(reloadKey) ?? "null");
  const now = Date.now();
  if (last && (last.target === target || now - last.at < 60_000)) return false;
  const stamp = JSON.stringify({ target, at: now });
  sessionStorage.setItem(reloadKey, stamp);
  return sessionStorage.getItem(reloadKey) === stamp;
}

export async function recoverAssetsIfSafe() {
  if (!pending || !mayReload()) return;
  const here = location.href;
  try {
    const running = entryFile(document);
    if (!running) return;
    probe ??= publishedEntry().finally(() => { probe = undefined; });
    const published = await probe;
    if (!pending || location.href !== here || !mayReload()) return;
    pending = false;
    if (published && published !== running && reserveReload(published)) location.reload();
  } catch {
    // Offline, unavailable storage or an unreadable release: keep manual retry and navigation.
    if (location.href === here && mayReload()) pending = false;
  }
}

export function watchAssetFailures() {
  if (import.meta.env.PROD) window.addEventListener("vite:preloadError", () => {
    // Let Vite reject the original import so its nearest React boundary can render immediately.
    pending = true;
    void recoverAssetsIfSafe();
  });
}
