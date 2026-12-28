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
    intro: "Buscá bares abiertos hoy en Asunción o Sanber por zona y horario.",
    description: "¿Dónde tomar algo en Paraguay? Filtrá bares por zona y horario en Asunción y San Bernardino. Mirá las cartas y las opciones de reserva.",
    related: ["/asuncion/bares", "/san-bernardino/bares", "/discotecas"],
  },
  "/discotecas": {
    heading: "Discotecas en Paraguay",
    title: "Discotecas en Paraguay | Asunción y San Bernardino",
    intro: "Mirá qué boliches abren hoy en Asunción y qué fechas hay en Sanber.",
    description: "¿Qué boliches abren hoy en Paraguay? Compará horarios, música y edad de ingreso en Asunción y San Bernardino. Consultá fechas, entradas y mesas.",
    related: ["/asuncion/discotecas", "/san-bernardino/discotecas", "/bares"],
  },
  "/asuncion/bares": {
    heading: "Bares en Asunción",
    title: "Bares en Asunción por zona y horario",
    intro: "Compará horarios de rooftops, pubs y bares con música en vivo.",
    description: "¿Qué bares abren hoy en Asunción? Buscá por zona, terraza o música en vivo. Consultá horarios, cartas y opciones de reserva.",
    related: ["/asuncion/discotecas", "/san-bernardino/bares", "/bares"],
  },
  "/asuncion/discotecas": {
    heading: "Discotecas en Asunción",
    title: "Discotecas y boliches en Asunción",
    intro: "Elegí un boliche por día, zona, música y edad de ingreso.",
    description: "¿Dónde salir a bailar en Asunción? Buscá boliches abiertos hoy o el fin de semana en el Centro, Carmelitas y Villa Morra. Consultá edad, entradas y mesas.",
    related: ["/asuncion/bares", "/san-bernardino/discotecas", "/discotecas"],
  },
  "/san-bernardino/bares": {
    heading: "Bares en San Bernardino",
    title: "Bares en San Bernardino | Cartas, horarios y reservas",
    intro: "Consultá horarios de bares en Sanber, terrazas y vistas al lago.",
    description: "Buscá bares en Sanber por día y horario de temporada. Mirá dónde tomar algo frente al lago Ypacaraí, ver la carta o reservar una mesa.",
    related: ["/san-bernardino/discotecas", "/asuncion/bares", "/bares"],
  },
  "/san-bernardino/discotecas": {
    heading: "Discotecas en San Bernardino",
    title: "Discotecas en San Bernardino | Entradas y mesas",
    intro: "Buscá por día las próximas fechas de los boliches de Sanber.",
    description: "¿Qué boliches abren este fin de semana en Sanber? Consultá las fechas anunciadas en San Bernardino, la edad de ingreso y las opciones de entradas y mesas.",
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
