import { z } from "zod";

import {
  canonicalizeAccessEntriesEmailEntries,
  type AccessEntriesEmailEntry,
} from "./accessEmailMessage";
import {
  parseAccessFulfillmentAuthorization,
  type AccessFulfillmentAuthorization,
} from "./accessFulfillment";

const uuidSchema = z.string().uuid().transform((value) => value.toLowerCase());
const nonEmptyStringSchema = z.string().refine(
  (value) => value.trim().length > 0,
  "required string must not be empty",
);
const accessDatePattern = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidAccessDate(value: string): boolean {
  const match = accessDatePattern.exec(value);
  if (!match) return false;

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (year < 1 || month < 1 || month > 12) return false;

  const isLeapYear =
    year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31,
    isLeapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ][month - 1];
  return day >= 1 && day <= daysInMonth;
}

const accessDateSchema = z
  .string()
  .refine(isValidAccessDate, "invalid access date");
const positiveIntegerSchema = z.number().int().safe().positive();
const positiveSqlIntegerSchema = positiveIntegerSchema.max(2_147_483_647);
const nonNegativeBigintStringSchema = z.string().regex(/^(0|[1-9][0-9]*)$/).refine(
  (value) => value.length < 19 ||
    (value.length === 19 && value <= "9223372036854775807"),
  "must fit a nonnegative PostgreSQL bigint",
);
const commercialCodeSchema = z.string().max(64).regex(/^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/);
const finiteTimestampSchema = z.string().refine(
  (value) => Number.isFinite(Date.parse(value)),
  "must be a finite timestamp",
);
const POSTGRES_BIGINT_MAX = 9_223_372_036_854_775_807n;

export interface AccessEmailOrderRow {
  readonly id: string;
  readonly public_ref: string;
  readonly source_type: "local" | "event";
  readonly local_id: string | null;
  readonly event_id: string | null;
  readonly access_date: string;
  readonly buyer_name: string;
  readonly buyer_last_name: string;
  readonly buyer_email: string;
  readonly status:
    | "pending_payment"
    | "paid"
    | "cancelled"
    | "expired"
    | "manual_review"
    | "authorized";
  readonly order_source:
    | "electronic_checkout"
    | "manual_transfer"
    | "courtesy"
    | "organizer_allocation"
    | "support_replacement"
    | null;
  readonly fulfillment_authorization_id: string | null;
  readonly authorized_item_set_revision: string | null;
  readonly item_set_revision: string;
  readonly payment_evidence_revision: string;
}

export interface AccessEmailOrderItemRow {
  readonly id: string;
  readonly order_id: string;
  readonly access_ticket_type_id: string;
  readonly name_snapshot: string;
  readonly quantity: number;
  readonly entries_per_unit: number;
  readonly source_type: "local" | "event";
  readonly local_id: string | null;
  readonly event_id: string | null;
  readonly event_product_code_snapshot: string | null;
  readonly commercial_batch_code_snapshot: string | null;
  readonly stock_units: number;
  readonly payment_kind: "paid" | "free_pass";
  readonly unit_price_gs: string;
  readonly subtotal_gs: string;
  readonly currency: "PYG";
}

export interface AccessEmailEntryRow {
  readonly id: string;
  readonly order_id: string;
  readonly order_item_id: string;
  readonly access_ticket_type_id: string;
  readonly unit_index: number;
  readonly checkin_token: string;
  readonly attendee_name: string;
  readonly attendee_last_name: string;
  readonly access_date: string;
  readonly status: "issued" | "voided";
  readonly checkin_status: "unused" | "used";
}

export interface AccessEmailLocalRow {
  readonly name: string;
}

export interface AccessEmailEventRow {
  readonly title: string;
}

const orderRowSchema: z.ZodType<AccessEmailOrderRow> = z
  .object({
    id: uuidSchema,
    public_ref: nonEmptyStringSchema,
    source_type: z.enum(["local", "event"]),
    local_id: uuidSchema.nullable(),
    event_id: uuidSchema.nullable(),
    access_date: accessDateSchema,
    buyer_name: nonEmptyStringSchema,
    buyer_last_name: nonEmptyStringSchema,
    buyer_email: nonEmptyStringSchema,
    status: z.enum([
      "pending_payment",
      "paid",
      "cancelled",
      "expired",
      "manual_review",
      "authorized",
    ]),
    order_source: z.enum([
      "electronic_checkout",
      "manual_transfer",
      "courtesy",
      "organizer_allocation",
      "support_replacement",
    ]).nullable(),
    fulfillment_authorization_id: uuidSchema.nullable(),
    authorized_item_set_revision: nonNegativeBigintStringSchema.nullable(),
    item_set_revision: nonNegativeBigintStringSchema,
    payment_evidence_revision: nonNegativeBigintStringSchema,
  })
  .strict();

const orderItemRowSchema: z.ZodType<AccessEmailOrderItemRow> = z
  .object({
    id: uuidSchema,
    order_id: uuidSchema,
    access_ticket_type_id: uuidSchema,
    name_snapshot: nonEmptyStringSchema,
    quantity: positiveSqlIntegerSchema,
    entries_per_unit: positiveSqlIntegerSchema,
    source_type: z.enum(["local", "event"]),
    local_id: uuidSchema.nullable(),
    event_id: uuidSchema.nullable(),
    event_product_code_snapshot: commercialCodeSchema.nullable(),
    commercial_batch_code_snapshot: commercialCodeSchema.nullable(),
    stock_units: positiveSqlIntegerSchema,
    payment_kind: z.enum(["paid", "free_pass"]),
    unit_price_gs: nonNegativeBigintStringSchema,
    subtotal_gs: nonNegativeBigintStringSchema,
    currency: z.literal("PYG"),
  })
  .strict();

const authorizationRowSchema = z.object({
  authorization_id: uuidSchema,
  order_id: uuidSchema,
  source_type: z.enum(["local", "event"]),
  local_id: uuidSchema.nullable(),
  event_id: uuidSchema.nullable(),
  fulfillment_authorization_kind: z.enum([
    "APPROVED_PAYMENT", "MANUAL_TRANSFER_CONFIRMED", "COURTESY_AUTHORIZED",
  ]),
  payment_attempt_id: uuidSchema.nullable(),
  actor_kind: z.enum(["SYSTEM_PAYMENT", "EVENT_OWNER"]),
  fulfillment_authorized_by: uuidSchema.nullable(),
  fulfillment_authorization_reference: nonEmptyStringSchema,
  authorized_item_set_revision: nonNegativeBigintStringSchema,
  item_set_serialization_version: z.literal(1),
  authorized_item_count: positiveSqlIntegerSchema,
  authorized_commercial_unit_count: nonNegativeBigintStringSchema,
  authorized_stock_unit_count: nonNegativeBigintStringSchema,
  authorized_expected_entry_count: positiveSqlIntegerSchema,
  authorized_total_amount_minor: nonNegativeBigintStringSchema,
  authorized_currency: z.literal("PYG"),
  authorized_item_set_hash: z.string().regex(/^\\x[0-9a-f]{64}$/),
  manual_confirmed_amount_minor: nonNegativeBigintStringSchema.nullable(),
  manual_currency: z.literal("PYG").nullable(),
  manual_confirmed_at: finiteTimestampSchema.nullable(),
  manual_reconciliation_evidence_reference: nonEmptyStringSchema.nullable(),
  courtesy_reason_code: z.enum([
    "ORGANIZER_ALLOCATION", "SPONSOR_ALLOCATION", "STAFF_GUEST",
    "CUSTOMER_SUPPORT_REPLACEMENT", "PROMOTIONAL_COMP", "OTHER",
  ]).nullable(),
  courtesy_reason_text: nonEmptyStringSchema.nullable(),
  approved_payment_provider: z.literal("bancard").nullable(),
  approved_payment_provider_operation: z.literal("single_buy").nullable(),
  approved_payment_response_code: z.literal("00").nullable(),
  approved_payment_confirmed_at: finiteTimestampSchema.nullable(),
  approved_payment_provider_attempt_ref: nonEmptyStringSchema.nullable(),
  approved_payment_provider_transaction_id: nonEmptyStringSchema.nullable(),
  approved_payment_provider_amount_text: z.string().regex(/^(0|[1-9][0-9]*)\.00$/).nullable(),
}).strict();

export type AccessEmailAuthorizationRow = Readonly<
  z.infer<typeof authorizationRowSchema>
>;

const entryRowSchema: z.ZodType<AccessEmailEntryRow> = z
  .object({
    id: uuidSchema,
    order_id: uuidSchema,
    order_item_id: uuidSchema,
    access_ticket_type_id: uuidSchema,
    unit_index: positiveIntegerSchema,
    checkin_token: uuidSchema,
    attendee_name: nonEmptyStringSchema,
    attendee_last_name: nonEmptyStringSchema,
    access_date: accessDateSchema,
    status: z.enum(["issued", "voided"]),
    checkin_status: z.enum(["unused", "used"]),
  })
  .strict();

const localRowSchema: z.ZodType<AccessEmailLocalRow> = z
  .object({ name: z.string() })
  .strict();
const eventRowSchema: z.ZodType<AccessEmailEventRow> = z
  .object({ title: z.string() })
  .strict();

export type AccessEmailMessageDataParseResult<Value> =
  | Readonly<{ ok: true; data: Value }>
  | Readonly<{ ok: false }>;

function parseObject<Row>(
  schema: z.ZodType<Row>,
  input: unknown,
): AccessEmailMessageDataParseResult<Readonly<Row>> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return Object.freeze({ ok: false });
  return Object.freeze({
    ok: true,
    data: Object.freeze(parsed.data),
  });
}

function parseNullableObject<Row>(
  schema: z.ZodType<Row>,
  input: unknown,
): AccessEmailMessageDataParseResult<Readonly<Row> | null> {
  if (input === null) {
    return Object.freeze({ ok: true, data: null });
  }
  return parseObject(schema, input);
}

function parseArray<Row>(
  schema: z.ZodType<Row>,
  input: unknown,
): AccessEmailMessageDataParseResult<readonly Readonly<Row>[]> {
  const parsed = z.array(schema).safeParse(input);
  if (!parsed.success) return Object.freeze({ ok: false });
  const rows = Object.freeze(
    parsed.data.map((row) => Object.freeze(row)),
  );
  return Object.freeze({ ok: true, data: rows });
}

export function parseAccessEmailOrderRow(
  input: unknown,
): AccessEmailMessageDataParseResult<AccessEmailOrderRow | null> {
  return parseNullableObject(orderRowSchema, input);
}

export function parseAccessEmailAuthorizationRow(
  input: unknown,
): AccessEmailMessageDataParseResult<AccessEmailAuthorizationRow | null> {
  return parseNullableObject(authorizationRowSchema, input);
}

export function parseAccessEmailOrderItemRows(
  input: unknown,
): AccessEmailMessageDataParseResult<readonly AccessEmailOrderItemRow[]> {
  return parseArray(orderItemRowSchema, input);
}

export function parseAccessEmailEntryRows(
  input: unknown,
): AccessEmailMessageDataParseResult<readonly AccessEmailEntryRow[]> {
  return parseArray(entryRowSchema, input);
}

export function parseAccessEmailLocalRow(
  input: unknown,
): AccessEmailMessageDataParseResult<AccessEmailLocalRow | null> {
  return parseNullableObject(localRowSchema, input);
}

export function parseAccessEmailEventRow(
  input: unknown,
): AccessEmailMessageDataParseResult<AccessEmailEventRow | null> {
  return parseNullableObject(eventRowSchema, input);
}

export type AccessEmailMessageDataReadResult<Value> =
  | Readonly<{ kind: "success"; data: Value }>
  | Readonly<{ kind: "invalid_data" }>
  | Readonly<{ kind: "transport_error" }>
  | Readonly<{ kind: "aborted" }>;

export interface AccessEmailMessageDataReadOptions {
  readonly signal?: AbortSignal;
}

export interface AccessEmailMessageDataReader {
  readOrder(
    orderId: string,
    options?: AccessEmailMessageDataReadOptions,
  ): Promise<AccessEmailMessageDataReadResult<AccessEmailOrderRow | null>>;
  readAuthorization(
    orderId: string,
    authorizationId: string,
    options?: AccessEmailMessageDataReadOptions,
  ): Promise<AccessEmailMessageDataReadResult<AccessEmailAuthorizationRow | null>>;
  readOrderItems(
    orderId: string,
    options?: AccessEmailMessageDataReadOptions,
  ): Promise<AccessEmailMessageDataReadResult<readonly AccessEmailOrderItemRow[]>>;
  readEntries(
    orderId: string,
    options?: AccessEmailMessageDataReadOptions,
  ): Promise<AccessEmailMessageDataReadResult<readonly AccessEmailEntryRow[]>>;
  readLocal(
    localId: string,
    options?: AccessEmailMessageDataReadOptions,
  ): Promise<AccessEmailMessageDataReadResult<AccessEmailLocalRow | null>>;
  readEvent(
    eventId: string,
    options?: AccessEmailMessageDataReadOptions,
  ): Promise<AccessEmailMessageDataReadResult<AccessEmailEventRow | null>>;
}

export interface AccessEmailMessageData {
  readonly buyerEmail: string;
  readonly buyerName: string;
  readonly publicRef: string;
  readonly sourceName: string;
  readonly accessDate: string;
  readonly entries: readonly AccessEntriesEmailEntry[];
}

export type AccessEmailMessageDataErrorCode =
  | "email_message_data_load_aborted"
  | "order_read_failed"
  | "order_not_found"
  | "order_not_paid"
  | "order_invalid"
  | "order_items_read_failed"
  | "order_items_invalid"
  | "entries_read_failed"
  | "entries_not_found"
  | "entries_invalid"
  | "entry_count_mismatch"
  | "entry_not_deliverable"
  | "source_read_failed"
  | "source_invalid";

export type AccessEmailMessageDataLoadResult =
  | Readonly<{
      kind: "success";
      orderId: string;
      authorization: AccessFulfillmentAuthorization;
      data: AccessEmailMessageData;
    }>
  | Readonly<{
      kind: "retryable_error";
      errorCode: AccessEmailMessageDataErrorCode;
    }>
  | Readonly<{
      kind: "terminal_error";
      errorCode: AccessEmailMessageDataErrorCode;
    }>
  | Readonly<{
      kind: "aborted";
      errorCode: "email_message_data_load_aborted";
    }>;

const ABORTED_RESULT: AccessEmailMessageDataLoadResult = Object.freeze({
  kind: "aborted",
  errorCode: "email_message_data_load_aborted",
});

function retryableError(
  errorCode: AccessEmailMessageDataErrorCode,
): AccessEmailMessageDataLoadResult {
  return Object.freeze({ kind: "retryable_error", errorCode });
}

function terminalError(
  errorCode: AccessEmailMessageDataErrorCode,
): AccessEmailMessageDataLoadResult {
  return Object.freeze({ kind: "terminal_error", errorCode });
}

function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

type ReaderInvocation<Value> =
  | Readonly<{
      kind: "completed";
      result: AccessEmailMessageDataReadResult<Value>;
    }>
  | Readonly<{ kind: "aborted" }>;

async function invokeReader<Value>(
  signal: AbortSignal | undefined,
  operation: () => Promise<AccessEmailMessageDataReadResult<Value>>,
): Promise<ReaderInvocation<Value>> {
  if (isAborted(signal)) return Object.freeze({ kind: "aborted" });

  try {
    const result = await operation();
    if (isAborted(signal)) return Object.freeze({ kind: "aborted" });
    return Object.freeze({ kind: "completed", result });
  } catch {
    if (isAborted(signal)) return Object.freeze({ kind: "aborted" });
    return Object.freeze({
      kind: "completed",
      result: Object.freeze({ kind: "transport_error" }),
    });
  }
}

function parseSuccessfulRead<Value>(
  result: AccessEmailMessageDataReadResult<Value>,
  parse: (input: unknown) => AccessEmailMessageDataParseResult<Value>,
): AccessEmailMessageDataReadResult<Value> {
  if (result.kind !== "success") return result;
  const parsed = parse(result.data);
  return parsed.ok
    ? Object.freeze({ kind: "success", data: parsed.data })
    : Object.freeze({ kind: "invalid_data" });
}

function authorizationForOrder(
  order: AccessEmailOrderRow,
  row: AccessEmailAuthorizationRow,
): AccessFulfillmentAuthorization | null {
  if (
    row.order_id !== order.id ||
    row.authorization_id !== order.fulfillment_authorization_id ||
    row.authorized_item_set_revision !== order.authorized_item_set_revision ||
    row.authorized_item_set_revision !== order.item_set_revision ||
    row.source_type !== order.source_type ||
    row.local_id !== order.local_id ||
    row.event_id !== order.event_id
  ) return null;

  const authorization = parseAccessFulfillmentAuthorization({
    authorization_id: row.authorization_id,
    fulfillment_authorization_kind: row.fulfillment_authorization_kind,
    source_type: row.source_type,
    local_id: row.local_id,
    event_id: row.event_id,
    authorized_item_set_revision: row.authorized_item_set_revision,
    payment_evidence_revision: order.payment_evidence_revision,
    payment_attempt_id: row.payment_attempt_id,
  });
  if (!authorization) return null;

  const manualFields = [
    row.manual_confirmed_amount_minor,
    row.manual_currency,
    row.manual_confirmed_at,
    row.manual_reconciliation_evidence_reference,
  ];
  const courtesyFields = [row.courtesy_reason_code, row.courtesy_reason_text];
  const approvedFields = [
    row.approved_payment_provider,
    row.approved_payment_provider_operation,
    row.approved_payment_response_code,
    row.approved_payment_confirmed_at,
    row.approved_payment_provider_attempt_ref,
    row.approved_payment_provider_transaction_id,
    row.approved_payment_provider_amount_text,
  ];
  if (authorization.fulfillment_authorization_kind === "APPROVED_PAYMENT") {
    return order.status === "paid" &&
      order.order_source === "electronic_checkout" &&
      row.actor_kind === "SYSTEM_PAYMENT" &&
      row.fulfillment_authorized_by === null &&
      row.fulfillment_authorization_reference ===
        "payment_attempt:" + authorization.payment_attempt_id &&
      row.authorized_total_amount_minor !== "0" &&
      manualFields.every((value) => value === null) &&
      courtesyFields.every((value) => value === null) &&
      row.approved_payment_provider === "bancard" &&
      row.approved_payment_provider_operation === "single_buy" &&
      row.approved_payment_response_code === "00" &&
      row.approved_payment_confirmed_at !== null &&
      row.approved_payment_provider_attempt_ref !== null &&
      row.approved_payment_provider_amount_text ===
        row.authorized_total_amount_minor + ".00"
      ? authorization : null;
  }
  if (
    order.status !== "authorized" ||
    row.actor_kind !== "EVENT_OWNER" ||
    row.fulfillment_authorized_by === null ||
    approvedFields.some((value) => value !== null)
  ) return null;

  if (
    authorization.fulfillment_authorization_kind === "MANUAL_TRANSFER_CONFIRMED"
  ) {
    return order.order_source === "manual_transfer" &&
      row.authorized_total_amount_minor !== "0" &&
      row.manual_confirmed_amount_minor === row.authorized_total_amount_minor &&
      row.manual_currency === row.authorized_currency &&
      row.manual_confirmed_at !== null &&
      row.manual_reconciliation_evidence_reference !== null &&
      courtesyFields.every((value) => value === null)
      ? authorization : null;
  }
  return (
    order.order_source === "courtesy" ||
    order.order_source === "organizer_allocation" ||
    order.order_source === "support_replacement"
  ) && manualFields.every((value) => value === null) &&
    row.courtesy_reason_code !== null && row.courtesy_reason_text !== null
    ? authorization : null;
}

interface ValidatedOrderItems {
  readonly itemById: ReadonlyMap<string, AccessEmailOrderItemRow>;
  readonly expectedByItemId: ReadonlyMap<string, number>;
  readonly totalExpectedEntries: number;
}

function validateOrderItems(
  order: AccessEmailOrderRow,
  authorization: AccessEmailAuthorizationRow,
  items: readonly AccessEmailOrderItemRow[],
): ValidatedOrderItems | null {
  if (items.length === 0 || items.length !== authorization.authorized_item_count) {
    return null;
  }

  const itemById = new Map<string, AccessEmailOrderItemRow>();
  const expectedByItemId = new Map<string, number>();
  const ticketTypeIds = new Set<string>();
  let totalExpectedEntries = 0;
  let commercialUnits = 0n;
  let stockUnits = 0n;
  let totalAmount = 0n;

  for (const item of items) {
    if (
      item.order_id !== order.id ||
      item.source_type !== order.source_type ||
      item.local_id !== order.local_id ||
      item.event_id !== order.event_id ||
      itemById.has(item.id) ||
      ticketTypeIds.has(item.access_ticket_type_id) ||
      item.stock_units !== item.quantity ||
      (item.source_type === "local"
        ? item.event_product_code_snapshot !== null ||
          item.commercial_batch_code_snapshot !== null
        : item.event_product_code_snapshot === null ||
          item.commercial_batch_code_snapshot === null)
    ) return null;

    const price = BigInt(item.unit_price_gs);
    const subtotal = BigInt(item.subtotal_gs);
    if (
      price * BigInt(item.quantity) !== subtotal ||
      (item.payment_kind === "paid" ? price <= 0n : price !== 0n)
    ) return null;

    const expected = item.quantity * item.entries_per_unit;
    if (!Number.isSafeInteger(expected) || expected <= 0) return null;
    const nextTotal = totalExpectedEntries + expected;
    if (!Number.isSafeInteger(nextTotal) || nextTotal > 2_147_483_647) return null;

    commercialUnits += BigInt(item.quantity);
    stockUnits += BigInt(item.stock_units);
    totalAmount += subtotal;
    if (
      commercialUnits > POSTGRES_BIGINT_MAX ||
      stockUnits > POSTGRES_BIGINT_MAX ||
      totalAmount > POSTGRES_BIGINT_MAX
    ) return null;

    itemById.set(item.id, item);
    expectedByItemId.set(item.id, expected);
    ticketTypeIds.add(item.access_ticket_type_id);
    totalExpectedEntries = nextTotal;
  }

  if (
    totalExpectedEntries !== authorization.authorized_expected_entry_count ||
    commercialUnits.toString() !== authorization.authorized_commercial_unit_count ||
    stockUnits.toString() !== authorization.authorized_stock_unit_count ||
    totalAmount.toString() !== authorization.authorized_total_amount_minor
  ) return null;

  return Object.freeze({
    itemById,
    expectedByItemId,
    totalExpectedEntries,
  });
}

type EntryValidationResult =
  | Readonly<{
      ok: true;
      entries: readonly AccessEntriesEmailEntry[];
    }>
  | Readonly<{
      ok: false;
      errorCode:
        | "entries_invalid"
        | "entry_count_mismatch"
        | "entry_not_deliverable";
    }>;

function validateEntries(
  orderId: string,
  accessDate: string,
  rows: readonly AccessEmailEntryRow[],
  items: ValidatedOrderItems,
): EntryValidationResult {
  if (rows.length !== items.totalExpectedEntries) {
    return Object.freeze({
      ok: false,
      errorCode: "entry_count_mismatch",
    });
  }

  const entryIds = new Set<string>();
  const checkinTokens = new Set<string>();
  const positionsByItemId = new Map<string, Set<number>>();
  const mappedEntries: AccessEntriesEmailEntry[] = [];

  for (const row of rows) {
    const item = items.itemById.get(row.order_item_id);
    if (
      row.order_id !== orderId ||
      !item ||
      row.access_ticket_type_id !== item.access_ticket_type_id ||
      row.access_date !== accessDate
    ) {
      return Object.freeze({ ok: false, errorCode: "entries_invalid" });
    }

    if (row.status !== "issued" || row.checkin_status !== "unused") {
      return Object.freeze({
        ok: false,
        errorCode: "entry_not_deliverable",
      });
    }

    if (entryIds.has(row.id) || checkinTokens.has(row.checkin_token)) {
      return Object.freeze({ ok: false, errorCode: "entries_invalid" });
    }
    entryIds.add(row.id);
    checkinTokens.add(row.checkin_token);

    const positions = positionsByItemId.get(item.id) ?? new Set<number>();
    if (positions.has(row.unit_index)) {
      return Object.freeze({ ok: false, errorCode: "entries_invalid" });
    }
    positions.add(row.unit_index);
    positionsByItemId.set(item.id, positions);

    mappedEntries.push({
      id: row.id,
      orderItemId: row.order_item_id,
      unitIndex: row.unit_index,
      ticketName: item.name_snapshot,
      attendeeName: row.attendee_name,
      attendeeLastName: row.attendee_last_name,
      checkinToken: row.checkin_token,
    });
  }

  for (const [itemId, expected] of items.expectedByItemId) {
    const positions = positionsByItemId.get(itemId);
    if (!positions || positions.size !== expected) {
      return Object.freeze({
        ok: false,
        errorCode: "entry_count_mismatch",
      });
    }
    for (let unitIndex = 1; unitIndex <= expected; unitIndex += 1) {
      if (!positions.has(unitIndex)) {
        return Object.freeze({
          ok: false,
          errorCode: "entry_count_mismatch",
        });
      }
    }
  }

  try {
    return Object.freeze({
      ok: true,
      entries: canonicalizeAccessEntriesEmailEntries(mappedEntries),
    });
  } catch {
    return Object.freeze({ ok: false, errorCode: "entries_invalid" });
  }
}

function validateOrderSource(order: AccessEmailOrderRow): string | null {
  if (
    order.source_type === "local" &&
    order.local_id !== null &&
    order.event_id === null
  ) {
    return order.local_id;
  }
  if (
    order.source_type === "event" &&
    order.event_id !== null &&
    order.local_id === null
  ) {
    return order.event_id;
  }
  return null;
}

/**
 * These PostgREST reads are deliberately separate and are not a transactional
 * snapshot. This loader neither claims delivery nor computes snapshot/payload
 * hashes. The returned authority is read from A and correlated with O and items;
 * it is not inferred from the request or a provider-send permission. SQL claim
 * and admission revalidate current evidence, entry IDs, snapshot, payload hash,
 * template version and fence before any provider call.
 */
export async function loadAccessEmailMessageData(
  reader: AccessEmailMessageDataReader,
  orderId: string,
  options?: AccessEmailMessageDataReadOptions,
): Promise<AccessEmailMessageDataLoadResult> {
  const signal = options?.signal;
  if (isAborted(signal)) return ABORTED_RESULT;

  const parsedOrderId = uuidSchema.safeParse(orderId);
  if (!parsedOrderId.success) return terminalError("order_invalid");
  const normalizedOrderId = parsedOrderId.data;
  const readOptions = signal ? Object.freeze({ signal }) : undefined;

  const orderInvocation = await invokeReader(
    signal,
    () => reader.readOrder(normalizedOrderId, readOptions),
  );
  if (orderInvocation.kind === "aborted") return ABORTED_RESULT;
  const orderRead = parseSuccessfulRead(
    orderInvocation.result,
    parseAccessEmailOrderRow,
  );
  if (orderRead.kind === "aborted") return ABORTED_RESULT;
  if (orderRead.kind === "transport_error") {
    return retryableError("order_read_failed");
  }
  if (orderRead.kind === "invalid_data") {
    return terminalError("order_invalid");
  }
  const order = orderRead.data;
  if (!order) return terminalError("order_not_found");
  if (order.id !== normalizedOrderId) return terminalError("order_invalid");
  if (order.status !== "paid" && order.status !== "authorized") {
    return terminalError("order_not_paid");
  }
  const sourceId = validateOrderSource(order);
  const authorizationId = order.fulfillment_authorization_id;
  if (
    !sourceId ||
    authorizationId === null ||
    order.authorized_item_set_revision === null ||
    order.authorized_item_set_revision !== order.item_set_revision
  ) return terminalError("order_invalid");

  const authorizationInvocation = await invokeReader(
    signal,
    () => reader.readAuthorization(
      normalizedOrderId,
      authorizationId,
      readOptions,
    ),
  );
  if (authorizationInvocation.kind === "aborted") return ABORTED_RESULT;
  const authorizationRead = parseSuccessfulRead(
    authorizationInvocation.result,
    parseAccessEmailAuthorizationRow,
  );
  if (authorizationRead.kind === "aborted") return ABORTED_RESULT;
  if (authorizationRead.kind === "transport_error") {
    return retryableError("order_read_failed");
  }
  if (authorizationRead.kind === "invalid_data" || authorizationRead.data === null) {
    return terminalError("order_invalid");
  }
  const authorization = authorizationForOrder(order, authorizationRead.data);
  if (!authorization) return terminalError("order_invalid");

  const itemsInvocation = await invokeReader(
    signal,
    () => reader.readOrderItems(normalizedOrderId, readOptions),
  );
  if (itemsInvocation.kind === "aborted") return ABORTED_RESULT;
  const itemsRead = parseSuccessfulRead(
    itemsInvocation.result,
    parseAccessEmailOrderItemRows,
  );
  if (itemsRead.kind === "aborted") return ABORTED_RESULT;
  if (itemsRead.kind === "transport_error") {
    return retryableError("order_items_read_failed");
  }
  if (itemsRead.kind === "invalid_data") {
    return terminalError("order_items_invalid");
  }
  const validatedItems = validateOrderItems(
    order,
    authorizationRead.data,
    itemsRead.data,
  );
  if (!validatedItems) return terminalError("order_items_invalid");

  const entriesInvocation = await invokeReader(
    signal,
    () => reader.readEntries(normalizedOrderId, readOptions),
  );
  if (entriesInvocation.kind === "aborted") return ABORTED_RESULT;
  const entriesRead = parseSuccessfulRead(
    entriesInvocation.result,
    parseAccessEmailEntryRows,
  );
  if (entriesRead.kind === "aborted") return ABORTED_RESULT;
  if (entriesRead.kind === "transport_error") {
    return retryableError("entries_read_failed");
  }
  if (entriesRead.kind === "invalid_data") {
    return terminalError("entries_invalid");
  }
  if (entriesRead.data.length === 0) {
    return terminalError("entries_not_found");
  }
  const validatedEntries = validateEntries(
    normalizedOrderId,
    order.access_date,
    entriesRead.data,
    validatedItems,
  );
  if (!validatedEntries.ok) {
    return terminalError(validatedEntries.errorCode);
  }

  const sourceInvocation =
    order.source_type === "local"
      ? await invokeReader(
          signal,
          () => reader.readLocal(sourceId, readOptions),
        )
      : await invokeReader(
          signal,
          () => reader.readEvent(sourceId, readOptions),
        );
  if (sourceInvocation.kind === "aborted") return ABORTED_RESULT;
  if (sourceInvocation.result.kind === "aborted") return ABORTED_RESULT;
  if (sourceInvocation.result.kind === "transport_error") {
    return retryableError("source_read_failed");
  }
  if (sourceInvocation.result.kind === "invalid_data") {
    return terminalError("source_invalid");
  }

  let sourceName: string;
  if (order.source_type === "local") {
    const parsedSource = parseAccessEmailLocalRow(sourceInvocation.result.data);
    if (!parsedSource.ok) return terminalError("source_invalid");
    sourceName = parsedSource.data?.name.trim() || "Tairet";
  } else {
    const parsedSource = parseAccessEmailEventRow(sourceInvocation.result.data);
    if (!parsedSource.ok) return terminalError("source_invalid");
    sourceName = parsedSource.data?.title.trim() || "Tairet";
  }

  if (isAborted(signal)) return ABORTED_RESULT;

  const buyerName =
    `${order.buyer_name} ${order.buyer_last_name}`.trim() || "Cliente";
  const data: AccessEmailMessageData = Object.freeze({
    buyerEmail: order.buyer_email,
    buyerName,
    publicRef: order.public_ref,
    sourceName,
    accessDate: order.access_date,
    entries: validatedEntries.entries,
  });
  return Object.freeze({
    kind: "success",
    orderId: normalizedOrderId,
    authorization,
    data,
  });
}
