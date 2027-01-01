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
    intro: "Compará cartas y horarios de bares en Asunción y Sanber.",
    description: "¿Dónde tomar algo en Paraguay? Compará las propuestas de los bares de Asunción y San Bernardino. Consultá cartas, horarios y opciones de reserva.",
    related: ["/asuncion/bares", "/san-bernardino/bares", "/discotecas"],
  },
  "/discotecas": {
    heading: "Discotecas en Paraguay",
    title: "Discotecas en Paraguay | Asunción y San Bernardino",
    intro: "Elegí un boliche en Asunción o buscá fechas en Sanber.",
    description: "¿Dónde salir a bailar en Paraguay? Mirá qué noches abren los boliches de Asunción y qué fechas hay en San Bernardino. Consultá por entradas y mesas.",
    related: ["/asuncion/discotecas", "/san-bernardino/discotecas", "/bares"],
  },
  "/asuncion/bares": {
    heading: "Bares en Asunción",
    title: "Bares en Asunción por zona | Horarios y reservas",
    intro: "Compará bares en Asunción por zona, horarios, carta y reservas.",
    description: "Conocé el bar flotante de la Costanera y el bar cultural de Ciudad Nueva. Mirá las cartas de los bares de Asunción y fijate cuáles aceptan reservas.",
    related: ["/asuncion/discotecas", "/san-bernardino/bares", "/bares"],
  },
  "/asuncion/discotecas": {
    heading: "Discotecas en Asunción",
    title: "Discotecas y boliches en Asunción | Horarios y entradas",
    intro: "Compará boliches de Asunción por música y edad de ingreso.",
    description: "¿Reggaetón, pop o electrónica? Mirá qué noches abre cada discoteca de Asunción. Consultá la edad mínima de ingreso y las opciones de entradas y mesas.",
    related: ["/asuncion/bares", "/san-bernardino/discotecas", "/discotecas"],
  },
  "/san-bernardino/bares": {
    heading: "Bares en San Bernardino",
    title: "Bares en San Bernardino | Cartas, horarios y reservas",
    intro: "Mirá las cartas y los horarios de temporada en Sanber.",
    description: "¿Dónde tomar algo en Sanber? Encontrá bares con terraza, opciones frente al lago y lugares para merendar o cenar. Consultá cartas, horarios y reservas.",
    related: ["/san-bernardino/discotecas", "/asuncion/bares", "/bares"],
  },
  "/san-bernardino/discotecas": {
    heading: "Discotecas en San Bernardino",
    title: "Discotecas y boliches en San Bernardino | Fechas",
    intro: "Mirá quién toca y cuándo en Sanber.",
    description: "Descubrí los boliches de Sanber. Mirá qué artistas tocan en Papaya Park y Amelia en cada fecha. Consultá ubicación, entradas y mesas.",
    related: ["/san-bernardino/bares", "/asuncion/discotecas", "/discotecas"],
  },
};

export function venueCategoryPage(path: string): Category | undefined {
  return categories[path];
}

export const cityPaths: Record<string, string> = { "Asunción": "/asuncion", "San Bernardino": "/san-bernardino" };

// Use the same words and destinations in the initial document and in React.
// A country page keeps the chosen category. A local page opens its city.
export function categoryIntro(path: string) {
  const national = path === "/bares" || path === "/discotecas";
  return categories[path].intro.split(/\b(Asunción|Sanber|San Bernardino)\b/).map(text => {
    const name = text === "Sanber" ? "San Bernardino" : text;
    if (!Object.hasOwn(cityPaths, name)) return text;
    const href = cityPaths[name] + (national ? path : "");
    const label = national ? categories[href].heading : "Explorar " + name;
    return { text, href, label: text === "Sanber" ? label + " (Sanber)" : label };
  });
}

// Only use the venue's own, published description. A venue mentioned as a
// host, a street in the address or the music of a guest is not a category.
export function venueDescriptor(description?: string) {
  return description?.match(/^(rooftops?|bar (?:flotante|cultural|de cocina paraguaya)|sport bar|pub irland[eé]s|picoter[ií]a|jard[ií]n (?:cervecero|gastron[oó]mico)|caf[eé] de especialidad)\b/i)?.[0];
}

// Match confirmed plans in the bar's description, not a name, address or opening time.
export function sanberBarPlans(description: string) {
  const plans: string[] = [];
  if (/\bcon m[uú]sica al atardecer\b/i.test(description)) plans.push("Atardecer");
  if (/^Bar frente al lago\b/i.test(description)) plans.push("Vista al lago");
  if (/^Restaurante peruano con barra de pisco\b/i.test(description)) plans.push("Restaurante peruano", "Barra de pisco");
  if (/\bcon meriendas?\b/i.test(description)) plans.push("Meriendas");
  if (/\bcon (?:meriendas?(?:, | y ))?cenas?\b/i.test(description)) plans.push("Cenas");
  return plans;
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
