export const planPath = "/plan";

// These aliases are public bookmarks. Never derive them from position or reuse
// one for another event. New parties can use their existing slug without an alias.
const aliases = new Map<string, [string, string]>([
  ["mccarthys-grinchmas", ["mg", "McCarthy’s"]],
  ["navikilk", ["nk", "NAVIKILK · Kilkenny"]],
  ["liv-xmas", ["lx", "LIV"]],
  ["space-xmas", ["sx", "Space"]],
  ["saoko-xmas", ["ax", "SAOKO"]],
  ["q-house-merry-xmas", ["qh", "Q House"]],
  ["la-dulceria-xmas", ["ld", "La Dulcería"]],
  ["spinoel", ["sp", "SPINOEL"]],
  ["volantis-xmas-trip", ["vo", "Volantis"]],
  ["the-last-of-anormal", ["an", "aNormal"]],
  ["after-navi-capitao", ["cp", "After Navi · Capitão"]],
  ["cover-new-year", ["cv", "New Year · COVER"]],
  ["ox-grupo-flo", ["ox", "OX × Grupo Flo"]],
  ["wynwood-starlight", ["wy", "Starlight · Wynwood"]],
  ["jacks-ologram-groovers", ["jk", "JACK’S"]],
  ["boticario", ["bo", "Boticario"]],
  ["dlirio-noche-blanca", ["dl", "Noche Blanca · D’Lirio"]],
  ["vertigo-austria", ["ve", "Vértigo"]],
  ["space-new-year", ["sn", "Space"]],
  ["liv-new-year", ["ln", "LIV"]],
  ["oleary", ["ol", "O’Leary"]],
  ["ce-la-vie", ["cl", "Cé La Vie"]],
  ["zazil", ["za", "Zazil"]],
  ["mccarthys-first-night", ["mc", "McCarthy’s"]],
  ["saoko-the-first-night", ["sa", "SAOKO"]],
  // Retired code "lf" stays reserved for its original event.
  ["kova-kream", ["kk", "El Último Mordisco · KÖVA × KREAM"]],
  ["mamba-carmelitas", ["mb", "Mamba Carmelitas"]],
]);

export function partyCode(slug: string) {
  return aliases.get(slug)?.[0] ?? slug;
}

export function partyName(event: { slug: string; title: string }) {
  return aliases.get(event.slug)?.[1] ?? event.title;
}
