import type { AccessBancardSingleBuyRequest, AccessBancardSingleBuySuccess } from "./accessPayments";
import type { AccessPublicStatusFetchResult, AccessPublicStatusOrder } from "./accessPublicStatus";

export type EventCheckoutRequest = Extract<AccessBancardSingleBuyRequest, { source_type: "event" }>;
export type EventCheckoutAttempt = { request: EventCheckoutRequest; response?: AccessBancardSingleBuySuccess };
export type DefinitiveCheckoutClosure = "delivered" | "never_dispatched";
type StoragePort = Pick<Storage, "getItem" | "setItem">;
export interface EventCheckoutSessionState {
  attempt: EventCheckoutAttempt | null;
  previousRef: string | null;
  busy: boolean;
  checking: boolean;
  closure: DefinitiveCheckoutClosure | null;
  error: string;
  blocked: boolean;
}
export interface EventCheckoutSessionDependencies {
  create(request: EventCheckoutRequest): Promise<AccessBancardSingleBuySuccess>;
  readStatus(ref: string, signal: AbortSignal): Promise<AccessPublicStatusFetchResult>;
  describeError(error: unknown): { message: string; definitiveNoDispatch: boolean };
}

// A public "expired"/"cancelled"/not_found, polling stop, timeout or manual review
// is NOT proof of absence of a possible payment. Only the successful, complete
// delivery tuple is a conclusive successful end of this UI composition.
export function completedEventCheckout(order: AccessPublicStatusOrder): boolean {
  return order.source_type === "event" && order.status === "paid"
    && order.fulfillment.status === "issued" && order.email.status === "sent";
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function storedAttempt(value: unknown, eventId: string): value is EventCheckoutAttempt {
  if (!record(value) || !record(value.request)) return false;
  const r = value.request;
  const buyer = r.buyer;
  if (r.source_type !== "event" || r.event_id !== eventId || r.local_id !== null
    || typeof r.idempotency_key !== "string" || r.idempotency_key.length < 8
    || typeof r.access_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.access_date)
    || !record(buyer) || !["name", "last_name", "email", "phone", "document"].every(k => typeof buyer[k] === "string")
    || !Array.isArray(r.items) || r.items.length === 0
    || !r.items.every(i => record(i) && typeof i.access_ticket_type_id === "string" && Number.isInteger(i.quantity))) return false;
  if (value.response !== undefined) {
    const s = value.response;
    if (!record(s) || s.ok !== true || typeof s.public_ref !== "string" || !/^acc_[0-9a-f]{32}$/.test(s.public_ref)
      || typeof s.process_id !== "string" || typeof s.amount_gs !== "number" || s.currency !== "PYG"
      || !record(s.iframe) || typeof s.iframe.process_id !== "string" || typeof s.iframe.public_key !== "string") return false;
  }
  return true;
}

export class EventsCheckoutSession {
  private state: EventCheckoutSessionState;
  private revision = 0;
  private listeners = new Set<() => void>();
  private query: AbortController | null = null;
  readonly key: string;
  readonly eventId: string;
  private storage: StoragePort;
  private dependencies: EventCheckoutSessionDependencies;

  constructor(eventId: string, storage: StoragePort, dependencies: EventCheckoutSessionDependencies, privateScope?: string) {
    this.eventId = eventId;
    this.storage = storage;
    this.dependencies = dependencies;
    this.key = "events-checkout-v1:" + eventId + (privateScope ? ":" + privateScope : "");
    this.state = { attempt: null, previousRef: null, busy: false, checking: false, closure: null, error: "", blocked: false };
    try {
      const raw = this.storage.getItem(this.key);
      if (raw !== null) {
        const value: unknown = JSON.parse(raw);
        // Read R1 without changing any request field or its key/hash identity.
        if (storedAttempt(value, eventId)) this.state.attempt = value;
        else if (record(value) && value.version === 2 && (value.attempt === null || storedAttempt(value.attempt, eventId))
          && (value.previousRef === null || (typeof value.previousRef === "string" && /^acc_[0-9a-f]{32}$/.test(value.previousRef)))) {
          this.state.attempt = value.attempt as EventCheckoutAttempt | null;
          this.state.previousRef = value.previousRef as string | null;
        } else throw new Error("invalid_saved_attempt");
      }
    } catch {
      this.state = { ...this.state, blocked: true, error: "Hay un intento guardado que no podemos recuperar. No iniciaremos otro automáticamente." };
    }
  }
  getSnapshot = (): EventCheckoutSessionState => this.state;
  subscribe = (listener: () => void): (() => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  private publish(next: EventCheckoutSessionState, persist = false) {
    if (persist) this.storage.setItem(this.key, JSON.stringify({ version: 2, attempt: next.attempt, previousRef: next.previousRef }));
    this.state = next;
    for (const listener of this.listeners) listener();
  }
  private current(revision: number, requestKey: string): boolean {
    if (revision !== this.revision || this.state.attempt?.request.idempotency_key !== requestKey) return false;
    try {
      const saved = JSON.parse(this.storage.getItem(this.key) ?? "null");
      const attempt = saved?.version === 2 ? saved.attempt : saved;
      return attempt?.request?.idempotency_key === requestKey;
    } catch { return false; }
  }
  async start(request: EventCheckoutRequest): Promise<boolean> {
    if (this.state.blocked || this.state.busy || request.event_id !== this.eventId
      || (this.state.attempt && this.state.attempt.request.idempotency_key !== request.idempotency_key)) return false;
    const revision = ++this.revision;
    this.query?.abort();
    try {
      this.publish({ ...this.state, attempt: { request }, busy: true, checking: false, closure: null, error: "" }, true);
    } catch {
      this.publish({ ...this.state, error: "No pudimos guardar la identidad del intento. No se envió un checkout." });
      return false;
    }
    try {
      const response = await this.dependencies.create(request);
      if (!this.current(revision, request.idempotency_key)) return false;
      this.publish({ ...this.state, attempt: { request, response }, busy: false }, true);
      return true;
    } catch (error) {
      if (!this.current(revision, request.idempotency_key)) return false;
      const described = this.dependencies.describeError(error);
      this.publish({ ...this.state, busy: false, error: described.message,
        closure: described.definitiveNoDispatch ? "never_dispatched" : null });
      return false;
    }
  }
  async checkStatus(): Promise<void> {
    const attempt = this.state.attempt;
    if (!attempt?.response || this.state.busy || this.state.blocked) return;
    const revision = ++this.revision, key = attempt.request.idempotency_key;
    this.query?.abort(); const controller = new AbortController(); this.query = controller;
    this.publish({ ...this.state, checking: true, closure: null, error: "" });
    try {
      const result = await this.dependencies.readStatus(attempt.response.public_ref, controller.signal);
      if (!this.current(revision, key)) return;
      const closed = result.kind === "found" && result.order.ref === attempt.response.public_ref && completedEventCheckout(result.order);
      this.publish({ ...this.state, checking: false, closure: closed ? "delivered" : null,
        error: closed ? "" : "El estado consultado no acredita un cierre definitivo. Conservamos este intento y su recuperación." });
    } catch {
      if (this.current(revision, key)) this.publish({ ...this.state, checking: false, closure: null,
        error: "No pudimos acreditar el cierre. Conservamos el mismo intento; consultá su estado o reintentá más tarde." });
    }
  }
  beginNewSelection(): boolean {
    if (!this.state.attempt || !this.state.closure || this.state.busy || this.state.checking || this.state.blocked) return false;
    const previousRef = this.state.attempt.response?.public_ref ?? this.state.previousRef;
    try {
      ++this.revision; this.query?.abort();
      // Drop old beneficiary/request/iframe data. Keep only the previous reference.
      this.publish({ attempt: null, previousRef, busy: false, checking: false, closure: null, error: "", blocked: false }, true);
      return true; // The next key is generated only when the new form is submitted.
    } catch {
      this.publish({ ...this.state, error: "No pudimos cerrar la composición anterior. Conservamos su referencia." });
      return false;
    }
  }
  dispose() { ++this.revision; this.query?.abort(); }
}
