import widths from "./venuePreviewWidths.json";
import iconHashes from "./venueLogoIcons.json";
import posterDimensions from "./venuePromoDimensions.json";

const previews: Record<string, number[]> = widths;
const icons: Record<string, string> = iconHashes;
const posterSizes: Record<string, number[]> = posterDimensions;

function venueImageHash(src?: string | null) {
  return src?.match(/\/locales\/[a-z0-9-]+\/[^/?#]+-([a-f0-9]{12})\.(?:jpe?g|webp|png|avif)$/i)?.[1];
}

// Framing belongs to the original photo. Replacing it resets the crop automatically.
const framing: Record<string, { position?: string; preview?: boolean }> = {
  "902a0d363076": { position: "center 35%" }, // PuraPinta entrance sign
  "86b15d0dd4ed": { position: "center 81%" }, // garden
  "514545ba6b30": { position: "center 96%" }, // beer
  "2ca1edd9d7b9": { position: "center 8%" }, // Kessel bar sign
  "479f1bf24932": { position: "center 75%" }, // glass
  "3e688dc26480": { position: "center 34%" }, // Villa Aurora patio
  "2e7e8a889741": { position: "center 15%" }, // cocktail
  "d6d56f10ebe1": { preview: true }, // HETŪ toast fits the landscape tile
};

export function venueFraming(src: string) {
  const hash = venueImageHash(src);
  return hash ? framing[hash] : undefined;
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
