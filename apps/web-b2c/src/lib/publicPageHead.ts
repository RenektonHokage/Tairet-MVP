import { socialImage, venueSchema, type PublicSeo } from "./publicSeo";

export function updatePageHead(page?: PublicSeo) {
  document.title = page?.title ?? "TAIRET";
  function meta(attribute: "name" | "property", key: string, value?: string) {
    let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
    if (!value) {
      element?.remove();
      return;
    }
    if (!element) {
      element = document.createElement("meta");
      element.setAttribute(attribute, key);
      document.head.append(element);
    }
    element.content = value;
  }
  meta("name", "description", page?.description);
  meta("name", "robots", page?.archived ? "noindex, follow" : undefined);
  meta("property", "og:title", page?.title);
  meta("property", "og:description", page?.description);
  meta("property", "og:url", page?.canonical);
  meta("name", "twitter:title", page?.title);
  meta("name", "twitter:description", page?.description);
  for (const [key, value] of Object.entries(socialImage(page))) {
    meta(key.startsWith("og:") ? "property" : "name", key, value);
  }

  const schema = page?.archived ? undefined : page?.holiday?.schema ?? venueSchema(page);
  const key = page?.holiday ? "tairet-event-schema" : "tairet-venue-schema";
  document.getElementById(page?.holiday ? "tairet-venue-schema" : "tairet-event-schema")?.remove();
  let script = document.getElementById(key);
  if (!schema) script?.remove();
  else {
    if (!script) {
      script = document.createElement("script");
      script.id = key;
      script.setAttribute("type", "application/ld+json");
      document.head.append(script);
    }
    script.textContent = JSON.stringify(schema);
  }

  let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (page) {
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.append(canonical);
    }
    canonical.href = page.canonical;
  } else {
    canonical?.remove();
  }
}
