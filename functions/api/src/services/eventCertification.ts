import type { Request } from "express";
import { supabase } from "./supabase";
import { certificationMerchant } from "./bancardCallbackProfile";


export interface CertificationAccess {
  uid: string;
  permitId: string;
  eventId: string;
  productId: string;
  merchant: string;
  expiresAt: number;
}

export async function certificationAccess(req: Request): Promise<CertificationAccess | undefined> {
  const merchant = certificationMerchant(process.env);
  const header = req.get("authorization");
  const match = header?.match(/^Bearer ([^\s,]+)$/i);
  if (!merchant || !match) return undefined;
  const { data: { user }, error } = await supabase.auth.getUser(match[1]);
  if (error || !user) return undefined;
  const permit = await supabase.rpc("read_event_certification_permit", { p_uid: user.id, p_merchant: merchant });
  if (permit.error) throw new Error("certification_permit_unavailable");
  const g = permit.data;
  if (!g || typeof g.permit_id !== "string" || typeof g.event_id !== "string" || typeof g.product_id !== "string") return undefined;
  const expiresAt = Date.parse(g.valid_until);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return undefined;
  return { expiresAt, uid: user.id, permitId: g.permit_id, eventId: g.event_id, productId: g.product_id, merchant };
}
