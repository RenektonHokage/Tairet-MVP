import type { RequestHandler } from "express";
import type { SupabaseClient } from "@supabase/supabase-js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PanelLoginClient = Pick<SupabaseClient, "auth" | "from">;

/** Read-only destination lookup; access remains checked by each panel's middleware. */
export function createPanelLoginDestinationHandler(client: PanelLoginClient): RequestHandler {
  return async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const authorization = req.headers.authorization;
    if (!authorization?.startsWith("Bearer ") || !authorization.slice(7)) {
      res.status(401).json({ error: "Missing or invalid Authorization header" });
      return;
    }

    try {
      const { data: { user }, error: authError } = await client.auth.getUser(authorization.slice(7));
      if (authError || !user) {
        res.status(401).json({ error: "Invalid or expired token" });
        return;
      }

      // Preserve the existing Local destination for accounts that already have it.
      const { data: localMemberships, error: localError } = await client
        .from("panel_users")
        .select("local_id")
        .eq("auth_user_id", user.id)
        .limit(2);
      if (localError || !Array.isArray(localMemberships) || localMemberships.length > 1) {
        res.status(500).json({ error: "No se pudo determinar el panel autorizado." });
        return;
      }
      if (localMemberships.length === 1) {
        const localId = localMemberships[0]?.local_id;
        if (typeof localId !== "string" || !UUID_PATTERN.test(localId)) {
          res.status(500).json({ error: "No se pudo determinar el panel autorizado." });
          return;
        }
        res.status(200).json({ destination: "/panel" });
        return;
      }

      const { data: eventMemberships, error: eventError } = await client
        .from("event_panel_users")
        .select("event_id, role")
        .eq("auth_user_id", user.id)
        .in("role", ["owner", "staff"])
        .limit(2);
      if (
        eventError || !Array.isArray(eventMemberships) ||
        eventMemberships.some((row) =>
          typeof row?.event_id !== "string" || !UUID_PATTERN.test(row.event_id) ||
          (row.role !== "owner" && row.role !== "staff")
        )
      ) {
        res.status(500).json({ error: "No se pudo determinar el panel autorizado." });
        return;
      }
      if (eventMemberships.length === 0) {
        res.status(403).json({ error: "Tu sesión no tiene acceso a un panel." });
        return;
      }
      if (eventMemberships.length > 1) {
        res.status(409).json({
          code: "EVENT_LINK_REQUIRED",
          error: "Abrí el enlace del evento que querés administrar.",
        });
        return;
      }

      const eventId = eventMemberships[0].event_id.toLowerCase();
      const section = eventMemberships[0].role === "owner" ? "summary" : "checkin";
      res.status(200).json({ destination: `/panel/events/${eventId}/${section}` });
    } catch {
      res.status(500).json({ error: "No se pudo determinar el panel autorizado." });
    }
  };
}
