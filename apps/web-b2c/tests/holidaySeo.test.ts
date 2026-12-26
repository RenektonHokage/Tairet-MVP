import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderPage } from "../publicPageEntries";
import { holidayRoutes } from "../scripts/holiday-routes";
import { linkedVenues } from "../src/lib/holidayVenues";
import { eventUrl, parties } from "../src/components/yearEnd/guide/program";
import { holidayDocument, holidaySeo } from "../src/lib/holidaySeo";
import { publicSeo, siteOrigin } from "../src/lib/publicSeo";

const template = readFileSync("index.html", "utf8");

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
  const ferneteria = holidaySeo(party("la-ferneteria"), siteOrigin);
  assert.equal(ferneteria.schema.startDate, "2027-01-01");
  assert.equal(ferneteria.schema.endDate, undefined);
  assert.doesNotMatch(ferneteria.summary[0], /\d\d:\d\d/);
  assert.match(ferneteria.schema.description, /DJ Monte/);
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
  const trip = holidaySeo(party("volantis-xmas-trip"), siteOrigin);
  assert.equal(trip.schema.endDate, "2026-12-26T06:30:00-03:00");
  const cover = party("cover-new-year");
  assert.equal(holidaySeo(cover, siteOrigin).schema.endDate, undefined);
  assert.equal(holidaySeo({ ...cover, end: "03:00" }, siteOrigin).schema.endDate, "2027-01-01T03:00:00-03:00");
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

test("HTML inicial, imagen social, datos estructurados y enlaces salen de la misma ficha", () => {
  for (const e of parties) {
    const path = eventUrl(e);
    const page = holidayDocument(e);
    const html = renderPage(template, publicSeo(path));
    const scripts = [...html.matchAll(/<script id="tairet-event-schema" type="application\/ld\+json">(.*?)<\/script>/g)];
    assert.equal(page.archived, e.date === "2026-12-25");
    assert.equal(scripts.length, page.archived ? 0 : 1);
    if (page.archived) {
      assert.match(html, /noindex, follow/);
      assert.match(html, /Evento finalizado/);
    } else assert.deepEqual(JSON.parse(scripts[0][1]), page.holiday!.schema);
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
  assert.throws(() => holidayRoutes([{ ...last, venueId: "no-existe" }]), /identidad/);
  assert.throws(() => holidayRoutes([{ ...last, city: "San Bernardino" }]), /ciudad/);
  assert.throws(() => holidayRoutes([{ ...last, seriesVenueId: last.venueId }]), /ciclo/);
  assert.throws(() => holidayRoutes([last, last]), /ID o ruta/);
});
