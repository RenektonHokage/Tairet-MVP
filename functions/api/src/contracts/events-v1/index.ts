/**
 * Canonical Stage-A read contracts for Events V1.
 *
 * These projections describe semantic boundaries only. They do not identify
 * database tables, instantiate runtime clients, or grant payment authority.
 */

export const EVENTS_V1_EVENT_LIFECYCLES = [
  "draft",
  "published",
  "paused",
  "finished",
] as const;

export const EVENTS_V1_PANEL_ROLES = ["owner", "staff"] as const;

export const EVENTS_V1_PRODUCT_AVAILABILITIES = [
  "available",
  "not_started",
  "sold_out",
  "unavailable",
] as const;

export const EVENTS_V1_AUTHORIZATION_KINDS = [
  "APPROVED_PAYMENT",
  "MANUAL_TRANSFER_CONFIRMED",
  "COURTESY_AUTHORIZED",
] as const;

export const EVENTS_V1_FULFILLMENT_STATUSES = [
  "pending",
  "partial",
  "complete",
  "manual_review",
] as const;

export const EVENTS_V1_DELIVERY_STATUSES = [
  "not_started",
  "pending",
  "processing",
  "sent",
  "failed",
  "manual_review",
] as const;

export const EVENTS_V1_ENTRY_ISSUE_STATUSES = ["issued", "voided"] as const;
export const EVENTS_V1_ENTRY_CHECKIN_STATUSES = ["unused", "used"] as const;

export const EVENTS_V1_SANITIZED_CHECKIN_OUTCOMES = [
  "checked_in",
  "already_used",
  "too_early",
  "expired",
  "voided",
  "invalid",
] as const;

export const EVENTS_V1_LOOKUP_FIELDS = [
  "name",
  "email",
  "document",
  "public_ref",
] as const;

export type EventsV1EventLifecycle =
  (typeof EVENTS_V1_EVENT_LIFECYCLES)[number];
export type EventsV1PanelRole = (typeof EVENTS_V1_PANEL_ROLES)[number];
export type EventsV1ProductAvailability =
  (typeof EVENTS_V1_PRODUCT_AVAILABILITIES)[number];
export type EventsV1AuthorizationKind =
  (typeof EVENTS_V1_AUTHORIZATION_KINDS)[number];
export type EventsV1FulfillmentStatus =
  (typeof EVENTS_V1_FULFILLMENT_STATUSES)[number];
export type EventsV1DeliveryStatus =
  (typeof EVENTS_V1_DELIVERY_STATUSES)[number];
export type EventsV1EntryIssueStatus =
  (typeof EVENTS_V1_ENTRY_ISSUE_STATUSES)[number];
export type EventsV1EntryCheckinStatus =
  (typeof EVENTS_V1_ENTRY_CHECKIN_STATUSES)[number];
export type EventsV1SanitizedCheckinOutcome =
  (typeof EVENTS_V1_SANITIZED_CHECKIN_OUTCOMES)[number];
export type EventsV1LookupField = (typeof EVENTS_V1_LOOKUP_FIELDS)[number];

export interface EventsV1Money {
  readonly amountMinor: number;
  readonly currency: "PYG";
}

export interface EventsV1PublicEventPolicy {
  readonly agePolicyLabel: string | null;
}

export interface EventsV1PublicEventProductProjection {
  readonly id: string;
  readonly eventProductCode: string;
  readonly commercialBatchCode: string;
  readonly displayName: string;
  readonly price: EventsV1Money;
  readonly entriesPerUnit: number;
  readonly availability: EventsV1ProductAvailability;
}

export interface EventsV1PublicEventProjection {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly lifecycle: "published";
  readonly organizerName: string;
  readonly venueName: string;
  readonly locationLabel: string;
  readonly startAt: string;
  readonly timeZone: string;
  readonly description: string | null;
  readonly imageUrl: string | null;
  readonly policy: EventsV1PublicEventPolicy;
  readonly products: readonly EventsV1PublicEventProductProjection[];
}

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

export interface PublicEventsReader {
  readPublishedBySlug(
    slug: string,
  ): Promise<EventsV1ReadResult<EventsV1PublicEventProjection>>;
}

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
