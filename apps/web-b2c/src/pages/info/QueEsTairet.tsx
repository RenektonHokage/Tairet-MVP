import { Link } from "react-router-dom";
import InfoPageLayout from "@/components/layout/InfoPageLayout";

export default function QueEsTairet() {
  return <InfoPageLayout page="about" title="Salir, con la información a mano." subtitle="TAIRET conecta a quienes buscan dónde salir con bares, discotecas y organizadores de eventos de Paraguay.">
    <section className="r4-prose-band"><h2>Para quienes salen.</h2><div>
      <p>En el catálogo de Asunción podés explorar bares y discotecas, ver sus horarios y ubicaciones, y consultar las promociones de cada local.</p>
      <Link to="/asuncion">Explorar Asunción</Link>
    </div></section>
    <section className="r4-prose-band"><h2>Para quienes los reciben.</h2><div>
      <p>Los locales y organizadores aportan los datos y el material de sus propuestas. El equipo coordina con cada uno la publicación y las herramientas disponibles.</p>
      <Link to="/para-locales/publica-tu-local">Conocer la propuesta para locales</Link>
    </div></section>
  </InfoPageLayout>;
}
