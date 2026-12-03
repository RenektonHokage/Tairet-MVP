const EVENT_DESTINATION_PATTERN =
  /^\/panel\/events\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\/(summary|sales|entries|checkin|activity)\/?$/;

export function readEventPanelDestination(
  value: unknown
): { eventId: string; path: string } | null {
  if (typeof value !== "string") return null;
  const [pathname, query, extra] = value.split("?");
  const match = EVENT_DESTINATION_PATTERN.exec(pathname);
  if (!match || match[0].length !== pathname.length || extra !== undefined) return null;
  let suffix = "";
  if (query !== undefined) {
    const allowed = match[2] === "entries" ? /^order=acc_[a-f0-9]{32}(?:&entry=[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})?$/ :
      match[2] === "sales" ? /^order=[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}(?:&resend=1)?$/i : null;
    if (!allowed || allowed.exec(query)?.[0] !== query) return null;
    suffix = "?" + query;
  }

  const eventId = match[1].toLowerCase();
  return { eventId, path: `/panel/events/${eventId}/${match[2]}${suffix}` };
}

export function eventPanelLoginHref(pathname: string): string {
  const destination = readEventPanelDestination(pathname);
  return destination
    ? `/panel/login?next=${encodeURIComponent(destination.path)}`
    : "/panel/login";
}

interface PanelLoginDependencies {
  verifyEventAccess(eventId: string): Promise<unknown>;
  readDefaultDestination(): Promise<unknown>;
}

/** Destinations never grant access; the existing panel middleware still does. */
export async function resolvePanelLoginDestination(
  requested: unknown,
  dependencies: PanelLoginDependencies
): Promise<string> {
  const preferred = readEventPanelDestination(requested);
  if (preferred) {
    const membership = await dependencies.verifyEventAccess(preferred.eventId);
    if (/\/(summary|sales)(?:\?|$)/.test(preferred.path)) {
      const role = (membership as {membership?: {role?: string}} | null)?.membership?.role;
      if (role === "staff") return "/panel/events/" + preferred.eventId + "/checkin";
      if (role !== "owner") throw new Error("No se pudo verificar el rol comercial del evento.");
    }
    return preferred.path;
  }

  const response = await dependencies.readDefaultDestination();
  const destination =
    response && typeof response === "object" && "destination" in response
      ? response.destination
      : null;

  if (destination === "/panel") return destination;
  const eventDestination = readEventPanelDestination(destination);
  if (eventDestination) return eventDestination.path;

  throw new Error("No se pudo determinar el panel autorizado para tu sesión.");
}
