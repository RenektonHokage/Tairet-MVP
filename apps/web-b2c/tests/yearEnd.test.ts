import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
  parties,
  eventUrl,
  filterParties,
  currentEntries,
  finished,
  priceLabel,
  guidePath,
} from "../src/components/yearEnd/guide/program";
import { publicSeo, siteOrigin } from "../src/lib/publicSeo";
import { resolvePublicEntry, yearEndPaths } from "../src/components/prelaunch/publicPaths";
import { projectPosition, mapWidth, mapHeight } from "../src/components/discovery/map/projection";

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

test("Reviewed guide contains unique events, offers, files and verified pins", () => {
  const ids = new Set<string>();
  assert.equal(parties.length, 15);
  assert.equal(parties.filter((p) => !p.start).length, 6);
  assert.equal(parties.flatMap((p) => p.entries).length, 23);
  assert.equal(parties.flatMap((p) => p.tables).length, 46);
  for (const p of parties) {
    assert.ok(existsSync("public" + p.art));
    assert.ok(p.id.startsWith(p.date + "-"));
    for (const row of [p, ...p.tables, ...p.entries]) {
      assert.ok(!ids.has(row.id));
      ids.add(row.id);
    }
    const { x, y } = projectPosition(p.geo[0], p.geo[1]);
    assert.ok(x >= 0 && x < mapWidth && y >= 0 && y < mapHeight);
    if (p.mode === "ticketera")
      assert.match(p.entryUrl, /^https:\/\/(ticketea\.com\.py|dlirio\.entry\.com\.py)\//);
    if (p.mode === "consultas") assert.equal(p.entryUrl, "");
    if (p.mode === "whatsapp") assert.match(p.entryUrl, /^https:\/\/wa\.me\/595\d{9}$/);
    if (p.mode === "instagram") assert.match(p.entryUrl, /^https:\/\/www\.instagram\.com\//);
    for (const t of p.tables) {
      if (t.state !== "Agotado") assert.match(t.primary, /^https:\/\/wa\.me\/595\d{9}$/);
    }
  }
});

test("Local dates, unknown hours, sales and time limits remain independent", () => {
  assert.equal(filterParties("", "2026-12-25").length, 3);
  assert.equal(filterParties("", "2027-01-01").length, 12);
  assert.equal(filterParties("mcCarthys", "").length, 2);
  const bySlug = (slug: string) => parties.find((e) => e.slug === slug)!;
  assert.equal(bySlug("zazil").start, "");
  assert.equal(bySlug("ox-grupo-flo").start, "00:00");
  const free = bySlug("mccarthys-grinchmas");
  assert.equal(currentEntries(free, "2026-12-25 01:29").length, 1);
  assert.equal(currentEntries(free, "2026-12-25 01:30").length, 0);
  const jacks = bySlug("jacks-ologram-groovers");
  assert.equal(currentEntries(jacks, "2026-12-20 23:59").length, 2);
  assert.equal(currentEntries(jacks, "2026-12-21 00:00").length, 0);
  assert.match(priceLabel(jacks, "2026-12-21 00:00"), /Ticketea/);
  assert.equal(finished(bySlug("ox-grupo-flo"), "2027-01-01 06:00"), true);
  assert.equal(bySlug("ce-la-vie").tables.filter((t) => t.state === "Agotado").length, 2);
  assert.equal(bySlug("wynwood-starlight").entries[0].reference, true);
  assert.equal(priceLabel(bySlug("la-dulceria-xmas"), "2026-12-23 21:24"), "Mesas");
});
