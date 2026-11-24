/**
 * Local EventPanel projection of the canonical API Events V1 seam.
 *
 * Next.js intentionally does not import API source. These field names,
 * discriminants, and reader methods map one-for-one to
 * functions/api/src/contracts/events-v1 without creating a runtime edge.
 */

export type EventsV1EventLifecycle =
  | "draft"
  | "published"
  | "paused"
  | "finished";
export type EventsV1PanelRole = "owner" | "staff";
export type EventsV1AuthorizationKind =
  | "APPROVED_PAYMENT"
  | "MANUAL_TRANSFER_CONFIRMED"
  | "COURTESY_AUTHORIZED";
export type EventsV1FulfillmentStatus =
  | "pending"
  | "partial"
  | "complete"
  | "manual_review";
export type EventsV1DeliveryStatus =
  | "not_started"
  | "pending"
  | "processing"
  | "sent"
  | "failed"
  | "manual_review";
export type EventsV1EntryIssueStatus = "issued" | "voided";
export type EventsV1EntryCheckinStatus = "unused" | "used";
export type EventsV1SanitizedCheckinOutcome =
  | "checked_in"
  | "already_used"
  | "too_early"
  | "expired"
  | "voided"
  | "invalid";
export type EventsV1LookupField =
  | "name"
  | "email"
  | "document"
  | "public_ref";

export interface EventsV1EventPanelContextProjection {
  readonly event: {
    readonly id: string;
    readonly slug: string;
    readonly title: string;
    readonly lifecycle: EventsV1EventLifecycle;
  };
  readonly membership: {
    readonly role: EventsV1PanelRole;
    readonly displayName: string;
  };
}

export interface EventsV1OrderProjection {
  readonly eventId: string;
  readonly publicRef: string;
  readonly holderDisplayName: string;
  readonly authorizationKind: EventsV1AuthorizationKind | null;
  readonly fulfillmentStatus: EventsV1FulfillmentStatus;
  readonly deliveryStatus: EventsV1DeliveryStatus;
  readonly entryCount: number;
}

export interface EventsV1EntryProjectionBase {
  readonly eventId: string;
  readonly entryId: string;
  readonly orderPublicRef: string;
  readonly ticketLabel: string;
  readonly holderDisplayName: string;
}

export type EventsV1EntryProjection =
  | (EventsV1EntryProjectionBase & {
      readonly issueStatus: "issued";
      readonly checkInStatus: "unused";
      readonly checkedInAt: null;
    })
  | (EventsV1EntryProjectionBase & {
      readonly issueStatus: "issued";
      readonly checkInStatus: "used";
      readonly checkedInAt: string;
    })
  | (EventsV1EntryProjectionBase & {
      readonly issueStatus: "voided";
      readonly checkInStatus: "unused";
      readonly checkedInAt: null;
    });

export type EventsV1SanitizedCheckinEntrySummary = Pick<
  EventsV1EntryProjectionBase,
  "ticketLabel" | "holderDisplayName"
>;

type EventsV1CheckedInAt = Extract<
  EventsV1EntryProjection,
  { readonly checkInStatus: "used" }
>["checkedInAt"];

export type EventsV1SanitizedCheckinResult =
  | (EventsV1SanitizedCheckinEntrySummary & {
      readonly outcome: "checked_in";
      readonly checkedInAt: EventsV1CheckedInAt;
    })
  | (EventsV1SanitizedCheckinEntrySummary & {
      readonly outcome: "already_used";
      readonly checkedInAt: EventsV1CheckedInAt;
    })
  | (EventsV1SanitizedCheckinEntrySummary & {
      readonly outcome: "too_early";
    })
  | (EventsV1SanitizedCheckinEntrySummary & {
      readonly outcome: "expired";
    })
  | (EventsV1SanitizedCheckinEntrySummary & {
      readonly outcome: "voided";
    })
  | { readonly outcome: "invalid" };

export interface EventsV1LookupQuery {
  readonly eventId: string;
  readonly field: EventsV1LookupField;
  readonly value: string;
  readonly limit: number;
  readonly cursor?: string;
}

export interface EventsV1Page<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

export type EventsV1ReadResult<T> =
  | { readonly kind: "found"; readonly value: T }
  | { readonly kind: "not_found" }
  | { readonly kind: "unavailable" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "invalid_data" };

export interface EventPanelContextReader {
  readContext(
    eventId: string,
  ): Promise<EventsV1ReadResult<EventsV1EventPanelContextProjection>>;
}

export interface EventOrderReader {
  searchOrders(
    query: EventsV1LookupQuery,
  ): Promise<EventsV1ReadResult<EventsV1Page<EventsV1OrderProjection>>>;
}

export interface EventEntryReader {
  searchEntries(
    query: EventsV1LookupQuery,
  ): Promise<EventsV1ReadResult<EventsV1Page<EventsV1EntryProjection>>>;
}
