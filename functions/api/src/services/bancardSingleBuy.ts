import type { CertificationAccess } from "./eventCertification";
import { bindBancardCallbackCall, certificationMerchant, permitsNewBancardCheckout } from "./bancardCallbackProfile";
import { createHash, randomUUID } from "node:crypto";
import type { AccessBancardSingleBuyInput } from "../schemas/accessBancardSingleBuy";

const PROVIDER = "bancard";
const PROVIDER_OPERATION = "single_buy";

const DEFAULT_BANCARD_TIMEOUT_MS = 15_000;
const MIN_BANCARD_TIMEOUT_MS = 1_000;
const MAX_BANCARD_TIMEOUT_MS = 30_000;

type PublicErrorCode =
  | "invalid_request"
  | "quantity_limit_exceeded"
  | "idempotency_conflict"
  | "checkout_in_progress"
  | "checkout_failed"
  | "checkout_expired"
  | "stock_unconfigured"
  | "sold_out"
  | "bancard_config_missing"
  | "bancard_http_error"
  | "bancard_timeout"
  | "bancard_ambiguous"
  | "internal_error";

interface PublicErrorBody {
  ok: false;
  error: {
    code: PublicErrorCode;
    message: string;
  };
}

interface PublicSuccessBody {
  ok: true;
  public_ref: string;
  expires_at: string;
  amount_gs: number;
  currency: "PYG";
  provider_amount_text: string;
  provider: typeof PROVIDER;
  provider_operation: typeof PROVIDER_OPERATION;
  shop_process_id: string;
  process_id: string;
  iframe: {
    public_key: string;
    process_id: string;
  };
}

export interface BancardSingleBuyResult {
  status: number;
  body: PublicSuccessBody | PublicErrorBody;
}

interface BancardConfig {
  publicKey: string;
  privateKey: string;
  baseUrl: string;
  b2cBaseUrl: string;
  environment: string | null;
  timeoutMs: number;
}


interface PaidCheckoutRpcSuccess {
  ok: true;
  order_id: string;
  public_ref: string;
  status: string;
  expires_at: string;
  payment_attempt_id: string;
  provider: string;
  provider_operation: string;
  amount_gs: number;
  currency: "PYG";
  provider_amount_text: string;
}


function publicError(code: PublicErrorCode, message: string): PublicErrorBody {
  return {
    ok: false,
    error: {
      code,
      message,
    },
  };
}

function statusForErrorCode(code: PublicErrorCode): number {
  switch (code) {
    case "invalid_request":
    case "quantity_limit_exceeded":
      return 400;
    case "idempotency_conflict":
    case "checkout_in_progress":
    case "checkout_expired":
    case "stock_unconfigured":
    case "sold_out":
      return 409;
    case "bancard_timeout":
    case "bancard_ambiguous":
      return 202;
    case "bancard_http_error":
      return 502;
    case "checkout_failed":
      return 400;
    case "bancard_config_missing":
    case "internal_error":
    default:
      return 500;
  }
}

function resultFromError(code: PublicErrorCode, message: string): BancardSingleBuyResult {
  return {
    status: statusForErrorCode(code),
    body: publicError(code, message),
  };
}


function getTrimmedEnv(env: Readonly<Record<string, string | undefined>>, name: string): string | null {
  const value = env[name]?.trim();
  return value && value.length > 0 ? value : null;
}

function clampTimeoutMs(rawValue: string | null): number {
  if (!rawValue) return DEFAULT_BANCARD_TIMEOUT_MS;

  const parsed = Number.parseInt(rawValue, 10);
  if (!Number.isFinite(parsed)) return DEFAULT_BANCARD_TIMEOUT_MS;

  return Math.min(Math.max(parsed, MIN_BANCARD_TIMEOUT_MS), MAX_BANCARD_TIMEOUT_MS);
}

function getBancardConfig(env: Readonly<Record<string, string | undefined>>): BancardConfig | null {
  const publicKey = getTrimmedEnv(env, "BANCARD_PUBLIC_KEY");
  const privateKey = getTrimmedEnv(env, "BANCARD_PRIVATE_KEY");
  const baseUrl = getTrimmedEnv(env, "BANCARD_BASE_URL");
  const b2cBaseUrl = getTrimmedEnv(env, "B2C_BASE_URL");

  if (!publicKey || !privateKey || !baseUrl || !b2cBaseUrl) {
    return null;
  }

  return {
    publicKey,
    privateKey,
    baseUrl: baseUrl.replace(/\/+$/, ""),
    b2cBaseUrl: b2cBaseUrl.replace(/\/+$/, ""),
    environment: getTrimmedEnv(env, "BANCARD_ENVIRONMENT"),
    timeoutMs: clampTimeoutMs(getTrimmedEnv(env, "BANCARD_HTTP_TIMEOUT_MS")),
  };
}

function normalizedRequestPayload(input: AccessBancardSingleBuyInput): Record<string, unknown> {
  return {
    source_type: input.source_type,
    local_id: input.source_type === "local" ? input.local_id ?? null : null,
    event_id: input.source_type === "event" ? input.event_id ?? null : null,
    access_date: input.access_date,
    buyer: input.buyer,
    items: [...input.items]
      .sort((left, right) => left.access_ticket_type_id.localeCompare(right.access_ticket_type_id))
      .map((item) => ({
        access_ticket_type_id: item.access_ticket_type_id,
        quantity: item.quantity,
      })),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function readString(value: unknown, key: string): string | null {
  if (!isRecord(value)) return null;

  const directValue = value[key];
  if (typeof directValue === "string" && directValue.trim().length > 0) {
    return directValue.trim();
  }

  return null;
}

function readNestedString(value: unknown, firstKey: string, secondKey: string): string | null {
  if (!isRecord(value)) return null;
  return readString(value[firstKey], secondKey);
}

function sanitizeProviderPayload(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeProviderPayload(item));
  }

  if (isRecord(value)) {
    return Object.keys(value).reduce<Record<string, unknown>>((acc, key) => {
      if (/(token|private|secret|authorization|cookie|password|card|cvv|pan)/i.test(key)) {
        acc[key] = "[redacted]";
      } else {
        acc[key] = sanitizeProviderPayload(value[key]);
      }
      return acc;
    }, {});
  }

  if (typeof value === "string" && value.length > 1000) {
    return `${value.slice(0, 1000)}...`;
  }

  return value;
}

function parseProviderResponseBody(text: string): unknown {
  if (!text.trim()) return {};

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return {
      raw: text.length > 1000 ? `${text.slice(0, 1000)}...` : text,
    };
  }
}


function normalizeAmountGs(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return value;
  }

  if (typeof value === "string" && /^[0-9]+$/.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }

  return null;
}

function parsePaidCheckoutSuccess(value: unknown): PaidCheckoutRpcSuccess | null {
  if (!isRecord(value) || value.ok !== true) return null;

  const amountGs = normalizeAmountGs(value.amount_gs);
  if (
    typeof value.order_id !== "string" ||
    typeof value.public_ref !== "string" ||
    typeof value.status !== "string" ||
    typeof value.expires_at !== "string" ||
    typeof value.payment_attempt_id !== "string" ||
    typeof value.provider !== "string" ||
    typeof value.provider_operation !== "string" ||
    amountGs === null ||
    value.currency !== "PYG" ||
    typeof value.provider_amount_text !== "string"
  ) {
    return null;
  }

  return {
    ok: true,
    order_id: value.order_id,
    public_ref: value.public_ref,
    status: value.status,
    expires_at: value.expires_at,
    payment_attempt_id: value.payment_attempt_id,
    provider: value.provider,
    provider_operation: value.provider_operation,
    amount_gs: amountGs,
    currency: "PYG",
    provider_amount_text: value.provider_amount_text,
  };
}


function buildUrls(config: BancardConfig, publicRef: string): { returnUrl: string; cancelUrl: string } {
  const ref = encodeURIComponent(publicRef);
  return {
    returnUrl: `${config.b2cBaseUrl}/#/payments/access/status?ref=${ref}`,
    cancelUrl: `${config.b2cBaseUrl}/#/payments/access/status?ref=${ref}&cancelled=1`,
  };
}

function buildBancardPayload(
  config: BancardConfig,
  checkout: PaidCheckoutRpcSuccess,
  shopProcessId: string
): { requestPayload: Record<string, unknown>; providerPayload: Record<string, unknown> } {
  const { returnUrl, cancelUrl } = buildUrls(config, checkout.public_ref);
  const description = "Tairet Ticket";
  const token = createHash("md5")
    .update(`${config.privateKey}${shopProcessId}${checkout.provider_amount_text}${checkout.currency}`)
    .digest("hex");

  const requestPayload = {
    public_key: config.publicKey,
    operation: {
      shop_process_id: shopProcessId,
      amount: checkout.provider_amount_text,
      currency: checkout.currency,
      description,
      return_url: returnUrl,
      cancel_url: cancelUrl,
    },
  };

  const providerPayload = {
    public_key: config.publicKey,
    operation: {
      token,
      shop_process_id: shopProcessId,
      amount: checkout.provider_amount_text,
      currency: checkout.currency,
      description,
      return_url: returnUrl,
      cancel_url: cancelUrl,
    },
  };

  return { requestPayload, providerPayload };
}


function extractBancardProcessId(body: unknown): string | null {
  return (
    readString(body, "process_id") ??
    readString(body, "processId") ??
    readNestedString(body, "operation", "process_id") ??
    readNestedString(body, "operation", "processId")
  );
}

function extractBancardStatus(body: unknown): string | null {
  return readString(body, "status")?.toLowerCase() ?? readNestedString(body, "operation", "status")?.toLowerCase() ?? null;
}

function publicSuccess(
  config: BancardConfig,
  checkout: PaidCheckoutRpcSuccess,
  shopProcessId: string,
  processId: string
): PublicSuccessBody {
  return {
    ok: true,
    public_ref: checkout.public_ref,
    expires_at: checkout.expires_at,
    amount_gs: checkout.amount_gs,
    currency: "PYG",
    provider_amount_text: checkout.provider_amount_text,
    provider: PROVIDER,
    provider_operation: PROVIDER_OPERATION,
    shop_process_id: shopProcessId,
    process_id: processId,
    iframe: {
      public_key: config.publicKey,
      process_id: processId,
    },
  };
}

// R3 DB phases are shared only by the two payment callers. No external work is
// accepted by this runner; every invocation is a separate RPC transaction.
export interface PaymentDbError {
  code?: string;
  message?: string;
  details?: string;
}
export interface PaymentDbResponse { data: unknown; error: PaymentDbError | null }
export type PaymentRpc = (
  name: string,
  parameters: Record<string, unknown>,
  signal: AbortSignal,
) => Promise<PaymentDbResponse>;
export interface PaymentClock {
  now(): number;
  sleep(ms: number): Promise<void>;
}
export const paymentClock: PaymentClock = {
  now: () => performance.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};
export async function paymentRpc(
  name: string, parameters: Record<string, unknown>, signal: AbortSignal,
): Promise<PaymentDbResponse> {
  const { supabase } = await import("./supabase");
  if (signal.aborted) throw new Error("Payment RPC deadline");
  const call = bindBancardCallbackCall(name, parameters, process.env);
  if (!call) return { data: null, error: { code: "55000", message: "Unqualified Bancard callback profile" } };
  const { data, error } = await supabase.rpc(call.name, call.parameters).abortSignal(signal);
  return { data, error };
}
export function freezePaymentInput<T>(value: T): T {
  const copy = structuredClone(value);
  function freeze(item: unknown): void {
    if (item && typeof item === "object") {
      Object.values(item).forEach(freeze);
      Object.freeze(item);
    }
  }
  freeze(copy);
  return copy;
}
export function paymentConcurrencyResponse(data: unknown): boolean {
  return isRecord(data) && data.ok === false && data.retryable === true
    && isRecord(data.error) && data.error.code === "concurrency_conflict";
}
const TRANSIENT_SQLSTATES = new Set(["55P03", "40001", "40P01"]);
export interface PaymentPhase {
  readonly deadline: number;
  readonly clock: PaymentClock;
  mutations: number;
  readbacks: number;
}
export function paymentPhase(clock: PaymentClock, overallDeadline: number): PaymentPhase {
  return { clock, deadline: Math.min(clock.now() + 8_000, overallDeadline), mutations: 0, readbacks: 0 };
}
type RequestOutcome = { kind: "response"; value: PaymentDbResponse } | { kind: "unknown" };
export async function paymentRequest(
  phase: PaymentPhase, rpc: PaymentRpc, name: string, args: Record<string, unknown>,
): Promise<RequestOutcome> {
  if (phase.clock.now() + 2_000 > phase.deadline) return { kind: "unknown" };
  const start = phase.clock.now();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<RequestOutcome>((resolve) => {
      timer = setTimeout(() => { controller.abort(); resolve({ kind: "unknown" }); }, 2_000);
    });
    const request: Promise<RequestOutcome> = Promise.resolve()
      .then(() => rpc(name, args, controller.signal))
      .then((value) => ({ kind: "response" as const, value }), () => ({ kind: "unknown" as const }));
    const outcome = await Promise.race([request, timeout]);
    if (phase.clock.now() - start > 2_000 || phase.clock.now() > phase.deadline) {
      controller.abort();
      return { kind: "unknown" };
    }
    return outcome;
  } finally {
    clearTimeout(timer);
  }
}
export type PaymentRecovery<T> =
  | { kind: "resolved"; value: T }
  | { kind: "replay" }
  | { kind: "stop" };
export async function runPaymentPhase<T>(options: {
  phase: PaymentPhase;
  rpc: PaymentRpc;
  request: () => { name: string; args: Record<string, unknown> };
  accept: (data: unknown) => T | null;
  readback: { name: string; args: Record<string, unknown> };
  recover: (data: unknown) => PaymentRecovery<T>;
  referenceCollision?: () => Promise<boolean>;
  readbackIsMutation?: boolean;
}): Promise<{ kind: "resolved"; value: T } | { kind: "unresolved" | "permanent" }> {
  const { phase, rpc } = options;
  let mutatingReadback = false;
  while (phase.mutations < 3 && phase.clock.now() + 2_000 <= phase.deadline) {
    if (phase.mutations > 0) {
      const backoff = [100, 250][phase.mutations - 1];
      if (phase.clock.now() + backoff + 2_000 > phase.deadline) break;
      try {
        await phase.clock.sleep(backoff);
      } catch {
        // A cancelled/failed wait permits no new request and proves no rollback.
        return { kind: "unresolved" };
      }
    }
    if (phase.clock.now() + 2_000 > phase.deadline) break;
    if (mutatingReadback && phase.readbacks >= 3) break;
    const call = mutatingReadback ? options.readback : options.request();
    if (mutatingReadback) phase.readbacks++;
    phase.mutations++;
    const outcome = await paymentRequest(phase, rpc, call.name, call.args);
    let unknown = outcome.kind === "unknown";
    let identityCollision = false;
    if (outcome.kind === "response") {
      const { data, error } = outcome.value;
      if (!error) {
        if (paymentConcurrencyResponse(data)) continue;
        if (mutatingReadback) {
          const recovery = options.recover(data);
          if (recovery.kind === "resolved") return recovery;
          if (recovery.kind === "stop") return { kind: "permanent" };
          continue;
        }
        const value = options.accept(data);
        if (value !== null) return { kind: "resolved", value };
        // A malformed successful transport cannot establish rollback.
        unknown = true;
      } else if (TRANSIENT_SQLSTATES.has(error.code ?? "")) {
        continue; // PostgREST reports a failed transaction, not a lost response.
      } else if (error.code === "23505") {
        const exactReference = /(?:constraint|index) "idx_payment_attempts_provider_attempt_ref_unique"/.test(error.message ?? "");
        if (exactReference && options.referenceCollision && phase.mutations < 3) {
          if (await options.referenceCollision()) continue;
          return { kind: "permanent" };
        }
        identityCollision = true;
        unknown = true;
      } else if (!error.code || !/^[0-9A-Z]{5}$/.test(error.code)) {
        unknown = true;
      } else {
        // 25P02 alone does not identify a transient original failure. Each RPC
        // has ended its transaction; never retry that aborted transaction.
        return { kind: "permanent" };
      }
    }
    if (unknown) {
      if (options.readbackIsMutation) {
        // REC recovery is another mutation: use the same ordinal, awaited
        // backoff, deadline and raw-error classifier on the next iteration.
        // An identity collision needs conclusive identity evidence, not another
        // mutation disguised as a read.
        if (identityCollision) return { kind: "unresolved" };
        mutatingReadback = true;
        continue;
      }
      let mayReplay = false;
      while (phase.readbacks < 3 && phase.clock.now() + 2_000 <= phase.deadline) {
        phase.readbacks++;
        const read = await paymentRequest(phase, rpc, options.readback.name, options.readback.args);
        if (read.kind === "unknown" || read.value.error) continue;
        const recovery = options.recover(read.value.data);
        if (recovery.kind === "resolved") return recovery;
        if (recovery.kind === "stop") return { kind: "permanent" };
        mayReplay = true;
        break;
      }
      if (!mayReplay || identityCollision) return { kind: "unresolved" };
    }
  }
  return { kind: "unresolved" };
}

export interface BancardSingleBuyDependencies {
  readonly certification?: CertificationAccess;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly rpc?: PaymentRpc;
  readonly fetch?: typeof fetch;
  readonly clock?: PaymentClock;
  readonly dispatchId?: () => string;
}
export interface PaymentEnvelope {
  ok: boolean;
  status: string;
  idempotent: boolean;
  checkout_id: string | null;
  order_id: string | null;
  payment_attempt_id: string | null;
  dispatch_id: string | null;
  provider_attempt_ref: string | null;
  checkout: PaidCheckoutRpcSuccess | null;
  public_result: BancardSingleBuyResult | null;
  error: { code: string; message: string } | null;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function isPaymentUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}
function exactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
const PUBLIC_ERROR_CODES = new Set<PublicErrorCode>([
  "invalid_request", "quantity_limit_exceeded", "idempotency_conflict", "checkout_in_progress",
  "checkout_failed", "checkout_expired", "stock_unconfigured", "sold_out", "bancard_config_missing",
  "bancard_http_error", "bancard_timeout", "bancard_ambiguous", "internal_error",
]);
function isPublicErrorCode(value: unknown): value is PublicErrorCode {
  return typeof value === "string" && [...PUBLIC_ERROR_CODES].some((code) => code === value);
}
function parsePublicResult(value: unknown): BancardSingleBuyResult | null {
  if (!isRecord(value) || !exactKeys(value, ["status", "body"]) || !isRecord(value.body)) return null;
  const b = value.body;
  if (b.ok === false && exactKeys(b, ["ok", "error"]) && isRecord(b.error)
    && exactKeys(b.error, ["code", "message"]) && isPublicErrorCode(b.error.code)
    && typeof b.error.message === "string" && b.error.message.length > 0
    && (b.error.code !== "checkout_expired" || b.error.message === "Checkout expired")
    && value.status === statusForErrorCode(b.error.code)) {
    return { status: value.status, body: publicError(b.error.code, b.error.message) };
  }
  if (b.ok !== true || value.status !== 200 || !exactKeys(b, ["ok", "public_ref", "expires_at", "amount_gs", "currency", "provider_amount_text", "provider", "provider_operation", "shop_process_id", "process_id", "iframe"])
    || typeof b.public_ref !== "string" || !b.public_ref || typeof b.expires_at !== "string" || !Number.isFinite(Date.parse(b.expires_at))
    || typeof b.amount_gs !== "number" || normalizeAmountGs(b.amount_gs) === null
    || b.currency !== "PYG" || b.provider !== PROVIDER || b.provider_operation !== PROVIDER_OPERATION
    || b.provider_amount_text !== `${b.amount_gs}.00` || typeof b.shop_process_id !== "string" || !b.shop_process_id
    || typeof b.process_id !== "string" || !b.process_id || !isRecord(b.iframe)
    || !exactKeys(b.iframe, ["public_key", "process_id"]) || typeof b.iframe.public_key !== "string" || !b.iframe.public_key
    || b.iframe.process_id !== b.process_id) return null;
  return { status: 200, body: { ok: true, public_ref: b.public_ref, expires_at: b.expires_at,
    amount_gs: b.amount_gs, currency: "PYG", provider_amount_text: b.provider_amount_text,
    provider: PROVIDER, provider_operation: PROVIDER_OPERATION, shop_process_id: b.shop_process_id,
    process_id: b.process_id, iframe: { public_key: b.iframe.public_key, process_id: b.process_id } } };
}
function isCheckoutExpiredResult(value: BancardSingleBuyResult | null): boolean {
  return value?.body.ok === false && value.body.error.code === "checkout_expired";
}
export function parsePaymentEnvelope(value: unknown, statuses: readonly string[]): PaymentEnvelope | null {
  if (!isRecord(value) || !exactKeys(value, ["ok", "status", "idempotent", "checkout_id", "order_id", "payment_attempt_id", "dispatch_id", "provider_attempt_ref", "checkout", "public_result", "error"])
    || typeof value.ok !== "boolean" || typeof value.status !== "string" || !statuses.includes(value.status)
    || typeof value.idempotent !== "boolean") return null;
  const { checkout_id, order_id, payment_attempt_id, dispatch_id, provider_attempt_ref } = value;
  if ((checkout_id !== null && !isPaymentUuid(checkout_id)) || (order_id !== null && !isPaymentUuid(order_id))
    || (payment_attempt_id !== null && !isPaymentUuid(payment_attempt_id)) || (dispatch_id !== null && !isPaymentUuid(dispatch_id))
    || (provider_attempt_ref !== null && (typeof provider_attempt_ref !== "string" || !provider_attempt_ref.replace(/^ +| +$/g, "")))) return null;
  const checkout = value.checkout === null ? null : parsePaidCheckoutSuccess(value.checkout);
  if (value.checkout !== null && (!checkout || !isRecord(value.checkout)
    || !exactKeys(value.checkout, ["ok", "order_id", "public_ref", "status", "expires_at", "payment_attempt_id", "provider", "provider_operation", "amount_gs", "currency", "provider_amount_text"])
    || checkout.order_id !== order_id || checkout.payment_attempt_id !== payment_attempt_id
    || checkout.status !== "pending_payment" || checkout.provider !== PROVIDER || checkout.provider_operation !== PROVIDER_OPERATION
    || checkout.provider_amount_text !== `${checkout.amount_gs}.00` || !Number.isFinite(Date.parse(checkout.expires_at)))) return null;
  const public_result = value.public_result === null ? null : parsePublicResult(value.public_result);
  if (value.public_result !== null && !public_result) return null;
  if (public_result?.body.ok === true && checkout) {
    const body = public_result.body;
    if (body.public_ref !== checkout.public_ref || body.expires_at !== checkout.expires_at
      || body.amount_gs !== checkout.amount_gs || body.provider_amount_text !== checkout.provider_amount_text
      || (provider_attempt_ref !== null && body.shop_process_id !== provider_attempt_ref)) return null;
  }
  let error: PaymentEnvelope["error"] = null;
  if (value.error !== null) {
    if (!isRecord(value.error) || !exactKeys(value.error, ["code", "message"])
      || typeof value.error.code !== "string" || typeof value.error.message !== "string") return null;
    error = { code: value.error.code, message: value.error.message };
  }
  if (value.status === "DISPATCH_REJECTED" || isCheckoutExpiredResult(public_result)) {
    // Only the new Event rejection has this shape. Existing financial outcomes
    // and callback envelopes retain their original parsing contract.
    const freshOrRepeatedPrepare = value.status === "DISPATCH_REJECTED";
    if (!isCheckoutExpiredResult(public_result) || !checkout || !checkout_id || !order_id || !payment_attempt_id
      || dispatch_id !== null || provider_attempt_ref !== null
      || (freshOrRepeatedPrepare
        ? value.ok !== false || error?.code !== "checkout_expired" || error.message !== "Checkout expired"
        : !["RESULT_COMMITTED", "EXISTING_RESULT"].includes(value.status)
          || value.ok !== true || value.idempotent !== true || error !== null)) return null;
  }
  return { ok: value.ok, status: value.status, idempotent: value.idempotent,
    checkout_id, order_id, payment_attempt_id, dispatch_id, provider_attempt_ref, checkout, public_result, error };
}
const READ_STATUSES = ["ABSENT", "CHECKOUT_COMMITTED", "DISPATCH_ADMITTED", "RESULT_COMMITTED", "IDENTITY_CONFLICT"];
function stableRequestHash(input: AccessBancardSingleBuyInput): string {
  // Identical recursive key ordering to utils/idempotency, without importing its
  // unrelated eager database client into this injectable caller.
  function ordered(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(ordered);
    if (isRecord(value)) return Object.fromEntries(Object.keys(value).sort().map((key) => [key, ordered(value[key])]));
    return value;
  }
  return createHash("sha256").update(JSON.stringify(ordered(normalizedRequestPayload(input)))).digest("hex");
}
const unavailable = (): BancardSingleBuyResult => ({ status: 503, body: publicError("internal_error", "Internal error") });
const ambiguous = (): BancardSingleBuyResult => resultFromError("bancard_ambiguous", "Payment is under manual review");

// Validate observations without replacing the source clock or resetting budgets.
// A non-finite or regressing observation invalidates this invocation permanently.
function checkedSingleBuyClock(source: PaymentClock): PaymentClock {
  let last: number | null = null;
  let invalid = false;
  return {
    now() {
      if (invalid) return Number.NaN;
      let value: number;
      try { value = source.now(); } catch { invalid = true; return Number.NaN; }
      if (!Number.isFinite(value) || (last !== null && value < last)) {
        invalid = true;
        return Number.NaN;
      }
      last = value;
      return value;
    },
    sleep: (ms) => source.sleep(ms),
  };
}

export async function createAccessBancardSingleBuy(
  input: AccessBancardSingleBuyInput, dependencies: BancardSingleBuyDependencies = {},
): Promise<BancardSingleBuyResult> {
  const env = dependencies.env ?? process.env;
  const cert = dependencies.certification;
  if (cert) {
    if (!cert.merchant || cert.merchant !== certificationMerchant(env) || input.source_type !== "event" || input.event_id !== cert.eventId
        || input.items?.length !== 1 || input.items[0].access_ticket_type_id !== cert.productId || input.items[0].quantity !== 1) return unavailable();
  } else if (!permitsNewBancardCheckout(env)) return unavailable();
  const scope = cert ? { p_permit: cert.permitId, p_uid: cert.uid, p_merchant: cert.merchant } : {};
  const clock = checkedSingleBuyClock(dependencies.clock ?? paymentClock);
  const startedAt = clock.now();
  const deadline = startedAt + 55_000;
  if (!Number.isFinite(startedAt) || !Number.isFinite(deadline) || deadline <= startedAt) return unavailable();
  // The service exposes one checkout command, never a bulk/UPSERT/MERGE writer.
  if (!isRecord(input) || Object.keys(input).some((key) => ![
    "source_type", "local_id", "event_id", "access_date", "buyer", "items", "idempotency_key",
  ].includes(key))) return resultFromError("invalid_request", "Invalid request");
  const config = getBancardConfig(dependencies.env ?? process.env);
  if (!config) return resultFromError("bancard_config_missing", "Bancard configuration is missing");
  const frozenInput = freezePaymentInput(input);
  const requestHash = stableRequestHash(frozenInput);
  const rpc = dependencies.rpc ?? paymentRpc;
  async function certifiedOrigin(order: string, attempt: string, reference: string, dispatch: string | null) {
    const proof = await paymentRequest(paymentPhase(clock, deadline), rpc, "read_event_certification_origin", {
      ...scope, p_order_id: order, p_attempt_id: attempt, p_reference: reference, p_dispatch_id: dispatch,
    });
    return proof.kind === "response" && !proof.value.error && proof.value.data === "staging" ? proof.value.data : null;
  }
  async function boundPublicResult(envelope: PaymentEnvelope): Promise<BancardSingleBuyResult> {
    const stored = envelope.public_result;
    if (!stored) return ambiguous();
    if (!stored.body.ok || (dependencies.env ?? process.env).BANCARD_CALLBACK_PROFILE === undefined) return stored;
    if (!config || stored.body.iframe.public_key !== config.publicKey || !isPaymentUuid(envelope.order_id)
        || !isPaymentUuid(envelope.payment_attempt_id)) return ambiguous();
    const environment = cert ? await certifiedOrigin(envelope.order_id, envelope.payment_attempt_id, stored.body.shop_process_id, envelope.dispatch_id) : "production";
    if (!environment) return ambiguous();
    const evidence = await paymentRequest(paymentPhase(clock, deadline), rpc, "access_bancard_dispatch_matches", {
      p_order_id: envelope.order_id, p_attempt_id: envelope.payment_attempt_id,
      p_reference: stored.body.shop_process_id, p_environment: environment,
      p_merchant_sha256: createHash("sha256").update(config.publicKey, "utf8").digest("hex"),
    });
    return evidence.kind === "response" && !evidence.value.error && evidence.value.data === true ? stored : ambiguous();
  }

  const read = { name: cert ? "read_event_certification_checkout" : "read_access_bancard_operation", args: freezePaymentInput({ ...scope, p_key: frozenInput.idempotency_key, p_request_hash: requestHash, p_dispatch_id: null }) };
  const create = { name: cert ? "create_event_certification_checkout" : "create_access_bancard_checkout", args: freezePaymentInput({ ...scope,
    p_key: frozenInput.idempotency_key, p_request_hash: requestHash, p_source_type: frozenInput.source_type,
    p_local_id: frozenInput.source_type === "local" ? frozenInput.local_id ?? null : null,
    p_event_id: frozenInput.source_type === "event" ? frozenInput.event_id ?? null : null,
    p_access_date: frozenInput.access_date, p_buyer: frozenInput.buyer, p_items: frozenInput.items,
    p_reservation_ttl_seconds: 600, // Preserve the 037 predecessor default.
  }) };
  const a = await runPaymentPhase<PaymentEnvelope>({ phase: paymentPhase(clock, deadline), rpc, request: () => create,
    accept: (data) => parsePaymentEnvelope(data, ["CREATED", "EXISTING_CHECKOUT", "EXISTING_RESULT", "IDEMPOTENCY_CONFLICT", "LEGACY_UNBOUND_REQUIRES_RECONCILIATION"]),
    readback: read, recover(data) {
      const e = parsePaymentEnvelope(data, READ_STATUSES);
      if (!e) return { kind: "stop" };
      return e.status === "ABSENT" ? { kind: "replay" } : { kind: "resolved", value: e };
    } });
  if (a.kind !== "resolved") return a.kind === "permanent" ? resultFromError("internal_error", "Internal error") : unavailable();
  const initial = a.value;
  if (["IDEMPOTENCY_CONFLICT", "IDENTITY_CONFLICT"].includes(initial.status) && initial.error?.code !== "legacy_unbound_requires_reconciliation") {
    return resultFromError("idempotency_conflict", "Idempotency key was already used with a different request");
  }
  if (initial.public_result) {
    if (isCheckoutExpiredResult(initial.public_result) && frozenInput.source_type !== "event") return unavailable();
    return boundPublicResult(initial);
  }
  if (!initial.ok || initial.dispatch_id !== null) return ambiguous();
  const checkout = initial.checkout;
  if (!checkout || !initial.checkout_id || !initial.order_id || !initial.payment_attempt_id) return unavailable();
  const dispatch = (dependencies.dispatchId ?? randomUUID)();
  if (!isPaymentUuid(dispatch)) return unavailable();
  const b = paymentPhase(clock, deadline);
  let reference: string | null = null;
  let payload: ReturnType<typeof buildBancardPayload> | null = null;
  let prepareArgs: Record<string, unknown> = {};
  async function nextReference(): Promise<boolean> {
    const response = await paymentRequest(b, rpc, "next_bancard_shop_process_id", {});
    if (response.kind !== "response" || response.value.error || typeof response.value.data !== "string" || !/^[0-9]{15}$/.test(response.value.data)) return false;
    reference = response.value.data;
    payload = buildBancardPayload(config!, checkout!, reference);
    prepareArgs = freezePaymentInput({ ...scope, p_order_id: initial.order_id, p_payment_attempt_id: initial.payment_attempt_id,
      p_checkout_id: initial.checkout_id, p_dispatch_id: dispatch, p_provider_attempt_ref: reference,
      p_sanitized_request: { provider: PROVIDER, provider_operation: PROVIDER_OPERATION,
        endpoint: `${config!.baseUrl}/vpos/api/0.3/single_buy`, payload: payload.requestPayload, environment: config!.environment } });
    return true;
  }
  if (!await nextReference()) return unavailable();
  function sameCheckout(e: PaymentEnvelope): boolean {
    return e.checkout_id === initial.checkout_id && e.order_id === initial.order_id
      && e.payment_attempt_id === initial.payment_attempt_id
      && e.checkout?.public_ref === checkout?.public_ref && e.checkout?.expires_at === checkout?.expires_at
      && e.checkout?.amount_gs === checkout?.amount_gs && e.checkout?.provider_amount_text === checkout?.provider_amount_text;
  }
  function correlated(e: PaymentEnvelope): boolean {
    return sameCheckout(e) && e.dispatch_id === dispatch && e.provider_attempt_ref === reference;
  }
  const admission = await runPaymentPhase<PaymentEnvelope>({ phase: b, rpc,
    request: () => ({ name: cert ? "prepare_event_certification_dispatch" : "prepare_access_bancard_single_buy", args: prepareArgs }),
    accept: (data) => parsePaymentEnvelope(data, ["ADMITTED", "SAME_DISPATCH_ADMITTED", "OTHER_DISPATCH_ALREADY_ADMITTED", "REFERENCE_CONFLICT", "STATE_CONFLICT", "DISPATCH_REJECTED"]),
    readback: read, recover(data) {
      const e = parsePaymentEnvelope(data, READ_STATUSES);
      if (!e) return { kind: "stop" };
      if (isCheckoutExpiredResult(e.public_result)) {
        return frozenInput.source_type === "event" && e.status === "RESULT_COMMITTED" && sameCheckout(e)
          ? { kind: "resolved", value: e } : { kind: "stop" };
      }
      if (!e.ok) return { kind: "stop" };
      if (e.status === "CHECKOUT_COMMITTED" && sameCheckout(e)) return { kind: "replay" };
      return correlated(e) ? { kind: "resolved", value: e } : { kind: "stop" };
    }, referenceCollision: cert ? undefined : nextReference });
  if (admission.kind !== "resolved") return admission.kind === "permanent" ? resultFromError("internal_error", "Internal error") : unavailable();
  if (admission.value.public_result) {
    if (isCheckoutExpiredResult(admission.value.public_result)
      && (frozenInput.source_type !== "event" || !sameCheckout(admission.value))) return unavailable();
    return boundPublicResult(admission.value);
  }
  if (!admission.value.ok || !correlated(admission.value)
    || !["ADMITTED", "SAME_DISPATCH_ADMITTED", "DISPATCH_ADMITTED"].includes(admission.value.status)) return unavailable();
  // Only this live invocation generated this dispatch and has never called HTTP.
  // Replacements stop above on any pre-existing admission, including expired C.
  if (!payload || !reference) return unavailable();
  if (cert && (!(await certifiedOrigin(initial.order_id, initial.payment_attempt_id, reference, dispatch))
      || Date.now() >= cert.expiresAt)) return ambiguous();
  const providerPayload: Record<string, unknown> = buildBancardPayload(config, checkout, reference).providerPayload;
  const providerStart = clock.now();
  if (!Number.isFinite(providerStart) || providerStart > b.deadline
    || providerStart + config.timeoutMs + 8_000 > deadline) return unavailable();
  const controller = new AbortController();
  let providerTimer: ReturnType<typeof setTimeout> | undefined;
  type Observation = { status: number; body: unknown } | null;
  let observation: Observation = null;
  let timedOut = false;
  try {
    const timeout = new Promise<Observation>((resolve) => {
      providerTimer = setTimeout(() => { timedOut = true; controller.abort(); resolve(null); }, config.timeoutMs);
    });
    const request = (async (): Promise<Observation> => {
      const response = await (dependencies.fetch ?? fetch)(`${config.baseUrl}/vpos/api/0.3/single_buy`, {
        method: "POST", ...(cert ? { redirect: "error" as const } : {}), headers: { "Content-Type": "application/json" },
        body: JSON.stringify(providerPayload), signal: controller.signal,
      });
      return { status: response.status, body: parseProviderResponseBody(await response.text()) };
    })().catch(() => null);
    observation = await Promise.race([request, timeout]);
    if (clock.now() - providerStart > config.timeoutMs) { timedOut = true; controller.abort(); observation = null; }
  } finally { clearTimeout(providerTimer); }
  let disposition: "KNOWN_SUCCESS" | "KNOWN_FAILURE" | "UNKNOWN" = "UNKNOWN";
  let publicResult = timedOut ? resultFromError("bancard_timeout", "Bancard request timed out") : ambiguous();
  if (observation) {
    const processId = extractBancardProcessId(observation.body);
    if (observation.status >= 200 && observation.status < 300 && extractBancardStatus(observation.body) === "success" && processId) {
      disposition = "KNOWN_SUCCESS";
      publicResult = { status: 200, body: publicSuccess(config, checkout, reference, processId) };
    } else {
      disposition = "KNOWN_FAILURE";
      publicResult = resultFromError("bancard_http_error", "Bancard request failed");
    }
  }
  const record = { name: "record_access_bancard_single_buy_result", args: freezePaymentInput({
    p_order_id: initial.order_id, p_payment_attempt_id: initial.payment_attempt_id, p_checkout_id: initial.checkout_id,
    p_dispatch_id: dispatch, p_provider_attempt_ref: reference, p_disposition: disposition,
    p_http_status: observation?.status ?? null, p_sanitized_response: observation ? sanitizeProviderPayload(observation.body) : null,
    p_public_result: publicResult,
  }) };
  const c = await runPaymentPhase<PaymentEnvelope>({ phase: paymentPhase(clock, deadline), rpc, request: () => record,
    accept: (data) => parsePaymentEnvelope(data, ["RECORDED", "EXACT_REPLAY", "RESULT_CONFLICT", "CURRENT_PAYMENT_STATE_REQUIRES_RECONCILIATION"]),
    readback: { ...read, args: freezePaymentInput({ ...read.args, p_dispatch_id: dispatch }) },
    recover(data) {
      const e = parsePaymentEnvelope(data, READ_STATUSES);
      if (!e || !e.ok || !correlated(e)) return { kind: "stop" };
      if (e.status === "RESULT_COMMITTED") return { kind: "resolved", value: e };
      return e.status === "DISPATCH_ADMITTED" ? { kind: "replay" } : { kind: "stop" };
    } });
  if (c.kind !== "resolved" || !c.value.ok || !correlated(c.value) || c.value.status === "RESULT_CONFLICT") return ambiguous();
  if (c.value.status === "CURRENT_PAYMENT_STATE_REQUIRES_RECONCILIATION") return ambiguous();
  return boundPublicResult(c.value);
}
