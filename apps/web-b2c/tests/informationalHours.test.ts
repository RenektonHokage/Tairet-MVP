import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { venueStatusLabel, datedHoursParts, editorialHoursToday, profileHours, profileOpenNow, catalogHours, type LocalInfo } from "../src/lib/locals";
import { barReservationOptions, profileContacts } from "../src/lib/profileContacts";
import { buildWhatsAppReservationMessage, buildPublicWhatsAppUrl } from "../src/lib/whatsapp";
import { availableTicketDates, clubSeason, clubTicketLinks, openingOffer } from "../src/components/club-profile/clubTicketLinks";
import { getAsuncionOperationalDayIso } from "../src/lib/operationalDay";
import { applySpecialHours, shiftOpen, specialSchedule, specialToday } from "../src/lib/specialHours";
import { normalizeDiscoveryText } from "../src/lib/search";
import { cardHours } from "../src/lib/catalogDates";
import { profileSeasonLines, venueOpeningHours } from "../src/lib/venueOpeningHours";
import details from "../src/content/venueDetails.public.json";

test("Las tarjetas muestran estado y hora sin mezclar una fecha futura con la jornada actual", () => {
  assert.equal(cardHours("Hoy: Cerrado"), "Cerrado");
  assert.equal(cardHours("Abierto · 18:00–01:00 hs"), "Abierto · 18:00–01:00 hs");
  assert.equal(cardHours("Cerrado · Desde las 18:00"), "Cerrado · Desde las 18:00");
  assert.equal(cardHours("12:00–15:00 hs / 18:00–01:00 hs"), "12:00–15:00 hs / 18:00–01:00 hs");
  assert.equal(cardHours("Solo eventos privados"), "Cerrado");
  assert.equal(cardHours("23:00 hs · Artista"), "23:00 hs");
  assert.equal(cardHours("Apertura especial"), null);
  assert.equal(cardHours("26/12 · Desde las 18:00"), null);
  const papaya = JSON.parse(readFileSync("content/san-bernardino/sanber-papaya-park.json", "utf8"));
  const local = { ...papaya, city: "San Bernardino" };
  const at = (time: string) => catalogHours(local, new Date(time + ":00-03:00")).today_hours;
  assert.equal(at("2026-12-30T18:00"), undefined);
  assert.equal(at("2027-01-03T05:59"), "23:00 hs");
  assert.equal(at("2027-01-03T06:00"), undefined);
  for (const change of [{ commercial_mode: "affiliated_active" }, { type: "bar" }, { city: "Asunción" },
    { id: "other" }, { name: "Other" }, { slug: "other" }, { is_open_today: false }]) {
    const altered = { ...local, ...change };
    assert.equal(catalogHours(altered, new Date("2027-01-02T23:30:00-03:00")), altered);
  }
});

test("El buscador reconoce los nombres publicados con o sin apóstrofos de teclado móvil", () => {
  const names = JSON.parse(readFileSync("src/content/venues.public.json", "utf8"));
  for (const mark of ["", "'", "’", "‘", "ʼ", "ʻ", "＇", "´", "`"]) {
    assert.equal(normalizeDiscoveryText(names["/bar/koape-rooftop"]), normalizeDiscoveryText("KO" + mark + "APE Rooftop"));
    assert.equal(normalizeDiscoveryText(names["/club/mccarthys-irish-pub"]), normalizeDiscoveryText("mccarthy" + mark + "s irish pub"));
  }
  assert.equal(normalizeDiscoveryText("  HETŪ   reguetón "), "hetu reggaeton");
  assert.notEqual(normalizeDiscoveryText("'"), "");
});

test("Los horarios especiales reemplazan solo la noche indicada de la sede informativa", () => {
  const local = asuncionBar("chinchilla");
  const shifts = specialSchedule(local, "2026-12-30");
  assert.deepEqual(shifts.map(s => [s.date, s.label]), [
    ["2026-12-30", "Fiesta de cierre"], ["2026-12-31", "Cerrado"], ["2027-01-01", "Cerrado"],
  ]);
  assert.equal(shiftOpen(new Date("2026-12-25T00:29:00-03:00"), "2026-12-25", "00:30"), false);
  assert.equal(shiftOpen(new Date("2026-12-25T00:31:00-03:00"), "2026-12-25", "00:30"), null);
  assert.equal(profileOpenNow(local, new Date("2026-12-30T20:00:00-03:00")), null);
  assert.equal(profileOpenNow(local, new Date("2026-12-31T20:00:00-03:00")), false);
  assert.equal(profileOpenNow(local, new Date("2027-01-02T20:00:00-03:00")), true);
  assert.equal(specialSchedule({ ...local, id:"otro" }, "2026-12-22").length, 0);
  assert.equal(specialSchedule({ ...local, commercial_mode:"affiliated_active" }, "2026-12-22").length, 0);
  const koape = { id:"b982bf19-b6d2-562b-b68c-8bbf45b43239", slug:"koape-rooftop", type:"bar" as const,
    commercial_mode:"informational" as const, name:"Ko’ape", city:"Asunción", cover_url:null, location:null, attributes:[], min_age:null };
  const status = (time:string) => applySpecialHours(koape, new Date("2026-12-28T"+time+":00-03:00")).is_open_now;
  assert.deepEqual(["16:59","17:00","19:59","20:00"].map(status), [false,true,true,false]);
  assert.equal(specialToday(koape,new Date("2027-01-02T15:00:00Z")), undefined);
  const extra = specialToday(asuncionBar("chinchilla"), new Date("2026-12-22T22:00:00Z"));
  assert.equal(extra?.label, "Apertura especial");
  assert.equal(extra?.open, null);
});

test("McCarthy’s conserva la categoría sin inventar un cierre. La Fernetería queda sin aforo", () => {
  const mc = JSON.parse(readFileSync("content/asuncion/mccarthys-irish-pub.json","utf8"));
  assert.equal(mc.type, "club");
  assert.equal(mc.opening_hours, null);
  assert.deepEqual(profileHours(mc).weeks[0].rows.map(r=>r.hours),
    ["Cerrado","Cerrado","Cerrado","Cerrado","Desde las 22:00","Desde las 22:00","Cerrado"]);
  const f = JSON.parse(readFileSync("content/asuncion/la-ferneteria.json","utf8"));
  assert.deepEqual(f.additional_info, []);
});

test("Amelia abre el sábado, separa Linke-Arte de las mesas por Instagram y respeta el pin nuevo", () => {
  const a = JSON.parse(readFileSync("content/san-bernardino/sanber-amelia.json", "utf8"));
  assert.deepEqual([a.latitude,a.longitude,a.min_age],[-25.321532,-57.2843212,18]);
  assert.equal(profileHours(a).dates[0].iso, "2027-01-02");
  assert.equal(openingOffer(a,"2026-12-22","2026-12-22")?.onSale,false);
  const sale = openingOffer(a,"2026-12-22","2026-12-23");
  assert.equal(sale?.onSale,true);
  assert.match(sale!.url,/^https:\/\/linke-arte\.com\//);
  assert.equal(openingOffer(a,"2027-01-03","2027-01-03")?.ended,true);
  assert.equal(openingOffer({...a,id:"otro"},"2027-01-02","2027-01-02"),undefined);
  assert.equal(a.whatsapp,null);
  assert.equal(profileContacts(a.additional_info,a.phone).instagram,"https://www.instagram.com/amelia_sanber/");
  assert.equal(a.additional_info.filter((s:string)=>s.startsWith("Mesas:") && s.includes("No incluye entradas")).length,3);
});

test("La Carossa distingue el 1 de enero del turno continuo de temporada", () => {
  const bar: LocalInfo = JSON.parse(readFileSync("content/san-bernardino/sanber-la-carossa.json", "utf8"));
  const today = (time: string) => specialToday(bar, new Date("2027-01-" + time + ":00-03:00"));
  assert.equal(today("01T18:59")?.open, false);
  assert.equal(today("01T19:00")?.open, true);
  assert.equal(today("02T00:00")?.open, false);
  assert.equal(today("02T12:00"), undefined);
  assert.deepEqual(venueOpeningHours(details["/bar/sanber-la-carossa"]), []);
});

test("TAO solo anuncia fechas con su afiche y nunca ofrece una entrada ni inventa horarios", () => {
  const tao: LocalInfo = JSON.parse(readFileSync("content/san-bernardino/sanber-tao.json", "utf8"));
  const rows = details["/club/sanber-tao"].dates;
  assert.equal(rows.length, 6);
  assert.ok(rows.every(d => d.artist && !d.hours));
  const season = (day: string) => clubSeason(tao, day, day)!;
  assert.equal(clubTicketLinks(tao), undefined);
  assert.deepEqual(season("2027-01-02").dates, []);
  assert.equal(season("2027-01-02").gallery.length, 4);
  assert.equal(season("2027-01-03").gallery.length, 3);
  assert.equal(season("2027-02-06").tables, true);
  assert.equal(season("2027-02-07").tables, false);
  assert.equal(season("2027-02-07").gallery.length, 2);
  for (const change of [{ id: "otro" }, { gallery: [] }, { commercial_mode: "affiliated_active" as const }]) {
    assert.equal(clubSeason({ ...tao, ...change }, "2027-01-02", "2027-01-02"), undefined);
  }
});

test("Amelia enlaza cada noche de enero y retira solo las mesas y afiches de la apertura al vencer", () => {
  const a: LocalInfo = JSON.parse(readFileSync("content/san-bernardino/sanber-amelia.json", "utf8"));
  const at = (time: string, patch: Partial<LocalInfo> = {}) => {
    const now = new Date(time + ":00-03:00");
    return clubSeason({ ...a, ...patch }, getAsuncionOperationalDayIso(now), getAsuncionOperationalDayIso(now, 0))!;
  };
  assert.equal(at("2026-12-22T20:00").dates.length, 0);
  const opening = at("2027-01-03T05:59");
  assert.equal(opening.provider, "Linke-Arte");
  assert.ok(opening.tables);
  assert.equal(opening.gallery.length, a.gallery.length);
  assert.deepEqual(opening.dates.map(d => [d.iso, d.url]), [
    ["02", "2027-amelialauta-en-vivo"], ["09", "live-kchiporros-en-amelia"],
    ["16", "2027-fmk-en-amelia"], ["23", "cele-arrabal-en-amelia"], ["30", "evento-japiaguar-cande-gariso-2027"],
  ].map(([day, slug]) => ["2027-01-" + day, "https://linke-arte.com/py/es-mx/" + slug]));
  assert.match(opening.dates[0].hours, /21:30.*Joaco Ojeda.*Lauta.*03:00 del 03\/01/);
  const actual = at("2027-01-03T06:00");
  assert.equal(actual.dates.length, 4);
  assert.match(actual.dates[0].hours, /21:30.*Kchiporros.*23:55/);
  assert.equal(actual.tables, false);
  assert.ok(actual.hours.every(line => !line.includes("Lauta")));
  assert.deepEqual(actual.gallery.map(i => i.id), ["logo-portada", "portada-logo"]);
  const closed = at("2027-01-02T23:00", { is_open_today: false });
  assert.deepEqual(closed.dates, actual.dates);
  assert.equal(closed.tables, false);
  const changed = at("2027-01-16T18:00", { is_open_today: true, today_hours: "22:30 hs" });
  assert.match(changed.dates[0].hours, /22:30 hs · FMK · Show a las 23:55/);
  assert.equal(at("2027-01-31T06:00").dates.length, 0);
  assert.equal(at("2027-02-06T23:00").dates.length, 0);
  assert.equal(at("2027-01-01T20:00", { hours: [] }).dates.length, 0);
  for (const variant of [{ slug: "otro" }, { id: "otro" }, { type: "bar" }, { commercial_mode: "affiliated_active" }] as const) {
    assert.equal(at("2027-01-02T20:00", variant), undefined);
  }
});

test("Wynwood y los bares distinguen una apertura programada del estado actual", () => {
  const club = { ...asuncionBar("chinchilla"), type: "club" as const, slug: "wynwood-asuncion", is_open_today: true, operational_date: "2026-12-26" };
  club.opening_hours!.days.sat = { closed: false, ranges: [{ start: "23:00", end: "05:00" }] };
  for (const [time, expected] of [
    ["26T17:30", false], ["26T22:59", false], ["26T23:00", true],
    ["27T00:00", true], ["27T04:59", true], ["27T05:00", false], ["27T06:00", false],
  ] as const) {
    const open = profileOpenNow(club, new Date("2026-12-" + time + ":00-03:00"));
    assert.equal(open, expected, time);
    assert.equal(venueStatusLabel({ ...club, is_open_now: open }), expected ? "Abierto" : "Cerrado");
  }
  const now = new Date("2026-12-26T23:30:00-03:00");
  assert.equal(profileOpenNow({ ...club, is_open_today: false }, now), false);
  assert.equal(venueStatusLabel({ ...club, is_open_now: null }), null);
  assert.equal(profileOpenNow({ ...club, opening_hours: null }, now), null);
});

test("Space abre a la medianoche siguiente a la noche anunciada", () => {
  const club = { ...asuncionBar("chinchilla"), type: "club" as const, slug: "space" };
  club.opening_hours!.days.fri = { closed: false, ranges: [{ start: "00:00", end: "06:00", start_day_offset: 1 }] };
  club.opening_hours!.days.sat = { closed: true, ranges: [] };
  const at = (time: string) => profileOpenNow(club, new Date("2026-12-" + time + ":00-03:00"));
  assert.equal(at("25T23:59"), false);
  assert.equal(at("26T00:00"), true);
  assert.equal(at("26T05:59"), true);
  assert.equal(at("26T06:00"), false);
});

const bar = { type: "bar", commercial_mode: "informational", opening_hours: null } as const;

function asuncionBar(slug: string) {
  const patch = JSON.parse(readFileSync("content/asuncion/" + slug + ".json", "utf8"));
  assert.equal(patch.slug, slug);
  assert.equal(patch.type, "bar");
  assert.equal(patch.commercial_mode, "informational");
  return { ...patch, city: "Asunción", hours: [] } as LocalInfo;
}

test("Los horarios de Asunción respetan cada día de apertura y los cierres de madrugada", () => {
  const week = [
    ["kilkenny", [null, 17, 17, 17, 17, 17, 17], 5],
    ["chinchilla", [null, null, 19, 19, 19, 19, 18], 2],
    ["mala-vecina", [null, 19, 19, 19, 19, 19, null], 0],
  ] as const;
  for (const [slug, starts, end] of week) {
    const local = asuncionBar(slug);
    const rows = profileHours(local).weeks[0].rows;
    // 14–20 December 2026 runs Monday to Sunday in Paraguay (UTC−03).
    for (const [i, start] of starts.entries()) {
      const close = slug === "chinchilla" && i === 6 ? 1 : end;
      assert.equal(rows[i].hours, start == null ? "Cerrado" : `${start}:00–0${close}:00 hs`);
      const at = (hour: number, min = 0) => new Date(Date.UTC(2026, 11, 14 + i, hour + 3, min));
      if (start != null) {
        assert.equal(profileOpenNow(local, at(start, -1)), false);
        assert.equal(profileOpenNow(local, at(start)), true);
        assert.equal(profileOpenNow(local, at(24 + close, -1)), true);
        assert.equal(profileOpenNow(local, at(24 + close)), false);
      } else {
        assert.equal(profileOpenNow(local, at(22)), false);
        assert.equal(profileOpenNow(local, at(24)), false);
      }
    }
  }
});

test("El bloque de reservas distingue canal confirmado, consultas y política expresa", () => {
  const load = (slug: string) => JSON.parse(readFileSync("content/san-bernardino/sanber-" + slug + ".json", "utf8"));
  const pura = barReservationOptions(load("purapinta"));
  assert.equal(pura.service?.acceptsReservations, true);
  assert.equal(pura.inquiries, undefined);
  const villa = barReservationOptions(load("villa-aurora"));
  assert.equal(villa.service?.acceptsReservations, undefined);
  assert.equal(new URL(villa.inquiries!).pathname, "/595986852979");
  assert.match(new URL(villa.inquiries!).searchParams.get("text")!, /TAIRET.*consulta.*Villa Aurora/s);
  const hetu = barReservationOptions(load("hetu"));
  assert.ok(hetu.fiweex && !hetu.inquiries);
  assert.equal(hetu.online, false);
  const disabled = barReservationOptions({ ...load("purapinta"), additional_info: ["Sin reservas"] });
  assert.equal(disabled.disabled, true);
  assert.equal(disabled.service?.acceptsReservations, false);
  const missing = barReservationOptions({ ...load("villa-aurora"), additional_info: [] });
  assert.equal(missing.service, null);
  assert.equal(missing.disabled, false);
});

test("Las notas de los bares destacan diferencias con el mismo criterio en ambas ciudades", () => {
  assert.deepEqual(asuncionBar("bar-nacional").additional_info, []);
  assert.deepEqual(asuncionBar("chinchilla").additional_info, ["Música en vivo", "Microteatro"]);
  assert.equal(asuncionBar("los-lopez-bar-de-rio").additional_info[0], "Bar flotante");
  const oldWeek = profileHours({ ...bar, hours: ["Dom: Solo eventos privados"] });
  assert.equal(oldWeek.weeks[0].rows[0].hours, "Cerrado");
});

test("La cocina de Mala Vecina cierra antes que el bar y el aviso de reservas no se duplica", () => {
  const local = asuncionBar("mala-vecina");
  assert.equal(local.phone, null);
  assert.equal(local.whatsapp, null);
  const contacts = profileContacts(local.additional_info, local.phone);
  assert.equal(contacts.noReservations, true);
  assert.deepEqual(contacts.notes, ["Cocina hasta las 23:00 hs."]);
  assert.equal(profileOpenNow(local, new Date("2026-12-18T23:30:00-03:00")), true);
});

test("Todos los bares informativos con horarios usan el mismo estado y respetan cierres expresos", () => {
  const local = asuncionBar("chinchilla");
  const now = new Date("2026-12-18T22:00:00-03:00");
  assert.equal(profileOpenNow({ ...local, operational_date: "2026-12-18", is_open_today: false }, now), false);
  assert.equal(venueStatusLabel({ ...local, is_open_now: true }), "Abierto");
  assert.equal(venueStatusLabel({ ...local, is_open_now: false }), "Cerrado");
  for (const bar of [local, { ...local, slug: "otro", city: "San Bernardino" }]) {
    assert.equal(profileOpenNow(bar, now), true);
    assert.equal(venueStatusLabel({ ...bar, is_open_now: true }), "Abierto");
    assert.equal(venueStatusLabel({ ...bar, is_open_now: null }), null);
    assert.equal(profileOpenNow({ ...bar, opening_hours: null }, now), null);
  }
  for (const other of [
    { ...local, type: "club" as const, commercial_mode: "affiliated" as const },
    { ...local, commercial_mode: "affiliated_active" as const },
  ]) {
    assert.equal(profileOpenNow(other, now), null);
    assert.equal(venueStatusLabel({ ...other, is_open_now: true }), null);
  }
});

test("El detalle editorial distingue turnos partidos, aperturas sin cierre y fechas privadas", () => {
  const local = { ...asuncionBar("chinchilla"), slug: "turnos-de-prueba", opening_hours: null, hours: [
    "Vie: 12:00–15:00 hs / 18:00–01:00 hs", "Sáb: Desde las 19:00", "Dom: Solo eventos privados",
    "08/01/2027: 17:00–20:00 hs",
  ] };
  const at = (t: string) => profileOpenNow(local, new Date("2027-01-" + t + ":00-03:00"));
  assert.deepEqual(["01T12:00", "01T15:00", "01T18:00", "02T00:59", "02T01:00"].map(at),
    [true, false, true, true, false]);
  assert.deepEqual(["02T18:00", "02T19:00", "03T20:00", "04T21:00"].map(at), [false, null, false, null]);
  assert.deepEqual(["08T12:00", "08T17:00", "08T20:00"].map(at), [false, true, false]);
});

test("Una semana parcial conserva los dos turnos y no crea horarios ni cierres", () => {
  const hours = ["Vie: 18:00–00:00 hs", "Sáb: 12:00–15:00 hs / 18:00–01:00 hs", "Dom: 12:00–18:00 hs"];
  const schedule = { ...bar, hours };
  const week = profileHours(schedule).weeks[0];
  assert.deepEqual(week.rows.map(r => r.dayKey), ["fri", "sat", "sun"]);
  assert.equal(editorialHoursToday(schedule, new Date("2026-12-19T18:00:00Z")), "12:00–15:00 hs / 18:00–01:00 hs");
  assert.equal(editorialHoursToday(schedule, new Date("2026-12-21T18:00:00Z")), null);
  assert.deepEqual(profileHours({ ...bar, hours: [] }), { weeks: [], dates: [] });
});

test("Villa Aurora y PuraPinta conservan su semana fuera de las excepciones de Navidad", () => {
  const at = (date: string) => new Date("2026-12-" + date + ":00-03:00");
  const load = (name: string) => JSON.parse(readFileSync("content/san-bernardino/sanber-" + name + ".json", "utf8"));
  const villa = load("villa-aurora"), pura = load("purapinta");
  assert.deepEqual(specialSchedule(villa, "2026-12-25").map(s => [s.day, s.label]), [
    ["2026-12-25", "Cerrado"], ["2026-12-26", "16:00–00:00 hs"],
  ]);
  assert.equal(profileOpenNow(villa, at("25T19:00")), false);
  assert.equal(applySpecialHours(villa, at("25T19:00")).is_open_today, false);
  assert.equal(profileOpenNow(villa, at("26T15:59")), false);
  assert.equal(profileOpenNow(villa, at("26T16:00")), true);
  assert.equal(profileOpenNow(villa, at("26T23:59")), true);
  assert.equal(profileOpenNow(villa, at("27T00:00")), false);
  assert.equal(profileOpenNow(villa, at("27T15:05")), false);
  assert.equal(profileOpenNow(villa, at("27T16:00")), true);
  assert.equal(profileOpenNow(villa, at("28T00:59")), true);
  assert.equal(profileOpenNow(villa, at("28T01:00")), false);
  const pending = applySpecialHours(pura, at("25T20:00"));
  assert.deepEqual([pending.is_open_today, pending.is_open_now, pending.today_hours], [null, null, "26/12 · Desde las 18:00"]);
  for (const day of ["26", "27"]) {
    assert.equal(profileOpenNow(pura, at(day + "T17:59")), false);
    assert.equal(profileOpenNow(pura, at(day + "T18:00")), null);
    assert.equal(applySpecialHours(pura, at(day + "T19:00")).today_hours, "Desde las 18:00");
  }
  assert.deepEqual(specialSchedule(pura, "2026-12-28"), []);
  assert.equal(specialToday({ ...pura, id: "other" }, at("25T19:00")), undefined);
});

test("Los cuatro bares de Sanber usan la semana completa y respetan los turnos de madrugada", () => {
  const expected = {
    "sanber-hetu": [...Array(3).fill("Cerrado"), ...Array(3).fill("Desde las 18:00"), "Cerrado"],
    "sanber-kessel": [...Array(4).fill("Cerrado"), "18:00–00:00 hs", "12:00–15:00 hs / 18:00–01:00 hs", "12:00–18:00 hs"],
    "sanber-purapinta": [...Array(4).fill("Cerrado"), "18:00–01:00 hs", "18:00–01:00 hs", "Cerrado"],
    "sanber-villa-aurora": [...Array(3).fill("Cerrado"), ...Array(4).fill("16:00–01:00 hs")],
  };
  for (const [slug, week] of Object.entries(expected)) {
    const patch = JSON.parse(readFileSync("content/san-bernardino/" + slug + ".json", "utf8"));
    const local = { ...patch, city: "San Bernardino" } as LocalInfo;
    assert.equal(local.slug, slug);
    const { weeks, dates } = profileHours(local, "2026-12-18");
    assert.equal(dates.length, 0);
    assert.equal(weeks.length, 1);
    assert.equal(weeks[0].label, "");
    assert.deepEqual(weeks[0].rows.map(r => r.hours), week);
    const at = (time: string) => profileOpenNow(local, new Date(time + ":00-03:00"));
    assert.equal(at("2026-12-17T20:00"), slug === "sanber-hetu" ? null : slug === "sanber-villa-aurora");
    assert.equal(at("2026-12-18T19:00"), slug === "sanber-hetu" ? null : true);
    assert.equal(venueStatusLabel({ ...local, is_open_now: true }), "Abierto");
    assert.equal(venueStatusLabel({ ...local, is_open_now: false }), "Cerrado");
    assert.equal(at("2026-12-19T00:59"), slug === "sanber-hetu" ? null : slug !== "sanber-kessel");
    assert.equal(at("2026-12-20T01:00"), slug === "sanber-hetu" ? null : false);
    if (slug === "sanber-kessel") {
      assert.equal(at("2026-12-19T12:00"), true);
      assert.equal(at("2026-12-19T15:00"), false);
      assert.equal(at("2026-12-19T18:00"), true);
    }
  }
});

test("PuraPinta cambia una sola semana a la vez y HETŪ nunca anuncia apertura al público en días privados", () => {
  const load = (name: string) => JSON.parse(readFileSync("content/san-bernardino/sanber-" + name + ".json", "utf8"));
  // The files are partial updates. The public catalog supplies the venue city.
  const pura = { ...load("purapinta"), city: "San Bernardino" };
  const hetu = { ...load("hetu"), city: "San Bernardino" };
  const at = (iso: string) => new Date(iso + ":00-03:00");
  for (const [local, iso, today, open] of [
    [pura, "2026-12-30T21:00", false, false],
    [pura, "2027-01-01T00:30", false, false],
    [pura, "2027-01-01T18:00", true, true],
    [pura, "2027-01-02T00:59", true, true],
    [pura, "2027-01-02T01:00", true, false],
    [pura, "2027-01-03T21:00", true, true],
    [pura, "2027-01-04T00:00", true, false],
    [pura, "2027-02-01T21:00", false, false],
    [pura, "2027-02-02T17:59", true, false],
    [pura, "2027-02-02T18:00", true, true],
    [pura, "2027-02-28T23:59", true, true],
    [hetu, "2027-01-01T17:59", true, false],
    [hetu, "2027-01-01T18:00", true, null],
    [hetu, "2027-01-03T21:00", false, false],
    [hetu, "2027-01-06T21:00", false, false],
    [hetu, "2027-01-07T17:59", true, false],
    [hetu, "2027-01-07T18:00", true, null],
    [hetu, "2027-01-07T21:00", true, null],
  ] as const) {
    const now = at(iso);
    const row = catalogHours(local, now);
    assert.deepEqual([row.is_open_today, row.is_open_now, profileOpenNow(local, now)], [today, open, open], iso);
    assert.equal(row.today_hours, editorialHoursToday(local, now));
  }
  for (const month of ["01", "02"]) {
    const { weeks } = profileHours(pura, "2027-" + month + "-06");
    assert.deepEqual(weeks.map(w => w.label), [""]);
    assert.deepEqual(weeks[0].rows.map(r => r.hours), ["Cerrado", ...Array(3).fill("18:00–00:00 hs"),
      "18:00–01:00 hs", "18:00–01:00 hs", "18:00–00:00 hs"]);
  }
  const now = at("2027-01-05T21:00");
  assert.deepEqual(profileHours(pura, "2027-03-01").weeks, []);
  assert.equal(profileOpenNow(pura, at("2027-03-02T21:00")), null);
  for (const other of [{ ...pura, id: "otro" }, { ...pura, city: "Asunción" }, { ...pura, name: "otro" }, { ...pura, commercial_mode: "affiliated" }, { ...pura, is_open_today: false }]) {
    assert.equal(catalogHours(other, now), other);
  }
  assert.equal(profileOpenNow({ ...pura, is_open_today: false }, now), false);
  const contacts = profileContacts(hetu.additional_info, hetu.phone);
  assert.ok(contacts.fiweex && contacts.instagram);
  assert.deepEqual(contacts.group, { minimum: 10, phone: "+595973340011" });
  assert.deepEqual(contacts.notes, ["Admite mascotas."]);
});

test("El índice de PuraPinta conserva los turnos con su vigencia y coincide con la semana de cada mes", () => {
  const pura = details["/bar/sanber-purapinta"];
  const lines = profileSeasonLines(pura);
  assert.deepEqual(lines, [
    "Diciembre 2026 · Vie y Sáb: 18:00–01:00 hs",
    "Enero 2027 · Mar a Jue y Dom: 18:00–00:00 hs",
    "Enero 2027 · Vie y Sáb: 18:00–01:00 hs",
    "Febrero 2027 · Mar a Jue y Dom: 18:00–00:00 hs",
    "Febrero 2027 · Vie y Sáb: 18:00–01:00 hs",
  ]);
  const source = JSON.parse(readFileSync("content/san-bernardino/sanber-purapinta.json", "utf8"));
  for (const day of ["2026-12-31", "2027-01-01", "2027-02-28", "2027-03-01"]) {
    const openings = (hours: string[]) => profileHours({ ...source, hours }, day).weeks
      .flatMap(w => w.rows.filter(r => r.hours !== "Cerrado"));
    assert.deepEqual(openings(lines), openings(source.hours), day);
  }
  assert.equal(venueOpeningHours(pura).length, lines.length);
  assert.deepEqual(profileSeasonLines(details["/bar/sanber-hetu"]), []);
  assert.deepEqual(profileSeasonLines(details["/bar/sanber-villa-aurora"]), []);
});

test("Los horarios de temporada excluyen notas, fechas sueltas y duplicados", () => {
  const split = "Enero 2027 · Vie: 12:00–15:00 hs / 18:00–01:00 hs";
  const start = "Febrero 2027 · Sáb: Desde las 18:00";
  const editorialHours = [split, start, split, "02/01/2027: 23:00 hs", "Enero · Mar: 10:00–14:00 hs",
    "Vie: 12:00–15:00 hs", "Enero 2027 · Dom: Solo eventos privados", "Enero 2027 · Sáb: 23:00 hs · DJ",
    "Febrero 2027 · Dom: 29:00–03:00 hs", "Enero 2027 · Consultas: 12:00–15:00 hs"];
  assert.deepEqual(profileSeasonLines({ ...details["/bar/sanber-purapinta"], editorialHours }), [split, start]);
  const spans = venueOpeningHours({ ...details["/bar/sanber-purapinta"], editorialHours });
  assert.deepEqual(spans.map(s => [s.validFrom, s.validThrough, s.opens, s.closes]), [
    ["2027-01-01", "2027-01-31", "12:00:00", "15:00:00"],
    ["2027-01-01", "2027-01-31", "18:00:00", "01:00:00"],
  ]);
});

test("Los turnos de verano se restringen a su mes y a la noche de Paraguay", () => {
  const local = { ...bar, hours: [
    "Diciembre 2026 · Vie y Sáb: 18:00–01:00 hs",
    "Enero 2027 · Mar a Jue y Dom: 18:00–00:00 hs",
    "Enero 2027 · Vie y Sáb: 18:00–01:00 hs",
  ] };
  assert.deepEqual(profileHours(local).weeks.map(w => w.rows.length), [2, 6]);
  assert.equal(editorialHoursToday(local, new Date("2026-12-22T23:00:00Z")), null);
  assert.equal(editorialHoursToday(local, new Date("2027-01-05T23:00:00Z")), "18:00–00:00 hs");
  assert.equal(editorialHoursToday(local, new Date("2027-01-10T03:30:00Z")), "18:00–01:00 hs");
  assert.equal(editorialHoursToday(local, new Date("2027-02-05T23:00:00Z")), null);
});

test("Una fecha de discoteca no se repite los demás sábados", () => {
  const local = { ...bar, type: "club" as const, hours: ["02/01/2027: 23:00 hs · DJ", "31/02/2027: 23:00 hs"] };
  const { weeks, dates } = profileHours(local);
  assert.equal(weeks.length, 0);
  assert.equal(dates.length, 1);
  assert.equal(dates[0].hours, "23:00 hs · DJ");
  assert.equal(dates[0].label, "Sáb 02/01");
  assert.equal(editorialHoursToday(local, new Date("2027-01-03T02:00:00Z")), "23:00 hs");
  assert.equal(editorialHoursToday(local, new Date("2027-01-09T22:00:00Z")), null);
});

test("La hora de apertura queda separada del artista y las entradas conservan el anuncio", () => {
  const papaya = JSON.parse(readFileSync("content/san-bernardino/sanber-papaya-park.json", "utf8"));
  const amelia = JSON.parse(readFileSync("content/san-bernardino/sanber-amelia.json", "utf8"));
  const iso = "2027-01-02", time = new Date(iso + "T23:30:00-03:00");
  const label = "23:00 hs · Diego Maciel";
  const club = { ...papaya, hours: ["02/01/2027: " + label] };
  assert.deepEqual(datedHoursParts(profileHours(club).dates[0].hours), { hours: "23:00 hs", announcement: "Diego Maciel" });
  assert.equal(editorialHoursToday(club, time), "23:00 hs");
  assert.equal(availableTicketDates(club, iso)[0].hours, label);
  assert.equal(editorialHoursToday(amelia, time), "21:30 hs");
  assert.match(datedHoursParts(profileHours(amelia).dates[0].hours).announcement, /Lauta.*03:00/);
  assert.deepEqual(datedHoursParts("22:00–05:00 hs"), { hours: "22:00–05:00 hs", announcement: "" });
  assert.deepEqual(datedHoursParts("21:00 hs · DJ · en vivo"), { hours: "21:00 hs", announcement: "DJ · en vivo" });
});

test("Papaya conserva su calendario al añadir el género y la edad de ingreso", () => {
  const patch = JSON.parse(readFileSync("content/san-bernardino/sanber-papaya-park.json", "utf8"));
  assert.equal(patch.type, "club");
  assert.equal(patch.min_age, 18);
  assert.deepEqual(patch.attributes, ["Reggaeton"]);
  assert.doesNotMatch(patch.description, /\+18/);
  assert.equal("hours" in patch || "opening_hours" in patch || "gallery" in patch, false);
});

test("Papaya separa la entrada y la consulta de mesas de los enlaces de cada sábado", () => {
  const patch = JSON.parse(readFileSync("content/san-bernardino/sanber-papaya-park.json", "utf8"));
  assert.deepEqual(patch.additional_info.filter((s: string) => /^(Entradas|Mesas):/.test(s)), [
    "Entradas: Entrada · Desde Gs. 100.000", "Mesas: Mesa",
  ]);
  assert.doesNotMatch(patch.additional_info.join(" "), /servicio|All Ingressos|115\.000/i);
  const links = clubTicketLinks(patch);
  assert.ok(links);
  assert.deepEqual([...links.keys()], ["2027-01-02", "2027-01-09", "2027-01-16", "2027-01-23", "2027-01-30", "2027-02-06"]);
  assert.equal(new Set(links.values()).size, 6);
  // The informational patch preserves the API calendar and never creates dates by itself.
  assert.deepEqual(availableTicketDates(patch, "2026-12-18"), []);
  const profile = { ...patch, hours: ["02/01", "09/01", "16/01", "23/01", "30/01", "06/02", "13/02"]
    .map(day => day + "/2027: 23:00 hs") };
  assert.equal(availableTicketDates(profile, "2026-12-18").length, 6);
  assert.equal(availableTicketDates(profile, "2027-01-03").length, 5);
  const corrected = { ...profile, is_open_today: true, today_hours: "22:00 hs", operational_date: "2027-01-09" };
  assert.equal(availableTicketDates(corrected, "2027-01-09")[0].hours, "22:00 hs");
  assert.equal(availableTicketDates(corrected, "2027-01-09")[1].hours, "23:00 hs");
  assert.equal(availableTicketDates({ ...profile, is_open_today: false, operational_date: "2027-01-09" },
    "2027-01-09")[0].iso, "2027-01-16");
  assert.deepEqual(availableTicketDates(profile, "2027-02-07"), []);
  const last = clubSeason(profile, "2027-02-06", "2027-02-07");
  assert.equal(last?.provider, "Passline");
  assert.equal(last?.dates.length, 1);
  assert.ok(last?.tables);
  assert.equal(clubSeason(profile, "2027-02-07", "2027-02-07")?.tables, false);
  assert.deepEqual([...links.values()], [
    "diego-maciel-en-papaya", "nati-barsotti-en-papaya", "papaya-night",
    "dormun-en-papaya", "darell-en-papaya", "lazaro-boldrini-papaya-war-gta",
  ].map(slug => "https://www.passline.com/eventos/" + slug));
  for (const change of [{ type: "bar" }, { slug: "wynwood-asuncion" }, { id: "otro" }, { commercial_mode: "affiliated_active" }]) {
    assert.equal(clubTicketLinks({ ...patch, ...change }), undefined);
  }
});

test("WhatsApp de reservas identifica el local y solo incluye los datos elegidos", () => {
  const bar = buildWhatsAppReservationMessage({ venueType: "bar", venueName: " Kilkenny Irish Pub " });
  assert.equal(bar, "¡Hola! Vengo de TAIRET.\nQuisiera reservar una mesa en Kilkenny Irish Pub. ¿Tienen disponibilidad?");
  const club = { venueType: "club" as const, venueName: "Wynwood" };
  const selected = buildWhatsAppReservationMessage({ ...club, tableType: "Mesa Alta" });
  assert.equal(selected, "¡Hola! Vengo de TAIRET.\nQuisiera reservar la opción «Mesa Alta» en Wynwood. ¿Tienen disponibilidad?");
  assert.equal(buildWhatsAppReservationMessage({ ...club, tableType: "Mesa" }), buildWhatsAppReservationMessage(club));
  const extra = buildWhatsAppReservationMessage({
    ...club, tableType: "Río & Luz #2", dateText: "03/01", timeText: "22:00", peopleText: "4",
  });
  assert.match(extra, /el 03\/01 a las 22:00 para 4 personas/);
  const url = buildPublicWhatsAppUrl("+595911000000", extra);
  assert.ok(url);
  assert.deepEqual([...new URL(url).searchParams], [["text", extra]]);
});

test("Los contactos de consultas requieren autorización expresa y se separan de las notas", () => {
  const phone = "+12025550199";
  assert.equal(profileContacts([], phone).inquiries, undefined);
  const result = profileContacts(["Consultas por WhatsApp", "Admite mascotas.", " "], phone, "Villa Aurora");
  assert.deepEqual(result.notes, ["Admite mascotas."]);
  assert.ok(result.inquiries);
  const inquiry = new URL(result.inquiries);
  assert.equal(inquiry.origin, "https://wa.me");
  assert.equal(inquiry.pathname, "/" + phone.slice(1));
  assert.equal(inquiry.searchParams.get("text"), "¡Hola! Vengo de TAIRET.\nQuisiera hacerles una consulta sobre Villa Aurora.");
  assert.equal(profileContacts(["Consultas por WhatsApp"], null, "Villa Aurora").inquiries, undefined);
  assert.equal(result.fiweex, undefined);
  const invalid = profileContacts(["Instagram: javascript:alert(1)", "Reservas por Fiweex: https://fiweex.com.example.net/"], null);
  assert.equal(invalid.fiweex, undefined);
  assert.equal(invalid.instagram, undefined);
});
