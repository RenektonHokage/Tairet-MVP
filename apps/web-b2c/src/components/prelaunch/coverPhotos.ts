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
