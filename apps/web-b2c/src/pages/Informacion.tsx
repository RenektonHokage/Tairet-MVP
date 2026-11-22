import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import InfoPageLayout from "@/components/layout/InfoPageLayout";

const groups = {
  "Conocé TAIRET": [
    ["/sobre/que-es-tairet", "Qué es TAIRET", "La propuesta para quienes salen y para los locales."],
    ["/sobre/como-funciona", "Cómo funciona", "Publicaciones, consultas y canales de acceso."],
  ],
  "Encontrá una respuesta": [
    ["/sobre/preguntas-frecuentes", "Ayuda", "Preguntas organizadas por tema."],
    ["/contacto", "Contacto", "Consultas, correcciones y privacidad."],
  ],
  "Para locales": [
    ["/para-locales/bares", "Bares", "Reservas, métricas y perfil."],
    ["/para-locales/discotecas", "Discotecas", "Entradas, mesas y actividad."],
    ["/para-locales/organizadores", "Organizadores", "Una página para cada fecha."],
    ["/para-locales/solicitud", "Sumar mi local", "Prepará una consulta para el equipo."],
  ],
  "Políticas": [
    ["/legal/terminos-condiciones", "Términos y condiciones", "Uso del servicio y autorizaciones de contenido."],
    ["/legal/politica-privacidad", "Política de privacidad", "Datos, destinatarios y campañas."],
    ["/legal/cookies", "Cookies", "Preferencias y almacenamiento."],
  ],
};

export default function Informacion() {
  return <InfoPageLayout page="informacion" title="Información de TAIRET." subtitle="Conocé el servicio, encontrá ayuda y consultá nuestras políticas.">
    <div className="r4-info-directory">
      {Object.entries(groups).map(([heading, links]) => <section key={heading}>
        <h2>{heading}</h2>
        {links.map(([path, label, detail]) => <Link key={path} to={path}>
          <span><strong>{label}</strong><small>{detail}</small></span><ArrowRight className="icon" aria-hidden="true" />
        </Link>)}
      </section>)}
    </div>
  </InfoPageLayout>;
}
