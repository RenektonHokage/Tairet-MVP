const EVENT_DESTINATION_PATTERN =
  /^\/panel\/events\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\/(entries|checkin|activity)\/?$/;

export function readEventPanelDestination(
  value: unknown
): { eventId: string; path: string } | null {
  if (typeof value !== "string") return null;
  const match = EVENT_DESTINATION_PATTERN.exec(value);
  if (!match || match[0].length !== value.length) return null;

  const eventId = match[1].toLowerCase();
  return { eventId, path: `/panel/events/${eventId}/${match[2]}` };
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
    await dependencies.verifyEventAccess(preferred.eventId);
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
