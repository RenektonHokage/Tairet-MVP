import assert from "node:assert/strict";
import test from "node:test";
import names from "../src/content/venues.public.json";
import details from "../src/content/venueDetails.public.json";
import { requestedOpenings, nextOpeningDay } from "../src/lib/catalogDates";
import { catalogHours, type LocalListItem } from "../src/lib/locals";
import { catalogCity, catalogDestination, catalogQuery, matchesCatalogQuery } from "../src/lib/catalogQuery";
import { placeReference, venueDescriptor } from "../src/lib/venueCategories";
import { venueTopics } from "../src/lib/publicSeo";

type Venue = Parameters<typeof matchesCatalogQuery>[0];

const venues = Object.entries(details).map(([path, data]) => {
  const venue: Venue = {
    id: data.id, slug: path.split("/")[2], name: names[path as keyof typeof names],
    type: path.startsWith("/bar/") ? "bar" : "club",
    city: data.city, location: data.area ?? ("discoveryArea" in data ? data.discoveryArea : null),
    district: "district" in data ? data.district : undefined,
    attributes: data.attributes, min_age: data.minAge,
  };
  return { venue, reference: placeReference(data.city, data.area, data.address) };
});

const live: LocalListItem[] = venues.map(({ venue }) => ({
  ...venue, commercial_mode: "informational", cover_url: null,
}));

function dayResults(text: string, at: string) {
  const now = new Date(at + ":00-03:00");
  const query = catalogQuery(text, now);
  const rows = live.map(v => catalogHours(v, now));
  const shifts = requestedOpenings(rows, query.when, now);
  const displayed = shifts ?? new Map<string, string>();
  return Object.fromEntries(rows.flatMap((v, i) =>
    (!shifts || shifts.has(v.id)) && matchesCatalogQuery(v, query, venues[i].reference, false, displayed)
      ? [[v.slug, displayed.get(v.id) ?? v.today_hours ?? null]]
      : []));
}

test("La cabecera lleva categorías al destino de ciudad y conserva las consultas específicas", () => {
  assert.equal(catalogDestination("boliches en Asu"), "/asuncion/discotecas");
  assert.equal(catalogDestination("bares de San Ber"), "/san-bernardino/bares");
  assert.equal(catalogDestination("Discotecas en Paraguay"), "/discotecas");
  assert.equal(catalogDestination("bar"), "/bares");
  const q = "boliches 18+ en Asunción este sábado";
  assert.equal(catalogDestination(q), "/asuncion/discotecas?q=" + encodeURIComponent(q));
  assert.equal(catalogDestination("bar nacional"), "/explorar?q=bar%20nacional");
  assert.equal(catalogDestination("Qmas"), "/explorar?q=Qmas");
});

test("Un día explícito muestra el turno de la noche elegida y respeta cierres especiales", () => {
  const wed = "2027-01-06T19:30";
  const thu = dayResults("bares para reservar mañana en Asunción", wed);
  assert.deepEqual(thu, dayResults("bares con reservas el jueves en Asu", wed));
  assert.equal(thu.chinchilla, "19:00–02:00 hs");
  assert.ok(!("mala-vecina" in thu));
  assert.equal(dayResults("boliches el viernes", wed).space, "00:00–06:00 hs");
  const sunday = dayResults("bares el domingo en Sanber", wed);
  assert.equal(sunday["sanber-purapinta"], "18:00–00:00 hs");
  assert.ok(!("sanber-hetu" in sunday));
  const thursday = dayResults("bares el jueves en Sanber", wed);
  assert.equal(thursday["sanber-hetu"], "Desde las 18:00");
  assert.equal(dayResults("bares el lunes", "2026-12-27T18:00")["koape-rooftop"], "17:00–20:00 hs");
  assert.ok(!("koape-rooftop" in dayResults("bares el jueves", "2026-12-28T18:00")));
  assert.equal(nextOpeningDay(live.filter(v => v.type === "club" && v.city === "Asunción"),
    new Date("2026-12-28T18:00:00-03:00")), "Mié 30/12");
});

test("El fin de semana de Sanber usa las fechas anunciadas una sola vez y corta a las 06:00", () => {
  const q = "boliches en Sanber este fin de semana";
  const first = { "sanber-amelia": "21:30 hs", "sanber-papaya-park": "23:00 hs", "sanber-tao": "" };
  assert.deepEqual(dayResults(q, "2026-12-28T21:00"), first);
  assert.deepEqual(dayResults(q, "2027-01-03T05:59"), first);
  assert.deepEqual(dayResults(q, "2027-01-03T06:00"), {});
  assert.deepEqual(dayResults("boliches sábado en Sanber", "2027-01-06T19:00"), first);
  assert.deepEqual(dayResults(q, "2027-02-10T19:00"), {});
  // A poster without doors or a price matches the date, not a live opening.
  assert.deepEqual(Object.keys(dayResults("boliches hoy en Sanber", "2027-01-02T23:30")), ["sanber-amelia", "sanber-papaya-park"]);
  assert.deepEqual(dayResults("boliches ahora en Sanber", "2027-01-02T23:30"), {});
});

test("La proyección descarta otra identidad y no contradice un cierre del catálogo", () => {
  const venue = live.find(v => v.slug === "chinchilla")!;
  const now = new Date("2027-01-08T20:00:00-03:00");
  for (const change of [{id:"otro"}, {name:"Otro local"}, {city:"San Bernardino"},
    {commercial_mode:"affiliated_active" as const}, {is_open_today:false}]) {
    assert.equal(requestedOpenings([{ ...venue, ...change }], 5, now)?.size, 0);
  }
  assert.equal(requestedOpenings([venue], 5, now)?.size, 1);
  assert.equal(requestedOpenings([venue], undefined, now), undefined);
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
  for (const zone of ["Ykuá Satí", "Ycua Sati", "Austria 1688", "Shopping del Sol", "Zona Shopping del Sol"]) {
    assert.deepEqual(results("bares en " + zone), ["Mala Vecina"], zone);
  }
  assert.deepEqual(results("Mala Vecina en Shopping del Sol sin reservas"), ["Mala Vecina"]);
  assert.deepEqual(results("bares en Ycuá Satí con reserva"), []);
  assert.deepEqual(results("boliches en Avenida España"), results("boliches en Av. España"));
  assert.ok(results("boliches en Avenida España").includes("Wynwood"));
  assert.equal(placeReference("San Bernardino", null, "MPH8+97M"), "");
  assert.ok(results("boliches de reguetón +18").includes("Papaya Park"));
  assert.ok(!results("boliches de reguetón +18").includes("Wynwood"));
  assert.ok(!results("bares +18").includes("HETŪ Sunset Bar"));
  assert.deepEqual(results("+1"), []);
});

test("Los descriptores del perfil identifican locales sin mezclar la sede ni el tipo", () => {
  const described = (pattern: RegExp, prefix = "/", city?: string) => Object.entries(details)
    .filter(([path, row]) => path.startsWith(prefix) && (!city || row.city === city) && pattern.test(row.description))
    .map(([path]) => names[path as keyof typeof names]);
  const rooftops = described(/^Rooftop\b/i);
  assert.ok(rooftops.includes("Ko’ape Rooftop") && rooftops.includes("Mala Vecina"));
  assert.deepEqual(results("bares rooftop en Asunción"), rooftops);
  assert.deepEqual(results("ROOFTOPS"), rooftops);
  assert.deepEqual(results("rooftops en Sanber"), []);
  assert.deepEqual(results("rooftops sin reservas"), ["Mala Vecina"]);
  assert.deepEqual(results("bar flotante"), ["Los López Bar de Río"]);
  assert.deepEqual(results("bares culturales en Asu"), ["Chinchilla"]);
  assert.equal(venueDescriptor("Sport bar con terraza"), "Sport bar");
  assert.deepEqual(results("sport bar"), described(/^Sport bar\b/i));
  assert.deepEqual(results("jardín cervecero en Sanber"), ["PuraPinta Jardín Cervecero"]);
  assert.deepEqual(results("cafÉ de especialidad"), ["Villa Aurora Café Resto Bar"]);
  assert.equal(venueDescriptor("Bar de cocina paraguaya con patio"), "Bar de cocina paraguaya");
  assert.deepEqual(results("bares de cocina paraguaya"), described(/^Bar de cocina paraguaya\b/i, "/bar/"));
  assert.deepEqual(results("jardín gastronómico en Asunción"), []);
  const pubs = /^Pub irland[eé]s\b/i;
  assert.deepEqual(results("pub irlandés"), described(pubs));
  assert.deepEqual(results("pubs irlandeses en Asunción"), results("pub irlandés"));
  assert.deepEqual(results("bares pubs en Asunción"), described(pubs, "/bar/", "Asunción"));
  assert.deepEqual(results("bares pub irlandes"), described(pubs, "/bar/"));
  assert.deepEqual(results("discoteca pub irlandés"), ["McCarthy’s Irish Pub"]);
  assert.deepEqual(results("Wynwood"), ["Wynwood"]);
  assert.deepEqual(results("nueva sede"), []);
});

test("Las fechas en lenguaje natural y numéricas muestran el turno de la noche elegida en Paraguay", () => {
  const december = "2026-12-28T17:00";
  const clubs = { "sanber-amelia": "21:30 hs", "sanber-papaya-park": "23:00 hs", "sanber-tao": "" };
  for (const date of ["2 enero", "02/01", "2/1/2027", "sábado 2 de enero de 2027"]) {
    assert.deepEqual(dayResults("boliches de Sanber el " + date, december), clubs, date);
  }
  assert.deepEqual(dayResults("Papaya 2 enero", december), { "sanber-papaya-park": "23:00 hs" });
  assert.deepEqual(dayResults("Amelia 2 de enero", december), { "sanber-amelia": "21:30 hs" });
  for (const date of ["10 de enero", "02/01/2026", "31/02", "viernes 02/01", "mañana 02/01", "hoy 02/01"]) {
    assert.deepEqual(dayResults("Amelia " + date, december), {}, date);
  }
  const query = "discotecas en Sanber 02/01";
  assert.equal(catalogDestination(query), "/san-bernardino/discotecas?q=" + encodeURIComponent(query));
});

test("La agenda encuentra invitados solo en su propia discoteca, noche y ciudad", () => {
  const december = "2026-12-28T17:00";
  const papaya = ["sanber-papaya-park"];
  const amelia = ["sanber-amelia"];
  for (const text of ["Darell", "Darell 30/01", "Papaya 30 enero con Darell", "boliche +18 Lázaro Boldrini 6/2", "Diego Maciel este finde"]) {
    assert.deepEqual(Object.keys(dayResults(text, december)), papaya, text);
  }
  assert.deepEqual(Object.keys(dayResults("Lauta", december)), amelia);
  assert.deepEqual(dayResults("Darell", december), { "sanber-papaya-park": "23:00 hs" });
  assert.deepEqual(dayResults("Lauta", december), { "sanber-amelia": "21:30 hs" });
  assert.deepEqual(dayResults("Villa Aurora 01/07/2027", december), {});
  assert.deepEqual(dayResults("Villa Aurora 02/01", december), { "sanber-villa-aurora": "16:00–01:00 hs" });
  assert.deepEqual(dayResults("PuraPinta 03/02/2027", december), { "sanber-purapinta": "18:00–00:00 hs" });
  assert.deepEqual(Object.keys(dayResults("Amelia 02/01 con Lauta", december)), amelia);
  for (const text of ["Darell 02/01", "Darell este finde", "Darell Diego Maciel", "Lauta Papaya",
    "bares Darell", "Darell en Asunción", "Darell +21", "Lauta el 4/1"]) {
    assert.deepEqual(dayResults(text, december), {}, text);
  }
  const night = "2027-01-03T05:59";
  assert.deepEqual(Object.keys(dayResults("Lauta hoy 02/01", night)), amelia);
  assert.deepEqual(dayResults("Lauta ahora 02/01", night), {});
  assert.deepEqual(dayResults("Darell hoy", night), {});
  assert.deepEqual(dayResults("Lauta", "2027-01-03T06:00"), {});
  assert.deepEqual(dayResults("Papaya con Darell", "2027-01-31T06:00"), {});
});

test("La fecha civil de un show de madrugada identifica su propia apertura solo con el artista", () => {
  const at = "2026-12-31T18:00";
  const amelia = { "sanber-amelia": "21:30 hs" };
  for (const text of ["Lauta 2 de enero", "Lauta el 3/1", "Lauta domingo 3 enero 2027", "Joaco Ojeda 02/01"]) {
    assert.deepEqual(dayResults(text, at), amelia, text);
  }
  for (const text of ["Amelia 03/01", "Joaco Ojeda 03/01", "Joaco y Lauta 03/01", "FMK 03/01", "Lauta 09/01", "show 09/01"]) {
    assert.deepEqual(dayResults(text, at), {}, text);
  }
  assert.deepEqual(dayResults("Lauta 3 de enero", "2027-01-03T05:59"), amelia);
  assert.deepEqual(dayResults("Lauta 3 de enero", "2027-01-03T06:00"), {});
});

test("La agenda por mes conserva el año, la fecha del artista y la última noche vigente", () => {
  const at = "2026-12-31T18:00";
  const clubs = { "sanber-amelia": "21:30 hs", "sanber-papaya-park": "23:00 hs", "sanber-tao": "" };
  const query = "boliches Sanber enero";
  assert.equal(catalogDestination(query), "/san-bernardino/discotecas?q=" + encodeURIComponent(query));
  for (const text of [query, "fechas en San Ber", "discotecas de Sanber sábados de enero de 2027"]) {
    assert.deepEqual(dayResults(text, at), clubs, text);
  }
  for (const text of ["Papaya fechas", "Papaya Park enero 2027", "Papaya agenda febrero", "Darell enero"]) {
    assert.deepEqual(dayResults(text, at), { "sanber-papaya-park": "23:00 hs" }, text);
  }
  for (const text of ["Kchiporros 9 de enero", "FMK enero", "Cele Arrabal 23/01", "Japiaguar y Cande Gariso 30/01"]) {
    assert.deepEqual(dayResults(text, at), { "sanber-amelia": "21:30 hs" }, text);
  }
  for (const text of ["enero 2026", "Papaya marzo", "Amelia febrero 2027", "Darell febrero", "FMK 9 de enero",
    "Papaya y FMK", "fechas en Asu", "boliches Sanber viernes de enero", "Kchiporros FMK"]) {
    assert.deepEqual(dayResults(text, at), {}, text);
  }
  assert.deepEqual(dayResults("Papaya enero", "2027-01-31T06:00"), {});
  assert.deepEqual(dayResults("Papaya entradas", "2027-02-07T05:59"), { "sanber-papaya-park": "23:00 hs" });
  for (const text of ["Papaya entradas", "Papaya fechas", "Papaya febrero", "Papaya mesas"]) {
    assert.deepEqual(dayResults(text, "2027-02-07T06:00"), {}, text);
  }
});

test("Los artistas confirmados no se transfieren al cambiar de sede, identidad o modalidad", () => {
  const papaya = live.find(v => v.slug === "sanber-papaya-park")!;
  const query = catalogQuery("Darell", new Date("2027-01-01T18:00:00-03:00"));
  assert.ok(matchesCatalogQuery(papaya, query, ""));
  for (const change of [{ id: "otro" }, { slug: "otra-sede" }, { city: "Asunción" }, { name: "Otro" },
    { commercial_mode: "affiliated_active" as const }, { type: "bar" as const }]) {
    assert.equal(matchesCatalogQuery({ ...papaya, ...change }, query, ""), false);
  }
});

test("Los descriptores respetan la identidad de la ficha y la apertura confirmada", () => {
  const bar = venues.find(({ venue }) => venue.slug === "mala-vecina")!.venue;
  const query = catalogQuery("rooftop");
  assert.ok(matchesCatalogQuery(bar, query, ""));
  for (const change of [{ id: "otro" }, { slug: "otra-sede" }, { name: "Otro" }, { city: "San Bernardino" }, { type: "club" as const }]) {
    assert.equal(matchesCatalogQuery({ ...bar, ...change }, query, ""), false);
  }
  const now = catalogQuery("rooftops abiertos ahora");
  assert.equal(matchesCatalogQuery({ ...bar, is_open_now: false }, now, ""), false);
  assert.equal(matchesCatalogQuery({ ...bar, is_open_now: true }, now, ""), true);
});

test("Terraza y terrazas devuelven los mismos bares, con o sin ciudad", () => {
  const expected = venues.filter(({ venue }) => venue.type === "bar" && venue.attributes.includes("Terraza"))
    .map(({ venue }) => venue.name);
  assert.ok(expected.length);
  assert.deepEqual(results("bares con terrazas"), expected);
  assert.deepEqual(results("bares con terraza"), expected);
  assert.deepEqual(results("bares con terrazas en Sanber"), results("bares en Sanber con terraza"));
  assert.deepEqual(results("terrazas en Asunción"), results("terraza en Asunción"));
});

test("Carta, coctelería y patio filtran bares sin exigir el nombre del local", () => {
  const at = "2027-01-06T19:30";
  const slugs = (text: string) => Object.keys(dayResults(text, at));
  const asu = ["chinchilla", "koape-rooftop", "los-lopez-bar-de-rio", "mala-vecina", "recoleto"];
  const raw = "bares en Asunción con carta";
  assert.equal(catalogDestination(raw), "/asuncion/bares?q=" + encodeURIComponent(raw));
  for (const text of [raw, "bar con menú en Asu", "cartas de bares en Asunción", "menús en Asunción",
    "bares de coctelería en Asunción", "coctelerias en Asu", "bar con cóctel en Asu", "bares con cocteles en Asunción"]) {
    assert.deepEqual(slugs(text), asu, text);
  }
  const menus = Object.entries(details).filter(([path, v]) => path.startsWith("/bar/") && venueTopics(v, at.slice(0, 10)).menu);
  assert.deepEqual(slugs("carta"), menus.map(([path]) => path.split("/")[2]));
  assert.deepEqual(slugs("bares con patio"), ["chinchilla"]);
  assert.deepEqual(slugs("bares con patios y música en vivo en Asu"), ["chinchilla"]);
  assert.deepEqual(slugs("bares con carta y terrazas en Asu con reservas"), ["koape-rooftop", "los-lopez-bar-de-rio"]);
  assert.deepEqual(slugs("bar con coctelería y terraza sin reserva en Asunción"), ["mala-vecina"]);
  for (const text of ["patio en Sanber", "bares con patio y terraza", "bares con patio sin reservas",
    "discotecas con carta", "discotecas de Asunción con entradas", "discotecas con mesas", "Wynwood con menú"]) {
    assert.deepEqual(slugs(text), [], text);
  }
});

test("Los planes de Sanber usan servicios concretos de la ficha y mantienen reservas y turnos", () => {
  const slugs = (text: string) => Object.keys(dayResults(text, "2027-01-06T19:00"));
  for (const text of ["¿Dónde merendar en Sanber?", "dónde cenar en San Ber", "cafés en San Bernardino",
    "bares para ir a cenar en Sanber", "merienda con mascotas"]) {
    assert.deepEqual(slugs(text), ["sanber-villa-aurora"], text);
  }
  for (const text of ["atardecer Sanber", "bar con vista al lago", "bares frente al lago San Bernardino",
    "sunset con terraza", "bares pet friendly con reservas en Sanber", "ver el atardecer el jueves"]) {
    assert.deepEqual(slugs(text), ["sanber-hetu"], text);
  }
  assert.deepEqual(slugs("bares que aceptan mascotas en Sanber"), ["sanber-hetu", "sanber-villa-aurora"]);
  assert.deepEqual(slugs("bares con cerveza artesanal en Sanber"), ["sanber-kessel"]);
  assert.deepEqual(slugs("bar con mesa de pool en Sanber"), ["sanber-purapinta"]);
  for (const text of ["merendar con reserva en Sanber", "atardecer el domingo", "pool en Asunción",
    "bar frente al lago con pool", "discotecas pet friendly", "Villa Aurora reservas"]) {
    assert.deepEqual(slugs(text), [], text);
  }
  const hetu = live.find(v => v.slug === "sanber-hetu")!;
  for (const change of [{ id: "otro" }, { commercial_mode: "affiliated_active" as const }]) {
    for (const term of ["pet friendly", "atardecer"]) {
      assert.equal(matchesCatalogQuery({ ...hetu, ...change }, catalogQuery(term), ""), false);
    }
  }
});

test("Los filtros usan la ficha de la misma sede y los atributos vigentes del listado", () => {
  const bar = live.find(v => v.slug === "chinchilla")!;
  for (const text of ["carta", "patio"]) {
    const query = catalogQuery(text);
    assert.equal(matchesCatalogQuery(bar, query, ""), true, text);
    for (const change of [{ id: "otro" }, { slug: "otra-sede" }, { name: "Otro" }, { city: "San Bernardino" },
      { type: "club" as const }, { commercial_mode: "affiliated_active" as const }, { commercial_mode: undefined }]) {
      assert.equal(matchesCatalogQuery({ ...bar, ...change }, query, "Patio"), false, text);
    }
  }
  for (const text of ["coctelería", "cócteles"]) {
    assert.equal(matchesCatalogQuery({ ...bar, attributes: [] }, catalogQuery(text), text), false);
  }
});

test("Carta y patio mantienen la distinción entre abrir hoy, estar abierto ahora y un día elegido", () => {
  const bar = live.find(v => v.slug === "chinchilla")!;
  const text = "bares en Asu con carta y patio para reservar";
  const today = catalogQuery(text + " abiertos hoy");
  const now = catalogQuery(text + " abiertos ahora");
  assert.equal(matchesCatalogQuery({ ...bar, is_open_today: false }, today, ""), false);
  assert.equal(matchesCatalogQuery({ ...bar, is_open_today: true, is_open_now: false }, today, ""), true);
  assert.equal(matchesCatalogQuery({ ...bar, is_open_today: true, is_open_now: null }, now, ""), false);
  assert.equal(matchesCatalogQuery({ ...bar, is_open_now: true }, now, ""), true);
  assert.deepEqual(dayResults(text + " el jueves", "2027-01-06T19:30"), { chinchilla: "19:00–02:00 hs" });
  assert.deepEqual(dayResults(text + " el lunes", "2027-01-06T19:30"), {});
});

test("Reservas usa los canales publicados, sin incluir simples consultas", () => {
  const expected = Object.entries(details).filter(([, d]) =>
    "barService" in d && "acceptsReservations" in d.barService && d.barService.acceptsReservations
  ).map(([path]) => names[path as keyof typeof names]);
  assert.ok(expected.length);
  assert.deepEqual(results("bares con reservas"), expected);
  assert.deepEqual(results("bares con reserva"), expected);
  const terrace = ["HETŪ Sunset Bar", "Kessel San Bernardino"];
  const sanber = [...terrace, "La Carossa San Bernardino", "PuraPinta Jardín Cervecero"];
  assert.deepEqual(results("bares en Sanber con reservas"), sanber);
  assert.deepEqual(results("reservar en San Bernardino"), sanber);
  assert.deepEqual(results("bares con terrazas y reservas en Sanber"), terrace);
  assert.deepEqual(results("bares sin reservas"), ["Mala Vecina"]);
  assert.deepEqual(results("bares sin reservas en Sanber"), []);
  assert.equal(results("bares con reservas en Asunción").length, expected.length - sanber.length);
});

test("Una reserva de otra sede no se hereda al cambiar la identidad, la ciudad o el tipo", () => {
  const kessel = venues.find(({ venue }) => venue.slug === "sanber-kessel")!.venue;
  const query = catalogQuery("reservas");
  assert.ok(matchesCatalogQuery(kessel, query, ""));
  for (const change of [{ id: "otro" }, { slug: "otra-sede" }, { name: "Otro" }, { city: "Asunción" }, { type: "club" as const }]) {
    assert.equal(matchesCatalogQuery({ ...kessel, ...change }, query, ""), false);
  }
  const now = catalogQuery("bares con reservas abiertos ahora");
  assert.equal(matchesCatalogQuery({ ...kessel, is_open_now: false }, now, ""), false);
  assert.equal(matchesCatalogQuery({ ...kessel, is_open_now: true }, now, ""), true);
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

test("Las consultas por nombre admiten variantes de escritura, tipo, horarios y ubicación", () => {
  for (const text of ["Wynwood boliche", "Wynwood horarios", "Wynwood ubicación",
    "Wynwood cómo llegar", "¿Cómo llegar a Wynwood?", "¿Dónde queda Wynwood?"]) {
    assert.deepEqual(results(text), ["Wynwood"], text);
  }
  assert.deepEqual(results("celavie discoteca"), ["Cé La Vie"]);
  assert.deepEqual(results("mc carthys boliche"), ["McCarthy’s Irish Pub"]);
  assert.deepEqual(results("Pura Pinta horarios"), ["PuraPinta Jardín Cervecero"]);
  assert.deepEqual(results("Koape bar"), ["Ko’ape Rooftop"]);
  assert.deepEqual(results("Cómo llegar al bar Chinchilla"), ["Chinchilla"]);
  assert.deepEqual(results("Chinchilla reservas"), ["Chinchilla"]);
  assert.deepEqual(results("Mala Vecina sin reservas"), ["Mala Vecina"]);
  assert.deepEqual(results("Villa Aurora consultas"), ["Villa Aurora Café Resto Bar"]);
  for (const text of ["Q+ boliche", "Wynwood bar", "Papaya bar", "Koape discoteca",
    "Mala Vecina con reservas", "Mala Vecina consultas", "Villa Aurora reservas", "SAOKO entradas"]) {
    assert.deepEqual(results(text), [], text);
  }
});

test("Cada nombre publicado con una consulta de su ficha identifica solo ese local", () => {
  const now = new Date("2026-12-28T17:00:00-03:00");
  for (const [path, name] of Object.entries(names)) {
    const topic = venueTopics(details[path as keyof typeof details], "2026-12-28");
    const terms = ["", "cómo llegar", "ubicación"];
    if (path !== "/club/sanber-tao") terms.push("horarios");
    if (topic.menu) terms.push("carta");
    if (topic.tickets) terms.push("entradas");
    if (topic.tables) terms.push("mesas");
    for (const term of terms) {
      const raw = (name + " " + term).trim();
      const query = catalogQuery(raw, now);
      const hits = live.filter((v, i) => matchesCatalogQuery(v, query, venues[i].reference));
      assert.deepEqual(hits.map(v => "/" + v.type + "/" + v.slug), [path], raw);
    }
  }
});

test("Los servicios de la ficha se buscan por nombre y respetan filtros y vigencia", () => {
  const at = "2026-12-28T17:00";
  const slugs = (text: string) => Object.keys(dayResults(text, at));
  for (const text of ["entradas de Wynwood", "Wynwood mesas", "Wynwood reservas",
    "Wynwood reservar una mesa", "Wynwood Asunción entradas +21"]) {
    assert.deepEqual(slugs(text), ["wynwood-asuncion"], text);
  }
  assert.deepEqual(slugs("Papaya Park entradas"), ["sanber-papaya-park"]);
  assert.deepEqual(slugs("Papaya entradas 30 enero Darell"), ["sanber-papaya-park"]);
  assert.deepEqual(slugs("Amelia Sanber mesas 02/01"), ["sanber-amelia"]);
  const amelia = live.find(v => v.slug === "sanber-amelia")!;
  for (const text of ["Amelia entradas 02/01", "Amelia mesas", "Amelia reservas"]) {
    const query = catalogQuery(text, new Date("2027-01-02T21:30:00-03:00"));
    const closed = { ...amelia, is_open_today: false, operational_date: "2027-01-02" };
    assert.equal(matchesCatalogQuery(closed, query, ""), false);
    assert.equal(matchesCatalogQuery({ ...closed, operational_date: "2027-01-01" }, query, ""), true);
  }
  assert.deepEqual(slugs("Chinchilla carta"), ["chinchilla"]);
  assert.deepEqual(slugs("menú de Ko’ape"), ["koape-rooftop"]);
  assert.deepEqual(slugs("Pura Pinta carta Sanber"), ["sanber-purapinta"]);
  assert.deepEqual(Object.keys(dayResults("Amelia entradas", "2027-01-03T06:00")), ["sanber-amelia"]);
  assert.deepEqual(Object.keys(dayResults("Amelia entradas", "2027-01-31T06:00")), []);
  assert.deepEqual(Object.keys(dayResults("Amelia mesas", "2027-01-03T06:00")), []);
  assert.deepEqual(slugs("Amelia entradas 9 enero"), ["sanber-amelia"]);
  for (const text of ["Papaya entradas 02/01 Darell", "Amelia mesas 9 enero", "Amelia reservas Kchiporros", "Wynwood entradas +18",
    "Papaya Park entradas Asunción", "McCarthy’s carta", "Wynwood carta", "Chinchilla entradas",
    "Wynwood entradas abierto ahora", "Avenida España mesas", "Sanber entradas", "Plaza Moiety entradas"]) {
    assert.deepEqual(slugs(text), [], text);
  }
  assert.deepEqual(slugs("reservar en San Bernardino"), ["sanber-hetu", "sanber-kessel", "sanber-la-carossa", "sanber-purapinta"]);
});

test("Otra identidad o modalidad no hereda entradas ni mesas informativas por el nombre", () => {
  const club = live.find(v => v.slug === "wynwood-asuncion")!;
  for (const query of ["Wynwood entradas", "Wynwood reservas", "Wynwood mesas"].map(text => catalogQuery(text))) {
    assert.ok(matchesCatalogQuery(club, query, ""));
    for (const change of [{ id: "otro" }, { slug: "otra-sede" }, { city: "San Bernardino" },
      { commercial_mode: "affiliated" as const }, { commercial_mode: undefined }, { name: "Wynwood 2" }]) {
      assert.equal(matchesCatalogQuery({ ...club, ...change }, query, ""), false);
    }
  }
});

test("La apertura anunciada cuenta para hoy, pero el estado actual requiere confirmación", () => {
  const today = catalogQuery("discotecas abiertas hoy");
  const now = catalogQuery("bares abiertos ahora");
  assert.deepEqual(catalogQuery("¿Qué boliches abren hoy en Asunción?"), catalogQuery("boliches abiertos hoy en Asunción"));
  assert.deepEqual(catalogQuery("qué discotecas abren hoy"), today);
  assert.deepEqual(catalogQuery("bares que abren hoy"), catalogQuery("bares abiertos hoy"));
  assert.equal(catalogQuery("abren mañana").hours, undefined);
  assert.equal(catalogQuery("bares que abren hoy").hours, "today");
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

test("Hoy, esta noche y ahora dependen de la intención aunque cambie el orden", () => {
  const today = catalogQuery("boliches abiertos hoy en Asunción");
  for (const raw of ["boliches hoy en Asu", "boliches para hoy en Asunción", "boliches esta noche en Asu",
    "boliches abiertos en Asunción hoy", "¿Qué boliches abren hoy en Asunción?", "¿Dónde salir a bailar hoy en Asunción?"]) {
    assert.deepEqual(catalogQuery(raw), today, raw);
  }
  assert.deepEqual(catalogQuery("bares abiertos en Asunción hoy"), catalogQuery("bares abiertos hoy en Asunción"));
  assert.deepEqual(catalogQuery("¿Qué discoteca está abierta hoy?"), catalogQuery("discoteca hoy"));
  assert.deepEqual(catalogQuery("¿Qué disco está abierta hoy?"), catalogQuery("discotecas hoy"));
  assert.deepEqual(catalogQuery("¿Dónde hay bares abiertos hoy a la noche?"), catalogQuery("bares hoy"));
  assert.deepEqual(catalogQuery("¿Dónde salir esta noche en San Ber?"), catalogQuery("hoy en Sanber"));
  assert.deepEqual(catalogQuery("¿Qué hay hoy en Asu?"), catalogQuery("hoy en Asunción"));
  assert.deepEqual(catalogQuery("bares abiertos ahora"), catalogQuery("bares ahora mismo"));
  assert.deepEqual(catalogQuery("bares abiertos"), catalogQuery("bares ahora"));
  assert.deepEqual(catalogQuery("¿Dónde tomar algo en Sanber ahora?"), catalogQuery("bares en Sanber ahora"));
  assert.equal(catalogQuery("¿Qué discotecas están abiertas?").hours, "now");
  assert.equal(catalogQuery("salir ahora").hours, "now");
  assert.equal(catalogQuery("esta noche").hours, "today");
  assert.equal("when" in today, false);
});

test("Consultar un horario no exige que el local esté abierto en ese momento", () => {
  assert.deepEqual(results("¿A qué hora abre Wynwood?"), ["Wynwood"]);
  assert.deepEqual(results("a qué hora cierra Chinchilla"), ["Chinchilla"]);
  assert.deepEqual(results("horarios de McCarthy's"), ["McCarthy’s Irish Pub"]);
  assert.equal(catalogQuery("a qué hora abre Papaya Park hoy").hours, "today");
  assert.deepEqual(catalogQuery("a qué hora abre Papaya Park mañana"), catalogQuery("Papaya Park mañana"));
});

test("El día solicitado se conserva para el calendario de la sede sin mezclar el estado actual", () => {
  const days = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  days.forEach((day, index) => {
    const query = catalogQuery("¿Qué boliches abren este " + day + " en Sanber?");
    assert.deepEqual(query, { ...catalogQuery("boliches en Sanber"), when: index });
    assert.equal(query.hours, undefined);
  });
  assert.deepEqual(catalogQuery("bares abiertos los sábados"), { ...catalogQuery("bares"), when: 6 });
  assert.deepEqual(catalogQuery("abren los domingos"), { ...catalogQuery(""), when: 0 });
  assert.deepEqual(catalogQuery("boliches este fin de semana en Sanber"),
    { ...catalogQuery("boliches en Sanber"), when: "weekend" });
  assert.deepEqual(catalogQuery("lugares para salir este finde en San Ber"),
    { ...catalogQuery("Sanber"), when: "weekend" });
  assert.deepEqual(catalogQuery("abren mañana"), { ...catalogQuery(""), when: "tomorrow" });
  assert.deepEqual(catalogQuery("bares en Asu mañana por la noche"), { ...catalogQuery("bares en Asunción"), when: "tomorrow" });
  assert.deepEqual(catalogQuery("boliches en San Ber el sábado a la noche"), { ...catalogQuery("boliches en Sanber"), when: 6 });
  assert.equal("when" in catalogQuery("Cé La Vie"), false);
  assert.equal("when" in catalogQuery("san"), false);
});

test("La edad exacta, la música y las reservas conservan las restricciones de cada ficha", () => {
  for (const suffix of ["18+", "18 +", "+ 18", "para mayores de 18", "desde los 18 años"]) {
    assert.deepEqual(results("boliches " + suffix), results("boliches +18"), suffix);
  }
  assert.ok(!results("bares 18+").includes("HETŪ Sunset Bar"));
  assert.ok(!results("boliches 18+").includes("Wynwood"));
  assert.deepEqual(results("clubes con música electrónica en Asu"), ["Club Constitución"]);
  assert.deepEqual(results("discotecas de música reguetón 18+ en Asu"), results("boliches de reggaetón +18 en Asunción"));
  assert.deepEqual(results("bares para reservar"), results("bares con reserva"));
  assert.deepEqual(results("¿Dónde puedo reservar una mesa en San Ber?"), [
    "HETŪ Sunset Bar", "Kessel San Bernardino", "La Carossa San Bernardino", "PuraPinta Jardín Cervecero",
  ]);
  assert.deepEqual(results("bares sin reserva en Asu"), ["Mala Vecina"]);
  assert.deepEqual(results("bares para after office"), ["Recoleto"]);
  assert.deepEqual(results("bares en zona Ciudad Nueva con música en vivo"), ["Chinchilla"]);
  assert.deepEqual(results("bares con música en vivo en Ciudad Nueva"), ["Chinchilla"]);
  assert.deepEqual(results("discotecas en el barrio Villa Morra"), ["Space"]);
  assert.deepEqual(results("bares en zona sin identificar"), []);
});
