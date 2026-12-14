import widths from "./venuePreviewWidths.json";
import iconHashes from "./venueLogoIcons.json";
import posterDimensions from "./venuePromoDimensions.json";

const previews: Record<string, number[]> = widths;
const icons: Record<string, string> = iconHashes;
const posterSizes: Record<string, number[]> = posterDimensions;

function venueImageHash(src?: string | null) {
  return src?.match(/\/locales\/[a-z0-9-]+\/[^/?#]+-([a-f0-9]{12})\.(?:jpe?g|webp|png|avif)$/i)?.[1];
}

export function venuePosterSize(src?: string | null) {
  const hash = venueImageHash(src);
  return hash ? posterSizes[hash] : undefined;
}

/** A venue cover may be a photo. Only use a registered logo for small brand marks. */
export function venueLogoUrl(src?: string | null) {
  const hash = venueImageHash(src);
  const icon = hash && icons[hash];
  return icon ? `/venue-previews/${icon}-icon.webp` : undefined;
}

/** Only content-addressed originals with an actual local rendition get a srcset. */
export function venueSrcSet(src?: string | null, crop?: "square") {
  const logo = crop === "square" && venueLogoUrl(src);
  if (logo) return `${logo} 192w`;
  const hash = venueImageHash(src);
  if (!hash) return undefined;
  if (!previews[hash]) return undefined;
  const [originalWidth, ...sizes] = previews[hash];
  return [...sizes.map(width => `/venue-previews/${hash}-${width}.webp ${width}w`), `${src} ${originalWidth}w`].join(", ");
}

export function retryVenueOriginal(image: HTMLImageElement) {
  if (!image.srcset || !image.currentSrc.includes("/venue-previews/")) return false;
  image.removeAttribute("srcset");
  return true;
}
