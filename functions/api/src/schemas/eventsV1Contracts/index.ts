import { z } from "zod";

import {
  EVENTS_V1_AUTHORIZATION_KINDS,
  EVENTS_V1_DELIVERY_STATUSES,
  EVENTS_V1_EVENT_LIFECYCLES,
  EVENTS_V1_FULFILLMENT_STATUSES,
  EVENTS_V1_LOOKUP_FIELDS,
  EVENTS_V1_PANEL_ROLES,
  EVENTS_V1_PRODUCT_AVAILABILITIES,
  type EventsV1EntryProjection,
  type EventsV1EventPanelContextProjection,
  type EventsV1LookupQuery,
  type EventsV1Money,
  type EventsV1OrderProjection,
  type EventsV1PublicEventProductProjection,
  type EventsV1PublicEventProjection,
  type EventsV1SanitizedCheckinResult,
} from "../../contracts/events-v1";

const opaqueIdSchema = z.string().trim().min(1).max(128);
const displayLabelSchema = z.string().trim().min(1).max(160);
const isoDateTimeSchema = z.string().datetime({ offset: true });
const isoNumericOffsetSuffixPattern = /[+-](\d{2}):?(\d{2})$/;

function hasValidIsoNumericOffset(value: string): boolean {
  if (value.endsWith("Z")) return true;

  const offset = isoNumericOffsetSuffixPattern.exec(value);
  if (!offset) return false;

  const offsetHours = Number(offset[1]);
  const offsetMinutes = Number(offset[2]);
  return offsetHours <= 23 && offsetMinutes <= 59;
}

const eventsV1CheckinTimestampSchema = isoDateTimeSchema.refine(
  hasValidIsoNumericOffset,
  "invalid_datetime_offset",
);

export const eventsV1MoneySchema: z.ZodType<EventsV1Money> = z
  .object({
    amountMinor: z.number().int().nonnegative().safe(),
    currency: z.literal("PYG"),
  })
  .strict();

export const eventsV1PublicEventProductProjectionSchema: z.ZodType<EventsV1PublicEventProductProjection> =
  z
    .object({
      id: opaqueIdSchema,
      eventProductCode: opaqueIdSchema,
      commercialBatchCode: opaqueIdSchema,
      displayName: displayLabelSchema,
      price: eventsV1MoneySchema,
      entriesPerUnit: z.number().int().min(1).max(100),
      availability: z.enum(EVENTS_V1_PRODUCT_AVAILABILITIES),
    })
    .strict();

export const eventsV1PublicEventProjectionSchema: z.ZodType<EventsV1PublicEventProjection> =
  z
    .object({
      id: opaqueIdSchema,
      slug: z
        .string()
        .trim()
        .min(1)
        .max(120)
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
      title: displayLabelSchema,
      lifecycle: z.literal("published"),
      organizerName: displayLabelSchema,
      venueName: displayLabelSchema,
      locationLabel: displayLabelSchema,
      startAt: isoDateTimeSchema,
      timeZone: z.string().trim().min(1).max(80),
      description: z.string().trim().min(1).max(4_000).nullable(),
      imageUrl: z.string().url().max(2_000).nullable(),
      policy: z
        .object({
          agePolicyLabel: z.string().trim().min(1).max(160).nullable(),
        })
        .strict(),
      products: z
        .array(eventsV1PublicEventProductProjectionSchema)
        .min(1)
        .max(100),
    })
    .strict();

export const eventsV1EventPanelContextProjectionSchema: z.ZodType<EventsV1EventPanelContextProjection> =
  z
    .object({
      event: z
        .object({
          id: opaqueIdSchema,
          slug: z.string().trim().min(1).max(120),
          title: displayLabelSchema,
          lifecycle: z.enum(EVENTS_V1_EVENT_LIFECYCLES),
        })
        .strict(),
      membership: z
        .object({
          role: z.enum(EVENTS_V1_PANEL_ROLES),
          displayName: displayLabelSchema,
        })
        .strict(),
    })
    .strict();

export const eventsV1OrderProjectionSchema: z.ZodType<EventsV1OrderProjection> =
  z
    .object({
      eventId: opaqueIdSchema,
      publicRef: z.string().trim().min(1).max(64),
      holderDisplayName: displayLabelSchema,
      authorizationKind: z.enum(EVENTS_V1_AUTHORIZATION_KINDS).nullable(),
      fulfillmentStatus: z.enum(EVENTS_V1_FULFILLMENT_STATUSES),
      deliveryStatus: z.enum(EVENTS_V1_DELIVERY_STATUSES),
      entryCount: z.number().int().nonnegative().safe(),
    })
    .strict();

const eventsV1EntryProjectionBaseShape = {
  eventId: opaqueIdSchema,
  entryId: opaqueIdSchema,
  orderPublicRef: z.string().trim().min(1).max(64),
  ticketLabel: displayLabelSchema,
  holderDisplayName: displayLabelSchema,
} as const;

export const eventsV1EntryProjectionSchema: z.ZodType<EventsV1EntryProjection> =
  z.union([
    z
      .object({
        ...eventsV1EntryProjectionBaseShape,
        issueStatus: z.literal("issued"),
        checkInStatus: z.literal("unused"),
        checkedInAt: z.null(),
      })
      .strict(),
    z
      .object({
        ...eventsV1EntryProjectionBaseShape,
        issueStatus: z.literal("issued"),
        checkInStatus: z.literal("used"),
        checkedInAt: isoDateTimeSchema,
      })
      .strict(),
    z
      .object({
        ...eventsV1EntryProjectionBaseShape,
        issueStatus: z.literal("voided"),
        checkInStatus: z.literal("unused"),
        checkedInAt: z.null(),
      })
      .strict(),
  ]);

const eventsV1SanitizedCheckinEntrySummaryShape = {
  ticketLabel: displayLabelSchema,
  holderDisplayName: displayLabelSchema,
} as const;

export const eventsV1SanitizedCheckinResultSchema: z.ZodType<EventsV1SanitizedCheckinResult> =
  z.discriminatedUnion("outcome", [
    z
      .object({
        outcome: z.literal("checked_in"),
        ...eventsV1SanitizedCheckinEntrySummaryShape,
        checkedInAt: eventsV1CheckinTimestampSchema,
      })
      .strict(),
    z
      .object({
        outcome: z.literal("already_used"),
        ...eventsV1SanitizedCheckinEntrySummaryShape,
        checkedInAt: eventsV1CheckinTimestampSchema,
      })
      .strict(),
    z
      .object({
        outcome: z.literal("too_early"),
        ...eventsV1SanitizedCheckinEntrySummaryShape,
      })
      .strict(),
    z
      .object({
        outcome: z.literal("expired"),
        ...eventsV1SanitizedCheckinEntrySummaryShape,
      })
      .strict(),
    z
      .object({
        outcome: z.literal("voided"),
        ...eventsV1SanitizedCheckinEntrySummaryShape,
      })
      .strict(),
    z.object({ outcome: z.literal("invalid") }).strict(),
  ]);

export const eventsV1LookupQuerySchema: z.ZodType<EventsV1LookupQuery> = z
  .object({
    eventId: opaqueIdSchema,
    field: z.enum(EVENTS_V1_LOOKUP_FIELDS),
    value: z.string().trim().min(1).max(160),
    limit: z.number().int().min(1).max(100),
    cursor: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

export const eventsV1PageSchema = <T extends z.ZodTypeAny>(itemSchema: T) =>
  z
    .object({
      items: z.array(itemSchema).max(100),
      nextCursor: z.string().min(1).max(200).nullable(),
    })
    .strict();
