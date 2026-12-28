// One document per category and city. Filters are views of these documents.
type Category = {
  heading: string;
  title: string;
  intro: string;
  description: string;
  related: string[];
};

const categories: Record<string, Category> = {
  "/bares": {
    heading: "Bares en Paraguay",
    title: "Bares en Paraguay | Asunción y San Bernardino",
    intro: "Compará bares de Asunción y Sanber por zona y horario.",
    description: "Elegí dónde tomar algo en Paraguay. Compará bares de Asunción y San Bernardino por horario, carta y opciones de reserva.",
    related: ["/asuncion/bares", "/san-bernardino/bares", "/discotecas"],
  },
  "/discotecas": {
    heading: "Discotecas en Paraguay",
    title: "Discotecas en Paraguay | Asunción y San Bernardino",
    intro: "Compará los boliches de Asunción y las fechas de Sanber.",
    description: "Discotecas en Paraguay para salir a bailar. Compará horarios, música y edad de ingreso en Asunción y San Bernardino. Consultá fechas, entradas y mesas.",
    related: ["/asuncion/discotecas", "/san-bernardino/discotecas", "/bares"],
  },
  "/asuncion/bares": {
    heading: "Bares en Asunción",
    title: "Bares en Asunción por zona | Horarios y reservas",
    intro: "Encontrá un bar abierto ahora o elegí por zona y horario.",
    description: "¿Qué bares abren hoy en Asunción? Buscá rooftops, pubs y bares con música en vivo en el Centro, Carmelitas y otras zonas. Mirá cartas, horarios y reservas.",
    related: ["/asuncion/discotecas", "/san-bernardino/bares", "/bares"],
  },
  "/asuncion/discotecas": {
    heading: "Discotecas en Asunción",
    title: "Discotecas y boliches en Asunción | Horarios y entradas",
    intro: "Mirá qué boliches abren hoy y qué música pasan en Asunción.",
    description: "Buscá discotecas abiertas ahora o elegí un boliche para el fin de semana en Asunción. Consultá horarios, música, edad de ingreso, entradas y mesas.",
    related: ["/asuncion/bares", "/san-bernardino/discotecas", "/discotecas"],
  },
  "/san-bernardino/bares": {
    heading: "Bares en San Bernardino",
    title: "Bares en San Bernardino | Cartas, horarios y reservas",
    intro: "Buscá bares en Sanber por día y mirá los horarios de verano.",
    description: "Encontrá bares en Sanber para merendar, cenar o tomar algo. Consultá horarios de temporada, cartas, opciones de reserva y cómo llegar.",
    related: ["/san-bernardino/discotecas", "/asuncion/bares", "/bares"],
  },
  "/san-bernardino/discotecas": {
    heading: "Discotecas en San Bernardino",
    title: "Discotecas y boliches en San Bernardino | Fechas",
    intro: "Buscá por fecha o artista en Sanber.",
    description: "Consultá las fechas de Papaya Park y Amelia Sanber. Buscá por artista o día y mirá los horarios, la edad de ingreso, entradas y mesas.",
    related: ["/san-bernardino/bares", "/asuncion/discotecas", "/discotecas"],
  },
};

export function venueCategoryPage(path: string): Category | undefined {
  return categories[path];
}

// Only use the venue's own, published description. A venue mentioned as a
// host, a street in the address or the music of a guest is not a category.
export function venueDescriptor(description?: string) {
  return description?.match(/^(rooftops?|bar (?:flotante|cultural|de cocina paraguaya)|sport bar|pub irland[eé]s|picoter[ií]a|jard[ií]n (?:cervecero|gastron[oó]mico)|caf[eé] de especialidad)\b/i)?.[0];
}

// A street or venue is a reference, not necessarily a neighborhood.
// Never use a Plus Code alone as the public label for an area.
export function placeReference(city: string, area?: string | null, address?: string | null) {
  const parts = address?.split(",").map(part => part.trim());
  const namedArea = parts?.find(part => /^(barrio|zona)\s/i.test(part));
  const reference = area?.trim() || namedArea || parts?.[0];
  if (!reference || reference === city || /^[A-Z0-9]+\+[A-Z0-9]+\b/i.test(reference)) return "";
  return reference.replace(/^Avenida /i, "Av. ").replace(/^barrio /i, "Barrio ").replace(/^zona /i, "Zona ");
}

// Only the confirmed area belongs on the card. Free-text addresses are
// searchable through placeReference and remain available on the profile.
export function categoryLocation(city: string, area?: string | null) {
  const zone = area?.trim();
  if (!zone || city === "San Bernardino" || /^san ?ber$/i.test(city)) return city;
  return zone;
}
