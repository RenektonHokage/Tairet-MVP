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

export default function LinkedPage({ path }: { path: keyof typeof linkedPages | "/asuncion" | "/asuncion/categorias" | "/mapa" }) {
  if (path === "/asuncion" || path === "/asuncion/categorias" || path === "/mapa") {
    return <CityView mapOnly={path === "/mapa"} categories={path === "/asuncion/categorias"} />;
  }
  const { View, page, title } = linkedPages[path];
  return <PublicLayout page={page} title={title}><View /></PublicLayout>;
}
