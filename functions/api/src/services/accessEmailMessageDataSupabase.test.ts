import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { loadAccessEmailMessageData } from "./accessEmailMessageData";
import {
  ACCESS_EMAIL_MESSAGE_DATA_SELECT,
  createAccessEmailMessageDataSupabaseReader,
  type AccessEmailMessageDataSupabaseClient,
} from "./accessEmailMessageDataSupabase";

const AUTHORIZATION_ID = "77777777-7777-4777-8777-777777777777";
const PAYMENT_ID = "88888888-8888-4888-8888-888888888888";
const ORDER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const LOCAL_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const EVENT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ITEM_ID = "11111111-1111-4111-8111-111111111111";
const TICKET_ID = "22222222-2222-4222-8222-222222222222";
const ENTRY_ID = "33333333-3333-4333-8333-333333333333";
const TOKEN = "44444444-4444-4444-8444-444444444444";
const EXPECTED_SELECT = Object.freeze({
  order:
    "id, public_ref, source_type, local_id, event_id, access_date, buyer_name, buyer_last_name, buyer_email, status, order_source, fulfillment_authorization_id, authorized_item_set_revision::text, item_set_revision::text, payment_evidence_revision::text",
  authorization:
    "authorization_id, order_id, source_type, local_id, event_id, fulfillment_authorization_kind, payment_attempt_id, actor_kind, fulfillment_authorized_by, fulfillment_authorization_reference, authorized_item_set_revision::text, item_set_serialization_version, authorized_item_count, authorized_commercial_unit_count::text, authorized_stock_unit_count::text, authorized_expected_entry_count, authorized_total_amount_minor::text, authorized_currency, authorized_item_set_hash, manual_confirmed_amount_minor::text, manual_currency, manual_confirmed_at, manual_reconciliation_evidence_reference, courtesy_reason_code, courtesy_reason_text, approved_payment_provider, approved_payment_provider_operation, approved_payment_response_code, approved_payment_confirmed_at, approved_payment_provider_attempt_ref, approved_payment_provider_transaction_id, approved_payment_provider_amount_text",
  orderItems:
    "id, order_id, access_ticket_type_id, name_snapshot, quantity, entries_per_unit, source_type, local_id, event_id, event_product_code_snapshot, commercial_batch_code_snapshot, stock_units, payment_kind, unit_price_gs::text, subtotal_gs::text, currency",
  entries:
    "id, order_id, order_item_id, access_ticket_type_id, unit_index, checkin_token, attendee_name, attendee_last_name, access_date, status, checkin_status",
  local: "name",
  event: "title",
});

interface FakeResult {
  readonly data: unknown;
  readonly error: unknown;
}

interface FakeResponse {
  readonly result?: FakeResult;
  readonly throws?: unknown;
  readonly throwsAt?:
    | "from"
    | "select"
    | "eq"
    | "abortSignal"
    | "maybeSingle"
    | "await";
  readonly beforeResolve?: () => void;
}

interface FakeClientFixture {
  readonly client: AccessEmailMessageDataSupabaseClient;
  readonly operations: string[];
  readonly signals: AbortSignal[];
}

class FakeRequest implements PromiseLike<FakeResult> {
  constructor(
    private readonly operations: string[],
    private readonly signals: AbortSignal[],
    private readonly response: FakeResponse,
  ) {}

  eq(column: string, value: string): FakeRequest {
    this.operations.push("eq:" + column + ":" + value);
    this.throwAt("eq");
    return this;
  }

  abortSignal(signal: AbortSignal): FakeRequest {
    this.operations.push("abortSignal");
    this.signals.push(signal);
    this.throwAt("abortSignal");
    return this;
  }

  maybeSingle(): FakeRequest {
    this.operations.push("maybeSingle");
    this.throwAt("maybeSingle");
    return this;
  }

  private throwAt(phase: FakeResponse["throwsAt"]): void {
    if (this.response.throwsAt === phase) {
      throw this.response.throws ?? new Error("fake builder failure");
    }
  }

  then<TResult1 = FakeResult, TResult2 = never>(
    onfulfilled?:
      | ((value: FakeResult) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    this.operations.push("await");
    this.response.beforeResolve?.();
    this.throwAt("await");
    const promise =
      this.response.throws === undefined
        ? Promise.resolve(
            this.response.result ?? { data: null, error: null },
          )
        : Promise.reject(this.response.throws);
    return promise.then(onfulfilled, onrejected);
  }
}

function fakeClient(
  responseByTable: Readonly<Record<string, FakeResponse>>,
): FakeClientFixture {
  const operations: string[] = [];
  const signals: AbortSignal[] = [];
  const client: AccessEmailMessageDataSupabaseClient = {
    from(table) {
      operations.push("from:" + table);
      const response = responseByTable[table] ?? {};
      if (response.throwsAt === "from") {
        throw response.throws ?? new Error("fake from failure");
      }
      return {
        select(columns) {
          operations.push("select:" + columns);
          if (response.throwsAt === "select") {
            throw response.throws ?? new Error("fake select failure");
          }
          return new FakeRequest(
            operations,
            signals,
            response,
          );
        },
      };
    },
  };
  return { client, operations, signals };
}

function orderRow(sourceType: "local" | "event" = "local") {
  return {
    id: ORDER_ID,
    public_ref: "ACC-42",
    source_type: sourceType,
    local_id: sourceType === "local" ? LOCAL_ID : null,
    event_id: sourceType === "event" ? EVENT_ID : null,
    access_date: "2026-08-10",
    buyer_name: "Mateo",
    buyer_last_name: "Test",
    buyer_email: "buyer@example.test",
    status: "paid",
    order_source: "electronic_checkout",
    fulfillment_authorization_id: AUTHORIZATION_ID,
    authorized_item_set_revision: "1",
    item_set_revision: "1",
    payment_evidence_revision: "1",
  };
}

function authorizationRow(sourceType: "local" | "event" = "local") {
  return {
    authorization_id: AUTHORIZATION_ID,
    order_id: ORDER_ID,
    source_type: sourceType,
    local_id: sourceType === "local" ? LOCAL_ID : null,
    event_id: sourceType === "event" ? EVENT_ID : null,
    fulfillment_authorization_kind: "APPROVED_PAYMENT",
    payment_attempt_id: PAYMENT_ID,
    actor_kind: "SYSTEM_PAYMENT",
    fulfillment_authorized_by: null,
    fulfillment_authorization_reference: "payment_attempt:" + PAYMENT_ID,
    authorized_item_set_revision: "1",
    item_set_serialization_version: 1,
    authorized_item_count: 1,
    authorized_commercial_unit_count: "1",
    authorized_stock_unit_count: "1",
    authorized_expected_entry_count: 1,
    authorized_total_amount_minor: "100",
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
    approved_payment_provider_amount_text: "100.00",
  };
}

function itemRows(sourceType: "local" | "event" = "local") {
  return [
    {
      id: ITEM_ID,
      order_id: ORDER_ID,
      access_ticket_type_id: TICKET_ID,
      name_snapshot: "General",
      quantity: 1,
      entries_per_unit: 1,
      source_type: sourceType,
      local_id: sourceType === "local" ? LOCAL_ID : null,
      event_id: sourceType === "event" ? EVENT_ID : null,
      event_product_code_snapshot: sourceType === "event" ? "ENTRY" : null,
      commercial_batch_code_snapshot: sourceType === "event" ? "GENERAL" : null,
      stock_units: 1,
      payment_kind: "paid",
      unit_price_gs: "100",
      subtotal_gs: "100",
      currency: "PYG",
    },
  ];
}

function entryRows() {
  return [
    {
      id: ENTRY_ID,
      order_id: ORDER_ID,
      order_item_id: ITEM_ID,
      access_ticket_type_id: TICKET_ID,
      unit_index: 1,
      checkin_token: TOKEN,
      attendee_name: "Mateo",
      attendee_last_name: "Test",
      access_date: "2026-08-10",
      status: "issued",
      checkin_status: "unused",
    },
  ];
}

describe("createAccessEmailMessageDataSupabaseReader", () => {
  it("uses exact read-only tables, literal selects, filters, signals and maybeSingle policy", async () => {
    assert.deepEqual(ACCESS_EMAIL_MESSAGE_DATA_SELECT, EXPECTED_SELECT);
    const cases = [
      {
        invoke: "order",
        table: "access_orders",
        select: EXPECTED_SELECT.order,
        filter: "eq:id:" + ORDER_ID,
        maybeSingle: true,
        data: orderRow(),
      },
      {
        invoke: "items",
        table: "access_order_items",
        select: EXPECTED_SELECT.orderItems,
        filter: "eq:order_id:" + ORDER_ID,
        maybeSingle: false,
        data: itemRows(),
      },
      {
        invoke: "entries",
        table: "access_entries",
        select: EXPECTED_SELECT.entries,
        filter: "eq:order_id:" + ORDER_ID,
        maybeSingle: false,
        data: entryRows(),
      },
      {
        invoke: "local",
        table: "locals",
        select: EXPECTED_SELECT.local,
        filter: "eq:id:" + LOCAL_ID,
        maybeSingle: true,
        data: { name: "Local Uno" },
      },
      {
        invoke: "event",
        table: "events",
        select: EXPECTED_SELECT.event,
        filter: "eq:id:" + EVENT_ID,
        maybeSingle: true,
        data: { title: "Evento Uno" },
      },
    ] as const;

    for (const testCase of cases) {
      const fixture = fakeClient({
        [testCase.table]: {
          result: { data: testCase.data, error: null },
        },
      });
      const reader = createAccessEmailMessageDataSupabaseReader(
        fixture.client,
      );
      const controller = new AbortController();
      if (testCase.invoke === "order") {
        await reader.readOrder(ORDER_ID, { signal: controller.signal });
      } else if (testCase.invoke === "items") {
        await reader.readOrderItems(ORDER_ID, {
          signal: controller.signal,
        });
      } else if (testCase.invoke === "entries") {
        await reader.readEntries(ORDER_ID, { signal: controller.signal });
      } else if (testCase.invoke === "local") {
        await reader.readLocal(LOCAL_ID, { signal: controller.signal });
      } else {
        await reader.readEvent(EVENT_ID, { signal: controller.signal });
      }
      const expected = [
        "from:" + testCase.table,
        "select:" + testCase.select,
        testCase.filter,
        "abortSignal",
        ...(testCase.maybeSingle ? ["maybeSingle"] : []),
        "await",
      ];
      assert.deepEqual(fixture.operations, expected);
      assert.deepEqual(fixture.signals, [controller.signal]);
      assert.equal(fixture.operations.join("|").includes("email_status"), false);
      assert.equal(fixture.operations.join("|").includes("email_sent_at"), false);
      assert.equal(fixture.operations.join("|").includes("insert"), false);
      assert.equal(fixture.operations.join("|").includes("update"), false);
      assert.equal(fixture.operations.join("|").includes("delete"), false);
      assert.equal(fixture.operations.join("|").includes("upsert"), false);
      assert.equal(fixture.operations.join("|").includes("rpc"), false);
    }
  });

  it("does not construct a PostgREST query for an already-aborted signal", async () => {
    const controller = new AbortController();
    controller.abort();
    const fixture = fakeClient({
      access_orders: { result: { data: orderRow(), error: null } },
    });
    const reader = createAccessEmailMessageDataSupabaseReader(fixture.client);
    const result = await reader.readOrder(ORDER_ID, {
      signal: controller.signal,
    });
    assert.deepEqual(result, { kind: "aborted" });
    assert.deepEqual(fixture.operations, []);
    assert.deepEqual(fixture.signals, []);
  });

  it("returns parsed success and legitimate maybeSingle null", async () => {
    const fixture = fakeClient({
      access_orders: { result: { data: orderRow(), error: null } },
      locals: { result: { data: null, error: null } },
    });
    const reader = createAccessEmailMessageDataSupabaseReader(fixture.client);
    const order = await reader.readOrder(ORDER_ID);
    const local = await reader.readLocal(LOCAL_ID);
    assert.deepEqual(order, { kind: "success", data: orderRow() });
    assert.deepEqual(local, { kind: "success", data: null });
    assert.ok(
      order.kind === "success" && Object.isFrozen(order.data),
    );
  });

  it("rejects malformed rows and arrays before returning them", async () => {
    const malformedOrder = fakeClient({
      access_orders: {
        result: {
          data: { ...orderRow(), invented: true },
          error: null,
        },
      },
    });
    const malformedItems = fakeClient({
      access_order_items: {
        result: { data: null, error: null },
      },
    });
    const malformedEntries = fakeClient({
      access_entries: {
        result: { data: { not: "an array" }, error: null },
      },
    });
    const malformedLocal = fakeClient({
      locals: {
        result: { data: { name: 42 }, error: null },
      },
    });
    const malformedEvent = fakeClient({
      events: {
        result: {
          data: { title: "Evento", invented: true },
          error: null,
        },
      },
    });
    const orderReader = createAccessEmailMessageDataSupabaseReader(
      malformedOrder.client,
    );
    const itemsReader = createAccessEmailMessageDataSupabaseReader(
      malformedItems.client,
    );
    const entriesReader = createAccessEmailMessageDataSupabaseReader(
      malformedEntries.client,
    );
    const localReader = createAccessEmailMessageDataSupabaseReader(
      malformedLocal.client,
    );
    const eventReader = createAccessEmailMessageDataSupabaseReader(
      malformedEvent.client,
    );
    assert.deepEqual(await orderReader.readOrder(ORDER_ID), {
      kind: "invalid_data",
    });
    assert.deepEqual(await itemsReader.readOrderItems(ORDER_ID), {
      kind: "invalid_data",
    });
    assert.deepEqual(await entriesReader.readEntries(ORDER_ID), {
      kind: "invalid_data",
    });
    assert.deepEqual(await localReader.readLocal(LOCAL_ID), {
      kind: "invalid_data",
    });
    assert.deepEqual(await eventReader.readEvent(EVENT_ID), {
      kind: "invalid_data",
    });
  });

  it("sanitizes PostgREST errors and thrown transport failures", async () => {
    const raw = "buyer@example.test SQL access_orders";
    const rawError = {
      message: raw,
      details: "secret details",
      hint: "secret hint",
      code: "PGRST999",
      url: "https://database.example.test",
      headers: { authorization: "secret" },
    };
    const errorFixture = fakeClient({
      access_orders: {
        result: { data: orderRow(), error: rawError },
      },
    });
    const thrownFixture = fakeClient({
      access_orders: { throws: new Error(raw) },
    });
    const errorResult =
      await createAccessEmailMessageDataSupabaseReader(
        errorFixture.client,
      ).readOrder(ORDER_ID);
    const thrownResult =
      await createAccessEmailMessageDataSupabaseReader(
        thrownFixture.client,
      ).readOrder(ORDER_ID);
    assert.deepEqual(errorResult, { kind: "transport_error" });
    assert.deepEqual(thrownResult, { kind: "transport_error" });
    assert.equal(JSON.stringify(errorResult).includes(raw), false);
    assert.equal(JSON.stringify(thrownResult).includes(raw), false);
    for (const secret of [
      rawError.details,
      rawError.hint,
      rawError.code,
      rawError.url,
      rawError.headers.authorization,
    ]) {
      assert.equal(JSON.stringify(errorResult).includes(secret), false);
      assert.equal(JSON.stringify(thrownResult).includes(secret), false);
    }
  });

  it("sanitizes synchronous failures from every query-builder phase", async () => {
    const raw = "builder leaked buyer@example.test";
    const phases: readonly NonNullable<FakeResponse["throwsAt"]>[] = [
      "from",
      "select",
      "eq",
      "abortSignal",
      "maybeSingle",
      "await",
    ];
    for (const phase of phases) {
      const fixture = fakeClient({
        access_orders: {
          throwsAt: phase,
          throws: new Error(raw),
        },
      });
      const controller = new AbortController();
      const result =
        await createAccessEmailMessageDataSupabaseReader(
          fixture.client,
        ).readOrder(ORDER_ID, { signal: controller.signal });
      assert.deepEqual(result, { kind: "transport_error" });
      assert.equal(JSON.stringify(result).includes(raw), false);
    }
  });

  it("gives abort precedence before inspecting PostgREST data or errors", async () => {
    const controller = new AbortController();
    const unreadableResult: FakeResult = {
      get data() {
        throw new Error("data must not be inspected after abort");
      },
      get error() {
        throw new Error("error must not be inspected after abort");
      },
    };
    const fixture = fakeClient({
      access_orders: {
        result: unreadableResult,
        beforeResolve: () => controller.abort(),
      },
    });
    const result =
      await createAccessEmailMessageDataSupabaseReader(
        fixture.client,
      ).readOrder(ORDER_ID, { signal: controller.signal });
    assert.deepEqual(result, { kind: "aborted" });
    assert.deepEqual(fixture.signals, [controller.signal]);
  });

  it("queries only the source selected by the order", async () => {
    for (const sourceType of ["local", "event"] as const) {
      const fixture = fakeClient({
        access_orders: {
          result: { data: orderRow(sourceType), error: null },
        },
        access_order_fulfillment_authorizations: {
          result: { data: authorizationRow(sourceType), error: null },
        },
        access_order_items: {
          result: { data: itemRows(sourceType), error: null },
        },
        access_entries: {
          result: { data: entryRows(), error: null },
        },
        locals: {
          result: { data: { name: "Local Uno" }, error: null },
        },
        events: {
          result: { data: { title: "Evento Uno" }, error: null },
        },
      });
      const reader = createAccessEmailMessageDataSupabaseReader(
        fixture.client,
      );
      const result = await loadAccessEmailMessageData(reader, ORDER_ID);
      assert.equal(result.kind, "success");
      const fromOperations = fixture.operations.filter((operation) =>
        operation.startsWith("from:"),
      );
      assert.deepEqual(fromOperations, [
        "from:access_orders",
        "from:access_order_fulfillment_authorizations",
        "from:access_order_items",
        "from:access_entries",
        sourceType === "local" ? "from:locals" : "from:events",
      ]);
    }
  });

  it("does not start later queries when abort occurs after an adapter await", async () => {
    const controller = new AbortController();
    const fixture = fakeClient({
      access_orders: {
        result: { data: orderRow(), error: null },
      },
      access_order_fulfillment_authorizations: {
        result: { data: authorizationRow(), error: null },
      },
      access_order_items: {
        result: {
          data: itemRows(),
          error: { message: "raw PostgREST failure" },
        },
        beforeResolve: () => controller.abort(),
      },
      access_entries: {
        result: { data: entryRows(), error: null },
      },
    });
    const reader = createAccessEmailMessageDataSupabaseReader(fixture.client);
    const result = await loadAccessEmailMessageData(reader, ORDER_ID, {
      signal: controller.signal,
    });
    assert.deepEqual(result, {
      kind: "aborted",
      errorCode: "email_message_data_load_aborted",
    });
    assert.deepEqual(
      fixture.operations.filter((operation) => operation.startsWith("from:")),
      ["from:access_orders", "from:access_order_fulfillment_authorizations", "from:access_order_items"],
    );
    assert.deepEqual(fixture.signals, [
      controller.signal,
      controller.signal,
      controller.signal,
    ]);
  });
});

describe("canonical authorization reader projection", () => {
  it("selects only explicit columns and filters A by both order and authorization", async () => {
    const row = authorizationRow();
    const fixture = fakeClient({
      access_order_fulfillment_authorizations: { result: { data: row, error: null } },
    });
    const controller = new AbortController();
    const reader = createAccessEmailMessageDataSupabaseReader(fixture.client);
    const result = await reader.readAuthorization(ORDER_ID, AUTHORIZATION_ID, {
      signal: controller.signal,
    });
    assert.deepEqual(result, { kind: "success", data: row });
    assert.deepEqual(fixture.operations, [
      "from:access_order_fulfillment_authorizations",
      "select:" + EXPECTED_SELECT.authorization,
      "eq:order_id:" + ORDER_ID,
      "eq:authorization_id:" + AUTHORIZATION_ID,
      "abortSignal",
      "maybeSingle",
      "await",
    ]);
    assert.deepEqual(fixture.signals, [controller.signal]);
    assert.ok(result.kind === "success" && Object.isFrozen(result.data));
    for (const selected of Object.values(ACCESS_EMAIL_MESSAGE_DATA_SELECT)) {
      assert.equal(selected.includes("*"), false);
      assert.equal(selected.includes("buyer_phone"), false);
      assert.equal(selected.includes("buyer_document"), false);
    }
    assert.equal(ACCESS_EMAIL_MESSAGE_DATA_SELECT.order.includes("payment_evidence_revision::text"), true);
    assert.equal(ACCESS_EMAIL_MESSAGE_DATA_SELECT.authorization.includes("authorized_item_set_revision::text"), true);
    assert.equal(ACCESS_EMAIL_MESSAGE_DATA_SELECT.orderItems.includes("unit_price_gs::text"), true);
    assert.equal(ACCESS_EMAIL_MESSAGE_DATA_SELECT.orderItems.includes("subtotal_gs::text"), true);
  });

  it("preserves A absence and rejects extras, rounded numbers and invalid representations", async () => {
    for (const data of [
      null,
      { ...authorizationRow(), private_extra: "not projected" },
      { ...authorizationRow(), authorized_item_set_revision: 1 },
      { ...authorizationRow(), authorized_commercial_unit_count: "01" },
      { ...authorizationRow(), authorized_total_amount_minor: 100 },
      { ...authorizationRow(), authorized_item_set_hash: "invalid" },
    ]) {
      const fixture = fakeClient({
        access_order_fulfillment_authorizations: { result: { data, error: null } },
      });
      const reader = createAccessEmailMessageDataSupabaseReader(fixture.client);
      assert.deepEqual(await reader.readAuthorization(ORDER_ID, AUTHORIZATION_ID),
        data === null ? { kind: "success", data: null } : { kind: "invalid_data" });
    }
    const row = {
      ...authorizationRow(),
      authorized_item_set_revision: "9007199254740993",
      authorized_total_amount_minor: "9007199254740995",
    };
    const fixture = fakeClient({
      access_order_fulfillment_authorizations: { result: { data: row, error: null } },
    });
    assert.deepEqual(
      await createAccessEmailMessageDataSupabaseReader(fixture.client).readAuthorization(ORDER_ID, AUTHORIZATION_ID),
      { kind: "success", data: row },
    );
  });

  it("sanitizes A transport errors at every builder boundary", async () => {
    for (const phase of ["from", "select", "eq", "abortSignal", "maybeSingle", "await"] as const) {
      const fixture = fakeClient({
        access_order_fulfillment_authorizations: {
          throwsAt: phase, throws: new Error("synthetic private evidence"),
        },
      });
      const reader = createAccessEmailMessageDataSupabaseReader(fixture.client);
      assert.deepEqual(await reader.readAuthorization(ORDER_ID, AUTHORIZATION_ID, {
        signal: new AbortController().signal,
      }), { kind: "transport_error" });
    }
    const fixture = fakeClient({
      access_order_fulfillment_authorizations: {
        result: { data: authorizationRow(), error: { message: "synthetic private evidence" } },
      },
    });
    assert.deepEqual(
      await createAccessEmailMessageDataSupabaseReader(fixture.client).readAuthorization(ORDER_ID, AUTHORIZATION_ID),
      { kind: "transport_error" },
    );
  });

  it("honors cancellation before and during A without starting items", async () => {
    const alreadyAborted = new AbortController();
    alreadyAborted.abort();
    const empty = fakeClient({});
    assert.deepEqual(
      await createAccessEmailMessageDataSupabaseReader(empty.client).readAuthorization(
        ORDER_ID, AUTHORIZATION_ID, { signal: alreadyAborted.signal },
      ),
      { kind: "aborted" },
    );
    assert.deepEqual(empty.operations, []);

    const controller = new AbortController();
    const fixture = fakeClient({
      access_orders: { result: { data: orderRow(), error: null } },
      access_order_fulfillment_authorizations: {
        result: {
          get data() { throw new Error("must not inspect data after abort"); },
          get error() { throw new Error("must not inspect error after abort"); },
        },
        beforeResolve: () => controller.abort(),
      },
    });
    const result = await loadAccessEmailMessageData(
      createAccessEmailMessageDataSupabaseReader(fixture.client),
      ORDER_ID,
      { signal: controller.signal },
    );
    assert.deepEqual(result, {
      kind: "aborted", errorCode: "email_message_data_load_aborted",
    });
    assert.deepEqual(fixture.operations.filter((op) => op.startsWith("from:")), [
      "from:access_orders", "from:access_order_fulfillment_authorizations",
    ]);
  });
});

describe("human authority through the literal reader", () => {
  it("loads both human kinds from canonical rows and never queries payment_attempts", async () => {
    for (const kind of ["MANUAL_TRANSFER_CONFIRMED", "COURTESY_AUTHORIZED"] as const) {
      const manual = kind === "MANUAL_TRANSFER_CONFIRMED";
      const row = {
        ...authorizationRow("event"),
        fulfillment_authorization_kind: kind,
        payment_attempt_id: null,
        actor_kind: "EVENT_OWNER",
        fulfillment_authorized_by: LOCAL_ID,
        fulfillment_authorization_reference: "synthetic-human-grant",
        manual_confirmed_amount_minor: manual ? "100" : null,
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
      const fixture = fakeClient({
        access_orders: {
          result: {
            data: {
              ...orderRow("event"), status: "authorized",
              order_source: manual ? "manual_transfer" : "courtesy",
              payment_evidence_revision: "0",
            },
            error: null,
          },
        },
        access_order_fulfillment_authorizations: { result: { data: row, error: null } },
        access_order_items: { result: { data: itemRows("event"), error: null } },
        access_entries: { result: { data: entryRows(), error: null } },
        events: { result: { data: { title: "Synthetic event" }, error: null } },
      });
      const result = await loadAccessEmailMessageData(
        createAccessEmailMessageDataSupabaseReader(fixture.client), ORDER_ID,
      );
      assert.equal(result.kind, "success");
      if (result.kind !== "success") continue;
      assert.equal(result.authorization.fulfillment_authorization_kind, kind);
      assert.equal(result.authorization.payment_attempt_id, null);
      assert.equal(result.authorization.payment_evidence_revision, "0");
      assert.deepEqual(fixture.operations.filter((op) => op.startsWith("from:")), [
        "from:access_orders", "from:access_order_fulfillment_authorizations",
        "from:access_order_items", "from:access_entries", "from:events",
      ]);
      assert.equal(fixture.operations.some((op) => op.includes("membership")), false);
      assert.equal(fixture.operations.some((op) => op.includes("payment_attempts")), false);
    }
  });
});
