import bars from "@/assets/prelaunch/bares.webp";
import clubs from "@/assets/prelaunch/discotecas.webp";
import events from "@/assets/prelaunch/eventos.webp";

export type ProposalType = "bar" | "discoteca" | "evento";
export type Answers = Record<string, string | string[]>;
export type TableRate = { id: number; name: string; price: string };
export type VenueDraft = { answers: Answers; rates: TableRate[] };
export type ProposalField = {
  name: string;
  label: string;
  summary?: string;
  kind?: "date" | "select" | "multiple";
  options?: string[];
  exclusive?: string;
  required?: boolean;
  hint?: string;
  when?: (answers: Answers) => boolean;
};
type Proposal = {
  category: string; title: string; description: string; image: string; nameLabel: string; fields: ProposalField[];
};

export const proposals: Record<ProposalType, Proposal> = {
  bar: {
    category: "Bares", title: "Sumá tu bar.", image: bars, nameLabel: "Nombre del bar",
    description: "Reservas, mesas y atención en el local.",
    fields: [
      { name: "reservations", label: "¿Cómo reciben a sus clientes?", summary: "Atención", kind: "select", required: true,
        options: ["Por orden de llegada", "Con reserva", "Con y sin reserva", "Todavía por definir"] },
      { name: "spaces", label: "¿Qué espacios se pueden reservar?", summary: "Espacios reservables", kind: "multiple",
        options: ["Salón", "Terraza", "Barra", "Otro"],
        when: a => a.reservations === "Con reserva" || a.reservations === "Con y sin reserva" },
      { name: "otherSpace", label: "¿Qué otro espacio?", summary: "Otro espacio",
        when: a => Array.isArray(a.spaces) && a.spaces.includes("Otro") },
    ],
  },
  discoteca: {
    category: "Discotecas", title: "Sumá tu discoteca.", image: clubs, nameLabel: "Nombre de la discoteca",
    description: "Ingreso, listas y mesas de tu discoteca.",
    fields: [
      { name: "sales", label: "¿Cómo venden las entradas?", summary: "Entradas", kind: "multiple", required: true,
        options: ["Entradas en puerta", "Anticipadas", "Varía según la noche", "Sin venta de entradas"], exclusive: "Sin venta de entradas" },
      { name: "freePass", label: "¿Usan o quieren usar Free Pass?", summary: "Free Pass", kind: "select", required: true,
        options: ["Ya usamos", "Nos interesa empezar", "No"] },
      { name: "methods", label: "¿Cómo gestionan el Free Pass?", summary: "Gestión del Free Pass", kind: "multiple",
        options: ["Lista de nombres", "Inscripción previa", "Otra modalidad"], required: true, when: a => a.freePass === "Ya usamos" },
      { name: "otherMethod", label: "¿Qué otra modalidad usan?", summary: "Otra modalidad",
        when: a => Array.isArray(a.methods) && a.methods.includes("Otra modalidad") },
      { name: "tables", label: "¿Ofrecen mesas?", summary: "Mesas", kind: "select", required: true,
        options: ["Sí", "No", "Según la fecha"] },
    ],
  },
  evento: {
    category: "Eventos", title: "Sumá tu evento.", image: events, nameLabel: "Nombre del evento",
    description: "Organización, fecha y lugar de una edición.",
    fields: [
      { name: "organizer", label: "Organizador o productora", required: true },
      { name: "eventDate", label: "Fecha prevista", kind: "date" },
      { name: "venueStatus", label: "¿Ya tienen lugar para el evento?", summary: "Estado del lugar", kind: "select", required: true,
        options: ["Ya tenemos lugar", "Todavía no está definido"] },
      { name: "venueName", label: "Nombre del recinto o dirección", summary: "Lugar del evento", required: true,
        when: a => a.venueStatus === "Ya tenemos lugar" },
      { name: "attendance", label: "¿Cuántas personas esperan?", summary: "Asistencia estimada", kind: "select", required: true,
        options: ["Hasta 100", "101–300", "301–1.000", "Más de 1.000", "Aún sin estimación"] },
    ],
  },
};

export function isProposalType(value: string | null): value is ProposalType {
  return value === "bar" || value === "discoteca" || value === "evento";
}
