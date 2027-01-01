import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderPage } from "../publicPageEntries";
import { holidayRoutes } from "../scripts/holiday-routes";
import { holidayPreviews } from "../scripts/holiday-previews";
import { linkedVenues } from "../src/lib/holidayVenues";
import { eventUrl, parties, type Holiday } from "../src/components/yearEnd/guide/program";
import { archivedParty, holidayTitle, season } from "../src/components/yearEnd/guide/calendar";
import { holidayDocument, holidaySeo } from "../src/lib/holidaySeo";
import { publicSchemas, publicSeo, siteOrigin } from "../src/lib/publicSeo";

const template = readFileSync("index.html", "utf8");

// Exercise the active template without changing the published dates in the archive.
function activeFixture(e: Holiday): Holiday {
  return { ...e, date: e.date.endsWith("12-31") ? "2027-12-31" : "2028-01-01",
    title: e.title.replace(/ 2027$/, " 2028") };
}

function party(slug: string) {
  const event = parties.find(item => item.slug === slug);
  assert.ok(event, slug);
  return event;
}

test("Todas las fichas de la guía describen su fecha, sede y flyer sin publicar ofertas ni canales privados", () => {
  for (const e of parties) {
    const { schema, summary, image, description } = holidaySeo(e, siteOrigin);
    assert.equal(schema["@type"], "Event");
    assert.equal(schema.url, siteOrigin + eventUrl(e));
    assert.equal(schema.name, e.title);
    assert.equal(image, siteOrigin + e.art);
    assert.equal(schema.image, image);
    assert.equal(schema.location.name, e.place);
    assert.equal(schema.location.address.addressLocality, e.city);
    assert.equal(schema.location.address.streetAddress, e.address);
    assert.equal(schema.location.address.addressCountry, "PY");
    assert.equal(schema.location.url, undefined);
    assert.equal(schema.location["@id"], undefined);
    assert.equal(!!schema.location.geo, e.geoRef === "Sede");
    assert.ok(summary.includes(e.desc));
    assert.ok(summary.join(" ").includes(e.address));
    assert.ok(description.includes(e.city));
    assert.equal(schema.startDate, e.date + (e.start ? "T" + e.start + ":00-03:00" : ""));
    assert.equal(!!schema.endDate, Boolean(e.start && e.end));
    if (schema.endDate) assert.ok(Date.parse(schema.endDate) > Date.parse(schema.startDate));
    if (e.ageFromProfile) assert.match(summary[0], /según el perfil/);
    assert.equal(schema.audience?.requiredMinAge, e.age && !e.ageFromProfile ? Number(e.age) : undefined);
    assert.doesNotMatch(JSON.stringify(schema), /"offers"|"eventStatus"|wa\.me|forms\.gle|instagram\.com|ticketea\.com|finalizedAsOf/);
  }
});

test("Una hora de actuación o una marca de finalización no reemplaza la apertura ni el cierre", () => {
  const show = holidaySeo({ ...party("saoko-the-first-night"), artists: "DJ invitado · 01:00" }, siteOrigin);
  assert.equal(show.schema.startDate, "2027-01-01");
  assert.equal(show.schema.endDate, undefined);
  assert.doesNotMatch(show.summary[0], /\d\d:\d\d/);
  assert.match(show.schema.description, /DJ invitado/);
  const closed = holidaySeo(party("navikilk"), siteOrigin);
  assert.equal(closed.schema.endDate, undefined);
  assert.equal(closed.schema.audience, undefined);
  assert.match(closed.summary[0], /\+18 años según el perfil/);
});

test("Medianoche, madrugada y cambio de año conservan la fecha civil de Paraguay", () => {
  const ox = holidaySeo(party("ox-grupo-flo"), siteOrigin);
  assert.equal(ox.schema.startDate, "2027-01-01T00:00:00-03:00");
  assert.equal(ox.schema.endDate, "2027-01-01T06:00:00-03:00");
  assert.equal(ox.schema.audience?.requiredMinAge, 18);
  const kova = holidaySeo(party("kova-kream"), siteOrigin);
  assert.equal(kova.schema.startDate, "2026-12-31T23:30:00-03:00");
  assert.equal(kova.schema.endDate, undefined);
  assert.equal(kova.schema.name, "El Último Mordisco · KÖVA × KREAM");
  assert.equal(kova.schema.url, siteOrigin + "/fin-de-ano/fiesta/kova-kream");
  const trip = holidaySeo(party("volantis-xmas-trip"), siteOrigin);
  assert.equal(trip.schema.endDate, "2026-12-26T06:30:00-03:00");
  const cover = party("cover-new-year");
  assert.equal(holidaySeo(cover, siteOrigin).schema.startDate, "2026-12-31T23:59:00-03:00");
  assert.equal(holidaySeo(cover, siteOrigin).schema.endDate, undefined);
  const overnight = { ...cover, date: "2026-12-31", start: "23:59", end: "03:00" };
  assert.equal(holidaySeo(overnight, siteOrigin).schema.endDate, "2027-01-01T03:00:00-03:00");
});

test("Solo una asociación explícita vincula al local y las líneas del cartel mantienen sus nombres", () => {
  const e = party("wynwood-starlight");
  const linked = holidayDocument(e).holiday!;
  assert.equal(linked.schema.location.url, siteOrigin + "/club/wynwood-asuncion");
  assert.equal(linked.schema.location["@id"], linked.schema.location.url + "#local");
  assert.ok(linked.schema.description.includes(e.artists));
  const jacks = holidaySeo(party("jacks-ologram-groovers"), siteOrigin);
  assert.match(jacks.schema.description, /Ologram · .*\nGroovers · /);
  assert.equal(jacks.schema.location.geo, undefined);
  const capitao = holidaySeo(party("after-navi-capitao"), siteOrigin);
  assert.equal(capitao.summary.join(" ").match(/Jadiyi/g)?.length, 1);
});

test("Las copias de tarjeta son más livianas, conservan el 4:5 y dejan el original como última opción", () => {
  assert.deepEqual(holidayPreviews("public"), {});
  const active = parties.filter(e => season(e) === "Año Nuevo").map(activeFixture);
  const original = parties.splice(0, parties.length, ...active);
  let previews;
  try {
    previews = holidayPreviews("public");
    assert.deepEqual(holidayPreviews("sin-copias-de-tarjeta"), {});
  } finally {
    parties.splice(0, parties.length, ...original);
  }
  assert.equal(Object.keys(previews).length, 16);
  for (const e of parties) {
    const srcSet = previews[e.art];
    if (season(e) === "Navidad") {
      assert.equal(srcSet, undefined);
      continue;
    }
    if (!srcSet) continue; // Future entries may ship only their original.
    const sources = srcSet.split(", ");
    assert.equal(sources.pop(), e.art + " " + e.width + "w");
    for (const candidate of sources) {
      const [url, width] = candidate.split(" ");
      const file = readFileSync("public" + url);
      assert.ok(file.length < readFileSync("public" + e.art).length, url);
      assert.equal(file.toString("ascii", 12, 16), "VP8 ");
      const w = file.readUInt16LE(26) & 0x3fff;
      const h = file.readUInt16LE(28) & 0x3fff;
      assert.equal(width, w + "w");
      assert.equal(w * 5, h * 4);
    }
  }
});

test("HTML inicial, imagen social, datos estructurados y enlaces salen de la misma ficha", () => {
  for (const e of parties) {
    const path = eventUrl(e);
    const page = holidayDocument(e);
    const html = renderPage(template, publicSeo(path));
    const scripts = [...html.matchAll(/<script id="tairet-event-schema" type="application\/ld\+json">(.*?)<\/script>/g)];
    assert.equal(page.archived, true);
    assert.equal(scripts.length, 0);
    const preloads = [...html.matchAll(/<link [^>]*data-entry-flyer="([^"]+)" href="([^"]+)"/g)];
    assert.equal(preloads.length, 0);
    assert.match(html, /noindex, follow/);
    assert.match(html, /Evento finalizado/);
    assert.deepEqual(publicSchemas(page), []);
    const live = publicSchemas({ ...page, archived: false });
    assert.deepEqual(live.find(([id]) => id === "tairet-event-schema")?.[1], page.holiday!.schema);
    assert.ok(html.includes('rel="canonical" href="' + siteOrigin + path + '"'));
    for (const tag of ["og:image", "twitter:image"]) {
      assert.equal(html.split('"' + tag + '" content="' + siteOrigin + e.art + '"').length, 2);
    }
    const { venue, series } = linkedVenues(e);
    for (const local of [venue, series]) {
      if (!local) continue;
      const profile = renderPage(template, publicSeo(local.path));
      assert.ok(html.includes('href="' + local.path + '"'));
      assert.doesNotMatch(profile, /href="\/fin-de-ano\/fiesta\//);
    }
    assert.equal(page.holiday!.schema.location.url, venue && siteOrigin + venue.path);
  }
});

test("Las sedes compartidas no mezclan locales, ciclos ni eventos sin local confirmado", () => {
  const last = party("the-last-of-anormal");
  assert.equal(holidayDocument(last).holiday!.schema.location.name, "Wynwood");
  assert.equal(linkedVenues(last).series?.path, "/club/anormal");
  assert.equal(linkedVenues(last).venue?.path, "/club/wynwood-asuncion");
  assert.equal(linkedVenues(party("wynwood-starlight")).venue?.path, "/club/wynwood-asuncion");
  assert.equal(linkedVenues(party("q-house-merry-xmas")).venue?.path, "/club/qmas");
  assert.equal(linkedVenues(party("ce-la-vie")).venue?.path, "/club/ce-la-vie");
  assert.equal(linkedVenues(party("cover-new-year")).venue, undefined);
  for (const [slug, path] of [["navikilk", "/bar/kilkenny"], ["after-navi-capitao", "/bar/capitao-bar-carmelitas"]]) {
    const e = party(slug);
    assert.equal(archivedParty(e), true);
    assert.equal(linkedVenues(e).venue, undefined);
    assert.equal(renderPage(template, publicSeo(eventUrl(e))).includes('href="' + path + '"'), false);
  }
  assert.throws(() => holidayRoutes([{ ...last, venueId: "no-existe" }]), /identidad/);
  assert.throws(() => holidayRoutes([{ ...last, city: "San Bernardino" }]), /ciudad/);
  assert.throws(() => holidayRoutes([{ ...last, seriesVenueId: last.venueId }]), /ciclo/);
  assert.throws(() => holidayRoutes([last, last]), /ID o ruta/);
});

test("Año Nuevo conserva la identidad del flyer y distingue la ciudad sin duplicar la edición", () => {
  const titles = new Set<string>();
  for (const e of parties) {
    const page = holidayDocument(e);
    assert.equal(page.heading, e.title);
    assert.equal(page.holiday!.schema.name, e.title);
    assert.equal(page.title, holidayTitle(e));
    assert.ok(!titles.has(page.title));
    titles.add(page.title);
    assert.ok(page.description.startsWith("Evento finalizado."));
    assert.doesNotMatch(page.description, /entradas|mesas/i);
    if (season(e) === "Navidad") {
      assert.equal(page.title, e.title + " | Navidad 2026 | TAIRET");
      continue;
    }
    if (season(e) !== "Año Nuevo") continue;
    assert.equal(page.title.match(/2027/g)?.length, 1);
    assert.equal(page.title.match(/Año Nuevo/g)?.length, 1);
    assert.ok(page.title.includes(e.city));
    assert.ok(page.description.includes(e.city));
    assert.ok(page.description.includes(e.date === "2026-12-31" ? "31 de diciembre de 2026" : "1 de enero de 2027"));
    if (e.start) assert.ok(page.description.includes(e.start));
    else assert.doesNotMatch(page.description, /\d\d:\d\d/);
    const live = holidaySeo(activeFixture(e), siteOrigin).description;
    assert.equal(live.includes("entradas"), e.entries.length > 0);
    assert.equal(live.includes("mesas"), e.tables.some(t => t.state !== "Agotado"));
    assert.doesNotMatch(page.description, /₲|Gs\.|https?:|wa\.me|disponibles/i);
  }
});

test("La descripción distingue nombre y sede y no atribuye una tarifa sin confirmar", () => {
  const page = (slug: string) => holidayDocument(party(slug));
  assert.match(page("cover-new-year").description, /Cover Singing Bar, Asunción.*31 de diciembre de 2026.*23:59/);
  const vertigo = page("vertigo-austria");
  assert.match(vertigo.canonical, /\/fin-de-ano\/fiesta\/vertigo-austria$/);
  assert.match(vertigo.description, /Terraza D’Lirio, Asunción/);
  assert.equal(vertigo.holiday!.schema.location.name, "Terraza D’Lirio");
  assert.equal(vertigo.holiday!.schema.location.address.streetAddress, "Paseo Los Árboles, Av. San Martín y Sucre");
  assert.match(page("boticario").holiday!.schema.description, /Joaco Ojeda/);
  assert.match(page("ox-grupo-flo").description, /OX × Grupo Flo en CONMEBOL, Luque.*00:00/);
  const live = (slug: string) => holidaySeo(activeFixture(party(slug)), siteOrigin).description;
  assert.match(live("wynwood-starlight"), /^Starlight en Wynwood, Asunción/);
  assert.match(live("jacks-ologram-groovers"), /^Jack’s Social Club y Jack’s Terrace, Asunción.*00:30/);
  assert.match(live("saoko-the-first-night"), /The First Night.*SAOKO.*LUX Club, Asunción/);
  const consultations = { ...activeFixture(party("navikilk")), start: "" };
  assert.match(holidaySeo(consultations, siteOrigin).description, /Asunción.*Consultas y reservas por WhatsApp/);
  assert.doesNotMatch(live("space-new-year"), /Space en Space/);
  assert.doesNotMatch(live("oleary"), /Rooftop en O’Leary/);
  assert.equal(page("oleary").holiday!.schema.startDate, "2027-01-01T01:00:00-03:00");
  const shortName = { ...activeFixture(party("ox-grupo-flo")), title: "OX", place: "Box" };
  assert.match(holidaySeo(shortName, siteOrigin).description, /^OX en Box, Luque/);
});

test("Las fichas describen el canal de cada gestión sin exponer contactos, precios ni ventas propias", () => {
  const info = (slug: string) => holidaySeo(activeFixture(party(slug)), siteOrigin).description;
  assert.match(info("ox-grupo-flo"), /entradas en Ticketea y mesas por WhatsApp/);
  for (const slug of ["wynwood-starlight", "mccarthys-first-night"]) {
    assert.doesNotMatch(info(slug), /mesas/i);
    assert.match(info(slug), /entradas/);
  }
  for (const slug of ["boticario", "zazil"]) {
    assert.match(info(slug), /entradas en puerta tras la preventa/);
    assert.doesNotMatch(info(slug), /Ticketea|21:00|16:00/);
  }
  for (const slug of ["vertigo-austria", "dlirio-noche-blanca"]) {
    assert.match(info(slug), /Consultá entradas en Entry\.$/);
    assert.doesNotMatch(info(slug), /mesas|WhatsApp/i);
  }
  assert.match(info("cover-new-year"), /23:59.*según el perfil.*entradas y mesas por WhatsApp/);
  assert.match(info("liv-new-year"), /según el perfil.*entradas y mesas por Instagram/);
  assert.match(info("ce-la-vie"), /entradas y mesas por WhatsApp/);
  assert.match(info("kova-kream"), /Paseo Sacramento.*23:30.*entradas y mesas por WhatsApp/);
  assert.match(info("mamba-carmelitas"), /^Mamba Carmelitas, Asunción.*00:00.*\+20 años.*entradas por WhatsApp/);
  for (const e of parties) {
    const doc = holidayDocument(e);
    assert.equal(doc.holiday!.schema.mainEntityOfPage, doc.canonical);
    assert.doesNotMatch(doc.description, /https?:|wa\.me|\+595|₲|Gs\.|comprá|disponibles/i);
    if (doc.archived) assert.doesNotMatch(doc.description, /Consultá|WhatsApp|Ticketea|Instagram/);
  }
});
