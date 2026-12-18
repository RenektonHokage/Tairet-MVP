import { CitySelector } from "../discovery/CitySelector";
import type { linkedPaths } from "./publicPaths";
import { PublicLayout } from "./PublicLayout";
import { CityView } from "./CityView";
import { BarOwnerPage, ClubOwnerPage, ContactPage, OrganizerPage } from "./LinkedPages";
import "./approved-asuncion.css";

const linkedPages = {
  "/contacto": { page: "contact", title: "Contacto", View: ContactPage },
  "/para-locales/bares": { page: "venue-bar", title: "Para bares", View: BarOwnerPage },
  "/para-locales/discotecas": { page: "venue-club", title: "Para discotecas", View: ClubOwnerPage },
  "/para-locales/organizadores": { page: "organizers", title: "Para organizadores", View: OrganizerPage },
} as const;

export default function LinkedPage({ path }: { path: typeof linkedPaths[number] }) {
  if (path === "/ciudades" || path === "/mapa") return <CitySelector map={path === "/mapa"} />;
  if (path === "/asuncion" || path === "/asuncion/categorias" || path === "/san-bernardino" ||
      path === "/san-bernardino/categorias" || path === "/mapa/asuncion" || path === "/mapa/san-bernardino") {
    return <CityView key={path.includes("san-bernardino")?"sanber":"asu"} sanber={path.includes("san-bernardino")}
      mapOnly={path.startsWith("/mapa/")} categories={path.endsWith("/categorias")} />;
  }
  const { View, page, title } = linkedPages[path];
  return <PublicLayout page={page} title={title}><View /></PublicLayout>;
}
