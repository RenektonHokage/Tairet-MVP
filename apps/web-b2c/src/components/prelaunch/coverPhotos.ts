import homeOriginal from "../../assets/prelaunch/scene-discoteca.webp";
import homeWide from "../../assets/prelaunch/responsive/scene-discoteca.avif";
import homePortrait from "../../assets/prelaunch/responsive/scene-discoteca-movil.avif";
import cityOriginal from "../../assets/prelaunch/asuncion-noche.webp";
import cityWide from "../../assets/prelaunch/responsive/asuncion-noche.avif";
import cityCompact from "../../assets/prelaunch/responsive/asuncion-noche-movil.avif";

export const homeCover = {
  wide: homeWide, compact: homePortrait, original: homeOriginal,
  media: "(max-width: 560px) and (orientation: portrait)",
};
export const cityCover = {
  wide: cityWide, compact: cityCompact, original: cityOriginal,
  media: "(max-width: 560px)",
};

export function preloadEntryCover(hash: string) {
  const path = hash.slice(1).split(/[?#]/, 1)[0].replace(/\/$/, "");
  const cover = path === "" || path === "/inicio" ? homeCover : path === "/asuncion" ? cityCover : undefined;
  if (!cover) return;

  // Use the same native format selection as the rendered picture while its route loads.
  const picture = document.createElement("picture");
  const compact = document.createElement("source");
  compact.type = "image/avif";
  compact.media = cover.media;
  compact.srcset = cover.compact;
  const wide = document.createElement("source");
  wide.type = "image/avif";
  wide.srcset = cover.wide;
  const image = new Image();
  image.fetchPriority = "high";
  picture.append(compact, wide, image);
  image.src = cover.original;
}
