import { Link } from "react-router-dom";
import InfoPageLayout from "@/components/layout/InfoPageLayout";

export default function Cookies() {
  return <InfoPageLayout title="Cookies." subtitle="Elegí qué permitís en este navegador.">
    <section className="r4-prose-band"><h2>Tus preferencias.</h2><div>
      <p>TAIRET recuerda tu elección durante 180 días. Podés cambiarla en cualquier momento y elegir por separado contenido externo, estadísticas y publicidad.</p>
      <button className="tf-btn" data-r4-preferences type="button">Configurar cookies</button>
    </div></section>
    <section className="r4-prose-band"><h2>Qué controla cada opción.</h2><div>
      <p>Las preferencias necesarias recuerdan tus elecciones. El permiso de contenido externo habilita los videos o mapas integrados que lo requieran. Estos proveedores pueden recibir datos técnicos, como tu dirección IP.</p>
      <p>Estadísticas permite las métricas propias de TAIRET y las de Google Analytics 4, que usa identificadores del navegador para medir visitas, sesiones, procedencia y acciones. Con ese permiso Vercel Web Analytics cuenta visitas a páginas públicas. En la guía, Google y Vercel pueden contar tarjetas vistas, fiestas guardadas y clics en fichas, contactos, ticketeras y mapas. Se usa la ruta pública de la fiesta, sin parámetros de la URL, listas de favoritos ni mensajes.</p>
      <p>Publicidad permite que Meta Pixel, cuando está habilitado, mida la respuesta a campañas. Al conectarse, cada proveedor recibe datos técnicos, incluida tu dirección IP. Al retirar un permiso se interrumpe esa medición y se eliminan las cookies de ese proveedor creadas por la integración en este sitio.</p>
      <Link to="/legal/politica-privacidad">Política de privacidad</Link>
    </div></section>
  </InfoPageLayout>;
}
