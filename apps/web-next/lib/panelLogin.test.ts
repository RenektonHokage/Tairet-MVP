import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  eventPanelLoginHref,
  readEventPanelDestination,
  resolvePanelLoginDestination,
} from "./panelLogin";

const EVENT_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const EVENT_PATH = `/panel/events/${EVENT_ID}/entries`;

describe("panel login destination", () => {
  it("preserves each Events section through the login link", () => {
    for (const section of ["summary", "sales", "entries", "checkin", "activity"]) {
      const pathname = `/panel/events/${EVENT_ID}/${section}`;
      const href = eventPanelLoginHref(pathname);
      const requested = new URL(href, "https://panel.example").searchParams.get("next");
      assert.equal(readEventPanelDestination(requested)?.path, pathname);
    }
  });

  it("preserves only a scoped order deep link and sends Staff to the door", async () => {
    const detail = "/panel/events/" + EVENT_ID + "/sales?order=" + EVENT_ID + "&resend=1";
    assert.equal(readEventPanelDestination(detail)?.path,detail);
    assert.equal(readEventPanelDestination(detail+"&token=anything"), null);
    for (const role of ["owner","staff"]) {
      const actual = await resolvePanelLoginDestination(detail, {
        async verifyEventAccess() { return {membership:{role}}; }, async readDefaultDestination() { throw new Error("unexpected"); },
      });
      assert.equal(actual, role === "owner" ? detail : "/panel/events/"+EVENT_ID+"/checkin");
    }
  });

  it("returns to the same scoped individual entry after login", async () => {
    const order = "acc_" + "1".repeat(32);
    const path = EVENT_PATH + "?order=" + order + "&entry=" + EVENT_ID;
    const next = new URL(eventPanelLoginHref(path), "https://panel.example").searchParams.get("next");
    assert.equal(await resolvePanelLoginDestination(next, {
      async verifyEventAccess() { return { membership: { role: "staff" } }; },
      async readDefaultDestination() { throw new Error("unexpected fallback"); },
    }), path);
    for (const rejected of [path + "&other=x", path + "&token=private", EVENT_PATH + "?order=" + order + "&entry=invalid", EVENT_PATH + "?entry=" + EVENT_ID]) {
      assert.equal(readEventPanelDestination(rejected), null);
    }
  });

  it("normalizes only a valid UUID and trailing slash", () => {
    assert.deepEqual(readEventPanelDestination(`/panel/events/${EVENT_ID.toUpperCase()}/entries/`), {
      eventId: EVENT_ID,
      path: EVENT_PATH,
    });
  });

  it("refuses external, encoded, unexpected and control-character destinations", () => {
    for (const candidate of [
      "https://other.example/panel", "//other.example", "javascript:alert(1)",
      "\\\\other.example", "/panel/../other", "/panel/login", "/panel/events/not-a-uuid/entries",
      `/panel/events/${EVENT_ID}/orders`, `${EVENT_PATH}?next=https://other.example`,
      `${EVENT_PATH}#fragment`, `${EVENT_PATH}\n`, `${EVENT_PATH}\r`,
      `${EVENT_PATH}/../../..`, EVENT_PATH.replace("/events/", "/events%2f"),
      encodeURIComponent(EVENT_PATH), null, undefined, [EVENT_PATH],
    ]) assert.equal(readEventPanelDestination(candidate), null);
  });

  it("checks the requested event on the server before returning its destination", async () => {
    const checked: string[] = [];
    const destination = await resolvePanelLoginDestination(EVENT_PATH, {
      async verifyEventAccess(id) { checked.push(id); },
      async readDefaultDestination() { throw new Error("default must not replace the intended event"); },
    });
    assert.equal(destination, EVENT_PATH);
    assert.deepEqual(checked, [EVENT_ID]);
  });

  it("does not fall back to a different event after a requested event is denied", async () => {
    const denied = new Error("not authorized");
    let fallbackCalls = 0;
    await assert.rejects(resolvePanelLoginDestination(EVENT_PATH, {
      async verifyEventAccess() { throw denied; },
      async readDefaultDestination() { fallbackCalls += 1; return { destination: "/panel" }; },
    }), (error) => error === denied);
    assert.equal(fallbackCalls, 0);
  });

  it("keeps the authenticated Local destination and accepts a unique Events destination", async () => {
    for (const destination of ["/panel", EVENT_PATH]) {
      assert.equal(await resolvePanelLoginDestination(null, {
        async verifyEventAccess() { throw new Error("no requested event"); },
        async readDefaultDestination() { return { destination }; },
      }), destination);
    }
  });

  it("ignores an unsafe next and uses only the authenticated default response", async () => {
    assert.equal(await resolvePanelLoginDestination("//other.example", {
      async verifyEventAccess() { throw new Error("unsafe next must not be verified"); },
      async readDefaultDestination() { return { destination: EVENT_PATH }; },
    }), EVENT_PATH);
  });

  it("does not navigate when default resolution is ambiguous or unauthorized", async () => {
    for (const reason of ["EVENT_LINK_REQUIRED", "unauthorized", "unavailable"]) {
      const error = new Error(reason);
      await assert.rejects(resolvePanelLoginDestination(null, {
        async verifyEventAccess() {},
        async readDefaultDestination() { throw error; },
      }), (caught) => caught === error);
    }
  });

  it("rejects an unsafe or malformed default destination from the API", async () => {
    for (const response of [null, {}, { destination: "https://other.example" }, { destination: "/panel/login" }]) {
      await assert.rejects(resolvePanelLoginDestination(null, {
        async verifyEventAccess() {},
        async readDefaultDestination() { return response; },
      }), /No se pudo determinar/);
    }
  });
});
