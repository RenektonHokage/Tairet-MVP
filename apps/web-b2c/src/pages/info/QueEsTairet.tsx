import { Link } from "react-router-dom";
import InfoPageLayout from "@/components/layout/InfoPageLayout";

export default function QueEsTairet() {
  return <InfoPageLayout page="about" title="Salir, con la información a mano." subtitle="TAIRET conecta a quienes buscan dónde salir con bares, discotecas y organizadores de eventos de Paraguay.">
    <section className="r4-prose-band"><h2>Para quienes salen.</h2><div>
      <p>Estamos preparando el catálogo de Asunción. Mientras tanto, podés consultar las fiestas, lugares y fechas de la guía histórica de Halloween 2026.</p>
      <Link to="/halloween">Ver la guía de Halloween</Link>
    </div></section>
    <section className="r4-prose-band"><h2>Para quienes los reciben.</h2><div>
      <p>Los locales y organizadores aportan los datos y el material de sus propuestas. El equipo coordina con cada uno la publicación y las herramientas disponibles.</p>
      <Link to="/para-locales/publica-tu-local">Conocer la propuesta para locales</Link>
    </div></section>
  </InfoPageLayout>;
}
