import { Link } from "react-router-dom";
import InfoPageLayout from "@/components/layout/InfoPageLayout";

export default function ComoFunciona() {
  return <InfoPageLayout page="how" title="De encontrar una fiesta a decidir tu salida." subtitle="Explorá los locales, sus promociones y los eventos publicados en TAIRET.">
    <section className="r4-prose-band"><h2>Revisá la información de la fecha.</h2><div>
      <p>En la ficha de cada evento encontrás el lugar, la fecha y las condiciones de acceso publicadas por su organizador.</p>
      <Link to="/eventos">Ver eventos</Link>
    </div></section>
    <section className="r4-prose-band"><h2>Conversá con el equipo.</h2><div>
      <p>Si gestionás un local o evento, completá los datos básicos y revisá el mensaje. WhatsApp se abre con la consulta preparada para que confirmes el envío.</p>
      <Link to="/para-locales/solicitud">Sumar mi local</Link>
    </div></section>
    <Link className="tf-btn secondary" to="/sobre/preguntas-frecuentes">Ir a Ayuda</Link>
    <p><Link to="/halloween">Archivo de Halloween 2026</Link></p>
  </InfoPageLayout>;
}
