import compactPoster from "./convocatoria-movil.webp";
import desktopPoster from "./convocatoria.webp";
import { guideArchived } from "../../lib/publicSeo";

export const artworkPoster = () =>
  matchMedia("(max-width: 600px)").matches ? compactPoster : desktopPoster;

let cover: HTMLImageElement | undefined;

// Start only on navigation to the guide. The video uses the same URL as its poster.
export function prepareGuidePoster() {
  if (guideArchived) return;
  const src = artworkPoster();
  if (!cover || cover.getAttribute("src") !== src || (cover.complete && !cover.naturalWidth)) {
    cover = new Image();
    cover.fetchPriority = "high";
    cover.src = src;
  }
  return cover;
}
