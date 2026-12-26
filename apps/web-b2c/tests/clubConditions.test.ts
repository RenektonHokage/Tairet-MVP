import assert from "node:assert/strict";
import { test } from "node:test";
import { clubConditions } from "../src/lib/clubConditions";
import papaya from "../content/san-bernardino/sanber-papaya-park.json";
import amelia from "../content/san-bernardino/sanber-amelia.json";

test("Las condiciones de ingreso y reserva se agrupan una vez en su sección", () => {
  const info = [
    "Vestimenta: Elegante.",
    "Vestimenta: Elegante.",
    "Documentación: Documentación física. Ingreso desde los 20.",
    "Horarios de reserva: Mesas generales hasta las 00:00.",
    "Horarios de reserva: Entregá la lista hasta las 16:00.",
  ];
  assert.deepEqual([...clubConditions(info, "Entradas", 20)], [
    ["Vestimenta", ["Elegante."]],
    ["Documentación", ["Documentación física."]],
  ]);
  assert.deepEqual([...clubConditions(info, "Mesas", 20)], [
    ["Horarios de reserva", ["Mesas generales hasta las 00:00.", "Entregá la lista hasta las 16:00."]],
  ]);
  assert.deepEqual(clubConditions(info, "Entradas").get("Documentación"), ["Documentación física. Ingreso desde los 20."]);
});

test("Papaya muestra la restricción de reserva en Mesas sin duplicar la edad indicada en la cabecera", () => {
  assert.equal(clubConditions(papaya.additional_info, "Entradas", papaya.min_age).size, 0);
  assert.deepEqual([...clubConditions(papaya.additional_info, "Mesas").values()].flat(), [
    "Reservas de mesas por WhatsApp solo para esos sábados.",
  ]);
});

test("Sin datos confirmados no se agregan requisitos, contactos ni beneficios repetidos", () => {
  for (const section of ["Entradas", "Mesas"] as const) {
    assert.equal(clubConditions([], section).size, 0);
    assert.equal(clubConditions(["Otra nota", "Sin reservas", "Consultas por WhatsApp"], section).size, 0);
    assert.equal(clubConditions(amelia.additional_info, section).size, 0);
  }
  const tables = amelia.additional_info.filter(s => s.startsWith("Mesas:"));
  assert.equal(tables.length, 3);
  for (const table of tables) {
    const [, amount, credit, access] = table.split(" · ");
    assert.equal(credit, "Consumición: " + amount.replace("Gs. ", "") + " Gs");
    assert.equal(access, "Accesos: No incluye entradas");
  }
});
