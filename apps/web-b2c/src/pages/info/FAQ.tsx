import { useState } from "react";
import { Link } from "react-router-dom";
import InfoPageLayout from "@/components/layout/InfoPageLayout";

const topics = { all: "Todas", general: "TAIRET", eventos: "Entradas y mesas", locales: "Locales", privacidad: "Privacidad" };
const answers = [
  ["general", "¿Qué es TAIRET?", "TAIRET reúne información de bares, discotecas y eventos de Paraguay. Su propuesta combina la experiencia de descubrir dónde salir con herramientas para la gestión de los locales."],
  ["general", "¿Necesito una cuenta para explorar?", "No necesitás crear una cuenta para consultar la información pública, seguir un enlace o conocer una propuesta."],
  ["general", "¿Explorar el hub tiene costo?", "No cobramos por consultar la información del hub. El costo de una entrada, mesa o consumo corresponde a la propuesta y modalidad informadas por el local u organizador."],
  ["eventos", "¿TAIRET organiza las fiestas que publica?", "Publicar una fiesta no convierte a TAIRET en su organizador. La ficha debe identificar a quien organiza la fecha y el lugar donde se realiza."],
  ["eventos", "¿Puedo comprar una entrada directamente acá?", "La portada está en prelanzamiento. En la guía de Halloween 2026 encontrás las condiciones históricas de cada fiesta."],
  ["eventos", "¿Tengo que dejar mis datos para abrir una ticketera?", "No. No hace falta completar un formulario para ir a una ticketera externa ni para consultar información sobre venta en puerta."],
  ["eventos", "¿Consultar una mesa por WhatsApp la reserva?", "No. Es una consulta. El local u organizador debe confirmar disponibilidad, precio y condiciones antes de considerar la mesa reservada."],
  ["eventos", "¿Dónde consulto por una entrada comprada fuera de TAIRET?", "En la ticketera o con el vendedor con el que realizaste la compra. Conservá el comprobante. TAIRET puede ayudarte a identificar el canal publicado, pero no puede confirmar una operación que no gestionó."],
  ["eventos", "¿Qué pasa si cambian la fecha o el horario?", "Revisá el aviso del organizador y contactá al canal donde adquiriste la entrada o acordaste la mesa. También podés avisarnos para corregir la publicación. Tus derechos aplicables no quedan eliminados por estas indicaciones."],
  ["locales", "¿Qué incluye la propuesta para bares?", "Un perfil del local, reservas y métricas. La configuración y el alcance de las herramientas se coordinan con el equipo de TAIRET."],
  ["locales", "¿Y para discotecas?", "Entradas, mesas, métricas y visibilidad del local. La publicación en el hub y la activación de herramientas comerciales son pasos diferentes; no todos los módulos están habilitados por aparecer en el sitio."],
  ["locales", "¿Cómo sumo mi evento?", "Entrá en Sumar mi local, elegí Evento y completá los datos básicos. Podés revisar tu consulta antes de enviarla por WhatsApp."],
  ["locales", "¿Quién aporta las fotos, logos y flyers?", "El local u organizador. Debe contar con los derechos y permisos necesarios. La autorización para publicar el material en el hub se distingue del permiso para difundirlo en redes o anuncios."],
  ["locales", "¿Publicar tiene una tarifa o plazo fijo de aprobación?", "No se anuncia una tarifa ni un plazo universal. El equipo conversa con cada local u organizador sobre el alcance, la información necesaria y las condiciones de su propuesta."],
  ["privacidad", "¿Los datos de clientes pueden usarse para campañas?", "Las campañas pueden ser de TAIRET o del local u organizador con el que el cliente interactúa. El uso promocional debe informarse y elegirse por separado; enviar una consulta no equivale a aceptar publicidad ni compartir datos con todos los locales."],
  ["privacidad", "¿Aceptar cookies autoriza mensajes promocionales?", "No. Las preferencias del navegador y los permisos para campañas son decisiones distintas. Una autorización de contenido externo no habilita mensajes ni el envío de celulares a plataformas publicitarias."],
  ["privacidad", "¿Cómo cambio mis preferencias de cookies?", "Abrí Configurar cookies desde el pie de Información. Podés permitir o bloquear videos y mapas externos; los controles no eliminan datos que ya tenga un servicio ajeno a TAIRET."],
  ["privacidad", "¿Cómo dejo de recibir comunicaciones?", "Pedí la baja al remitente o escribí a TAIRET.contacto@gmail.com, indicando si se trata de TAIRET o de un local concreto. La solicitud de baja no exige comprar ni contratar un servicio."],
  ["privacidad", "¿Dónde se guardan mis favoritos?", "En el navegador donde los guardaste. Para quitar una fiesta, volvé a tocar el corazón de su ficha en el catálogo o quitala desde «Mi Halloween»."],
  ["general", "¿Cómo informo un error o un uso no autorizado de una imagen?", "Escribinos desde Contacto con el enlace de la publicación y una descripción. Para imágenes, indicá qué material te pertenece y cómo podemos verificarlo; no envíes documentos personales innecesarios."],
];

const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export default function FAQ() {
  const [topic, setTopic] = useState("all");
  const [search, setSearch] = useState("");
  const query = normalize(search);
  const visible = answers.filter(([group, question, answer]) =>
    (topic === "all" || group === topic) && normalize(question + " " + answer).includes(query));
  return <InfoPageLayout page="faq" title="Ayuda, por tema." subtitle="Respuestas sobre el hub, tu próxima salida y la incorporación de un local.">
    <div className="public-answers">
      <label>Buscar una respuesta<input type="search" value={search} onChange={e => setSearch(e.target.value)} /></label>
      <div className="tf-actions" role="group" aria-label="Temas">
        {Object.entries(topics).map(([key, label]) => <button key={key} className="tf-btn secondary" aria-pressed={key === topic}
          onClick={() => setTopic(key)}>{label}</button>)}
      </div>
      <div className="tf-faq-list">{visible.map(([, question, answer]) =>
        <details key={question}><summary>{question}</summary><div className="tf-faq-answer"><p>{answer}</p></div></details>)}</div>
      {!visible.length && <p role="status">No encontramos una respuesta. Probá con otra palabra o tema.</p>}
    </div>
    <Link className="tf-btn secondary" to="/contacto">Contactar al equipo</Link>
  </InfoPageLayout>;
}
