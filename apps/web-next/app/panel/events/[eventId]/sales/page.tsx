import { Suspense } from "react";
import OrganizerSales from "@/components/panel/events/OrganizerSales";
export default function EventSalesPage(){return <Suspense fallback={<p role="status">Cargando ventas…</p>}><OrganizerSales/></Suspense>;}
