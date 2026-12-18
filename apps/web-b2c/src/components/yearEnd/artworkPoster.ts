import compactPoster from "./convocatoria-movil.webp";
import desktopPoster from "./convocatoria.webp";

export const artworkPoster = () =>
  matchMedia("(max-width: 600px)").matches ? compactPoster : desktopPoster;

let cover: HTMLImageElement | undefined;

// Start only on navigation to the guide. The video uses the same URL as its poster.
export function prepareGuidePoster() {
  const src = artworkPoster();
  if (!cover || cover.getAttribute("src") !== src || (cover.complete && !cover.naturalWidth)) {
    cover = new Image();
    cover.fetchPriority = "high";
    cover.src = src;
  }
  return cover;
}
