import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  parties,
  eventUrl,
  filterParties,
  currentEntries,
  freeAdmission,
  finished,
  priceLabel,
  guidePath,
} from "../src/components/yearEnd/guide/program";
import { publicSeo, siteOrigin } from "../src/lib/publicSeo";
import { resolvePublicEntry, yearEndPaths } from "../src/components/prelaunch/publicPaths";
import { projectPosition, mapWidth, mapHeight } from "../src/components/discovery/map/projection";
import { dateOptions, season, when } from "../src/components/yearEnd/guide/calendar";
import routes from "../src/components/yearEnd/guide/routes.json";

test("Las fechas de tarjetas, búsqueda, enlaces y filtros coinciden con la fecha civil de cada fiesta", () => {
  const other = { date: "2027-01-02" };
  assert.equal(when(other), "2 ene");
  assert.equal(season(other), "Fin de Año");
  assert.deepEqual(dateOptions([other, ...parties, other]).map(item => item.label),
    ["Todas las fechas", "Navidad · 25 dic", "Año Nuevo · 1 ene", "2 ene"]);
  assert.equal(filterParties("25 dic", "").length, 6);
  assert.deepEqual(routes, parties.map(({slug, title, date, place, city}) => ({slug, title, date, place, city})));
});

test("Guide and organizer pages have distinct public URLs and canonical metadata", () => {
  assert.match(publicSeo(guidePath)!.title, /Guía de fiestas/);
  assert.match(publicSeo("/fin-de-ano")!.description, /Organizás/);
  assert.equal(publicSeo("/fin-de-ano/fiesta/umbral"), undefined);
  assert.deepEqual(parties.map(eventUrl), yearEndPaths);
  for (const pathname of [guidePath, ...yearEndPaths]) {
    assert.equal(publicSeo(pathname)?.canonical, siteOrigin + pathname);
    assert.equal(resolvePublicEntry({ pathname, search: "", hash: "" }, true), pathname + "#" + pathname);
  }
});

// Read the JPEG frame itself. Checking only program.json misses an incorrectly exported flyer.
function flyerSize(path: string) {
  const jpeg = readFileSync(path);
  assert.equal(jpeg.readUInt16BE(0), 0xffd8, path);
  for (let offset = 2; offset + 9 <= jpeg.length; ) {
    const marker = jpeg.readUInt16BE(offset);
    if (marker === 0xffc0 || marker === 0xffc2) {
      return [jpeg.readUInt16BE(offset + 7), jpeg.readUInt16BE(offset + 5)];
    }
    if (marker === 0xffda || marker === 0xffd9) break;
    offset += 2 + jpeg.readUInt16BE(offset + 2);
  }
  assert.fail("No se encontraron las dimensiones de " + path);
}

test("Los flyers de la guía de Fin de Año coinciden con las tarjetas 4:5", () => {
  for (const p of parties) {
    assert.deepEqual(flyerSize("public" + p.art), [1080, 1350], p.slug);
    assert.deepEqual([p.width, p.height], [1080, 1350], p.slug);
  }
});

test("Reviewed guide contains unique events, offers and verified pins", () => {
  const ids = new Set<string>();
  assert.equal(parties.length, 20);
  assert.equal(parties.filter((p) => !p.start).length, 6);
  assert.equal(parties.flatMap((p) => p.entries).length, 29);
  assert.equal(parties.flatMap((p) => p.tables).length, 52);
  for (const p of parties) {
    assert.ok(p.id.startsWith(p.date + "-"));
    for (const row of [p, ...p.tables, ...p.entries]) {
      assert.ok(!ids.has(row.id));
      ids.add(row.id);
    }
    const { x, y } = projectPosition(p.geo[0], p.geo[1]);
    assert.ok(x >= 0 && x < mapWidth && y >= 0 && y < mapHeight);
    if (p.mode === "ticketera")
      assert.match(p.entryUrl, /^https:\/\/(ticketea\.com\.py|dlirio\.entry\.com\.py|feverup\.com|underaccess\.com)\//);
    if (p.mode === "consultas") assert.equal(p.entryUrl, "");
    if (p.mode === "whatsapp") assert.match(p.entryUrl, /^https:\/\/wa\.me\/595\d{9}$/);
    if (p.mode === "instagram") assert.match(p.entryUrl, /^https:\/\/www\.instagram\.com\//);
    for (const t of p.tables) {
      if (t.state === "Agotado") continue;
      if (p.slug === "spinoel") assert.equal(t.primary, "https://www.instagram.com/spin0rama_/");
      else assert.match(t.primary, /^https:\/\/wa\.me\/595\d{9}$/);
    }
  }
});

test("Local dates, unknown hours, sales and time limits remain independent", () => {
  assert.equal(filterParties("", "2026-12-25").length, 6);
  assert.equal(filterParties("", "2027-01-01").length, 14);
  assert.equal(filterParties("mcCarthys", "").length, 2);
  const bySlug = (slug: string) => parties.find((e) => e.slug === slug)!;
  assert.equal(bySlug("zazil").start, "");
  assert.equal(bySlug("ox-grupo-flo").start, "00:00");
  const free = bySlug("mccarthys-grinchmas");
  assert.equal(currentEntries(free, "2026-12-25 01:29").length, 1);
  assert.equal(currentEntries(free, "2026-12-25 01:30").length, 0);
  assert.equal(priceLabel(free, "2026-12-25 01:30"), "Consultar ingreso");
  const jacks = bySlug("jacks-ologram-groovers");
  assert.equal(currentEntries(jacks, "2026-12-20 23:59").length, 2);
  assert.equal(currentEntries(jacks, "2026-12-21 00:00").length, 0);
  assert.match(priceLabel(jacks, "2026-12-21 00:00"), /Ticketea/);
  assert.equal(finished(bySlug("ox-grupo-flo"), "2027-01-01 06:00"), true);
  assert.equal(bySlug("ce-la-vie").tables.filter((t) => t.state === "Agotado").length, 2);
  assert.equal(bySlug("wynwood-starlight").entries[0].reference, true);
  assert.equal(priceLabel(bySlug("la-dulceria-xmas"), "2026-12-23 21:24"), "Mesas");
});

test("Space y La Fernetería mantienen las consultas sin inventar tarifas ni horarios", () => {
  const [space] = filterParties("space", "2026-12-25");
  const [ferne] = filterParties("ferneteria", "2027-01-01");
  assert.deepEqual([space.start, space.age, space.tableUrl], ["01:00", "18", "https://wa.me/595971795599"]);
  assert.deepEqual([ferne.start, ferne.age, ferne.tableUrl], ["", "21", "https://wa.me/595981546736"]);
  assert.match(ferne.artists, /Monte.*01:00/);
  assert.equal(finished(ferne, "2027-01-01 01:00"), false);
  for (const e of [space, ferne]) {
    assert.equal(e.mode, "consultas");
    assert.equal(e.entries.length + e.tables.length, 0);
    assert.equal(priceLabel(e, e.date + " 01:00"), "Mesas");
  }
  assert.equal(filterParties("space", "2027-01-01")[0].entries[0].price, 140000);
  assert.equal(filterParties("california", "").length, 0);
});

test("SPINOEL separa Under Access, puerta y mesas por mensaje directo", () => {
  const [e] = filterParties("spinoel", "2026-12-25");
  assert.deepEqual([e.start, e.end, e.age], ["01:30", "10:00", ""]);
  assert.deepEqual([e.mode, e.provider, e.entryUrl],
    ["ticketera", "Under Access", "https://underaccess.com/spinorama/spinoel"]);
  assert.deepEqual(e.entries.map(r => [r.label, r.price, r.url]),
    [["Anticipada", 100000, e.entryUrl], ["En puerta", 150000, ""]]);
  assert.equal(e.tableUrl, "https://www.instagram.com/spin0rama_/");
  assert.deepEqual(e.tables.map(t => [t.name, t.price, t.credit]), [
    ["Main Box", 1500000, 1500000], ["Upper Floor", 800000, 800000],
    ["Private Box", null, null], ["Mesa VIP", null, null],
  ]);
  assert.ok(e.tables.every(t => !t.passes && t.tickets === null && t.primary === e.tableUrl));
  assert.equal(finished(e, "2026-12-25 10:00"), true);
});

test("Volantis changes admission at midnight and closes the next morning", () => {
  const party = parties.find(p => p.slug === "volantis-xmas-trip")!;
  assert.equal(party.date, "2026-12-25");
  assert.equal(party.start, "23:00");
  assert.equal(party.entryUrl, "");
  assert.equal(party.ask, "");
  assert.match(party.tableUrl, /^https:\/\/wa\.me\/595\d{9}$/);
  assert.equal(priceLabel(party, "2026-12-25 23:59"), "Libre hasta medianoche");
  assert.match(freeAdmission(currentEntries(party, "2026-12-25 23:59")).detail!, /100\.000/);
  assert.equal(priceLabel(party, "2026-12-26 00:00"), "Gs. 100.000");
  assert.equal(freeAdmission(currentEntries(party, "2026-12-26 00:00")).title, "Entrada Gs. 100.000");
  assert.equal(finished(party, "2026-12-26 06:29"), false);
  assert.equal(priceLabel(party, "2026-12-26 06:30"), "Finalizada");
});

test("LIV and Boticario keep their admission channels separate from table reservations", () => {
  const liv = parties.find(p => p.slug === "liv-new-year")!;
  assert.equal(liv.mode, "consultas");
  assert.equal(liv.entryUrl, "");
  assert.match(liv.ask, /^https:\/\/wa\.me\/595\d{9}$/);
  assert.deepEqual(liv.entries.map(t => t.price), [80000, 100000]);
  assert.deepEqual(liv.tables.map(t => [t.price, t.tickets, t.credit]), [[1000000, 5, 600000], [2000000, 10, 1200000]]);
  const boticario = parties.find(p => p.slug === "boticario")!;
  assert.deepEqual([boticario.start, boticario.end], ["00:30", "06:00"]);
  assert.equal(boticario.mode, "ticketera");
  assert.equal(boticario.entryUrl, "https://feverup.com/m/879811");
  assert.ok(boticario.entries.every(t => t.url === boticario.entryUrl && t.batch === "Fase 1"));
  assert.equal(boticario.tables.length, 6);
  assert.match(boticario.tableUrl, /^https:\/\/wa\.me\/595\d{9}$/);
});
