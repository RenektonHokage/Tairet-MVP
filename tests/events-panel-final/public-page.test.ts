import assert from "node:assert/strict";
import { test } from "node:test";
import { eventPublicPageUrl } from "../../functions/api/src/services/eventsPublicPage";

test("published edition uses the bound B2C origin and encodes the event slug", () => {
  assert.equal(eventPublicPageUrl("edición/1", "published", "https://events.example.test/"), "https://events.example.test/#/evento/edici%C3%B3n%2F1");
  assert.equal(eventPublicPageUrl("edicion", "published", "http://127.0.0.1:4000"), "http://127.0.0.1:4000/#/evento/edicion");
});

test("an absent, unpublished or invalid binding yields the visible unavailable state", () => {
  assert.equal(eventPublicPageUrl("edicion", "draft", "https://events.example.test"), null);
  assert.equal(eventPublicPageUrl("", "published", "https://events.example.test"), null);
  for (const origin of [undefined, "", "https://events.example.test/path", "https://events.example.test/#preview", "http://events.example.test"])
    assert.equal(eventPublicPageUrl("edicion", "published", origin), null);
});
