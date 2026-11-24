/**
 * Local B2C projection of the canonical API Events V1 seam.
 *
 * The Vite application intentionally does not import API source. Field names,
 * discriminants, and reader semantics stay aligned with
 * functions/api/src/contracts/events-v1.
 */

export interface EventsV1Money {
  readonly amountMinor: number;
  readonly currency: "PYG";
}

export type EventsV1ProductAvailability =
  | "available"
  | "not_started"
  | "sold_out"
  | "unavailable";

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
  readonly policy: {
    readonly agePolicyLabel: string | null;
  };
  readonly products: readonly EventsV1PublicEventProductProjection[];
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
