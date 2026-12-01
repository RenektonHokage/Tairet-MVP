// src/hooks/useProfileViewOnce.ts
import { useEffect } from "react";
import { useConsentState } from "@/components/prelaunch/consent";
import { trackProfileView } from "@/lib/api";

/**
 * Hook para trackear profile_view una vez por sesión y por local.
 * Acepta localId opcional para evitar errores de hooks condicionales.
 */
export function useProfileViewOnce(localId?: string) {
  const { consent } = useConsentState();
  useEffect(() => {
    if (!localId || !consent?.analytics) return;

    const key = `profile_view:${localId}`;
    try {
      const already = sessionStorage.getItem(key);
      if (!already) {
        sessionStorage.setItem(key, "1");
        trackProfileView(localId, { source: "b2c_web" });
      }
    } catch {
      // fallback si sessionStorage falla
      trackProfileView(localId, { source: "b2c_web" });
    }
  }, [localId, consent?.analytics]);
}
