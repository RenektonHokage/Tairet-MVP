import { certificationFetch } from "./certificationAccess";
import { getApiBase } from "@/lib/api";

// The public API continues to serve the other verticals and order status during cutover.
export function accessCheckoutOrigin(configured: string | undefined, defaultOrigin: string): string {
  if (configured === undefined) return defaultOrigin;
  let value: URL;
  try { value = new URL(configured); } catch { throw new Error("Invalid Access checkout origin"); }
  if (value.protocol !== "https:" || value.username || value.password || value.search || value.hash
      || value.pathname !== "/" || (configured !== value.origin && configured !== value.origin + "/")) {
    throw new Error("Invalid Access checkout origin");
  }
  return value.origin;
}

export type AccessBancardSingleBuyErrorCode =
  | "invalid_request"
  | "quantity_limit_exceeded"
  | "idempotency_conflict"
  | "checkout_in_progress"
  | "checkout_failed"
  | "stock_unconfigured"
  | "sold_out"
  | "bancard_config_missing"
  | "bancard_http_error"
  | "bancard_timeout"
  | "bancard_ambiguous"
  | "internal_error";

export type AccessBancardSingleBuyRequest = (
  | { source_type: "local"; local_id: string; event_id: null }
  | { source_type: "event"; local_id: null; event_id: string }
) & {
  access_date: string;
  buyer: {
    name: string;
    last_name: string;
    email: string;
    phone: string;
    document: string;
  };
  items: Array<{
    access_ticket_type_id: string;
    quantity: number;
  }>;
  idempotency_key: string;
}

export interface AccessBancardSingleBuySuccess {
  ok: true;
  public_ref: string;
  expires_at: string;
  amount_gs: number;
  currency: "PYG";
  provider_amount_text: string;
  provider: "bancard";
  provider_operation: "single_buy";
  shop_process_id: string;
  process_id: string;
  iframe: {
    public_key: string;
    process_id: string;
  };
}

export class AccessBancardSingleBuyError extends Error {
  code: AccessBancardSingleBuyErrorCode;
  status: number;
  readonly definitiveNoDispatch: boolean;

  constructor(code: AccessBancardSingleBuyErrorCode, status: number, definitiveNoDispatch = false) {
    super(code);
    this.name = "AccessBancardSingleBuyError";
    this.code = code;
    this.status = status;
    this.definitiveNoDispatch = definitiveNoDispatch;
  }
}

const ACCESS_BANCARD_ERROR_CODES = new Set<AccessBancardSingleBuyErrorCode>([
  "invalid_request",
  "quantity_limit_exceeded",
  "idempotency_conflict",
  "checkout_in_progress",
  "checkout_failed",
  "stock_unconfigured",
  "sold_out",
  "bancard_config_missing",
  "bancard_http_error",
  "bancard_timeout",
  "bancard_ambiguous",
  "internal_error",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isAccessBancardSingleBuySuccess(value: unknown): value is AccessBancardSingleBuySuccess {
  if (!isRecord(value) || value.ok !== true || !isRecord(value.iframe)) {
    return false;
  }

  return (
    typeof value.public_ref === "string" &&
    typeof value.expires_at === "string" &&
    typeof value.amount_gs === "number" &&
    value.currency === "PYG" &&
    typeof value.provider_amount_text === "string" &&
    value.provider === "bancard" &&
    value.provider_operation === "single_buy" &&
    typeof value.shop_process_id === "string" &&
    typeof value.process_id === "string" &&
    typeof value.iframe.public_key === "string" &&
    typeof value.iframe.process_id === "string"
  );
}

function readAccessBancardErrorCode(value: unknown): AccessBancardSingleBuyErrorCode {
  if (!isRecord(value)) return "internal_error";

  const code = isRecord(value.error) && typeof value.error.code === "string"
    ? value.error.code : undefined;
  if (code && ACCESS_BANCARD_ERROR_CODES.has(code as AccessBancardSingleBuyErrorCode)) {
    return code as AccessBancardSingleBuyErrorCode;
  }

  return "internal_error";
}

export function getAccessBancardSingleBuyErrorMessage(
  code: AccessBancardSingleBuyErrorCode
): string {
  switch (code) {
    case "sold_out":
      return "Ya no quedan entradas disponibles para esta selección.";
    case "stock_unconfigured":
      return "Esta entrada todavía no está disponible para compra online.";
    case "quantity_limit_exceeded":
      return "La cantidad seleccionada supera el límite permitido.";
    case "checkout_in_progress":
      return "Ya hay un intento de pago en curso. Esperá unos segundos e intentá nuevamente.";
    case "bancard_timeout":
    case "bancard_ambiguous":
      return "No pudimos confirmar el inicio del checkout. Si el problema continúa, intentá nuevamente.";
    default:
      return "No pudimos iniciar el pago. Intentá nuevamente.";
  }
}

export async function createAccessBancardSingleBuy(
  input: AccessBancardSingleBuyRequest, certificationToken?: string
): Promise<AccessBancardSingleBuySuccess> {
  const origin = accessCheckoutOrigin(import.meta.env?.VITE_ACCESS_CHECKOUT_API_ORIGIN, getApiBase());
  const init: RequestInit = {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(input),
  };
  const path = "/payments/access/bancard/single-buy";
  const response = certificationToken ? await certificationFetch(path, certificationToken, init) : await fetch(origin + path, init);

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const definitiveNoDispatch = input.source_type === "event" && response.status === 409
      && isRecord(payload) && payload.ok === false && isRecord(payload.error)
      && payload.error.code === "checkout_expired" && payload.error.message === "Checkout expired";
    throw new AccessBancardSingleBuyError(readAccessBancardErrorCode(payload), response.status, definitiveNoDispatch);
  }

  if (!isAccessBancardSingleBuySuccess(payload)) {
    throw new AccessBancardSingleBuyError("internal_error", response.status);
  }

  return payload;
}
