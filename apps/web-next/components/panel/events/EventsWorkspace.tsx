"use client";

import { createContext, useContext } from "react";
import type { EventPanelEvent, EventPanelRole } from "@/lib/eventPanel";

export interface EventsWorkspaceValue {
  eventId: string;
  role: EventPanelRole;
  event: EventPanelEvent;
  operatorName: string;
  publicUrl: string | null;
  sessionKey: string;
}

export const EventsWorkspace = createContext<EventsWorkspaceValue | null>(null);

export function useEventsWorkspace(): EventsWorkspaceValue {
  const value = useContext(EventsWorkspace);
  if (!value) throw new Error("Se requiere una sesión de Events verificada.");
  return value;
}
