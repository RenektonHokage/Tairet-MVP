import { Link } from "react-router-dom";
import InfoPageLayout from "@/components/layout/InfoPageLayout";

export default function Cookies() {
  return <InfoPageLayout title="Cookies." subtitle="Tus preferencias del navegador y el control del contenido externo.">
    <section className="r4-prose-band"><h2>Tus preferencias.</h2><div>
      <p>TAIRET recuerda tu elección en este navegador. Podés decidir por separado si permitís contenido externo y analítica opcional.</p>
      <button className="tf-btn" data-r4-preferences type="button">Configurar cookies</button>
    </div></section>
    <section className="r4-prose-band"><h2>Qué controla cada opción.</h2><div>
      <p>Las preferencias necesarias recuerdan tus elecciones. El permiso de contenido externo habilita los videos o mapas integrados que lo requieran. Estos proveedores pueden recibir datos técnicos, como tu dirección IP.</p>
      <p>La elección de analítica se guarda por separado. Este panel no habilita publicidad ni autoriza comunicaciones promocionales.</p>
      <Link to="/legal/politica-privacidad">Política de privacidad</Link>
    </div></section>
  </InfoPageLayout>;
}
