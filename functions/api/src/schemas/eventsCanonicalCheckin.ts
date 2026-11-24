import { z } from "zod";
import { eventsV1SanitizedCheckinResultSchema } from "./eventsV1Contracts";

export const eventsCanonicalQrRequestSchema = z.object({ token: z.string().uuid() }).strict();
export const eventsCanonicalManualRequestSchema = z.object({ entryId: z.string().uuid() }).strict();

// Integration envelope; the accepted sanitized Stage A result remains unchanged.
export const eventsCanonicalCheckinResponseSchema = z.object({
  result: eventsV1SanitizedCheckinResultSchema,
  entryId: z.string().uuid().nullable(),
  firstUseMethod: z.enum(["qr", "manual"]).nullable(),
}).strict().superRefine((value, ctx) => {
  const used = value.result.outcome === "checked_in" || value.result.outcome === "already_used";
  if ((used && value.firstUseMethod === null) || (!used && value.firstUseMethod !== null)
    || (value.result.outcome === "invalid" ? value.entryId !== null : value.entryId === null)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "invalid_first_use_envelope" });
  }
});
export type EventsCanonicalCheckinResponse = z.infer<typeof eventsCanonicalCheckinResponseSchema>;
