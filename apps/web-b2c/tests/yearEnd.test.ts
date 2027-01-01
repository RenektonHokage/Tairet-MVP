import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  parties,
  editorialOrder,
  listedParties,
  dates,
  eventUrl,
  filterParties,
  mapFilterForDate,
  mapFilters,
  mapParties,
  currentEntries,
  tablePickupNotice,
  freeAdmission,
  hasTables,
  finished,
  upcomingSale,
  priceLabel,
  guidePath,
} from "../src/components/yearEnd/guide/program";
import { buildPartyWhatsAppMessage } from "../src/lib/whatsapp";
import { fitGuideCamera } from "../src/components/yearEnd/guide/guideCamera";
import { readGuideReturn, saveGuideReturn } from "../src/components/yearEnd/guide/guideReturn";
import { pinOffsets } from "../src/components/discovery/map/pinLayout";
import { publicSeo, siteOrigin } from "../src/lib/publicSeo";
import { resolvePublicEntry, yearEndPaths } from "../src/components/prelaunch/publicPaths";
import { projectPosition, mapWidth, mapHeight } from "../src/components/discovery/map/projection";
import { archivedParty, dateOptions, hasMultipleNights, hasUpcomingParties, season, when } from "../src/components/yearEnd/guide/calendar";
import routes from "../src/components/yearEnd/guide/routes.json";
import { holidayRoutes } from "../scripts/holiday-routes";
import { MAX_FAVORITES, planMessage, readSharedPlan, validFavorites, whatsappPlan } from "../src/components/yearEnd/guide/partyPlan";

test("WhatsApp de fiestas conserva la fecha civil y distingue consultas, cantidades y sectores", () => {
  const party = { title: "Cé La Vie", date: "2027-01-01" };
  const tickets = buildPartyWhatsAppMessage(party, { kind: "entrada", count: 2, option: "Mujeres · Lote 3" });
  assert.equal(tickets, "¡Hola! Vengo de TAIRET.\nMe interesa Cé La Vie del 01/01/2027.\n¿Me confirman disponibilidad y precio total por 2 entradas (Mujeres · Lote 3)?");
  const table = buildPartyWhatsAppMessage(party, { kind: "mesa", count: 1, option: "Amigos Especiales · Pista" });
  assert.doesNotMatch(buildPartyWhatsAppMessage(party, { kind: "admission", hasPrices: true }), /cuánto cuesta/);
  assert.match(table, /1 mesa \(Amigos Especiales · Pista\)/);
  assert.match(buildPartyWhatsAppMessage(party, { kind: "package", option: "Mesa pista" }), /incluye «Mesa pista»/);
  for (const kind of ["admission", "tables", "reservation"] as const) {
    const message = buildPartyWhatsAppMessage({ title: "After Navi", date: "2026-12-25" }, { kind });
    assert.ok(message.startsWith("¡Hola! Vengo de TAIRET.\n"));
    assert.match(message, /After Navi del 25\/12\/2026/);
    assert.doesNotMatch(message, /00:00|\[|undefined/);
    assert.match(message, { admission: /ingreso/, tables: /mesas/, reservation: /reserva/ }[kind]);
  }
});

test("Mis fiestas comparte cinco opciones en orden, con una fecha y un solo enlace", () => {
  const slugs = ["oleary", "saoko-the-first-night", "mccarthys-first-night", "zazil", "ce-la-vie"];
  const selected = slugs.map(slug => parties.find(p => p.slug === slug)!);
  const text = planMessage(selected);
  assert.equal(MAX_FAVORITES, 5);
  assert.deepEqual(text.split("\n").filter(line => /^\d\./.test(line)), [
    "1. O’Leary · 01:00", "2. SAOKO", "3. McCarthy’s", "4. Zazil · 00:30", "5. Cé La Vie",
  ]);
  assert.equal(text.match(/Asunción/g)?.length, 1);
  assert.equal(text.match(/1 ene/g)?.length, 1);
  assert.equal(text.match(/https:\/\//g)?.length, 1);
  const url = new URL(text.split("\n").at(-1)!);
  assert.equal(url.origin + url.pathname, siteOrigin + "/plan");
  const plan = url.searchParams.get("f")!;
  assert.equal(plan, "ol.sa.mc.za.cl");
  assert.deepEqual(readSharedPlan(plan), selected);
  const previous = new URL(siteOrigin + guidePath + "?plan=" + plan);
  assert.ok(url.href.length < previous.href.length);
  assert.equal(resolvePublicEntry(url, true), guidePath + "#" + guidePath + previous.search);
  assert.equal(resolvePublicEntry(previous, true), resolvePublicEntry(url, true));
  const wa = new URL(whatsappPlan(selected)!);
  assert.equal(wa.origin + wa.pathname, "https://wa.me/");
  assert.equal(wa.searchParams.get("text"), planMessage(selected, true));
  assert.equal(whatsappPlan([]), undefined);
  assert.equal(whatsappPlan([...selected, parties[0]]), undefined);
});

test("WhatsApp comparte Wynwood y JACK’S con título de texto y un solo enlace corto", () => {
  const selected = ["wynwood-starlight", "jacks-ologram-groovers"].map(slug => parties.find(p => p.slug === slug)!);
  const body = new URL(whatsappPlan(selected)!).searchParams.get("text")!;
  assert.equal(body, [
    "*¿A cuál vamos?*", "Año Nuevo en Asunción · 1 ene", "",
    "1. Starlight · Wynwood · 00:00", "2. JACK’S · 00:30", "",
    "Ver el plan en TAIRET", siteOrigin + "/plan?f=wy.jk",
  ].join("\n"));
  assert.equal(planMessage(selected), body.replaceAll("*", ""));
  assert.equal(resolvePublicEntry(new URL(siteOrigin + "/plan/?f=wy.jk&utm_source=whatsapp")), "/#" + guidePath + "?plan=wy.jk");
  assert.equal(resolvePublicEntry(new URL(siteOrigin + "/plan?f=wy.jk#/auth/login")), undefined);
  assert.equal(resolvePublicEntry(new URL(siteOrigin + "/plan")), "/#" + guidePath);
});

test("El plan usa solo fichas públicas y mantiene ciudad, fecha y hora cuando corresponden", () => {
  const events = ["navikilk", "ox-grupo-flo"].map(slug => parties.find(e => e.slug === slug)!);
  const text = planMessage(events);
  assert.match(text, /25 dic · 00:30 · Asunción/);
  assert.match(text, /1 ene · 00:00 · Luque/);
  assert.ok(planMessage([events[0]]).endsWith(siteOrigin + "/plan?f=nk"));
  assert.deepEqual(readSharedPlan("nk.nk.unknown.ox"), events);
  assert.deepEqual(readSharedPlan("constructor.__proto__.malicious"), []);
  assert.equal(readSharedPlan("nk.ox.ol.sa.mc.za.cl").length, MAX_FAVORITES);
  for (const party of parties) {
    const single = new URL(planMessage([party]).split("\n").at(-1)!);
    assert.equal(resolvePublicEntry(single, true), eventUrl(party) + "#" + eventUrl(party));
    const other = parties.find(p => p.id !== party.id)!;
    const link = new URL(planMessage([party, other]).split("\n").at(-1)!);
    assert.deepEqual(readSharedPlan(link.searchParams.get("f")!), [party, other]);
  }
});

test("Conserva favoritos anteriores al límite sin compartir datos corruptos ni fichas retiradas", () => {
  const ids = parties.slice(0, 8).map(p => p.id);
  assert.deepEqual(validFavorites(JSON.stringify([...ids, null, ids[0], "retirada"])), ids);
  assert.deepEqual(validFavorites(null), []);
  assert.deepEqual(validFavorites("oops"), []);
});

test("Retirar una fiesta conserva las demás favoritas y los enlaces de los planes anteriores", () => {
  const retired = "2027-01-01-la-ferneteria";
  const path = "/fin-de-ano/fiesta/la-ferneteria";
  const rest = readSharedPlan("sa.mc.za.cl");
  assert.deepEqual(rest.map(e => e.slug), ["saoko-the-first-night", "mccarthys-first-night", "zazil", "ce-la-vie"]);
  assert.deepEqual(readSharedPlan("lf.sa.mc.za.cl"), rest);
  assert.deepEqual(readSharedPlan("lf"), []);
  assert.deepEqual(validFavorites(JSON.stringify([retired, ...rest.map(e => e.id)])), rest.map(e => e.id));
  assert.equal(parties.some(e => e.id === retired), false);
  assert.equal(yearEndPaths.includes(path), false);
  assert.equal(publicSeo(path), undefined);
  assert.equal(resolvePublicEntry(new URL(siteOrigin + "/plan?f=lf")), "/#" + guidePath + "?plan=lf");
  assert.deepEqual(mapParties("fernete", "Todas"), []);
  assert.deepEqual(filterParties("ferneteria", "2027-01-01"), []);
});

test("La prioridad editorial rota por día paraguayo y conserva el orden al filtrar", () => {
  const initial = parties.map(e => e.id);
  const today = editorialOrder("2026-12-22 00:00");
  assert.equal(new Set(today.map(e => e.id)).size, parties.length);
  assert.deepEqual(today.slice(0, 3).map(e => e.slug), ["liv-xmas", "la-dulceria-xmas", "ox-grupo-flo"]);
  assert.deepEqual(today.map(e => e.priority), [
    ...Array(7).fill("Alta"), ...Array(7).fill("Normal"), ...Array(13).fill("Estándar"),
  ]);
  assert.deepEqual(editorialOrder("2026-12-22 23:59"), today);
  const tomorrow = editorialOrder("2026-12-23 00:00");
  assert.equal(tomorrow[0].slug, "la-dulceria-xmas");
  for (const priority of ["Alta", "Normal", "Estándar"]) {
    for (const name of ["Navidad", "Año Nuevo"]) {
      const group = (events: typeof parties) => events.filter(e => season(e) === name && e.priority === priority);
      const current = group(today);
      assert.deepEqual(group(tomorrow), [...current.slice(1), current[0]]);
    }
  }
  assert.deepEqual(filterParties("", "2027-01-01", tomorrow), tomorrow.filter(e => e.date === "2027-01-01"));
  assert.deepEqual(filterParties("LIV", "", tomorrow), tomorrow.filter(e => e.slug.startsWith("liv-")));
  assert.deepEqual(parties.map(e => e.id), initial);
});

test("La guía prioriza Año Nuevo el 26 y deja las fiestas finalizadas al final", () => {
  assert.equal(season(editorialOrder("2026-12-25 00:01")[0]), "Navidad");
  const at = "2026-12-26 00:00";
  const result = editorialOrder(at);
  assert.equal(season(result[0]), "Año Nuevo");
  assert.ok(result.some(e => e.slug === "volantis-xmas-trip" && !finished(e, at)));
  assert.deepEqual(result, [...result.filter(e => !finished(e, at)), ...result.filter(e => finished(e, at))]);
});

test("El cierre de ambas noches conserva enlaces y favoritos sin volver a ofrecer las fiestas", () => {
  assert.equal(parties.length, 27);
  assert.ok(parties.every(archivedParty));
  assert.deepEqual(listedParties, []);
  assert.deepEqual(mapFilters, ["Todas"]);
  assert.deepEqual(dates, dateOptions([]));
  assert.deepEqual(mapParties("", "Todas"), []);
  assert.equal(hasUpcomingParties(parties, "2027-01-01"), false);
  const plan = readSharedPlan("ld.kk.wy");
  assert.deepEqual(plan.map(p => p.slug), ["la-dulceria-xmas", "kova-kream", "wynwood-starlight"]);
  assert.ok(plan.every(archivedParty));
  const ids = parties.map(p => p.id);
  assert.deepEqual(validFavorites(JSON.stringify(ids)), ids);
  assert.equal(readGuideReturn({ tairetGuideMap: { filter: "Todas", selectedId: plan[1].id } }, ""), undefined);
});

// Replay the actual map and search tests against the last active selection.
// Restore all three collections before the next test, including on failure.
function duringNewYear(name: string, verify: () => void) {
  test(name, t => {
    const events = listedParties.splice(0, listedParties.length, ...parties.filter(e => season(e) === "Año Nuevo"));
    const options = dates.splice(0, dates.length, ...dateOptions(listedParties));
    const filters = mapFilters.splice(0, mapFilters.length, "Todas", "Año Nuevo");
    t.after(() => {
      listedParties.splice(0, listedParties.length, ...events);
      dates.splice(0, dates.length, ...options);
      mapFilters.splice(0, mapFilters.length, ...filters);
    });
    verify();
  });
}

duringNewYear("El mapa permite elegir la celebración sin perder la búsqueda ni depender de favoritas", () => {
  assert.deepEqual(mapFilters, ["Todas", "Año Nuevo"]);
  assert.deepEqual(mapFilters.map(f => mapParties("", f).length), [16, 16]);
  assert.deepEqual(mapFilters.map(f => mapParties("mccarthys", f).length), [1, 1]);
  assert.deepEqual(mapFilters.map(f => mapParties("Vértigo", f).length), [1, 1]);
  assert.deepEqual(dates.map(day => day.id), ["", "2026-12-31", "2027-01-01"]);
  assert.equal(hasMultipleNights(listedParties), false);
  assert.equal(hasMultipleNights(parties), true);
  assert.equal(listedParties.length, 16);
  assert.equal(mapParties("", "Navidad").length, 0);
  assert.equal(filterParties("Navidad", "", listedParties).length, 0);
  assert.deepEqual(readSharedPlan("ld.wy").map(p => p.slug), ["la-dulceria-xmas", "wynwood-starlight"]);
  assert.equal(mapFilterForDate(""), "Todas");
  for (const date of ["2026-12-24", "2026-12-25"]) assert.equal(mapFilterForDate(date), "Navidad");
  for (const date of ["2026-12-31", "2027-01-01"]) assert.equal(mapFilterForDate(date), "Año Nuevo");
  assert.equal(mapFilterForDate("2027-01-02"), "Todas");
});

duringNewYear("Al volver desde una ficha se recuperan filtro, fiesta y cámara solo para resultados compatibles", () => {
  const events = mapParties("", "Año Nuevo");
  const selectedId = events.find(e => e.slug === "vertigo-austria")!.id;
  const camera = { group: events.map(e => e.id).join(), view: { x: 1550, y: 1290, scale: 1.2 } };
  const saved = { selectedId, filter: "Año Nuevo" as const, camera, expanded: true };
  const state = { tairetGuideMap: saved };
  const routerState = { idx: 3, key: "guia", usr: { from: "inicio" } };
  const history = {
    state: { ...routerState },
    replaceState(data: typeof routerState) { this.state = data; },
  };
  saveGuideReturn(saved, history);
  assert.deepEqual(history.state, { ...routerState, ...state });
  saveGuideReturn(null, history);
  assert.deepEqual(history.state, routerState);
  assert.deepEqual(readGuideReturn(state, ""), saved);
  assert.deepEqual(readGuideReturn(state, "Vértigo"), { ...saved, camera: null });
  assert.equal(readGuideReturn(state, "Space"), undefined);
  assert.equal(readGuideReturn(null, ""), undefined);
  assert.equal(readGuideReturn({ tairetGuideMap: { ...saved, selectedId: "inexistente" } }, ""), undefined);
  assert.equal(readGuideReturn({ tairetGuideMap: { ...saved, filter: "Navidad" } }, ""), undefined);
  const invalid = { ...camera, view: { ...camera.view, scale: NaN } };
  assert.equal(readGuideReturn({ tairetGuideMap: { ...saved, camera: invalid } }, "")?.camera, null);
});

duringNewYear("Los filtros del mapa móvil dejan los pines dentro del marco y fuera de los controles", () => {
  for (const filter of mapFilters) {
    const events = mapParties("", filter);
    const points = events.map(e => projectPosition(e.geo[0], e.geo[1]));
    for (const [width, height] of [
      [288, 231], [296, 231], [296, 265], [310, 241], [322, 253], [336, 280], [346, 276], [352, 380], [374, 418],
      [384, 350], [390, 547], [412, 260], [430, 564], [680, 271],
    ]) {
      const camera = fitGuideCamera(points, width, height)!;
      const offsets = pinOffsets(points, { ...camera, width, height }, "party");
      const short = height < 265 || width > height * 5 / 3;
      const radius = short ? 17 : 18;
      points.forEach((point, i) => {
        const x = width / 2 + (point.x - camera.x) * camera.scale + offsets[i].x;
        const y = height / 2 + (point.y - camera.y) * camera.scale + offsets[i].y;
        const label = [filter, events[i].slug, width, height, x, y].join(" ");
        for (let j = 0; j < i; j++) {
          const dx = (point.x - points[j].x) * camera.scale + offsets[i].x - offsets[j].x;
          const dy = (point.y - points[j].y) * camera.scale + offsets[i].y - offsets[j].y;
          assert.ok(Math.hypot(dx, dy) >= radius * 2, label);
        }
        assert.ok(x >= radius && x <= width - radius, label);
        assert.ok(y >= radius && y <= height - (short ? 15 : 17) - radius, label);
        const underTools = short ? x < 119 + radius : x > width - 124 - radius;
        if (underTools) assert.ok(y >= (short ? 38 : 44) + radius, label);
      });
    }
  }
});

test("Las fechas de tarjetas, búsqueda, enlaces y filtros coinciden con la fecha civil de cada fiesta", () => {
  const other = { date: "2027-01-02" };
  assert.equal(when(other), "2 ene");
  assert.equal(season(other), "Fin de Año");
  assert.deepEqual(dateOptions([other, ...parties, { date: "2026-12-31" }, other]).map(item => item.label),
    ["Todas las fechas", "Navidad · 25 dic", "Año Nuevo · 31 dic", "Año Nuevo · 1 ene", "2 ene"]);
  assert.equal(filterParties("25 dic", "").length, 11);
  assert.deepEqual(routes, holidayRoutes(parties));
});

test("Eventos muestra la guía solo si queda una fecha sin archivar desde hoy", () => {
  const archived = { date: "2026-12-25" };
  const open = { date: "2027-01-02" };
  assert.equal(hasUpcomingParties([archived], archived.date), false);
  assert.equal(hasUpcomingParties([archived, open], archived.date), true);
  assert.equal(hasUpcomingParties([open], open.date), true);
  assert.equal(hasUpcomingParties([open], "2027-01-03"), false);
  assert.equal(hasUpcomingParties([{ date: "2027-12-31" }], "2028-01-01"), true);
  assert.equal(hasUpcomingParties([{ date: "2027-12-31" }], "2028-01-02"), false);
});

test("Guide and organizer pages have distinct public URLs and canonical metadata", () => {
  assert.match(publicSeo(guidePath)!.title, /Fin de Año 2026 · Edición finalizada/);
  assert.match(publicSeo("/fin-de-ano")!.description, /Organizás/);
  assert.equal(publicSeo("/fin-de-ano/fiesta/umbral"), undefined);
  assert.deepEqual(parties.map(eventUrl), yearEndPaths);
  for (const pathname of [guidePath, ...yearEndPaths]) {
    assert.equal(publicSeo(pathname)?.archived, true);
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
  assert.equal(parties.length, 27);
  assert.equal(parties.filter((p) => !p.start).length, 5);
  assert.equal(parties.reduce((total, p) => total + p.entries.length, 0), 38);
  assert.equal(parties.reduce((total, p) => total + p.tables.length, 0), 59);
  for (const p of parties) {
    // Corrections keep the original ID because existing favorites are keyed by it.
    const originalDate = p.slug === "kova-kream" ? "2027-01-01" : p.date;
    assert.equal(p.id, originalDate + "-" + p.slug);
    for (const row of [p, ...p.tables, ...p.entries]) {
      assert.ok(!ids.has(row.id));
      ids.add(row.id);
    }
    const { x, y } = projectPosition(p.geo[0], p.geo[1]);
    assert.ok(x >= 0 && x < mapWidth && y >= 0 && y < mapHeight);
    if (p.mode === "ticketera")
      assert.match(p.entryUrl, /^https:\/\/(ticketea\.com\.py|(?:dlirio|vertigo)\.entry\.com\.py|feverup\.com|underaccess\.com)\//);
    if (p.mode === "consultas") assert.equal(p.entryUrl, "");
    if (p.mode === "whatsapp") assert.match(p.entryUrl, /^https:\/\/wa\.me\/595\d{9}$/);
    if (p.mode === "instagram") assert.match(p.entryUrl, /^https:\/\/www\.instagram\.com\//);
    for (const t of p.tables) {
      if (t.state === "Agotado") continue;
      if (p.slug === "spinoel") assert.equal(t.primary, "https://www.instagram.com/spin0rama_/");
      else if (p.slug === "liv-xmas" || p.slug === "liv-new-year") assert.equal(t.primary, "");
      else assert.match(t.primary, /^https:\/\/wa\.me\/595\d{9}$/);
    }
  }
});

test("Un cierre de madrugada no agrega una fecha de inicio en la guía", () => {
  assert.deepEqual(dateOptions(parties).map(o => o.id), ["", "2026-12-25", "2026-12-31", "2027-01-01"]);
  assert.equal(filterParties("", "2026-12-26").length, 0);
  assert.equal(mapFilterForDate("2026-12-26"), "Todas");
  assert.equal(mapParties("volantis", "Navidad").length, 0);
});

duringNewYear("COVER abre el 31 a las 23:59, conserva su identidad y sus tarifas vencen el 1 a las 02:00", () => {
  const [e] = filterParties("COVER", "2026-12-31");
  assert.deepEqual([e.slug, e.start, e.age, e.mode, e.entryUrl], ["cover-new-year", "23:59", "18", "consultas", ""]);
  assert.equal(e.id, "2026-12-31-cover-new-year");
  assert.deepEqual(validFavorites(JSON.stringify([e.id])), [e.id]);
  assert.deepEqual(readSharedPlan("cv"), [e]);
  assert.match(planMessage([e]), /31 dic · 23:59/);
  assert.match(buildPartyWhatsAppMessage(e, { kind: "reservation" }), /31\/12\/2026/);
  assert.ok(planMessage([e]).endsWith("/plan?f=cv"));
  assert.deepEqual(filterParties("COVER 01/01", "", listedParties), []);
  assert.deepEqual(filterParties("COVER 31/12 23:59", "", listedParties), [e]);
  assert.equal(mapParties("COVER", "Año Nuevo")[0].id, e.id);
  assert.match(publicSeo(eventUrl(e))!.title, /Año Nuevo 2027/);
  assert.deepEqual(e.tables.map(t => [t.name, t.price, t.tickets, t.credit]), [
    ["Mesa alta", 600000, 4, 400000], ["Sofá", 1500000, 8, 1000000],
  ]);
  assert.ok(e.tables.every(t => t.primary === e.tableUrl && t.passes === "Incluidas"));
  assert.equal(e.ask, e.tableUrl);
  for (const now of ["2026-12-31 23:59", "2027-01-01 00:00", "2027-01-01 01:59"]) {
    assert.equal(priceLabel(e, now), "Desde Gs. 60.000");
    assert.deepEqual(currentEntries(e, now).map(t => t.price), [60000, 80000]);
  }
  assert.equal(priceLabel(e, "2027-01-01 02:00"), "A consultar");
  assert.equal(currentEntries(e, "2027-01-01 02:00").length, 0);
  assert.equal(finished(e, "2027-01-01 02:00"), false);
  assert.equal(finished(e, "2027-01-02 00:00"), true);
  assert.deepEqual(readSharedPlan("cv.ox").map(p => p.slug), [e.slug, "ox-grupo-flo"]);
});

test("Zazil usa la sede actual, envía entradas a Ticketea y mantiene los cinco sectores separados", () => {
  const [z] = filterParties("Zazil", "2027-01-01");
  assert.equal(upcomingSale(z, "2026-12-22 23:59"), "Venta desde el 23 dic");
  assert.equal(upcomingSale(z, "2026-12-23 00:00"), null);
  assert.equal(priceLabel(z, "2026-12-31 20:59"), "Desde Gs. 45.000");
  assert.deepEqual(z.entries.map(t => t.price), [45000, 70000]);
  assert.equal(z.tables.length, 5);
  assert.equal(z.place, "Salón del Centro de Convenciones Mariscal");
  assert.deepEqual(z.geo, [-25.2955743, -57.5816494]);
  assert.equal(z.mode, "ticketera");
  assert.equal(z.entryUrl, "https://ticketea.com.py/events/zazil-new-year");
  assert.ok(z.entries.every(row => row.url === z.entryUrl && row.batch === "Anticipadas"));
  assert.ok(z.tables.every(t => t.primary === z.tableUrl && t.secondary === "https://www.instagram.com/zazilpy/"));
  assert.match(z.artists, /Blindaje 10 y Aspirante/);
  assert.doesNotMatch(JSON.stringify(z), /Barrail|Costanera/);
  assert.ok(z.tables.every(t => t.state !== "Agotado"));
});

duringNewYear("La guía y el mapa encuentran las mismas fiestas con y sin apóstrofos", () => {
  assert.equal(filterParties("mcCarthys", "").length, 2);
  for (const spelling of ["McCarthy's", "McCarthy’s", "McCarthyʼs", "McCarthy´s"]) {
    assert.deepEqual(filterParties(spelling, ""), filterParties("mccarthys", ""));
    assert.deepEqual(mapParties(spelling, "Año Nuevo"), filterParties("mccarthys", "2027-01-01"));
  }
});

duringNewYear("La guía reconoce la celebración y conserva el orden de las fiestas vigentes por ciudad", () => {
  const ordered = editorialOrder("2026-12-26 18:00", listedParties);
  const query = "fiestas de año nuevo 2027 en Asunción";
  const inCity = ordered.filter(e => e.city === "Asunción");
  assert.equal(inCity.length, 15);
  assert.deepEqual(filterParties(query, "", ordered), inCity);
  assert.deepEqual(filterParties("Fiestas de fin de año 2026 en Asunción", "", ordered), inCity);
  assert.deepEqual(filterParties("Fin de año en Paraguay", "", ordered), ordered);
  assert.deepEqual(filterParties("fin de año 2025", "", ordered), []);
  assert.deepEqual(filterParties("Austria 1783", "", ordered), []);
  assert.deepEqual(mapParties(query, "Todas"), listedParties.filter(e => e.city === "Asunción"));
  assert.deepEqual(mapParties("año nuevo 2027 en Luque", "Año Nuevo").map(e => e.slug), ["ox-grupo-flo"]);
  assert.equal(mapParties("Año Nuevo 2027", "Todas").length, 16);
  assert.equal(mapParties("fiestas de Navidad 2026", "Todas").length, 0);
});

duringNewYear("Las búsquedas por fecha y el mapa distinguen el 31 de diciembre del 1 de enero", () => {
  for (const [day, queries] of [
    ["2026-12-31", ["31 de diciembre", "31 de diciembre del 2026", "31 dic", "31/12", "31/12/2026", "31/12/26", "diciembre 2026"]],
    ["2027-01-01", ["1 de enero", "01 ene", "01/01", "1/1/2027", "1/1/27", "enero"]],
  ] as const) {
    const expected = listedParties.filter(e => e.date === day);
    for (const query of queries) {
      assert.deepEqual(filterParties(query, "", listedParties), expected, query);
      assert.deepEqual(mapParties(query, "Todas"), expected, query);
    }
    assert.deepEqual(mapParties("", "Año Nuevo", day), expected);
  }
  assert.deepEqual(mapParties("", "Todas", "2026-12-31"), listedParties);
  assert.deepEqual(mapParties("1 de enero", "Año Nuevo", "2026-12-31"), []);
  assert.deepEqual(mapParties("31/12/2027", "Todas"), []);
  assert.deepEqual(mapParties("25/12", "Todas"), []);
  const cover = listedParties.find(e => e.slug === "cover-new-year")!;
  assert.deepEqual(mapParties("31/12 23:59", "Todas"), [cover]);
  for (const hour of ["01:00", "1:00", "00:00"]) {
    const expected = listedParties.filter(e => e.date === "2027-01-01" && e.start === hour.padStart(5, "0"));
    assert.deepEqual(mapParties("1 de enero " + hour, "Todas"), expected);
    assert.ok(expected.length > 0);
    assert.equal(expected.some(e => e.slug === "oleary"), hour !== "00:00");
  }
  const misleading = { ...cover, address: "1 de enero 2028", artists: "Show 01:00" };
  assert.deepEqual(filterParties("31/12 23:59", "", [misleading]), [misleading]);
  for (const q of ["1 de enero", "2028", "01"]) assert.equal(filterParties(q, "", [misleading]).length, 0);
});

duringNewYear("Guía y mapa interpretan las horas de apertura copiadas de las tarjetas y las variantes musicales", () => {
  const halfPastMidnight = ["jacks-ologram-groovers", "boticario", "zazil"];
  for (const query of ["1 ene · 00:30", "1 ene 00:30", "01/01 — 00:30 hs.", "0:30h", "00.30 HS", "00:30 horas"]) {
    assert.deepEqual(filterParties(query, "", listedParties).map(e => e.slug), halfPastMidnight, query);
    assert.deepEqual(mapParties(query, "Todas").map(e => e.slug), halfPastMidnight, query);
  }
  for (const query of ["reggaetón", "Reguetón", "REGGAETON", "regueton"]) {
    assert.deepEqual(mapParties(query, "Año Nuevo").map(e => e.slug), ["cover-new-year", "boticario", "zazil"], query);
  }
  assert.deepEqual(mapParties("1 ene • 0:30 hs | reguetón", "Todas").map(e => e.slug), ["boticario", "zazil"]);
  assert.deepEqual(mapParties("after Gardener", "Todas").map(e => e.slug), ["wynwood-starlight"]);
  assert.deepEqual(mapParties("Wynwood 06:00 hs", "Todas"), []);
});

duringNewYear("La búsqueda parcial incorpora únicamente los nombres de sedes y ciclos vinculados en la ciudad", () => {
  assert.deepEqual(mapParties("Blindaje 10", "Todas").map(e => e.slug), ["boticario", "zazil"]);
  assert.deepEqual(mapParties("wynw", "Todas").map(e => e.slug), ["wynwood-starlight"]);
  const linked = parties.find(e => e.seriesVenueId)!;
  const fixture = { ...linked, title: "Fin de semana", place: "Pista", desc: "", artists: "" };
  for (const name of ["Wynwood", "aNormal"]) {
    assert.equal(filterParties(name, "", [fixture]).length, 1);
    assert.equal(filterParties(name, "", [{ ...fixture, city: "Luque" }]).length, 0);
  }
});

duringNewYear("KÖVA conserva su URL, favoritos y planes y distingue tarifas y modalidades de las demás fiestas", () => {
  const [mamba, kova, cover, ox, ce] = readSharedPlan("mb.kk.cv.ox.cl");
  assert.deepEqual([mamba.slug, mamba.start, mamba.age, mamba.mode], ["mamba-carmelitas", "00:00", "20", "consultas"]);
  assert.deepEqual([kova.slug, kova.date, kova.start, kova.age, kova.mode], ["kova-kream", "2026-12-31", "23:30", "18", "whatsapp"]);
  assert.equal(kova.id, "2027-01-01-kova-kream");
  assert.equal(kova.title, "El Último Mordisco · KÖVA × KREAM");
  assert.equal(eventUrl(kova), "/fin-de-ano/fiesta/kova-kream");
  assert.deepEqual(validFavorites(JSON.stringify([kova.id])), [kova.id]);
  assert.match(planMessage([kova]), /31 dic · 23:30[\s\S]*\/plan\?f=kk$/);
  assert.match(buildPartyWhatsAppMessage(kova, { kind: "reservation" }), /31\/12\/2026/);
  for (const e of [mamba, kova]) {
    assert.equal(e.ask, e.tableUrl);
    assert.match(e.ask, /^https:\/\/wa\.me\/595\d{9}$/);
    assert.ok(hasTables(e));
  }
  assert.equal(mamba.entryUrl, "");
  assert.ok(mamba.entries.every(t => !t.url));
  assert.deepEqual(mamba.entries.map(t => [t.label, t.price]), [["Mujeres", 30000], ["Hombres", 50000]]);
  assert.deepEqual(kova.entries.map(t => [t.label, t.batch, t.price, t.until]), [
    ["Mujeres", "Sin barra libre", 50000, ""], ["Hombres", "Sin barra libre", 100000, ""],
    ["Mujeres", "Con barra libre", 150000, ""], ["Hombres", "Con barra libre", 250000, ""],
  ]);
  assert.deepEqual(kova.tables.map(t => [t.name, t.price, t.tickets, t.credit]), [["Reserva de mesa", null, null, null]]);
  assert.match(kova.tableNotice ?? "", /Con 10 entradas.*cargo adicional/);
  assert.doesNotMatch(JSON.stringify(kova.tables), /300000/);
  assert.equal(mamba.tables.length, 0);
  for (const query of ["Kova x Kream", "KÖVA×KREAM", "Let's Celebrate", "El ultimo mordisco", "kk", "31 dic · 23:30 hs"]) {
    assert.deepEqual(mapParties(query, "Todas"), [kova], query);
  }
  assert.deepEqual(mapParties("OX x Grupo Flo", "Todas"), [ox]);
  assert.deepEqual([cover.start, ox.start], ["23:59", "00:00"]);
  assert.deepEqual(ce.entries.map(t => [t.batch, t.price]), [["Lote 3", 250000], ["Lote 3", 300000]]);
  assert.match(ce.conditions, /Lotes 1 y 2 agotados.*en puerta/);
  assert.deepEqual(mapParties("Mar Monzon", "Todas").map(e => e.slug), ["jacks-ologram-groovers"]);
  assert.equal(mapParties("Youniverse", "Todas").length, 0);
});

test("El retiro de vouchers y la venta anticipada vencen por separado el 31/12 en Paraguay", () => {
  const [boticario, zazil] = readSharedPlan("bo.za");
  for (const e of [boticario, zazil]) {
    assert.match(e.conditions, /con lluvia/);
    assert.match(tablePickupNotice(e, "2026-12-31 15:59")!, /11:00 a 16:00.*La Cabra Sport Bar.*Paseo Los Árboles.*cédula/);
    for (const now of ["2026-12-31 16:00", "2026-12-31 16:01", "2026-12-31 20:59"]) {
      assert.equal(tablePickupNotice(e, now), null);
      assert.deepEqual(currentEntries(e, now).map(t => t.price), e === boticario ? [65000, 90000] : [45000, 70000]);
    }
    for (const now of ["2026-12-31 21:00", "2026-12-31 21:01", "2027-01-01 00:30"]) {
      assert.deepEqual(currentEntries(e, now), []);
      assert.equal(priceLabel(e, now), "Venta en puerta");
      assert.equal(finished(e, now), false);
    }
  }
  assert.deepEqual(boticario.tables.filter(t => t.state === "Agotado").map(t => t.name), ["Camuflaje", "Fino y Elegante"]);
  assert.ok(boticario.tables.filter(t => t.state === "Agotado").every(t => !t.primary && !t.secondary));
});

test("OX y KÖVA conservan las modalidades del 31/12 incluso después de medianoche", () => {
  const [kova, ox] = readSharedPlan("kk.ox");
  assert.deepEqual(ox.entries.map(t => [t.batch, t.price, t.until]), [
    ["Tier 3", 250000, ""], ["Tier 3", 350000, ""],
  ]);
  assert.match(ox.tableNotice ?? "", /02:30/);
  for (const now of ["2026-12-31 23:30", "2027-01-01 00:00", "2027-01-01 00:30"]) {
    assert.deepEqual(currentEntries(kova, now).map(t => t.price), [50000, 100000, 150000, 250000]);
    assert.equal(priceLabel(kova, now), "Desde Gs. 50.000 sin barra libre");
    assert.equal(priceLabel(ox, now), "Desde Gs. 250.000");
  }
  // Una promoción sin hora de vencimiento dura hasta el final de ese día.
  const promo = structuredClone(ox);
  for (const t of promo.entries) t.until = "2026-12-29";
  assert.equal(currentEntries(promo, "2026-12-29 23:59").length, 2);
  assert.equal(priceLabel(promo, "2026-12-30 00:00"), "Ver en Ticketea");
});

test("El cierre de mesas no impide comprar entradas y los pases sin confirmar se omiten", () => {
  const [wy, mc, sa, dl, ol] = readSharedPlan("wy.mc.sa.dl.ol");
  for (const e of [wy, mc]) {
    assert.equal(e.tableUrl, "");
    assert.ok(e.tables.every(t => t.state === "Agotado" && !t.primary && !t.secondary));
    assert.ok(e.entryUrl && currentEntries(e, "2026-12-31 22:00").length > 0);
  }
  assert.deepEqual(mc.entries.map(t => [t.batch, t.price]), [["Tier 1", 100000], ["Tier 1", 150000]]);
  assert.deepEqual(sa.entries.map(t => [t.batch, t.price]), [["Tier 2", 120000]]);
  for (const name of ["Mesa alta", "Puffs", "Living"]) {
    const table = sa.tables.find(t => t.name === name)!;
    assert.deepEqual([table.passes, table.tickets], ["Aparte", 0]);
  }
  const flash = sa.tables.find(t => t.name === "Mesa Flash")!;
  assert.deepEqual([flash.price, flash.tickets, flash.drinks, flash.state], [800000, 10, "Barra libre.", "Sujeta a disponibilidad"]);
  const back = sa.tables.find(t => t.name === "Backstage")!;
  assert.deepEqual([back.price, back.passes, back.tickets], [3000000, "", null]);
  assert.match(dl.conditions, /en puerta.*nominales e intransferibles.*cédula física o digital/);
  assert.match(ol.services, /Salón climatizado/);
  assert.match(ol.conditions, /venta en puerta/);
});

duringNewYear("La noche de Año Nuevo cruza medianoche incluso sin precios y respeta los cierres confirmados", () => {
  const [kova] = readSharedPlan("kk");
  assert.equal(finished({ ...kova, entries: [] }, "2027-01-01 00:01"), false);
  assert.equal(finished({ ...kova, end: "03:00" }, "2027-01-01 02:59"), false);
  assert.equal(finished({ ...kova, end: "03:00" }, "2027-01-01 03:00"), true);
  const closed = (now: string) => listedParties.filter(e => finished(e, now)).map(e => e.slug);
  assert.deepEqual(closed("2027-01-01 00:01"), []);
  assert.deepEqual(closed("2027-01-01 06:00"), ["ox-grupo-flo"]);
  assert.deepEqual(closed("2027-01-01 11:00"), ["ox-grupo-flo", "wynwood-starlight", "jacks-ologram-groovers"]);
  for (const e of listedParties) {
    assert.equal(priceLabel(e, "2027-01-02 00:00"), "Finalizada");
    assert.deepEqual(currentEntries(e, "2027-01-02 00:00"), []);
  }
});

test("Local dates, unknown hours, sales and time limits remain independent", () => {
  assert.equal(filterParties("", "2026-12-25").length, 11);
  assert.equal(filterParties("", "2026-12-31").length, 2);
  assert.equal(filterParties("", "2027-01-01").length, 14);
  const bySlug = (slug: string) => parties.find((e) => e.slug === slug)!;
  assert.equal(bySlug("zazil").start, "00:30");
  assert.equal(bySlug("ox-grupo-flo").start, "00:00");
  assert.doesNotMatch(bySlug("ox-grupo-flo").conditions, /00:30|95/);
  const starlight = bySlug("wynwood-starlight");
  assert.equal(starlight.end, "10:00");
  assert.match(starlight.artists, /Indoor · Matias Estigarribia y Cesar Gomez/);
  assert.match(starlight.artists, /Outdoor y after Gardener · Darc, Joorn y Saldance/);
  assert.deepEqual(starlight.entries.map(t => [t.price, t.reference, t.batch]), [
    [150000, true, "Lote 2 · precio del local"], [200000, true, "Lote 2 · precio del local"],
  ]);
  assert.equal(finished(starlight, "2027-01-01 09:59"), false);
  assert.equal(finished(starlight, "2027-01-01 10:00"), true);
  assert.equal(bySlug("dlirio-noche-blanca").tables.find(t => t.name === "Mesa de 4")?.tickets, 5);
  const free = bySlug("mccarthys-grinchmas");
  assert.equal(currentEntries(free, "2026-12-25 01:29").length, 1);
  assert.equal(currentEntries(free, "2026-12-25 01:30").length, 0);
  assert.equal(priceLabel(free, "2026-12-25 01:30"), "Consultar ingreso");
  const jacks = bySlug("jacks-ologram-groovers");
  assert.deepEqual(currentEntries(jacks, "2026-12-21 00:00").map(t => [t.label, t.price, t.maximum, t.reference, t.batch]),
    [["General", 150000, null, false, ""], ["Backstage", 220000, null, false, ""]]);
  assert.equal(jacks.entryUrl, "https://ticketea.com.py/events/ano-nuevo-jack-s-ologram-groovers");
  assert.ok(jacks.entries.every(t => t.url === jacks.entryUrl));
  assert.match(jacks.conditions, /General y Backstage incluyen acceso a las dos pistas/);
  assert.deepEqual(jacks.tables.map(t => [t.name, t.state]), [
    ["Ologram A", "A2 a A7, A9 y A10 ocupadas al 28/12"],
    ["Ologram B", "B1 a B4 ocupadas al 28/12"],
    ["Groovers C", "C1, C2 y C5 ocupadas al 28/12"],
    ["Groovers D", "Consultá la disponibilidad"],
  ]);
  assert.equal(jacks.end, "11:00");
  assert.equal(priceLabel(jacks, "2026-12-21 00:00"), "Desde Gs. 150.000");
  assert.equal(finished(bySlug("ox-grupo-flo"), "2027-01-01 06:00"), true);
  assert.equal(bySlug("ce-la-vie").tables.filter((t) => t.state === "Agotado").length, 2);
  assert.equal(bySlug("wynwood-starlight").entries[0].reference, true);
  assert.equal(priceLabel(bySlug("la-dulceria-xmas"), "2026-12-23 21:24"), "Mesas");
});

test("NAVIKILK y After Navi ofrecen solo consultas y reservas, con sus horarios y contactos propios", () => {
  const [kilkenny] = filterParties("navikilk", "2026-12-25");
  const [capitao] = filterParties("Jadiyi", "2026-12-25");
  assert.deepEqual([kilkenny.slug, kilkenny.start, kilkenny.place], ["navikilk", "00:30", "Kilkenny Irish Pub"]);
  assert.deepEqual([capitao.slug, capitao.start, capitao.place], ["after-navi-capitao", "", "Capitão Bar Carmelitas"]);
  assert.equal(capitao.artists, "Jadiyi");
  assert.notEqual(kilkenny.ask, capitao.ask);
  for (const e of [kilkenny, capitao]) {
    assert.deepEqual([e.age, e.ageFromProfile, e.end, e.mode], ["18", true, "", "reservas"]);
    assert.equal(e.entries.length + e.tables.length, 0);
    assert.equal(e.entryUrl, "");
    assert.match(e.ask, /^https:\/\/wa\.me\/595\d{9}$/);
    assert.equal(e.ask, e.tableUrl);
    assert.equal(priceLabel(e, "2026-12-24 22:00"), "Consultas y reservas");
  }
});

test("aNormal mantiene las consultas sin ofrecer una lista que ya cerró", () => {
  const now = "2026-12-25 22:00";
  const active = parties.filter(p => season(p) === "Navidad" && !finished(p, now));
  assert.deepEqual(active.map(p => p.slug), ["volantis-xmas-trip", "the-last-of-anormal", "after-navi-capitao"]);
  assert.equal(editorialOrder(now).slice(-8).every(e => priceLabel(e, now) === "Finalizada"), true);
  for (const [slug, time] of [["q-house-merry-xmas", "01:00"], ["the-last-of-anormal", ""]]) {
    const event = parties.find(p => p.slug === slug)!;
    assert.deepEqual([event.date, event.start, event.age, event.ageFromProfile], ["2026-12-25", time, "18", true]);
    assert.equal(hasTables(event), false);
    assert.match(event.ask, /^https:\/\/wa\.me\/595\d{9}$/);
    assert.equal(event.entries.length, 0);
    assert.equal(event.entryUrl, "");
    assert.equal(priceLabel(event, slug === "the-last-of-anormal" ? now : "2026-12-24 23:00"), "Consultas");
  }
});

test("SAOKO Navidad tiene cuatro paquetes de mesa, con pases y crédito incluidos", () => {
  const [s] = filterParties("saoko", "2026-12-25");
  assert.deepEqual([s.start, s.age, s.entries.length, s.entryUrl], ["01:00", "18", 0, ""]);
  assert.equal(priceLabel(s, "2026-12-25 00:30"), "Mesas");
  assert.deepEqual(s.tables.map(t => [t.price, t.tickets]), [[500000,10],[500000,12],[600000,15],[2000000,20]]);
  assert.ok(s.tables.every(t => t.primary === s.tableUrl && t.passes === "Incluidas" && t.credit === t.price));
});

duringNewYear("Vértigo y Noche Blanca comparten sede pero conservan sus fichas, edades y entradas en Entry", () => {
  const [vertigo, dlirio] = readSharedPlan("ve.dl");
  assert.deepEqual([vertigo.slug, dlirio.slug], ["vertigo-austria", "dlirio-noche-blanca"]);
  assert.deepEqual([vertigo.age, dlirio.age], ["18", "21"]);
  assert.equal(vertigo.entryUrl, "https://vertigo.entry.com.py/ano-nuevo-2027");
  assert.equal(dlirio.entryUrl, "https://dlirio.entry.com.py/noche-blanca-2027");
  assert.deepEqual(mapParties("Terraza D’Lirio", "Año Nuevo").map(e => e.id).sort(), [dlirio.id, vertigo.id]);
  for (const e of [vertigo, dlirio]) {
    assert.equal(e.place, "Terraza D’Lirio");
    assert.deepEqual(e.geo, [-25.2912701, -57.574337]);
    assert.equal(e.mode, "ticketera");
    assert.ok(e.entries.every(t => t.url === e.entryUrl && t.price === 350000 && !t.reference));
    assert.equal(priceLabel(e, "2026-12-29 18:00"), "Gs. 350.000");
    assert.equal(e.tableUrl, "");
    assert.match(e.ask, /^https:\/\/wa\.me\/595\d{9}$/);
  }
  assert.deepEqual(vertigo.entries.map(t => [t.label, t.batch]), [["General", ""]]);
  assert.equal(hasTables(vertigo), false);
  assert.deepEqual(dlirio.entries.map(t => [t.label, t.batch]), [["Mujeres", "Tier 2"], ["Hombres", "Tier 2"]]);
  assert.equal(dlirio.tables.length, 5);
  assert.ok(dlirio.tables.every(t => t.state === "Agotado" && !t.primary && !t.secondary));
});

test("Space mantiene las consultas de Navidad sin inventar tarifas", () => {
  const [space] = filterParties("space", "2026-12-25");
  assert.deepEqual([space.start, space.age, space.tableUrl], ["01:00", "18", "https://wa.me/595971795599"]);
  assert.equal(space.mode, "consultas");
  assert.equal(space.entries.length + space.tables.length, 0);
  assert.equal(priceLabel(space, space.date + " 01:00"), "Mesas");
  assert.equal(filterParties("space", "2027-01-01")[0].entries[0].price, 140000);
  assert.equal(filterParties("california", "").length, 0);
});

test("SPINOEL separa Under Access, puerta y mesas por mensaje directo", () => {
  const [e] = filterParties("spinoel", "2026-12-25");
  assert.deepEqual([e.start, e.end, e.age], ["01:30", "10:00", "21"]);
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
  assert.deepEqual(e.tables.filter(t => t.state).map(t => [t.name,t.state]),
    [["Upper Floor","Mesa 18 vendida"],["Private Box","Mesa 08 vendida"]]);
  assert.equal(finished(e, "2026-12-25 10:00"), true);
});

test("Volantis cierra su lista a la 01:00 y la fiesta a las 06:30", () => {
  const party = parties.find(p => p.slug === "volantis-xmas-trip")!;
  assert.equal(party.date, "2026-12-25");
  assert.equal(party.start, "23:00");
  assert.match(party.entryUrl, /^https:\/\/docs\.google\.com\/forms\//);
  assert.equal(party.ask, "");
  assert.match(party.tableUrl, /^https:\/\/wa\.me\/595\d{9}$/);
  assert.equal(priceLabel(party, "2026-12-26 00:59"), "Lista gratis hasta la 01:00");
  assert.match(freeAdmission(currentEntries(party, "2026-12-25 23:59")).detail!, /100\.000/);
  assert.equal(priceLabel(party, "2026-12-26 01:00"), "Gs. 100.000");
  assert.equal(freeAdmission(currentEntries(party, "2026-12-26 01:00")).title, "Entrada Gs. 100.000");
  assert.equal(finished(party, "2026-12-26 06:29"), false);
  assert.equal(priceLabel(party, "2026-12-26 06:30"), "Finalizada");
});

test("LIV and Boticario keep their admission channels separate from table reservations", () => {
  const liv = parties.find(p => p.slug === "liv-new-year")!;
  assert.equal(liv.mode, "consultas");
  assert.equal(liv.entryUrl, "");
  for (const event of parties.filter(p => p.slug === "liv-xmas" || p.slug === "liv-new-year")) {
    assert.equal(event.ask, "https://www.instagram.com/liv.asuncion/");
    assert.equal(event.ageFromProfile, true);
    assert.doesNotMatch(JSON.stringify(event), /wa\.me|whatsapp/i);
    assert.equal(event.tableUrl, "");
    assert.equal(event.tables.length, 2);
  }
  assert.deepEqual(liv.entries.map(t => t.price), [80000, 100000]);
  assert.deepEqual(liv.tables.map(t => [t.price, t.tickets, t.credit]), [[1000000, 5, 600000], [2000000, 10, 1200000]]);
  const boticario = parties.find(p => p.slug === "boticario")!;
  assert.deepEqual([boticario.start, boticario.end], ["00:30", ""]);
  assert.equal(boticario.mode, "ticketera");
  assert.equal(boticario.entryUrl, "https://ticketea.com.py/events/boticario-new-year");
  assert.ok(boticario.entries.every(t => t.url === boticario.entryUrl && t.batch === "Anticipadas"));
  assert.match(boticario.artists, /Joaco Ojeda/);
  assert.equal(priceLabel(boticario, "2026-12-31 20:59"), "Desde Gs. 65.000");
  assert.equal(boticario.tables.length, 6);
  assert.match(boticario.tableUrl, /^https:\/\/wa\.me\/595\d{9}$/);
});
