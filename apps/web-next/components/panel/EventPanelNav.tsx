"use client";

import Link from "next/link";
import { Fragment } from "react";
import { History, LayoutDashboard, ScanLine, ShoppingBag, Ticket } from "lucide-react";
import type { EventPanelRole } from "@/lib/eventPanel";

export const eventSections = [
  { slug: "summary", label: "Resumen", group: "General", icon: LayoutDashboard, owner: true },
  { slug: "sales", label: "Ventas", group: "Comercial", icon: ShoppingBag, owner: true },
  { slug: "entries", label: "Entradas", group: "Operación", icon: Ticket, owner: false },
  { slug: "checkin", label: "Check-in", group: "Operación", icon: ScanLine, owner: false },
  { slug: "activity", label: "Actividad", group: "Registro", icon: History, owner: false },
] as const;

export function EventPanelNav({ eventId, role, active, onNavigate }: {
  eventId: string; role: EventPanelRole; active: string; onNavigate: () => void;
}) {
  const sections = eventSections.filter(item => !item.owner || role === "owner");
  return <nav aria-label="Secciones de Events">{sections.map((item, i) => {
    const Icon = item.icon;
    return <Fragment key={item.slug}>
      {sections[i - 1]?.group !== item.group && <small className="t-navgroup">{item.group}</small>}
      <Link href={"/panel/events/" + encodeURIComponent(eventId) + "/" + item.slug} onClick={onNavigate}
        aria-label={item.label} title={item.label} aria-current={item.slug === active ? "page" : undefined}
        className={item.slug === active ? "t-navactive" : ""}><Icon size={16} aria-hidden="true"/><span>{item.label}</span></Link>
    </Fragment>;
  })}</nav>;
}
