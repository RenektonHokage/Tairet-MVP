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
    intro: "Compará bares de Asunción y Sanber por zona, ambiente y horario.",
    description: "Elegí dónde tomar algo en Asunción o San Bernardino. Buscá bares abiertos ahora, compará terrazas y opciones de música en vivo y consultá la carta.",
    related: ["/asuncion/bares", "/san-bernardino/bares", "/discotecas"],
  },
  "/discotecas": {
    heading: "Discotecas en Paraguay",
    title: "Discotecas en Paraguay | Asunción y San Bernardino",
    intro: "Boliches en Asunción y Sanber, con música, horarios y edad de ingreso.",
    description: "Compará boliches de Asunción y San Bernardino por música, ubicación y edad de ingreso. Consultá horarios, fechas de verano, entradas y mesas.",
    related: ["/asuncion/discotecas", "/san-bernardino/discotecas", "/bares"],
  },
  "/asuncion/bares": {
    heading: "Bares en Asunción",
    title: "Bares en Asunción por zona y horario",
    intro: "Del Centro a Carmelitas, elegí entre terrazas, cócteles y música en vivo.",
    description: "Encontrá bares en Carmelitas, el Centro y la Costanera de Asunción. Filtrá por terraza, música en vivo u horario y consultá cartas y direcciones.",
    related: ["/asuncion/discotecas", "/san-bernardino/bares", "/bares"],
  },
  "/asuncion/discotecas": {
    heading: "Discotecas en Asunción",
    title: "Discotecas y boliches en Asunción",
    intro: "Buscá un boliche por zona, música y edad de ingreso.",
    description: "Explorá discotecas en el Centro, Carmelitas y Villa Morra. Elegí entre reguetón, pop y electrónica y consultá horarios, entradas y mesas.",
    related: ["/asuncion/bares", "/san-bernardino/discotecas", "/discotecas"],
  },
  "/san-bernardino/bares": {
    heading: "Bares en San Bernardino",
    title: "Bares en San Bernardino | Cartas y horarios",
    intro: "¿Atardecer frente al lago o jardín cervecero en Sanber?",
    description: "Elegí dónde tomar algo en Sanber, desde un bar frente al lago Ypacaraí hasta un jardín cervecero. Consultá cartas, horarios y cómo llegar.",
    related: ["/san-bernardino/discotecas", "/asuncion/bares", "/bares"],
  },
  "/san-bernardino/discotecas": {
    heading: "Discotecas en San Bernardino",
    title: "Discotecas en San Bernardino | Fechas y entradas",
    intro: "Consultá las fechas de los boliches de Sanber.",
    description: "Compará las fechas anunciadas por los boliches de Sanber. Mirá a qué hora abre cada local, la edad de ingreso y las opciones de entradas y mesas.",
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

export function categoryLocation(city: string, reference: string, national: boolean) {
  return national && reference ? city + " · " + reference : reference || city;
}
