type Answers = Record<string, string>;
type Offer = Record<string, string>;

export function proposalMessage(form: HTMLFormElement, unpublished: boolean) {
  const answers: Answers = Object.fromEntries(Array.from(new FormData(form), ([key, value]) => [key, String(value).trim()]));
  const lines = ["✨ *TAIRET · FIN DE AÑO 2026*", "Hola, equipo de Tairet. Quiero sumar mi fiesta a la guía."];
  const section = (title: string) => lines.push("", title);
  const put = (label: string, value?: string) => { if (value) lines.push("*" + label + ":* " + value); };
  const money = (value?: string) => value ? "₲ " + value.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : "";
  function offers(kind: string): Offer[] {
    return Array.from(form.querySelectorAll('[data-kind="' + kind + '"]'), row =>
      Object.fromEntries(Array.from(row.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-field]"),
        input => [input.dataset.field!, input.value.trim()])));
  }
  const entryNames: Answers = { paid: "Paga", free: "Gratis", timed: "Gratis hasta cierto horario", pending: "Por confirmar" };
  const salesNames: Answers = { ticketera: "Ticketera", whatsapp: "WhatsApp", door: "En puerta", other: "Otro" };
  const tableNames: Answers = { yes: "Sí", no: "No", pending: "Por confirmar" };
  section("📍 *LA FIESTA*");
  put("Nombre", answers.event);
  put("Fecha", answers.date.split("-").reverse().join("/"));
  put("Inicio", answers.start);
  put("Local y ciudad", answers.place);
  put("Edad mínima", answers.age + " años");
  put("Música", answers.music);
  section("🎟️ *ENTRADAS*");
  put("Modalidad", entryNames[answers.entry]);
  if (answers.entry === "paid" || answers.entry === "timed") {
    put("Entradas previstas", answers.ticket_total);
    put("Canal de venta", salesNames[answers.sales]);
    put(answers.sales === "ticketera" ? "Enlace de la ticketera" : "Contacto de compra", answers.sales_contact);
    offers("ticket").forEach((ticket, i) => {
      section("*" + (i + 1) + ". " + ticket.name + "*");
      put("Precio", money(ticket.price)); put("Cantidad", ticket.qty); put("Incluye / vigencia", ticket.details);
    });
    put("Condiciones / otros canales", answers.ticket_notes);
  }
  if (answers.entry === "timed") {
    put("Gratis hasta", answers.free_until); put("Precio posterior", money(answers.later_price));
  }
  put("Condiciones del acceso gratuito", answers.free_notes);
  section("🥂 *MESAS*");
  put("Disponibilidad", tableNames[answers.tables]);
  if (answers.tables === "yes") {
    offers("table").forEach((table, i) => {
      section("*" + (i + 1) + ". " + table.name + "*");
      put("Precio total", money(table.price)); put("Personas por mesa", table.people);
      put("Mesas disponibles", table.qty); put("Incluye entradas", table.admission);
      put("Crédito de consumo", money(table.credit)); put("Incluidos", table.includes);
    });
    put("WhatsApp para mesas", answers.table_phones);
  }
  section("🖼️ *MATERIAL*");
  put("Anuncio oficial", unpublished ? "Aún no publiqué. Enlace pendiente." : answers.source);
  put("Flyer / fotos", answers.material_mode === "link" ? answers.material_url : "Los adjunto en este chat de WhatsApp.");
  section("👤 *ORGANIZADOR Y CONTACTO*");
  put("Organizador", answers.organizer); put("Responsable", answers.responsible);
  put("WhatsApp privado", answers.contact_phone); put("Correo", answers.contact); put("Observaciones", answers.notes);
  if (answers.material_mode === "whatsapp") section("📎 *Pendiente de adjuntar: flyer o foto del evento/local.*");
  section("Gracias. Quedo atento a la revisión de la propuesta.");
  return lines.join("\n");
}
