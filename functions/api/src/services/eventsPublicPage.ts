/** The B2C HashRouter owns /evento/:slug. A missing binding or unpublished edition has no public link. */
export function eventPublicPageUrl(slug: string | null, status: string, origin: string | undefined): string | null {
  if (status !== "published" || !slug?.trim() || !origin?.trim()) return null;
  try {
    const url = new URL(origin);
    const loopback = ["127.0.0.1","localhost","[::1]"].includes(url.hostname);
    if (!(url.protocol === "https:" || (loopback && url.protocol === "http:")) ||
        url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
    return url.origin + "/#/evento/" + encodeURIComponent(slug);
  } catch { return null; }
}
