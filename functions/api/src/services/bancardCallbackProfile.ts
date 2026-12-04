// Product verifier for a bounded cutover: a deployment is bound to one bank profile.
import { createHash } from "node:crypto";

type Env = Readonly<Record<string, string | undefined>>;
type Call = { name: string; parameters: Record<string, unknown> };

const origins = { staging: "https://vpos.infonet.com.py:8888", production: "https://vpos.infonet.com.py" } as const;

function readProfile(env: Env) {
  const mode = env.BANCARD_CALLBACK_PROFILE;
  if (mode !== "historical_staging" && mode !== "commercial_production") return null;
  const environment = mode === "historical_staging" ? "staging" : "production";
  const publicKey = env.BANCARD_PUBLIC_KEY?.trim();
  const privateKey = env.BANCARD_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey || publicKey === privateKey || env.BANCARD_ENVIRONMENT !== environment
      || env.BANCARD_BASE_URL?.trim().replace(/\/$/, "") !== origins[environment]) return null;
  return { environment, publicKey };
}

export function certificationMerchant(env: Env): string | undefined {
  if (env.EVENTS_CERTIFICATION_ENABLED !== "true") return undefined;
  const profile = readProfile(env);
  return profile?.environment === "staging" ? createHash("sha256").update(profile.publicKey).digest("hex") : undefined;
}

export function permitsNewBancardCheckout(env: Env): boolean {
  return env.BANCARD_CALLBACK_PROFILE === undefined || readProfile(env)?.environment === "production";
}

// The existing handler has already verified the signature with this process's private key.
// Both confirmation and its readback must prove the original dispatch in one transaction.
export function bindBancardCallbackCall(name: string, parameters: Record<string, unknown>, env: Env): Call | null {
  if (env.BANCARD_CALLBACK_PROFILE === undefined
      || (name !== "confirm_bancard_access_payment" && name !== "read_access_bancard_callback_state")) {
    return { name, parameters };
  }
  const profile = readProfile(env);
  if (!profile) return null;
  const readback = name === "read_access_bancard_callback_state";
  const callback = readback ? parameters.p_frozen_callback : parameters.p_callback_payload;
  const reference = readback ? parameters.p_provider_attempt_ref : parameters.p_shop_process_id;
  if (!callback || typeof callback !== "object" || Array.isArray(callback)
      || typeof reference !== "string" || !reference
      || (callback as Record<string, unknown>).shop_process_id !== reference) return null;
  return {
    name: "process_bound_access_bancard_callback",
    parameters: {
      p_environment: profile.environment,
      p_merchant_sha256: createHash("sha256").update(profile.publicKey, "utf8").digest("hex"),
      p_callback: callback,
      p_readback: readback,
    },
  };
}
