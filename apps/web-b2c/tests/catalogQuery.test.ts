import assert from "node:assert/strict";
import test from "node:test";
import names from "../src/content/venues.public.json";
import details from "../src/content/venueDetails.public.json";
import { catalogCity, catalogQuery, matchesCatalogQuery } from "../src/lib/catalogQuery";
import { placeReference } from "../src/lib/venueCategories";

type Venue = Parameters<typeof matchesCatalogQuery>[0];

const venues = Object.entries(details).map(([path, data]) => {
  const venue: Venue = {
    name: names[path as keyof typeof names],
    type: path.startsWith("/bar/") ? "bar" : "club",
    city: data.city, location: data.area, attributes: data.attributes, min_age: data.minAge,
  };
  return { venue, reference: placeReference(data.city, data.area, data.address) };
});

function results(text: string) {
  const query = catalogQuery(text);
  return venues.filter(({ venue, reference }) => matchesCatalogQuery(venue, query, reference))
    .map(({ venue }) => venue.name);
}

test("Las búsquedas por categoría y ciudad devuelven el mismo catálogo que las rutas directas", () => {
  assert.equal(catalogCity("  Asunción "), "asuncion");
  assert.equal(catalogCity("Villa Elisa"), "villa elisa");
  assert.equal(catalogCity(null), "");
  for (const alias of ["Sanber", "san ber", "san-bernardino"]) {
    assert.equal(catalogCity(alias), "san bernardino");
  }
  for (const place of ["Sanber", "San Ber", "San-Bernardino", "San Bernardino", "Asunción", "Paraguay"]) {
    for (const category of ["bares", "discotecas", "boliches"]) {
      const expected = venues.filter(({ venue }) =>
        venue.type === (category === "bares" ? "bar" : "club") &&
        (place === "Paraguay" || catalogCity(venue.city) === catalogCity(place)),
      ).map(({ venue }) => venue.name);
      assert.deepEqual(results(category + " en " + place), expected, category + " en " + place);
    }
  }
});

test("Zona, referencia, música, especialidad y edad se combinan sin inventar datos", () => {
  assert.ok(results("bares en la Costanera").includes("Los López Bar de Río"));
  assert.ok(results("discotecas en el centro").includes("ODO Downtown"));
  assert.ok(results("discotecas en el centro de asuncion").includes("ODO Downtown"));
  assert.ok(results("bares con terraza en Sanber").includes("HETŪ Sunset Bar"));
  assert.ok(results("bares en Guillermo Naumann").includes("PuraPinta Jardín Cervecero"));
  assert.deepEqual(results("bares en barrio Colón"), ["Villa Aurora Café Resto Bar"]);
  assert.deepEqual(results("bares en Félix Bogado"), ["Ko’ape Rooftop"]);
  assert.deepEqual(results("boliches en Avenida España"), results("boliches en Av. España"));
  assert.ok(results("boliches en Avenida España").includes("Wynwood"));
  assert.equal(placeReference("San Bernardino", null, "MPH8+97M"), "");
  assert.ok(results("boliches de reguetón +18").includes("Papaya Park"));
  assert.ok(!results("boliches de reguetón +18").includes("Wynwood"));
  assert.ok(!results("bares +18").includes("HETŪ Sunset Bar"));
  assert.deepEqual(results("+1"), []);
});

test("Solo la categoría completa al comienzo restringe el tipo de local", () => {
  const club: Venue = { ...venues[0].venue, name: "Bar de Prueba", type: "club" };
  const bar: Venue = { ...venues[0].venue, name: "Boliche Discoteca", type: "bar" };
  assert.equal(matchesCatalogQuery(club, catalogQuery("bar"), ""), false);
  assert.equal(matchesCatalogQuery(club, catalogQuery("ba"), ""), true);
  assert.equal(matchesCatalogQuery(bar, catalogQuery("boliche"), ""), false);
  assert.equal(matchesCatalogQuery(bar, catalogQuery("discoteca"), ""), false);
  assert.equal(catalogQuery("Barrio").type, undefined);
});

test("La búsqueda parcial conserva palabras del nombre y variantes de apóstrofos", () => {
  for (const { venue } of venues) assert.ok(results(venue.name).includes(venue.name), venue.name);
  for (const text of ["mc carthys", "McCarthy’s", "McCarthy's", "mccarth"]) {
    assert.ok(results(text).includes("McCarthy’s Irish Pub"), text);
  }
  assert.ok(results("koape").includes("Ko’ape Rooftop"));
  assert.ok(results("aNormal boliche").includes("aNormal"));
  assert.ok(results("los lopez bar de rio").includes("Los López Bar de Río"));
  assert.deepEqual(results("'"), []);
  assert.equal(results("").length, venues.length);
});

test("La apertura anunciada cuenta para hoy, pero el estado actual requiere confirmación", () => {
  const today = catalogQuery("discotecas abiertas hoy");
  const now = catalogQuery("bares abiertos ahora");
  assert.equal(today.hours, "today");
  assert.equal(now.hours, "now");
  assert.equal(catalogQuery("bar nacional").hours, undefined);
  const club = venues.find(({ venue }) => venue.type === "club")!.venue;
  const bar = venues.find(({ venue }) => venue.type === "bar")!.venue;
  assert.equal(matchesCatalogQuery(club, today, ""), false);
  assert.equal(matchesCatalogQuery(club, today, "", true), true);
  assert.equal(matchesCatalogQuery({ ...club, is_open_today: false }, today, "", true), false);
  assert.equal(matchesCatalogQuery({ ...club, is_open_today: true, is_open_now: false }, today, ""), true);
  assert.equal(matchesCatalogQuery({ ...bar, is_open_today: true, is_open_now: null }, now, "", true), false);
  assert.equal(matchesCatalogQuery({ ...bar, is_open_now: true }, now, ""), true);
});
