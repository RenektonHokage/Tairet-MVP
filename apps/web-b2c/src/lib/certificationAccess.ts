import { createContext, useContext } from "react";
import { getApiBase } from "./api";

export const certificationSlug = "certificacion-pago-ocasional";
export const CertificationSession = createContext<{ token: string; storageScope: string } | null>(null);
export const useCertificationSession = () => useContext(CertificationSession);

function trustedBase(raw: string): URL {
  const u = new URL(raw, window.location.origin);
  const local = u.hostname === "127.0.0.1" && window.location.hostname === "127.0.0.1";
  if (!(u.protocol === "https:" || (local && u.protocol === "http:")) || u.username || u.password || u.search || u.hash)
    throw new Error("Invalid certification origin");
  return u;
}

export function certificationFetch(path: string, token: string, init: RequestInit) {
  const allowed = ["/events/catalog/" + certificationSlug, "/events/catalog/" + certificationSlug + "?view=profile",
    "/payments/access/bancard/single-buy"];
  if (!allowed.includes(path)) throw new Error("Invalid certification request");
  const base = trustedBase(getApiBase()).href.replace(/\/$/, "");
  const headers = new Headers(init.headers);
  headers.set("Authorization", "Bearer " + token);
  return fetch(base + path, { ...init, headers, redirect: "error", credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer" });
}

export function configuredCertificationAuth() {
  const raw = import.meta.env.VITE_EVENTS_CERT_AUTH_URL;
  const key = import.meta.env.VITE_EVENTS_CERT_AUTH_PUBLIC_KEY;
  if (!raw || !key) return null;
  const u = trustedBase(raw);
  if (key.startsWith("sb_publishable_")) return { url: u.href.replace(/\/$/, ""), key };
  try {
    const payload = JSON.parse(atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (payload.role === "anon") return { url: u.href.replace(/\/$/, ""), key };
  } catch { /* Ignore an unusable public configuration. */ }
  return null;
}

export async function signInForCertification(email: string, password: string): Promise<string> {
  const auth = configuredCertificationAuth();
  if (!auth) throw new Error("Certification unavailable");
  const response = await fetch(auth.url + "/auth/v1/token?grant_type=password", {
    method: "POST", headers: { "Content-Type": "application/json", apikey: auth.key },
    body: JSON.stringify({ email, password }), redirect: "error", credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer",
  });
  if (!response.ok) throw new Error("Invalid session");
  const session = await response.json();
  if (typeof session.access_token !== "string" || !session.access_token) throw new Error("Invalid session");
  return session.access_token;
}
