// Keep the public identity and the editorial copy consistent across React and the initial HTML.
export const tairetProfiles = {
  instagram: "https://www.instagram.com/tairetpy/",
  tiktok: "https://www.tiktok.com/@tairetpy",
  youtube: "https://www.youtube.com/@tairetpy",
} as const;

export const aboutPath = "/sobre/que-es-tairet";
export const aboutName = "Qué es TAIRET";
export const aboutHeading = "Salir, con la información a mano.";
export const aboutDescription = "TAIRET es una guía para salir en Paraguay. Encontrá bares y discotecas en Asunción y San Bernardino y consultá la agenda de eventos.";

export const aboutSections = [
  {
    title: "Para quienes salen.",
    paragraphs: [
      "Compará horarios y ubicaciones. Si hay entradas o reservas, la ficha te indica con quién gestionarlas.",
    ],
    links: [["/asuncion", "Explorar Asunción"], ["/san-bernardino", "Explorar San Bernardino"]],
  },
  {
    title: "Para quienes los reciben.",
    paragraphs: [
      "El equipo de TAIRET contrasta los datos de cada ficha con la información del local o del organizador. Distinguimos los horarios habituales de las fechas especiales.",
      "Un local puede tener una ficha informativa sin estar adherido a TAIRET. Las herramientas de reservas y venta de entradas se habilitan por separado.",
      "Si ves un dato desactualizado, mandanos el enlace de la ficha y la corrección.",
    ],
    links: [["/para-locales/publica-tu-local", "Propuesta para locales"], ["/contacto", "Informar un cambio"]],
  },
] as const;
