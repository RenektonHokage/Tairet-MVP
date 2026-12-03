import { supabase } from "./supabase";
import { validateIntendedDateRange } from "./weekendWindow";

export const freePassErrors: Record<string, { status: number; code: string; error: string }> = {
  FP001: { status: 409, code: "FREE_PASS_INACTIVE", error: "El Free Pass está desactivado." },
  FP002: { status: 400, code: "FREE_PASS_TICKET", error: "La entrada elegida no corresponde al Free Pass del local." },
  FP003: { status: 400, code: "FREE_PASS_QUANTITY", error: "El Free Pass es individual. Solicitá una sola unidad." },
  FP004: { status: 400, code: "FREE_PASS_DATE", error: "Elegí una noche habilitada para el Free Pass." },
  FP005: { status: 400, code: "FREE_PASS_DOCUMENT", error: "Ingresá tu cédula para solicitar el Free Pass." },
  FP006: { status: 409, code: "FREE_PASS_DUPLICATE", error: "Ya se emitió un Free Pass para esta cédula, local y noche." },
  FP007: { status: 409, code: "FREE_PASS_SOLD_OUT", error: "El cupo de Free Pass para esta noche está agotado." },
};

export interface FreePassNight {
  ticket_id: string | null;
  is_active: boolean;
  nightly_limit: number | null;
  issued: number;
  remaining: number | null;
  valid_from: string;
  valid_to: string;
}

export function validFreePassDate(value: unknown): value is string {
  return typeof value === "string" && validateIntendedDateRange(value).ok;
}

export function getFreePassNight(localId: string, date: string, publicCatalog: boolean) {
  return supabase.rpc("club_free_pass_night", { p_local_id: localId, p_date: date, p_public: publicCatalog })
    .maybeSingle<FreePassNight>();
}
