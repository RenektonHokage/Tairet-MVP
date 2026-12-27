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
    intro: "Elegí un bar en Asunción o Sanber por zona, horario y ambiente.",
    description: "Encontrá bares abiertos hoy en Asunción y San Bernardino. Filtrá por zona y horario, consultá las cartas disponibles y mirá dónde reservar.",
    related: ["/asuncion/bares", "/san-bernardino/bares", "/discotecas"],
  },
  "/discotecas": {
    heading: "Discotecas en Paraguay",
    title: "Discotecas en Paraguay | Asunción y San Bernardino",
    intro: "Compará boliches de Asunción y Sanber por música, edad y horario.",
    description: "Mirá qué discotecas abren hoy en Paraguay. Compará boliches de Asunción y San Bernardino por música y edad de ingreso. Consultá fechas, entradas y mesas.",
    related: ["/asuncion/discotecas", "/san-bernardino/discotecas", "/bares"],
  },
  "/asuncion/bares": {
    heading: "Bares en Asunción",
    title: "Bares en Asunción por zona y horario",
    intro: "Explorá rooftops, pubs y bares del Centro a Carmelitas.",
    description: "Buscá un bar en Asunción por zona y horario. Encontrá rooftops, pubs y bares con música en vivo, consultá las cartas y mirá dónde reservar.",
    related: ["/asuncion/discotecas", "/san-bernardino/bares", "/bares"],
  },
  "/asuncion/discotecas": {
    heading: "Discotecas en Asunción",
    title: "Discotecas y boliches en Asunción",
    intro: "Buscá boliches en Asunción por zona, música y edad de ingreso.",
    description: "¿Qué boliches abren hoy en Asunción? Explorá discotecas del Centro, Carmelitas y Villa Morra. Consultá horarios, edad de ingreso, entradas y mesas.",
    related: ["/asuncion/bares", "/san-bernardino/discotecas", "/discotecas"],
  },
  "/san-bernardino/bares": {
    heading: "Bares en San Bernardino",
    title: "Bares en San Bernardino | Cartas, horarios y reservas",
    intro: "Elegí entre un bar frente al lago y un jardín cervecero en Sanber.",
    description: "Bares en Sanber para ver el atardecer frente al lago Ypacaraí, tomar una cerveza artesanal o merendar. Consultá horarios, cartas y opciones de reserva.",
    related: ["/san-bernardino/discotecas", "/asuncion/bares", "/bares"],
  },
  "/san-bernardino/discotecas": {
    heading: "Discotecas en San Bernardino",
    title: "Discotecas en San Bernardino | Entradas y mesas",
    intro: "Consultá las fechas y horarios de los boliches de Sanber.",
    description: "¿Dónde salir a bailar en Sanber? Mirá las fechas anunciadas por las discotecas de San Bernardino y consultá horarios, edad de ingreso, entradas y mesas.",
    related: ["/san-bernardino/bares", "/asuncion/discotecas", "/discotecas"],
  },
};

export function venueCategoryPage(path: string): Category | undefined {
  return categories[path];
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

// An intercity road is useful for text search and directions, not as a zone.
export function isCategoryZone(reference: string) {
  return !!reference && !/^ruta\b/i.test(reference);
}

export function categoryLocation(city: string, reference: string, national: boolean) {
  if (!isCategoryZone(reference)) return city;
  return national ? city + " · " + reference : reference;
}
