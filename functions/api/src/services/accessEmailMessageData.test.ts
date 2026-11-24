import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildAccessEntriesEmailMessage } from "./accessEmailMessage";
import {
  loadAccessEmailMessageData,
  type AccessEmailAuthorizationRow,
  type AccessEmailEntryRow,
  type AccessEmailEventRow,
  type AccessEmailLocalRow,
  type AccessEmailMessageDataReader,
  type AccessEmailMessageDataReadResult,
  type AccessEmailOrderItemRow,
  type AccessEmailOrderRow,
} from "./accessEmailMessageData";

const AUTHORIZATION_ID = "77777777-7777-4777-8777-777777777777";
const PAYMENT_ID = "88888888-8888-4888-8888-888888888888";
const OWNER_ID = "99999999-9999-4999-8999-999999999999";
const ORDER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const LOCAL_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const EVENT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ITEM_A = "11111111-1111-4111-8111-111111111111";
const ITEM_B = "22222222-2222-4222-8222-222222222222";
const TICKET_A = "33333333-3333-4333-8333-333333333333";
const TICKET_B = "44444444-4444-4444-8444-444444444444";
const ENTRY_A1 = "50000000-0000-4000-8000-000000000001";
const ENTRY_A2 = "50000000-0000-4000-8000-000000000002";
const ENTRY_B1 = "50000000-0000-4000-8000-000000000003";
const TOKEN_A1 = "60000000-0000-4000-8000-000000000001";
const TOKEN_A2 = "60000000-0000-4000-8000-000000000002";
const TOKEN_B1 = "60000000-0000-4000-8000-000000000003";

function success<Value>(
  data: Value,
): AccessEmailMessageDataReadResult<Value> {
  return { kind: "success", data };
}

const TRANSPORT_ERROR = { kind: "transport_error" as const };
const INVALID_DATA = { kind: "invalid_data" as const };

function baseOrder(): AccessEmailOrderRow {
  return {
    id: ORDER_ID,
    public_ref: "ACC-42",
    source_type: "local",
    local_id: LOCAL_ID,
    event_id: null,
    access_date: "2026-08-10",
    buyer_name: "Mateo",
    buyer_last_name: "Test",
    buyer_email: "  BUYER@Example.Test ",
    status: "paid",
    order_source: "electronic_checkout",
    fulfillment_authorization_id: AUTHORIZATION_ID,
    authorized_item_set_revision: "2",
    item_set_revision: "2",
    payment_evidence_revision: "1",
  };
}

function baseAuthorization(
  order: AccessEmailOrderRow = baseOrder(),
): AccessEmailAuthorizationRow {
  return {
    authorization_id: AUTHORIZATION_ID,
    order_id: ORDER_ID,
    source_type: order.source_type,
    local_id: order.local_id,
    event_id: order.event_id,
    fulfillment_authorization_kind: "APPROVED_PAYMENT",
    payment_attempt_id: PAYMENT_ID,
    actor_kind: "SYSTEM_PAYMENT",
    fulfillment_authorized_by: null,
    fulfillment_authorization_reference: "payment_attempt:" + PAYMENT_ID,
    authorized_item_set_revision: "2",
    item_set_serialization_version: 1,
    authorized_item_count: 2,
    authorized_commercial_unit_count: "2",
    authorized_stock_unit_count: "2",
    authorized_expected_entry_count: 3,
    authorized_total_amount_minor: "300",
    authorized_currency: "PYG",
    authorized_item_set_hash: "\\x" + "a".repeat(64),
    manual_confirmed_amount_minor: null,
    manual_currency: null,
    manual_confirmed_at: null,
    manual_reconciliation_evidence_reference: null,
    courtesy_reason_code: null,
    courtesy_reason_text: null,
    approved_payment_provider: "bancard",
    approved_payment_provider_operation: "single_buy",
    approved_payment_response_code: "00",
    approved_payment_confirmed_at: "2026-08-01T12:00:00Z",
    approved_payment_provider_attempt_ref: "synthetic-payment-ref",
    approved_payment_provider_transaction_id: null,
    approved_payment_provider_amount_text: "300.00",
  };
}

function baseItems(order: AccessEmailOrderRow = baseOrder()): AccessEmailOrderItemRow[] {
  const scope = {
    source_type: order.source_type,
    local_id: order.local_id,
    event_id: order.event_id,
    event_product_code_snapshot: order.source_type === "event" ? "ENTRY" : null,
    commercial_batch_code_snapshot: order.source_type === "event" ? "GENERAL" : null,
    stock_units: 1,
    payment_kind: "paid" as const,
    currency: "PYG" as const,
  };
  return [
    {
      ...scope,
      unit_price_gs: "200",
      subtotal_gs: "200",
      id: ITEM_A,
      order_id: ORDER_ID,
      access_ticket_type_id: TICKET_A,
      name_snapshot: "VIP",
      quantity: 1,
      entries_per_unit: 2,
    },
    {
      ...scope,
      unit_price_gs: "100",
      subtotal_gs: "100",
      id: ITEM_B,
      order_id: ORDER_ID,
      access_ticket_type_id: TICKET_B,
      name_snapshot: "General",
      quantity: 1,
      entries_per_unit: 1,
    },
  ];
}

function baseEntries(): AccessEmailEntryRow[] {
  return [
    {
      id: ENTRY_B1,
      order_id: ORDER_ID,
      order_item_id: ITEM_B,
      access_ticket_type_id: TICKET_B,
      unit_index: 1,
      checkin_token: TOKEN_B1,
      attendee_name: "Bruno",
      attendee_last_name: "Tres",
      access_date: "2026-08-10",
      status: "issued",
      checkin_status: "unused",
    },
    {
      id: ENTRY_A2,
      order_id: ORDER_ID,
      order_item_id: ITEM_A,
      access_ticket_type_id: TICKET_A,
      unit_index: 2,
      checkin_token: TOKEN_A2,
      attendee_name: "Ana",
      attendee_last_name: "Dos",
      access_date: "2026-08-10",
      status: "issued",
      checkin_status: "unused",
    },
    {
      id: ENTRY_A1,
      order_id: ORDER_ID,
      order_item_id: ITEM_A,
      access_ticket_type_id: TICKET_A,
      unit_index: 1,
      checkin_token: TOKEN_A1,
      attendee_name: "Ana",
      attendee_last_name: "Uno",
      access_date: "2026-08-10",
      status: "issued",
      checkin_status: "unused",
    },
  ];
}

interface ReaderFixture {
  readonly order?: AccessEmailMessageDataReadResult<AccessEmailOrderRow | null>;
  readonly authorization?: AccessEmailMessageDataReadResult<AccessEmailAuthorizationRow | null>;
  readonly items?: AccessEmailMessageDataReadResult<
    readonly AccessEmailOrderItemRow[]
  >;
  readonly entries?: AccessEmailMessageDataReadResult<
    readonly AccessEmailEntryRow[]
  >;
  readonly local?: AccessEmailMessageDataReadResult<AccessEmailLocalRow | null>;
  readonly event?: AccessEmailMessageDataReadResult<AccessEmailEventRow | null>;
  readonly afterRead?: Partial<
    Record<"order" | "authorization" | "items" | "entries" | "local" | "event", () => void>
  >;
}

function fixtureReader(fixture: ReaderFixture = {}): {
  readonly reader: AccessEmailMessageDataReader;
  readonly calls: string[];
} {
  const calls: string[] = [];
  const fixtureOrder = fixture.order?.kind === "success" && fixture.order.data
    ? fixture.order.data : baseOrder();
  const complete = <Value>(
    name: "order" | "authorization" | "items" | "entries" | "local" | "event",
    result: AccessEmailMessageDataReadResult<Value>,
  ): Promise<AccessEmailMessageDataReadResult<Value>> => {
    calls.push(name);
    fixture.afterRead?.[name]?.();
    return Promise.resolve(result);
  };
  return {
    calls,
    reader: {
      readOrder: () =>
        complete("order", fixture.order ?? success(baseOrder())),
      readAuthorization: () =>
        complete("authorization", fixture.authorization ?? success(baseAuthorization(fixtureOrder))),
      readOrderItems: () =>
        complete("items", fixture.items ?? success(baseItems(fixtureOrder))),
      readEntries: () =>
        complete("entries", fixture.entries ?? success(baseEntries())),
      readLocal: () =>
        complete("local", fixture.local ?? success({ name: "  Local Uno  " })),
      readEvent: () =>
        complete("event", fixture.event ?? success({ title: " Evento Uno " })),
    },
  };
}

function humanFixture(
  kind: "MANUAL_TRANSFER_CONFIRMED" | "COURTESY_AUTHORIZED",
): ReaderFixture {
  const manual = kind === "MANUAL_TRANSFER_CONFIRMED";
  const order: AccessEmailOrderRow = {
    ...baseOrder(),
    source_type: "event",
    local_id: null,
    event_id: EVENT_ID,
    status: "authorized",
    order_source: manual ? "manual_transfer" : "courtesy",
    payment_evidence_revision: "0",
  };
  const authorization: AccessEmailAuthorizationRow = {
    ...baseAuthorization(order),
    fulfillment_authorization_kind: kind,
    payment_attempt_id: null,
    actor_kind: "EVENT_OWNER",
    fulfillment_authorized_by: OWNER_ID,
    fulfillment_authorization_reference: "synthetic-human-grant",
    manual_confirmed_amount_minor: manual ? "300" : null,
    manual_currency: manual ? "PYG" : null,
    manual_confirmed_at: manual ? "2026-08-01T12:00:00Z" : null,
    manual_reconciliation_evidence_reference: manual ? "synthetic-reconciliation" : null,
    courtesy_reason_code: manual ? null : "STAFF_GUEST",
    courtesy_reason_text: manual ? null : "Synthetic fixture",
    approved_payment_provider: null,
    approved_payment_provider_operation: null,
    approved_payment_response_code: null,
    approved_payment_confirmed_at: null,
    approved_payment_provider_attempt_ref: null,
    approved_payment_provider_transaction_id: null,
    approved_payment_provider_amount_text: null,
  };
  return { order: success(order), authorization: success(authorization) };
}

async function loadFixture(fixture: ReaderFixture = {}) {
  const { reader, calls } = fixtureReader(fixture);
  return {
    result: await loadAccessEmailMessageData(reader, ORDER_ID),
    calls,
  };
}

describe("loadAccessEmailMessageData", () => {
  it("loads local data, preserves buyer email and uses B3B1 canonicalization", async () => {
    const { result, calls } = await loadFixture();
    assert.equal(result.kind, "success");
    if (result.kind !== "success") return;
    assert.deepEqual(calls, ["order", "authorization", "items", "entries", "local"]);
    assert.deepEqual(result.data, {
      buyerEmail: "  BUYER@Example.Test ",
      buyerName: "Mateo Test",
      publicRef: "ACC-42",
      sourceName: "Local Uno",
      accessDate: "2026-08-10",
      entries: [
        {
          id: ENTRY_A1,
          orderItemId: ITEM_A,
          unitIndex: 1,
          ticketName: "VIP",
          attendeeName: "Ana",
          attendeeLastName: "Uno",
          checkinToken: TOKEN_A1,
        },
        {
          id: ENTRY_A2,
          orderItemId: ITEM_A,
          unitIndex: 2,
          ticketName: "VIP",
          attendeeName: "Ana",
          attendeeLastName: "Dos",
          checkinToken: TOKEN_A2,
        },
        {
          id: ENTRY_B1,
          orderItemId: ITEM_B,
          unitIndex: 1,
          ticketName: "General",
          attendeeName: "Bruno",
          attendeeLastName: "Tres",
          checkinToken: TOKEN_B1,
        },
      ],
    });
  });

  it("loads only the event source for event orders", async () => {
    const order = {
      ...baseOrder(),
      source_type: "event" as const,
      local_id: null,
      event_id: EVENT_ID,
    };
    const { result, calls } = await loadFixture({ order: success(order) });
    assert.equal(result.kind, "success");
    assert.deepEqual(calls, ["order", "authorization", "items", "entries", "event"]);
    if (result.kind === "success") {
      assert.equal(result.data.sourceName, "Evento Uno");
    }
  });

  it("uses the stable source fallback for missing and blank names", async () => {
    for (const local of [null, { name: "   " }]) {
      const { result } = await loadFixture({
        local: success(local),
      });
      assert.equal(result.kind, "success");
      if (result.kind === "success") {
        assert.equal(result.data.sourceName, "Tairet");
      }
    }
  });

  it("classifies transport failures as retryable with stable codes", async () => {
    const cases: readonly [
      ReaderFixture,
      string,
      readonly string[],
    ][] = [
      [{ order: TRANSPORT_ERROR }, "order_read_failed", ["order"]],
      [
        { authorization: TRANSPORT_ERROR },
        "order_read_failed",
        ["order", "authorization"],
      ],
      [
        { items: TRANSPORT_ERROR },
        "order_items_read_failed",
        ["order", "authorization", "items"],
      ],
      [
        { entries: TRANSPORT_ERROR },
        "entries_read_failed",
        ["order", "authorization", "items", "entries"],
      ],
      [
        { local: TRANSPORT_ERROR },
        "source_read_failed",
        ["order", "authorization", "items", "entries", "local"],
      ],
    ];
    for (const [fixture, errorCode, expectedCalls] of cases) {
      const { result, calls } = await loadFixture(fixture);
      assert.deepEqual(result, { kind: "retryable_error", errorCode });
      assert.deepEqual(calls, expectedCalls);
    }
  });

  it("rejects missing, unpaid, malformed and source-invalid orders", async () => {
    const cases: readonly [ReaderFixture, string][] = [
      [{ order: success(null) }, "order_not_found"],
      [
        { order: success({ ...baseOrder(), status: "cancelled" }) },
        "order_not_paid",
      ],
      [
        { order: success({ ...baseOrder(), id: LOCAL_ID }) },
        "order_invalid",
      ],
      [
        { order: success({ ...baseOrder(), buyer_name: "   " }) },
        "order_invalid",
      ],
      [
        { order: success({ ...baseOrder(), access_date: "2026-02-30" }) },
        "order_invalid",
      ],
      [
        { order: success({ ...baseOrder(), access_date: "0000-01-01" }) },
        "order_invalid",
      ],
      [
        {
          order: success({
            ...baseOrder(),
            local_id: null,
            event_id: EVENT_ID,
          }),
        },
        "order_invalid",
      ],
      [
        {
          order: success({
            ...baseOrder(),
            source_type: "event",
            local_id: LOCAL_ID,
            event_id: EVENT_ID,
          }),
        },
        "order_invalid",
      ],
    ];
    for (const [fixture, errorCode] of cases) {
      const { result, calls } = await loadFixture(fixture);
      assert.deepEqual(result, { kind: "terminal_error", errorCode });
      assert.deepEqual(calls, ["order"]);
    }
  });

  it("rejects empty, invalid and overflowing order items", async () => {
    const invalidItems = [
      [],
      [{ ...baseItems()[0], quantity: 0 }],
      [
        {
          ...baseItems()[0],
          quantity: Number.MAX_SAFE_INTEGER,
          entries_per_unit: 2,
        },
      ],
      [
        {
          ...baseItems()[0],
          quantity: Number.MAX_SAFE_INTEGER,
          entries_per_unit: 1,
        },
        {
          ...baseItems()[1],
          quantity: Number.MAX_SAFE_INTEGER,
          entries_per_unit: 1,
        },
      ],
      [
        baseItems()[0],
        { ...baseItems()[1], id: ITEM_A },
      ],
      [
        baseItems()[0],
        { ...baseItems()[1], access_ticket_type_id: TICKET_A },
      ],
    ];
    for (const items of invalidItems) {
      const { result } = await loadFixture({ items: success(items) });
      assert.deepEqual(result, {
        kind: "terminal_error",
        errorCode: "order_items_invalid",
      });
    }
  });

  it("rejects absent, mismatched, non-deliverable and duplicate entries", async () => {
    const entries = baseEntries();
    const cases: readonly [readonly AccessEmailEntryRow[], string][] = [
      [[], "entries_not_found"],
      [entries.slice(0, 2), "entry_count_mismatch"],
      [[{ ...entries[0], order_id: LOCAL_ID }, entries[1], entries[2]], "entries_invalid"],
      [[{ ...entries[0], order_item_id: LOCAL_ID }, entries[1], entries[2]], "entries_invalid"],
      [[{ ...entries[0], access_ticket_type_id: TICKET_A }, entries[1], entries[2]], "entries_invalid"],
      [[{ ...entries[0], access_date: "2026-08-11" }, entries[1], entries[2]], "entries_invalid"],
      [[{ ...entries[0], access_date: "2026-02-30" }, entries[1], entries[2]], "entries_invalid"],
      [[{ ...entries[0], status: "voided" }, entries[1], entries[2]], "entry_not_deliverable"],
      [[{ ...entries[0], checkin_status: "used" }, entries[1], entries[2]], "entry_not_deliverable"],
      [[entries[0], entries[1], { ...entries[2], id: ENTRY_A2 }], "entries_invalid"],
      [[entries[0], entries[1], { ...entries[2], checkin_token: TOKEN_A2 }], "entries_invalid"],
      [[entries[0], { ...entries[1], unit_index: 0 }, entries[2]], "entries_invalid"],
      [[entries[0], { ...entries[1], unit_index: -1 }, entries[2]], "entries_invalid"],
      [[entries[0], { ...entries[1], unit_index: 1 }, entries[2]], "entries_invalid"],
      [[entries[0], { ...entries[1], unit_index: 3 }, entries[2]], "entry_count_mismatch"],
      [
        [
          entries[0],
          {
            ...entries[1],
            order_item_id: ITEM_B,
            access_ticket_type_id: TICKET_B,
            unit_index: 2,
          },
          entries[2],
        ],
        "entry_count_mismatch",
      ],
      [
        [
          ...entries,
          {
            ...entries[1],
            id: LOCAL_ID,
            checkin_token: EVENT_ID,
            unit_index: 3,
          },
        ],
        "entry_count_mismatch",
      ],
    ];
    for (const [rows, errorCode] of cases) {
      const { result } = await loadFixture({ entries: success(rows) });
      assert.deepEqual(result, { kind: "terminal_error", errorCode });
    }
  });

  it("does not hide malformed source rows behind the fallback", async () => {
    const { result, calls } = await loadFixture({ local: INVALID_DATA });
    assert.deepEqual(result, {
      kind: "terminal_error",
      errorCode: "source_invalid",
    });
    assert.deepEqual(calls, ["order", "authorization", "items", "entries", "local"]);
  });

  it("produces identical canonical data and B3B1 hashes for shuffled rows", async () => {
    const first = await loadFixture();
    const second = await loadFixture({
      entries: success([...baseEntries()].reverse()),
    });
    assert.equal(first.result.kind, "success");
    assert.equal(second.result.kind, "success");
    if (
      first.result.kind !== "success" ||
      second.result.kind !== "success"
    ) {
      return;
    }
    assert.deepEqual(first.result.data, second.result.data);
    const input = {
      from: "access@example.test",
      qrBaseUrl: "https://tickets.example.test/",
    };
    const firstMessage = await buildAccessEntriesEmailMessage({
      ...input,
      ...first.result.data,
    });
    const secondMessage = await buildAccessEntriesEmailMessage({
      ...input,
      ...second.result.data,
    });
    assert.deepEqual(firstMessage.entryIds, [ENTRY_A1, ENTRY_A2, ENTRY_B1]);
    assert.deepEqual(firstMessage, secondMessage);
    assert.match(firstMessage.requestPayloadHash, /^[a-f0-9]{64}$/);
  });

  it("does not mutate inputs and deeply freezes successful output", async () => {
    const order = baseOrder();
    const items = baseItems();
    const entries = baseEntries();
    const before = JSON.stringify({ order, items, entries });
    const { result } = await loadFixture({
      order: success(order),
      items: success(items),
      entries: success(entries),
    });
    assert.equal(JSON.stringify({ order, items, entries }), before);
    assert.equal(result.kind, "success");
    if (result.kind !== "success") return;
    assert.ok(Object.isFrozen(result));
    assert.ok(Object.isFrozen(result.data));
    assert.ok(Object.isFrozen(result.data.entries));
    assert.ok(result.data.entries.every((entry) => Object.isFrozen(entry)));
    const firstEntry = result.data.entries[0];
    assert.throws(
      () => Array.prototype.push.call(result.data.entries, firstEntry),
      TypeError,
    );
    assert.equal(Reflect.set(firstEntry, "ticketName", "Changed"), false);
    assert.equal(Reflect.set(result.data, "sourceName", "Changed"), false);
    assert.equal(result.data.entries.length, 3);
    assert.equal(firstEntry.ticketName, "VIP");
    assert.equal(result.data.sourceName, "Local Uno");
    assert.equal("email_status" in result.data, false);
  });

  it("aborts at every read boundary without continuing", async () => {
    const before = new AbortController();
    before.abort();
    const firstFixture = fixtureReader();
    const beforeResult = await loadAccessEmailMessageData(
      firstFixture.reader,
      ORDER_ID,
      { signal: before.signal },
    );
    assert.deepEqual(beforeResult, {
      kind: "aborted",
      errorCode: "email_message_data_load_aborted",
    });
    assert.deepEqual(firstFixture.calls, []);

    const boundaries = [
      { after: "order", calls: ["order"] },
      { after: "authorization", calls: ["order", "authorization"] },
      { after: "items", calls: ["order", "authorization", "items"] },
      { after: "entries", calls: ["order", "authorization", "items", "entries"] },
      {
        after: "local",
        calls: ["order", "authorization", "items", "entries", "local"],
      },
    ] as const;
    for (const boundary of boundaries) {
      const controller = new AbortController();
      const fixture = fixtureReader({
        afterRead: {
          [boundary.after]: () => controller.abort(),
        },
      });
      const result = await loadAccessEmailMessageData(
        fixture.reader,
        ORDER_ID,
        { signal: controller.signal },
      );
      assert.deepEqual(result, {
        kind: "aborted",
        errorCode: "email_message_data_load_aborted",
      });
      assert.deepEqual(fixture.calls, boundary.calls);
    }
  });

  it("gives abort precedence over read errors and invalid data", async () => {
    const races: readonly Readonly<{
      after: "order" | "authorization" | "items" | "entries" | "local";
      fixture: ReaderFixture;
      calls: readonly string[];
    }>[] = [
      {
        after: "order",
        fixture: { order: TRANSPORT_ERROR },
        calls: ["order"],
      },
      {
        after: "authorization",
        fixture: { authorization: TRANSPORT_ERROR },
        calls: ["order", "authorization"],
      },
      {
        after: "items",
        fixture: { items: INVALID_DATA },
        calls: ["order", "authorization", "items"],
      },
      {
        after: "entries",
        fixture: { entries: TRANSPORT_ERROR },
        calls: ["order", "authorization", "items", "entries"],
      },
      {
        after: "local",
        fixture: { local: INVALID_DATA },
        calls: ["order", "authorization", "items", "entries", "local"],
      },
    ];
    for (const race of races) {
      const controller = new AbortController();
      const fixture = fixtureReader({
        ...race.fixture,
        afterRead: { [race.after]: () => controller.abort() },
      });
      const result = await loadAccessEmailMessageData(
        fixture.reader,
        ORDER_ID,
        { signal: controller.signal },
      );
      assert.deepEqual(result, {
        kind: "aborted",
        errorCode: "email_message_data_load_aborted",
      });
      assert.deepEqual(fixture.calls, race.calls);
    }
  });

  it("checks abort again immediately before returning success", async () => {
    const controller = new AbortController();
    const local: AccessEmailLocalRow = {
      get name() {
        controller.abort();
        return "Local Uno";
      },
    };
    const fixture = fixtureReader({ local: success(local) });
    const result = await loadAccessEmailMessageData(
      fixture.reader,
      ORDER_ID,
      { signal: controller.signal },
    );
    assert.deepEqual(result, {
      kind: "aborted",
      errorCode: "email_message_data_load_aborted",
    });
    assert.deepEqual(fixture.calls, [
      "order",
      "authorization",
      "items",
      "entries",
      "local",
    ]);
  });

  it("never returns PII, tokens or raw transport details in errors", async () => {
    const pii = "BUYER@Example.Test";
    const token = TOKEN_A1;
    const cases = [
      await loadFixture({ order: TRANSPORT_ERROR }),
      await loadFixture({
        entries: success([
          { ...baseEntries()[0], checkin_token: "invalid" },
          ...baseEntries().slice(1),
        ]),
      }),
    ];
    for (const { result } of cases) {
      const serialized = JSON.stringify(result);
      assert.equal(serialized.includes(pii), false);
      assert.equal(serialized.includes(token), false);
      assert.equal(serialized.includes("PostgREST"), false);
    }
  });
});

describe("typed authorization evidence for email loading", () => {
  it("returns the exact A identity for AP Local/AP Event and both human kinds", async () => {
    const eventOrder: AccessEmailOrderRow = {
      ...baseOrder(), source_type: "event", local_id: null, event_id: EVENT_ID,
    };
    const fixtures: readonly ReaderFixture[] = [
      {},
      { order: success(eventOrder), authorization: success(baseAuthorization(eventOrder)) },
      humanFixture("MANUAL_TRANSFER_CONFIRMED"),
      humanFixture("COURTESY_AUTHORIZED"),
    ];
    for (const fixture of fixtures) {
      const { result } = await loadFixture(fixture);
      assert.equal(result.kind, "success");
      if (result.kind !== "success") continue;
      assert.deepEqual(Object.keys(result).sort(), ["authorization", "data", "kind", "orderId"]);
      assert.deepEqual(Object.keys(result.data).sort(), [
        "accessDate", "buyerEmail", "buyerName", "entries", "publicRef", "sourceName",
      ]);
      const row = fixture.authorization?.kind === "success"
        ? fixture.authorization.data : baseAuthorization();
      assert.ok(row);
      assert.deepEqual(result.authorization, {
        authorization_id: row.authorization_id,
        fulfillment_authorization_kind: row.fulfillment_authorization_kind,
        source_type: row.source_type,
        local_id: row.local_id,
        event_id: row.event_id,
        authorized_item_set_revision: row.authorized_item_set_revision,
        payment_evidence_revision: row.payment_attempt_id === null ? "0" : "1",
        payment_attempt_id: row.payment_attempt_id,
      });
      assert.ok(Object.isFrozen(result.authorization));
      for (const key of ["buyer_phone", "buyer_document", "actor_kind", "payment_attempt_id"]) {
        assert.equal(key in result.data, false);
      }
    }
  });

  it("rejects missing A and mismatched identity, kind, pins or immutable evidence", async () => {
    const changes: readonly Partial<AccessEmailAuthorizationRow>[] = [
      { authorization_id: OWNER_ID },
      { order_id: OWNER_ID },
      { authorized_item_set_revision: "3" },
      { payment_attempt_id: null },
      { source_type: "event", local_id: null, event_id: EVENT_ID },
      { actor_kind: "EVENT_OWNER", fulfillment_authorized_by: OWNER_ID },
      { fulfillment_authorization_reference: "payment_attempt:" + OWNER_ID },
      { approved_payment_provider: null },
      { approved_payment_confirmed_at: null },
      { approved_payment_provider_attempt_ref: null },
      { approved_payment_provider_amount_text: "301.00" },
      { manual_confirmed_amount_minor: "300" },
      { courtesy_reason_code: "OTHER" },
    ];
    const fixtures: ReaderFixture[] = [
      { authorization: success(null) },
      { authorization: INVALID_DATA },
      ...changes.map((change) => ({
        authorization: success({ ...baseAuthorization(), ...change }),
      })),
    ];
    for (const fixture of fixtures) {
      const { result, calls } = await loadFixture(fixture);
      assert.deepEqual(result, { kind: "terminal_error", errorCode: "order_invalid" });
      assert.deepEqual(calls, ["order", "authorization"]);
    }
  });

  it("requires actual order pins before reading A and never substitutes paid for human authority", async () => {
    for (const change of [
      { fulfillment_authorization_id: null },
      { authorized_item_set_revision: null },
      { item_set_revision: "3" },
    ]) {
      const { result, calls } = await loadFixture({ order: success({ ...baseOrder(), ...change }) });
      assert.deepEqual(result, { kind: "terminal_error", errorCode: "order_invalid" });
      assert.deepEqual(calls, ["order"]);
    }
    for (const kind of ["MANUAL_TRANSFER_CONFIRMED", "COURTESY_AUTHORIZED"] as const) {
      const fixture = humanFixture(kind);
      assert.equal(fixture.order?.kind, "success");
      assert.equal(fixture.authorization?.kind, "success");
      if (fixture.order?.kind !== "success" || !fixture.order.data ||
          fixture.authorization?.kind !== "success" || !fixture.authorization.data) continue;
      const order = fixture.order.data;
      const row = fixture.authorization.data;
      const invalid: ReaderFixture[] = [
        { ...fixture, order: success({ ...order, status: "paid" }) },
        { ...fixture, order: success({ ...order, order_source: "electronic_checkout" }) },
        { ...fixture, authorization: success({ ...row, payment_attempt_id: PAYMENT_ID }) },
        { ...fixture, authorization: success({ ...row, fulfillment_authorized_by: null }) },
        { ...fixture, authorization: success({ ...row, approved_payment_provider: "bancard" }) },
        {
          order: success({ ...order, source_type: "local", local_id: LOCAL_ID, event_id: null }),
          authorization: success({ ...row, source_type: "local", local_id: LOCAL_ID, event_id: null }),
        },
      ];
      for (const value of invalid) {
        const { result } = await loadFixture(value);
        assert.deepEqual(result, { kind: "terminal_error", errorCode: "order_invalid" });
      }
    }
  });

  it("rejects incomplete manual or courtesy evidence independently of beneficiary data", async () => {
    for (const kind of ["MANUAL_TRANSFER_CONFIRMED", "COURTESY_AUTHORIZED"] as const) {
      const fixture = humanFixture(kind);
      if (fixture.authorization?.kind !== "success" || !fixture.authorization.data) continue;
      const changes: readonly Partial<AccessEmailAuthorizationRow>[] = kind === "MANUAL_TRANSFER_CONFIRMED"
        ? [
            { manual_confirmed_amount_minor: null },
            { manual_confirmed_amount_minor: "299" },
            { manual_currency: null },
            { manual_confirmed_at: null },
            { manual_reconciliation_evidence_reference: null },
            { courtesy_reason_text: "unexpected" },
          ]
        : [
            { courtesy_reason_code: null },
            { courtesy_reason_text: null },
            { manual_confirmed_at: "2026-08-01T12:00:00Z" },
          ];
      for (const change of changes) {
        const { result } = await loadFixture({
          ...fixture,
          authorization: success({ ...fixture.authorization.data, ...change }),
        });
        assert.deepEqual(result, { kind: "terminal_error", errorCode: "order_invalid" });
      }
    }
  });
});

describe("email authority snapshot and read boundaries", () => {
  it("retains exact revisions and amounts beyond the safe-number range", async () => {
    const revision = "9007199254740993";
    const total = "9007199254741093";
    const order = {
      ...baseOrder(),
      item_set_revision: revision,
      authorized_item_set_revision: revision,
      payment_evidence_revision: "9007199254740995",
    };
    const row = {
      ...baseAuthorization(),
      authorized_item_set_revision: revision,
      authorized_total_amount_minor: total,
      approved_payment_provider_amount_text: total + ".00",
    };
    const items = baseItems();
    items[0] = { ...items[0], unit_price_gs: revision, subtotal_gs: revision };
    const { result } = await loadFixture({
      order: success(order), authorization: success(row), items: success(items),
    });
    assert.equal(result.kind, "success");
    if (result.kind !== "success") return;
    assert.equal(result.authorization.authorized_item_set_revision, revision);
    assert.equal(result.authorization.payment_evidence_revision, "9007199254740995");
  });

  it("rejects coercion, noncanonical decimals and unexpected row fields", async () => {
    for (const revision of [1, "01", "-1", "1.0", "9223372036854775808"]) {
      const order = { ...baseOrder(), item_set_revision: revision } as unknown as AccessEmailOrderRow;
      const { result } = await loadFixture({ order: success(order) });
      assert.deepEqual(result, { kind: "terminal_error", errorCode: "order_invalid" });
    }
    for (const row of [
      { ...baseAuthorization(), invented: true },
      { ...baseAuthorization(), authorized_item_set_hash: "a".repeat(64) },
      { ...baseAuthorization(), authorized_total_amount_minor: 300 },
      { ...baseAuthorization(), item_set_serialization_version: 2 },
    ]) {
      const { result } = await loadFixture({
        authorization: success(row as unknown as AccessEmailAuthorizationRow),
      });
      assert.deepEqual(result, { kind: "terminal_error", errorCode: "order_invalid" });
    }
  });

  it("compares summary and item scope, stock and money without replacing the SQL hash", async () => {
    const summaries: readonly Partial<AccessEmailAuthorizationRow>[] = [
      { authorized_item_count: 1 },
      { authorized_commercial_unit_count: "3" },
      { authorized_stock_unit_count: "3" },
      { authorized_expected_entry_count: 4 },
    ];
    for (const change of summaries) {
      const { result } = await loadFixture({
        authorization: success({ ...baseAuthorization(), ...change }),
      });
      assert.deepEqual(result, { kind: "terminal_error", errorCode: "order_items_invalid" });
    }
    const changes: readonly Partial<AccessEmailOrderItemRow>[] = [
      { source_type: "event", local_id: null, event_id: EVENT_ID },
      { event_product_code_snapshot: "ENTRY" },
      { stock_units: 2 },
      { subtotal_gs: "201" },
      { payment_kind: "free_pass" },
      { unit_price_gs: "201", subtotal_gs: "201" },
    ];
    for (const change of changes) {
      const items = baseItems();
      items[0] = { ...items[0], ...change };
      const { result } = await loadFixture({ items: success(items) });
      assert.deepEqual(result, { kind: "terminal_error", errorCode: "order_items_invalid" });
    }
    // The opaque SQL hash is checked for representation only. The authoritative
    // snapshot/hash and current payment/stock are revalidated by SQL admission.
    const { result } = await loadFixture({
      authorization: success({ ...baseAuthorization(), authorized_item_set_hash: "\\x" + "b".repeat(64) }),
    });
    assert.equal(result.kind, "success");
  });

  it("reads A with both verified keys and rejects cross-read revision drift", async () => {
    const fixture = fixtureReader({
      authorization: success({ ...baseAuthorization(), authorized_item_set_revision: "3" }),
    });
    const originalRead = fixture.reader.readAuthorization;
    const identities: string[][] = [];
    const reader: AccessEmailMessageDataReader = {
      ...fixture.reader,
      readAuthorization(orderId, authorizationId, options) {
        identities.push([orderId, authorizationId]);
        return originalRead(orderId, authorizationId, options);
      },
    };
    const result = await loadAccessEmailMessageData(reader, ORDER_ID);
    assert.deepEqual(identities, [[ORDER_ID, AUTHORIZATION_ID]]);
    assert.deepEqual(result, { kind: "terminal_error", errorCode: "order_invalid" });
    assert.deepEqual(fixture.calls, ["order", "authorization"]);
  });

  it("sanitizes a thrown A read and keeps it retryable without a new preclaim code", async () => {
    const fixture = fixtureReader();
    const reader: AccessEmailMessageDataReader = {
      ...fixture.reader,
      readAuthorization: async () => { throw new Error("synthetic private transport detail"); },
    };
    assert.deepEqual(await loadAccessEmailMessageData(reader, ORDER_ID), {
      kind: "retryable_error", errorCode: "order_read_failed",
    });
  });
});

describe("human snapshot preservation at email loading", () => {
  it("allows a zero-valued courtesy snapshot without inventing a payment", async () => {
    const fixture = humanFixture("COURTESY_AUTHORIZED");
    if (fixture.order?.kind !== "success" || !fixture.order.data ||
        fixture.authorization?.kind !== "success" || !fixture.authorization.data) {
      assert.fail("invalid synthetic fixture");
    }
    const items = baseItems(fixture.order.data).map((item) => ({
      ...item, payment_kind: "free_pass" as const, unit_price_gs: "0", subtotal_gs: "0",
    }));
    const { result } = await loadFixture({
      ...fixture,
      authorization: success({ ...fixture.authorization.data, authorized_total_amount_minor: "0" }),
      items: success(items),
    });
    assert.equal(result.kind, "success");
    if (result.kind !== "success") return;
    assert.equal(result.authorization.payment_attempt_id, null);
    assert.equal(result.authorization.fulfillment_authorization_kind, "COURTESY_AUTHORIZED");
  });

  it("keeps human product and batch scope checks independent of current membership", async () => {
    const fixture = humanFixture("MANUAL_TRANSFER_CONFIRMED");
    if (fixture.order?.kind !== "success" || !fixture.order.data) {
      assert.fail("invalid synthetic fixture");
    }
    for (const change of [
      { event_product_code_snapshot: null },
      { commercial_batch_code_snapshot: null },
      { event_id: OWNER_ID },
    ]) {
      const items = baseItems(fixture.order.data);
      items[0] = { ...items[0], ...change };
      const { result } = await loadFixture({ ...fixture, items: success(items) });
      assert.deepEqual(result, { kind: "terminal_error", errorCode: "order_items_invalid" });
    }
    const { result, calls } = await loadFixture(fixture);
    assert.equal(result.kind, "success");
    assert.deepEqual(calls, ["order", "authorization", "items", "entries", "event"]);
  });
});
