import test from "node:test";
import assert from "node:assert/strict";
import { editorialHoursToday, profileHours } from "../src/lib/locals";
import { profileContacts } from "../src/lib/profileContacts";

const bar = { type: "bar", commercial_mode: "informational", opening_hours: null } as const;

test("Una semana parcial conserva los dos turnos y no crea horarios ni cierres", () => {
  const hours = ["Vie: 18:00–00:00 hs", "Sáb: 12:00–15:00 hs / 18:00–01:00 hs", "Dom: 12:00–18:00 hs"];
  const schedule = { ...bar, hours };
  const week = profileHours(schedule).weeks[0];
  assert.deepEqual(week.rows.map(r => r.dayKey), ["fri", "sat", "sun"]);
  assert.equal(editorialHoursToday(schedule, new Date("2026-12-19T18:00:00Z")), "12:00–15:00 hs / 18:00–01:00 hs");
  assert.equal(editorialHoursToday(schedule, new Date("2026-12-21T18:00:00Z")), null);
  assert.deepEqual(profileHours({ ...bar, hours: [] }), { weeks: [], dates: [] });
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

test("Los contactos de consultas requieren autorización expresa y se separan de las notas", () => {
  const phone = "+12025550199";
  assert.equal(profileContacts([], phone).inquiries, undefined);
  const result = profileContacts(["Consultas por WhatsApp", "Admite mascotas.", " "], phone);
  assert.deepEqual(result.notes, ["Admite mascotas."]);
  assert.equal(result.inquiries, "https://wa.me/12025550199");
  assert.equal(result.fiweex, undefined);
  const invalid = profileContacts(["Instagram: javascript:alert(1)", "Reservas por Fiweex: https://fiweex.com.example.net/"], null);
  assert.equal(invalid.fiweex, undefined);
  assert.equal(invalid.instagram, undefined);
});
