import { z } from "zod";
import { ACCESS_FULFILLMENT_RPC, parseAccessFulfillmentAuthorization, type AccessFulfillmentRpcTransport } from "./accessFulfillment";
import { canonicalizeAccessEntriesEmailEntries } from "./accessEmailMessage";
import type { AccessEmailMessageDataLoadResult } from "./accessEmailMessageData";

const uuid = z.string().uuid();
const text = z.string().min(1);
const snapshot = z.object({
  kind: z.literal("success"), orderId: uuid, authorization: z.unknown(),
  data: z.object({
    buyerEmail: text, buyerName: text, publicRef: text, sourceName: text,
    accessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    entries: z.array(z.object({
      id: uuid, orderItemId: uuid, unitIndex: z.number().int().positive(),
      ticketName: text, attendeeName: text, attendeeLastName: text, checkinToken: uuid,
    }).strict()).min(1),
  }).strict(),
}).strict();
const rejected = z.object({
  kind: z.literal("terminal_error"), errorCode: z.enum(["entry_not_deliverable", "order_invalid"]),
}).strict();

/** The order lease selects the recipient and all eligible QR material in one DB snapshot. */
export function createEventResendReader(client: AccessFulfillmentRpcTransport) {
  return async (orderId: string, requestId: string, lease: string, epoch: string, signal: AbortSignal):
    Promise<AccessEmailMessageDataLoadResult> => {
    if (signal.aborted) return { kind: "aborted", errorCode: "email_message_data_load_aborted" };
    try {
      const result = await client.rpc(ACCESS_FULFILLMENT_RPC.readResend, {
        p_order_id: orderId, p_resend_request_id: requestId, p_reconcile_lease_token: lease,
        p_reconcile_lease_epoch: epoch,
      }).abortSignal(signal);
      if (signal.aborted) return { kind: "aborted", errorCode: "email_message_data_load_aborted" };
      if (result.error) return { kind: "retryable_error", errorCode: "order_read_failed" };
      const denied = rejected.safeParse(result.data);
      if (denied.success) return denied.data;
      const read = snapshot.safeParse(result.data);
      if (!read.success || read.data.orderId !== orderId) return { kind: "terminal_error", errorCode: "order_invalid" };
      const authorization = parseAccessFulfillmentAuthorization(read.data.authorization);
      if (authorization?.source_type !== "event" || authorization.fulfillment_authorization_kind !== "APPROVED_PAYMENT") {
        return { kind: "terminal_error", errorCode: "order_invalid" };
      }
      const entries = canonicalizeAccessEntriesEmailEntries(read.data.data.entries);
      return { kind: "success", orderId, authorization, data: { ...read.data.data, entries } };
    } catch {
      return signal.aborted ? { kind: "aborted", errorCode: "email_message_data_load_aborted" }
        : { kind: "retryable_error", errorCode: "order_read_failed" };
    }
  };
}
