import { paymentClock, paymentRpc, paymentPhase, runPaymentPhase, freezePaymentInput, parsePaymentEnvelope, isPaymentUuid, paymentConcurrencyResponse, type PaymentClock } from "./bancardSingleBuy";
import { createHash, timingSafeEqual } from "node:crypto";
import {
  AccessFulfillmentConfigError,
  loadLegacyDirectEmailEnabled,
  type AccessFulfillmentEnv,
} from "../config/accessFulfillment";
import { logger as defaultLogger } from "../utils/logger";
import type { BancardConfirmInput } from "../schemas/bancardConfirm";

type BancardConfirmHttpBody = {
  status: "success" | "error";
};

export interface BancardConfirmResult {
  status: number;
  body: BancardConfirmHttpBody;
}

interface ConfirmRpcError {
  code?: string;
  message?: string;
}

type BancardConfirmRpcName = string;

interface BancardConfirmRpcResponse {
  data: unknown;
  error: ConfirmRpcError | null;
}

type BancardConfirmRpc = (
  name: BancardConfirmRpcName,
  parameters: Record<string, unknown>,
  signal: AbortSignal,
) => Promise<BancardConfirmRpcResponse>;

type LegacyEmailSender =
  typeof import("./accessEmails").sendAccessOrderEntriesEmail;

interface BancardConfirmLogger {
  info(message: string, metadata?: Record<string, unknown>): void;
  warn(message: string, metadata?: Record<string, unknown>): void;
  error(message: string, metadata?: Record<string, unknown>): void;
}

export interface BancardConfirmDependencies {
  readonly env?: AccessFulfillmentEnv;
  readonly clock?: PaymentClock;
  readonly rpc?: BancardConfirmRpc;
  readonly logger?: BancardConfirmLogger;
  readonly loadLegacyEmailSender?: () => Promise<LegacyEmailSender>;
}

interface BancardConfirmExecutionContext {
  readonly legacyDirectEmailEnabled: boolean;
  readonly clock: PaymentClock;
  readonly deadline: number;
  readonly rpc: BancardConfirmRpc;
  readonly logger: BancardConfirmLogger;
  readonly loadLegacyEmailSender: () => Promise<LegacyEmailSender>;
}

interface ConfirmRpcResult {
  ok?: boolean;
  status?: string;
  idempotent?: boolean;
  manual_review?: boolean;
  order_id?: string;
  payment_attempt_id?: string;
  public_ref?: string;
  error?: ConfirmRpcError;
}

interface IssueEntriesRpcResult {
  ok?: boolean;
  status?: string;
  public_ref?: string;
  expected_entries?: number;
  existing_entries_before?: number;
  inserted_entries?: number;
  total_entries?: number;
  idempotent?: boolean;
  error?: ConfirmRpcError;
}

const SUCCESS_BODY: BancardConfirmHttpBody = { status: "success" };
const ERROR_BODY: BancardConfirmHttpBody = { status: "error" };

function result(status: number, body: BancardConfirmHttpBody): BancardConfirmResult {
  return { status, body };
}

function getTrimmedEnv(env: AccessFulfillmentEnv, name: string): string | null {
  const value = env[name]?.trim();
  return value && value.length > 0 ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function readNestedErrorCode(data: unknown): string | null {
  if (!isRecord(data) || !isRecord(data.error)) return null;
  return typeof data.error.code === "string" ? data.error.code : null;
}

function parseConfirmResponse(data: unknown): Record<string, unknown> | null {
  if (!isRecord(data)) return null;
  if (data.ok === false) return readNestedErrorCode(data) ? data : null;
  if (data.ok !== true || !["approved", "rejected", "manual_review"].includes(String(data.status))
    || typeof data.status !== "string" || typeof data.idempotent !== "boolean"
    || typeof data.manual_review !== "boolean" || !isPaymentUuid(data.order_id)
    || !isPaymentUuid(data.payment_attempt_id) || typeof data.public_ref !== "string" || !data.public_ref
    || data.manual_review !== (data.status === "manual_review")) return null;
  return data;
}

function readStringField(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function readNumberField(data: Record<string, unknown>, key: string): number | null {
  const value = data[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function md5Hex(value: string): string {
  return createHash("md5").update(value).digest("hex");
}

function isValidConfirmToken(input: BancardConfirmInput, privateKey: string): boolean {
  const { operation } = input;
  const expectedToken = md5Hex(
    `${privateKey}${operation.shop_process_id}confirm${operation.amount}${operation.currency}`
  );

  const expectedBuffer = Buffer.from(expectedToken, "hex");
  const receivedBuffer = Buffer.from(operation.token, "hex");

  return (
    expectedBuffer.length === receivedBuffer.length &&
    timingSafeEqual(expectedBuffer, receivedBuffer)
  );
}

function addOptional(payload: Record<string, unknown>, key: string, value: string | null): void {
  if (value !== null) {
    payload[key] = value;
  }
}

function sanitizeBancardConfirmPayload(
  operation: BancardConfirmInput["operation"]
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    shop_process_id: operation.shop_process_id,
    amount: operation.amount,
    currency: operation.currency,
    response_code: operation.response_code,
    received_at: new Date().toISOString(),
  };

  addOptional(payload, "response", operation.response);
  addOptional(payload, "response_details", operation.response_details);
  addOptional(payload, "extended_response_description", operation.extended_response_description);
  addOptional(payload, "iva_amount", operation.iva_amount);
  addOptional(payload, "authorization_number", operation.authorization_number);
  addOptional(payload, "ticket_number", operation.ticket_number);
  addOptional(payload, "response_description", operation.response_description);

  return payload;
}

async function issueEntriesForApprovedPayment(
  input: { rpcResult: ConfirmRpcResult; responseCode: string },
  context: BancardConfirmExecutionContext,
): Promise<BancardConfirmResult | null> {
  const { order_id: orderId, payment_attempt_id: paymentAttemptId } = input.rpcResult;
  if (!isPaymentUuid(orderId) || !isPaymentUuid(paymentAttemptId)) return result(500, ERROR_BODY);
  const call = { name: "issue_access_entries_for_paid_order", args: freezePaymentInput({ p_order_id: orderId, p_payment_attempt_id: paymentAttemptId }) };
  const accept = (data: unknown): Record<string, unknown> | null => isRecord(data) && typeof data.ok === "boolean" ? data : null;
  const phase = await runPaymentPhase<Record<string, unknown>>({ phase: paymentPhase(context.clock, context.deadline), rpc: context.rpc,
    request: () => call, accept, readback: call, readbackIsMutation: true,
    recover(data) {
      if (paymentConcurrencyResponse(data)) return { kind: "replay" };
      const value = accept(data);
      return value ? { kind: "resolved", value } : { kind: "stop" };
    } });
  if (phase.kind !== "resolved") return result(500, ERROR_BODY);
  const data = phase.value;
  if (data.ok !== true || data.status !== "issued" || data.delivery_authority !== "durable"
    || !isPaymentUuid(data.authorization_id)) return result(500, ERROR_BODY);
  // R3: a covered delivery always belongs to the durable path. The legacy flag
  // was validated before mutation, but can never override this admission rule.
  context.logger.info("Access Core entries issued; durable delivery required");
  return null;
}

async function mapRpcResult(
  data: unknown,
  responseCode: string,
  context: BancardConfirmExecutionContext,
): Promise<BancardConfirmResult> {
  if (!isRecord(data)) {
    context.logger.error("Unexpected Bancard confirm RPC response", {
      responseCode,
    });
    return result(500, ERROR_BODY);
  }

  const rpcResult = data as ConfirmRpcResult;
  if (rpcResult.ok === true) {
    if (!["approved", "rejected", "manual_review"].includes(rpcResult.status ?? "")) {
      context.logger.error("Unexpected Bancard confirm RPC success status", {
          responseCode,
        rpcStatus: rpcResult.status,
      });
      return result(500, ERROR_BODY);
    }

    if (rpcResult.status === "approved") {
      const issueErrorResult = await issueEntriesForApprovedPayment(
        {
          rpcResult,
              responseCode,
        },
        context,
      );

      if (issueErrorResult) {
        return issueErrorResult;
      }
    }

    context.logger.info("Bancard confirm callback processed", {
      responseCode,
      rpcStatus: rpcResult.status,
      manualReview: rpcResult.manual_review === true,
      idempotent: rpcResult.idempotent === true,
    });
    return result(200, SUCCESS_BODY);
  }

  const errorCode = readNestedErrorCode(data);
  if (rpcResult.ok === false && errorCode === "invalid_request") {
    context.logger.warn("Bancard confirm RPC rejected invalid request", {
      responseCode,
      errorCode,
    });
    return result(400, ERROR_BODY);
  }

  if (rpcResult.ok === false && errorCode === "payment_attempt_not_found") {
    context.logger.error("Critical: Bancard confirm payment_attempt_not_found", {
      responseCode,
      errorCode,
    });
    return result(409, ERROR_BODY);
  }

  context.logger.error("Bancard confirm RPC returned unexpected failure", {
    responseCode,
    errorCode,
  });
  return result(500, ERROR_BODY);
}

export async function confirmBancardAccessPayment(
  input: BancardConfirmInput,
  dependencies: BancardConfirmDependencies = {},
): Promise<BancardConfirmResult> {
  const clock = dependencies.clock ?? paymentClock;
  const deadline = clock.now() + 17_000;
  const frozenInput = freezePaymentInput(input);
  const env = dependencies.env ?? process.env;
  const callbackLogger = dependencies.logger ?? defaultLogger;
  const privateKey = getTrimmedEnv(env, "BANCARD_PRIVATE_KEY");
  const { operation } = frozenInput;

  if (!privateKey) {
    callbackLogger.error("Bancard confirm configuration is missing", {
      responseCode: operation.response_code,
    });
    return result(500, ERROR_BODY);
  }

  if (!isValidConfirmToken(frozenInput, privateKey)) {
    callbackLogger.warn("Invalid Bancard confirm token", {
      responseCode: operation.response_code,
    });
    return result(401, ERROR_BODY);
  }

  let legacyDirectEmailEnabled: boolean;
  try {
    legacyDirectEmailEnabled = loadLegacyDirectEmailEnabled(env);
  } catch (error) {
    const field =
      error instanceof AccessFulfillmentConfigError
        ? error.field
        : "ACCESS_LEGACY_DIRECT_EMAIL_ENABLED";
    callbackLogger.error(
      "Bancard confirm legacy email authority configuration is invalid",
      {
          responseCode: operation.response_code,
        errorCode: "invalid_access_fulfillment_configuration",
        field,
      },
    );
    return result(500, ERROR_BODY);
  }

  const context: BancardConfirmExecutionContext = Object.freeze({
    legacyDirectEmailEnabled, clock, deadline,
    rpc: dependencies.rpc ?? paymentRpc,
    logger: callbackLogger,
    loadLegacyEmailSender:
      dependencies.loadLegacyEmailSender ?? (async () => { throw new Error("Durable delivery required"); }),
  });

  const callbackPayload = freezePaymentInput(sanitizeBancardConfirmPayload(operation));
  const call = { name: "confirm_bancard_access_payment", args: freezePaymentInput({
    p_shop_process_id: operation.shop_process_id,
    p_amount: operation.amount,
    p_currency: operation.currency,
    p_response: operation.response,
    p_response_code: operation.response_code,
    p_response_details: operation.response_details,
    p_response_description: operation.response_description,
    p_authorization_number: operation.authorization_number,
    p_ticket_number: operation.ticket_number,
    p_callback_payload: callbackPayload,
  }) };
  const phase = await runPaymentPhase<Record<string, unknown>>({ phase: paymentPhase(clock, deadline), rpc: context.rpc,
    request: () => call,
    accept: parseConfirmResponse,
    readback: { name: "read_access_bancard_callback_state", args: freezePaymentInput({ p_provider_attempt_ref: operation.shop_process_id, p_frozen_callback: callbackPayload }) },
    recover(data) {
      const e = parsePaymentEnvelope(data, ["MATCHING_PERSISTED_OBSERVATION", "MATCHING_CURRENT_TERMINAL_STATE", "UNPROVEN", "NOT_FOUND"]);
      if (!e || !e.ok || e.provider_attempt_ref !== operation.shop_process_id) return { kind: "stop" };
      if (e.status === "MATCHING_CURRENT_TERMINAL_STATE" && isPaymentUuid(e.order_id) && isPaymentUuid(e.payment_attempt_id)) {
        // This SQL branch proves the code, amount, scope, diagnostics, order and
        // reservations. The observation-only branch does NOT prove this state.
        return { kind: "resolved", value: { ok: true, status: operation.response_code === "00" ? "approved" : "rejected",
          idempotent: true, manual_review: false, order_id: e.order_id, payment_attempt_id: e.payment_attempt_id } };
      }
      return { kind: "replay" };
    } });
  if (phase.kind !== "resolved") return result(phase.kind === "unresolved" ? 503 : 500, ERROR_BODY);
  return mapRpcResult(phase.value, operation.response_code, context);
}
