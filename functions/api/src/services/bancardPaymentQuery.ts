import { createHash } from "node:crypto";
import { bancardQueryHttps, bancardQueryOrigins, bancardQueryPath, maxQueryResponseBytes } from "./bancardQueryHttps";
import { isDeepStrictEqual } from "node:util";
import { isPaymentUuid, paymentRpc, type PaymentRpc } from "./bancardSingleBuy";

export const BANCARD_QUERY_CRITERION = "https_correlated_v1" as const;

type Environment = keyof typeof bancardQueryOrigins;
export interface QueryTarget {
  order_id: string;
  payment_attempt_id: string;
  shop_process_id: string;
  environment: Environment;
  merchant_sha256: string;
  amount: string;
  currency: "PYG";
}
type Kind = "approval" | "decline" | "financial_mismatch" | "reference_mismatch" | "binding_mismatch"
  | "no_confirmation" | "rollback_reported" | "provider_error" | "inconclusive" | "invalid_response"
  | "unverified_token" | "http_error" | "network_error" | "timeout";
export type TokenDiagnostic = "missing" | "invalid_format" | "mismatch";
export interface QueryObservation {
  token_diagnostic?: TokenDiagnostic;
  kind: Kind;
  http: number | null;
  message_key?: string;
  shop?: string;
  amount?: string;
  currency?: string;
  response?: "S" | "N";
  code?: string;
  ticket?: string;
  authorization?: string;
}
type ReadEnv = Readonly<Record<string, string | undefined>>;
type Dependencies = {
  rpc?: PaymentRpc;
  fetch?: typeof fetch;
  env?: ReadEnv;
  observationId?: string;
  dispatchId?: string;
  onClassified?: (event: { observationId: string; criterion: typeof BANCARD_QUERY_CRITERION; observed: Kind }) => void;
  onTokenDiagnostic?: (id: string, diagnostic: TokenDiagnostic) => void;
};
const decimal = /^(?:0|[1-9][0-9]{0,12})\.[0-9]{2}$/;
const reference = /^[1-9][0-9]{0,14}$/;
const hash = /^[0-9a-f]{64}$/;
const knownErrors = new Set(["InvalidJsonError", "UnauthorizedOperationError", "ApplicationNotFoundError",
  "BuyNotFoundError", "InvalidPublicKeyError", "InvalidTokenError", "InvalidOperationError",
  "PaymentNotFoundError", "AlreadyRollbackedError"]);
const declines = new Set(["05", "12", "15", "51"]);
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function validTarget(value: unknown, order: string, attempt: string): value is QueryTarget {
  return isPaymentUuid(order) && isPaymentUuid(attempt) && object(value) && value.order_id === order && value.payment_attempt_id === attempt &&
    typeof value.shop_process_id === "string" && reference.test(value.shop_process_id) &&
    (value.environment === "staging" || value.environment === "production") &&
    typeof value.merchant_sha256 === "string" && hash.test(value.merchant_sha256) &&
    typeof value.amount === "string" && decimal.test(value.amount) && value.currency === "PYG";
}

// Preserve the JSON numeric lexeme. A rounded JS number is never financial evidence.
function decode(body: string): unknown {
  const containers: Array<Set<string> | null> = [];
  for (const match of body.matchAll(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\]]/g)) {
    const token = match[0];
    if (token === "{" || token === "[") {
      if (containers.length >= 32) throw Error("nesting");
      containers.push(token === "{" ? new Set() : null);
    } else if (token === "}" || token === "]") {
      containers.pop();
    } else if (containers.at(-1)) {
      let next = match.index! + token.length;
      while (next < body.length && /\s/.test(body[next])) next++;
      if (body[next] === ":") {
        const key: string = JSON.parse(token);
        const keys = containers.at(-1)!;
        if (keys.has(key)) throw Error("duplicate_field");
        keys.add(key);
      }
    }
  }
  return JSON.parse(body, function (key: string, value: unknown, context?: { source?: string }) {
    if (["amount", "shop_process_id", "ticket_number"].includes(key) && typeof value === "number") {
      return context?.source ?? null;
    }
    return value;
  });
}
async function boundedBody(response: Response): Promise<string> {
  if (!response.body || Number(response.headers.get("content-length")) > maxQueryResponseBytes) throw Error("body_size");
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let count = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      count += part.value.length;
      if (count > maxQueryResponseBytes) { await reader.cancel(); throw Error("body_size"); }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks));
}

function classify(raw: unknown, target: QueryTarget, http: number): QueryObservation {
  const bad = (kind: Kind): QueryObservation => ({ kind, http });
  if (!object(raw)) return bad("invalid_response");
  if (raw.messages !== undefined && !Array.isArray(raw.messages)) return bad("invalid_response");
  const messages: unknown[] = Array.isArray(raw.messages) ? raw.messages : [];
  if (messages.some(m => !object(m) || !["info", "error"].includes(String(m.level)))) return bad("invalid_response");
  if (raw.status === "error") {
    if (raw.confirmation != null) return bad("inconclusive");
    const keys = messages.filter(object).filter(m => m.level === "error").map(m => m.key);
    const key = keys.length === 1 && typeof keys[0] === "string" && knownErrors.has(keys[0]) ? keys[0] : undefined;
    const kind = key === "AlreadyRollbackedError" ? "rollback_reported" :
      key === "BuyNotFoundError" || key === "PaymentNotFoundError" ? "no_confirmation" : "provider_error";
    return { kind, http, ...(key ? { message_key: key } : {}) };
  }
  if (raw.status !== "success" || messages.some(m => object(m) && m.level === "error")) return bad("inconclusive");
  if (raw.confirmation === null) return bad("no_confirmation");
  const item = raw.confirmation;
  if (!object(item)) return bad("invalid_response");
  // vPOS documents a 32-character MD5 field. Its contents are opaque to this verifier.
  if (!Object.hasOwn(item, "token")) return { kind:"unverified_token", http, token_diagnostic:"missing" };
  if (typeof item.token !== "string" || !/^[0-9a-f]{32}$/i.test(item.token)) {
    return { kind:"unverified_token", http, token_diagnostic:"invalid_format" };
  }
  if (typeof item.shop_process_id !== "string" || !reference.test(item.shop_process_id)) return bad("invalid_response");
  if (item.shop_process_id !== target.shop_process_id) return { kind: "reference_mismatch", http, shop: item.shop_process_id };
  const { amount, currency, response, response_code: code, authorization_number: auth, ticket_number: ticket } = item;
  if (typeof amount !== "string" || !decimal.test(amount) || typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency) ||
    (response !== "S" && response !== "N") || typeof code !== "string" || !/^[0-9]{2}$/.test(code) ||
    (auth != null && auth !== "" && (typeof auth !== "string" || !/^[a-z0-9]{1,6}$/i.test(auth))) ||
    (ticket != null && ticket !== "" && (typeof ticket !== "string" || !reference.test(ticket)))) return bad("invalid_response");
  const fields = { http, shop: item.shop_process_id, amount, currency, response, code,
    ...(typeof auth === "string" && auth ? { authorization: auth } : {}),
    ...(typeof ticket === "string" && ticket ? { ticket } : {}) } as const;
  if ((code === "00" && response !== "S") || (code !== "00" && !declines.has(code))) return { ...fields, kind: "inconclusive" };
  if (code === "00" && (!fields.ticket || !fields.authorization)) return { ...fields, kind: "inconclusive" };
  if (amount !== target.amount || currency !== target.currency) return { ...fields, kind: "financial_mismatch" };
  return { ...fields, kind: code === "00" ? "approval" : "decline" };
}

export async function queryExistingBancardPayment(
  target: QueryTarget, env: ReadEnv, transport: typeof fetch,
): Promise<QueryObservation> {
  const publicKey = env.BANCARD_PUBLIC_KEY?.trim(), privateKey = env.BANCARD_PRIVATE_KEY?.trim();
  const origin = bancardQueryOrigins[target.environment], timeout = env.BANCARD_HTTP_TIMEOUT_MS?.trim();
  if (!validTarget(target, target.order_id, target.payment_attempt_id) || !publicKey || !privateKey ||
    env.BANCARD_ENVIRONMENT?.trim() !== target.environment || env.BANCARD_BASE_URL?.trim().replace(/\/$/, "") !== origin ||
    createHash("sha256").update(publicKey).digest("hex") !== target.merchant_sha256 ||
    env.NODE_TLS_REJECT_UNAUTHORIZED === "0" || (timeout && !/^[1-9][0-9]{0,5}$/.test(timeout))) {
    return { kind: "binding_mismatch", http: null };
  }
  const token = createHash("md5").update(privateKey + target.shop_process_id + "get_confirmation").digest("hex");
  const signal = AbortSignal.timeout(Math.min(30000, Number(timeout || 15000)));
  let http: number | null = null;
  try {
    const response = await transport(origin + bancardQueryPath, {
      method: "POST", redirect: "error", credentials: "omit", signal,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ public_key: publicKey, operation: { token, shop_process_id: target.shop_process_id } }),
    });
    http = response.status;
    if (!response.ok || response.redirected) { await response.body?.cancel(); return { kind: "http_error", http }; }
    const body = await boundedBody(response);
    if (signal.aborted) return { kind: "timeout", http };
    return classify(decode(body), target, http);
  } catch {
    return { kind: signal.aborted ? "timeout" : http === null ? "network_error" : "invalid_response", http };
  }
}

export type QueryResult =
  | { status: "unknown_after_write" | "observation_unavailable" | "observation_not_persisted" | "invalid_subject"; observationId?: string; tokenDiagnostic?: TokenDiagnostic }
  | { status: "recorded"; observationId: string; observed: Kind; financial: string; replay: boolean; tokenDiagnostic?: TokenDiagnostic };

function safeDiagnostic(value: unknown): value is TokenDiagnostic {
  return value === "missing" || value === "invalid_format" || value === "mismatch";
}

function recorded(value: unknown, order: string, attempt: string, id: string,
  expected?: { target: QueryTarget; observation: QueryObservation }): QueryResult | null {
  if (!object(value) || value.source !== "query" || value.observation_id !== id ||
      !validTarget(value.target,order,attempt) || !object(value.observation) ||
      (expected && (!isDeepStrictEqual(value.target,expected.target) || !isDeepStrictEqual(value.observation,expected.observation))) ||
      typeof value.replay !== "boolean" || typeof value.financial !== "string" ||
      !["approved","rejected","manual_review","unchanged","canonical_error"].includes(value.financial)) return null;
  const kind = value.observation.kind;
  if (typeof kind !== "string" || !["approval","decline","financial_mismatch","reference_mismatch","binding_mismatch","no_confirmation",
    "rollback_reported","provider_error","inconclusive","invalid_response","unverified_token","http_error","network_error","timeout"].includes(kind)) return null;
  if ((value.financial === "approved" && kind !== "approval") || (value.financial === "rejected" && kind !== "decline")) return null;
  const detail = value.observation.token_diagnostic;
  if (detail !== undefined && (kind !== "unverified_token" || !safeDiagnostic(detail))) return null;
  return {status:"recorded",observationId:id,observed:kind as Kind,financial:value.financial,replay:value.replay,
    ...(safeDiagnostic(detail) ? {tokenDiagnostic:detail} : {})};
}

// Recovery uses only the UUID-scoped SELECT RPC. An absent observation is a possible outcome after a spent launch.
export async function readBancardQueryObservation(order: string, attempt: string, id: string, rpc: PaymentRpc = paymentRpc): Promise<QueryResult> {
  return readObservation(order,attempt,id,rpc);
}
async function readObservation(order: string, attempt: string, id: string, rpc: PaymentRpc,
  expected?: { target: QueryTarget; observation: QueryObservation }): Promise<QueryResult> {
  if (![order,attempt,id].every(isPaymentUuid)) return {status:"invalid_subject"};
  try {
    const r = await rpc("read_access_bancard_query_observation",
      {p_order_id:order,p_payment_attempt_id:attempt,p_observation_id:id},AbortSignal.timeout(15000));
    if (!r.error && r.data === null) return {status:"observation_not_persisted",observationId:id};
    if (!r.error) {
      const saved = recorded(r.data,order,attempt,id,expected);
      if (saved) return saved;
    }
  } catch { /* No uncertain read can grant another launch. */ }
  return {status:"observation_unavailable",observationId:id};
}

export interface ConsumedQueryDispatch {
  state: "consumed";
  target: QueryTarget;
  observation_id: string;
  dispatch_id: string;
  handoff: string;
  start_before: string;
}
export function validConsumedDispatch(v: unknown, order: string, attempt: string, id: string, dispatch: string): v is ConsumedQueryDispatch {
  return object(v) && v.state==="consumed" && isPaymentUuid(id) && v.observation_id===id &&
    isPaymentUuid(dispatch) && v.dispatch_id===dispatch && isPaymentUuid(v.handoff) && validTarget(v.target,order,attempt) &&
    typeof v.start_before==="string" && Number.isFinite(Date.parse(v.start_before));
}

// The sender is entered only from the winner's live handoff. No process can recreate that handoff by reading the journal.
export async function runConsumedBancardQuery(grant: ConsumedQueryDispatch, deps: Dependencies = {}): Promise<QueryResult> {
  const {target,observation_id:id} = grant;
  const rpc = deps.rpc ?? paymentRpc;
  const read=()=>readBancardQueryObservation(target.order_id,target.payment_attempt_id,id,rpc);
  if (Date.now() >= Date.parse(grant.start_before)) return read();
  try {
    const entry=await rpc("begin_access_bancard_query_http",{p_order_id:target.order_id,p_payment_attempt_id:target.payment_attempt_id,
      p_observation_id:id,p_dispatch_id:grant.dispatch_id,p_handoff:grant.handoff},AbortSignal.timeout(15000));
    const ack=entry.data;
    if (entry.error || !object(ack) || ack.state!=="sender_entered" || ack.observation_id!==id ||
      ack.dispatch_id!==grant.dispatch_id || !isDeepStrictEqual(ack.target,target) || Date.now()>=Date.parse(grant.start_before)) return read();
  } catch { return read(); }
  const observation = await queryExistingBancardPayment(target,deps.env ?? process.env,deps.fetch ?? bancardQueryHttps);
  // This event identifies the fresh classification. A later UUID read must never relabel an old observation.
  try {
    deps.onClassified?.({observationId:id, criterion:BANCARD_QUERY_CRITERION, observed:observation.kind});
  } catch { /* A telemetry failure must not discard an observed bank fact. */ }
  const diagnostic = observation.token_diagnostic;
  if (diagnostic) {
    try { deps.onTokenDiagnostic?.(id,diagnostic); } catch { /* The safe observation still goes to its normal journal. */ }
  }
  try {
    const r = await rpc("record_access_bancard_query_observation",{p_order_id:target.order_id,p_payment_attempt_id:target.payment_attempt_id,
      p_observation_id:id,p_target:target,p_observation:observation},AbortSignal.timeout(15000));
    const result = r.error ? null : recorded(r.data,target.order_id,target.payment_attempt_id,id,{target,observation});
    if (result) return result;
  } catch { /* A lost acknowledgement is recovered strictly by readback. */ }
  const recovered = await readObservation(target.order_id,target.payment_attempt_id,id,rpc,{target,observation});
  if (recovered.status==="recorded") return recovered;
  return {status:"unknown_after_write",observationId:id,...(diagnostic?{tokenDiagnostic:diagnostic}:{})};
}

export async function reconcileExistingBancardPayment(order: string, attempt: string, deps: Dependencies = {},
  start?: (grant: ConsumedQueryDispatch) => Promise<QueryResult>): Promise<QueryResult> {
  const id=deps.observationId, dispatch=deps.dispatchId, rpc=deps.rpc ?? paymentRpc;
  if (!isPaymentUuid(order) || !isPaymentUuid(attempt) || !isPaymentUuid(id) ||
      (dispatch !== undefined && !isPaymentUuid(dispatch))) return {status:"invalid_subject"};
  const read=()=>readBancardQueryObservation(order,attempt,id,rpc);
  if (!dispatch) return read();
  try {
    const key={p_order_id:order,p_payment_attempt_id:attempt,p_observation_id:id,p_dispatch_id:dispatch};
    const status=await rpc("read_access_bancard_query_dispatch_ready",key,AbortSignal.timeout(15000));
    if (status.error || !object(status.data) || status.data.state!=="available" || status.data.observation_id!==id) return read();
    const r=await rpc("consume_access_bancard_query_dispatch",key,AbortSignal.timeout(15000));
    if (!r.error && validConsumedDispatch(r.data,order,attempt,id,dispatch) && Date.now()<Date.parse(r.data.start_before)) {
      // This successful RPC transaction is the only permission to start; never retry start or consumption.
      return await (start ? start(r.data) : runConsumedBancardQuery(r.data,deps));
    }
  } catch { /* Crash at start, ambiguous consumption or child exit: read this UUID only. */ }
  return read();
}
