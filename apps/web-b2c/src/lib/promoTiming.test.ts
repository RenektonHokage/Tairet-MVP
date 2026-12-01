import assert from "node:assert/strict";
import { test } from "node:test";
import { promoTiming } from "./promoTiming";

const offer = { id: "sample", title: "Chopp Pilsen" };

test("a card shows the offer hours without the separate admission conditions", () => {
  assert.equal(promoTiming({ ...offer, description:
    "Pilsen de 300 ml, viernes a domingo de 16:00 a 19:00. Acceso libre viernes y sábado de 16:00 a 18:00." }),
    "Viernes a domingo · 16:00–19:00");
  assert.equal(promoTiming({ ...offer, description: "Válido hasta agotar stock." }), "");
  assert.equal(promoTiming({ ...offer, description: "Miércoles, de 20:00 a 23:00." }), "Miércoles · 20:00–23:00");
});

test("calendar dates and timestamp validity use the Asunción day", () => {
  const localDay = promoTiming({ ...offer, start_date: "2026-12-01", end_date: "2026-12-01" });
  assert.ok(localDay.length > 0);
  assert.equal(promoTiming({ ...offer, start_date: "2026-12-02T01:00:00Z", end_date: "2026-12-02T01:30:00Z" }), localDay);
  assert.equal(promoTiming({ ...offer, start_date: "2026-12-01" }), "Desde " + localDay);
  assert.equal(promoTiming({ ...offer, end_date: "2026-12-01" }), "Hasta " + localDay);
});
