import { Link } from "react-router-dom";
import InfoPageLayout from "@/components/layout/InfoPageLayout";

const options = [
  ["Bares", "/para-locales/bares", "Perfil del bar, reservas y métricas."],
  ["Discotecas", "/para-locales/discotecas", "Entradas, mesas y actividad del local."],
  ["Organizadores", "/para-locales/organizadores", "Publicación de eventos y canales de acceso."],
];

export default function PublicaTuLocal() {
  return <InfoPageLayout page="venues" title="Para cada tipo de local." subtitle="Conocé la propuesta para tu bar, discoteca o evento. La incorporación se coordina con el equipo.">
    <div className="r4-feature-rail">{options.map(([name, path, description]) =>
      <article className="r4-feature" key={path}><h2><Link to={path}>{name}</Link></h2><p>{description}</p></article>)}</div>
    <Link className="tf-btn" to="/para-locales/solicitud">Sumar mi local</Link>
  </InfoPageLayout>;
}
