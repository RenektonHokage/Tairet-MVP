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
      "Descubrí bares, discotecas y eventos. Consultá horarios, ubicaciones y opciones de ingreso. Según el establecimiento, podés reservar mesas y adquirir entradas a través de sus canales oficiales o directamente en TAIRET cuando esa opción esté habilitada.",
    ],
    links: [["/asuncion", "Explorar Asunción"], ["/san-bernardino", "Explorar San Bernardino"]],
  },
  {
    title: "Para quienes los reciben.",
    paragraphs: [
      "TAIRET conecta a los establecimientos con personas que buscan dónde salir. Los locales adheridos pueden gestionar su perfil y acceder a herramientas de reservas, entradas, free pass y estadísticas.",
    ],
    links: [["/para-locales/publica-tu-local", "Propuesta para locales"], ["/contacto", "Informar un cambio"]],
  },
] as const;
