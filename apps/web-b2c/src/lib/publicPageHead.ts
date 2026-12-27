import { publicSchemas, schemaIds, socialImage, type PublicSeo } from "./publicSeo";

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

  const blocks = publicSchemas(page);
  for (const id of Object.values(schemaIds)) {
    if (!blocks.some(([key]) => key === id)) document.getElementById(id)?.remove();
  }
  for (const [id, schema] of blocks) {
    let script = document.getElementById(id);
    if (!script) {
      script = document.createElement("script");
      script.id = id;
      script.setAttribute("type", "application/ld+json");
      // A category can already have a trail when its first profile opens.
      document.head.insertBefore(script, document.getElementById(schemaIds.trail));
    }
    const json = JSON.stringify(schema);
    if (script.textContent !== json) script.textContent = json;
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
