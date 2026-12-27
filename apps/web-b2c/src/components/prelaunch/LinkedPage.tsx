import { CitySelector } from "../discovery/CitySelector";
import type { linkedPaths } from "./publicPaths";
import type { InquiryPath } from "./LinkedPages";
import { CityView } from "./CityView";
import "./approved-asuncion.css";

type CityPath = Exclude<typeof linkedPaths[number], InquiryPath>;

export default function LinkedPage({ path }: { path: CityPath }) {
  if (path === "/ciudades" || path === "/mapa") return <CitySelector map={path === "/mapa"} />;
  const sanber = path.includes("san-bernardino");
  return <CityView key={sanber ? "sanber" : "asu"} sanber={sanber}
    mapOnly={path.startsWith("/mapa/")} categories={path.endsWith("/categorias")} />;
}
