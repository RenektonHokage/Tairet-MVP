import { strict as assert } from "node:assert";
import { test } from "node:test";
import { money, profileSchedule, tableInquiry, type EditorialTable } from "../src/components/event-profile/profilePresentation";

const table: EditorialTable = {
  id: "mesa-central", name: "Mesa Río & Sol", capacity: 4, benefits: ["Atención en mesa"],
  conditions: ["Sujeta a confirmación"], priceGs: 800000, priceBasis: "table",
};

test("el importe visual conserva los guaraníes enteros y el total grande de la selección", () => {
  assert.equal(money(120000), "Gs. 120.000");
  assert.equal(money(0), "Gs. 0");
  assert.equal(money(9_007_199_254_740_991n * 10n), "Gs. 90.071.992.547.409.910");
});

test("el día y el cruce de medianoche se determinan en la zona del evento", () => {
  const start = "2026-11-15T00:00:00.000Z";
  const zone = "America/Asuncion";
  const overnight = profileSchedule(start, "2026-11-15T08:00:00.000Z", zone);
  assert.match(overnight.day, /sábado.*14 de noviembre de 2026/i);
  assert.equal(overnight.hours, "21:00 — 05:00");
  assert.equal(overnight.endNote, "Termina el día siguiente");
  assert.equal(profileSchedule(start, "2026-11-15T02:00:00.000Z", zone).endNote, "");
  assert.equal(profileSchedule(start, null, zone).hours, "21:00");
  assert.equal(profileSchedule(start, "2026-11-14T00:00:00.000Z", zone).hours, "21:00");
  assert.match(profileSchedule(start, "2026-11-16T10:00:00.000Z", zone).endNote, /16 de noviembre/);
  assert.deepEqual(profileSchedule(start, null, "zona-inválida"), { day: "", hours: "", endNote: "" });
});

test("la consulta de mesa codifica el destinatario y la misma mesa, fecha y personas", () => {
  const title = "Ensayo Río & Luz #2";
  const day = "sábado 14 de noviembre de 2026";
  const link = tableInquiry("+595000000000", title, day, table, 3);
  assert.ok(link);
  const url = new URL(link);
  assert.equal(url.origin, "https://wa.me");
  assert.equal(url.pathname, "/595000000000");
  assert.equal(url.hash, "");
  assert.deepEqual([...url.searchParams.keys()], ["text"]);
  assert.equal(url.searchParams.get("text"), [
    "Hola, quisiera consultar por Mesa Río & Sol para Ensayo Río & Luz #2 del sábado 14 de noviembre de 2026.",
    "La consulta es para 3 personas.",
    "¿Me confirman la disponibilidad y las condiciones?",
  ].join("\n"));
  for (const number of [null, "", "javascript:alert(1)", "0999-local"]) {
    assert.equal(tableInquiry(number, title, day, table, 1), null);
  }
  assert.equal(tableInquiry("+595000000000", title, "", table, 1), null);
});
