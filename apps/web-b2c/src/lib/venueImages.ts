import widths from "./venuePreviewWidths.json";

const previews: Record<string, number[]> = widths;

/** Only content-addressed originals with an actual local rendition get a srcset. */
export function venueSrcSet(src?: string | null) {
  const hash = src?.match(/\/locales\/[a-z0-9-]+\/[^/?#]+-([a-f0-9]{12})\.(?:jpe?g|webp|png|avif)$/i)?.[1];
  if (!hash || !previews[hash]) return undefined;
  const [originalWidth, ...sizes] = previews[hash];
  return [...sizes.map(width => `/venue-previews/${hash}-${width}.webp ${width}w`), `${src} ${originalWidth}w`].join(", ");
}

export function retryVenueOriginal(image: HTMLImageElement) {
  if (!image.srcset || !image.currentSrc.includes("/venue-previews/")) return false;
  image.removeAttribute("srcset");
  return true;
}
