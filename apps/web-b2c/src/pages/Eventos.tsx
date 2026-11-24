import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Navbar from "@/components/layout/Navbar";
import BottomNavbar from "@/components/layout/BottomNavbar";
import Footer from "@/components/Footer";
import BackButton from "@/components/shared/BackButton";
import { listEvents } from "../lib/eventsCatalog";
import { formatEventStart } from "../lib/events-v1-contracts/publicEventPresentation";

export default function Eventos() {
  const [items,setItems]=useState<Awaited<ReturnType<typeof listEvents>>|null>(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    void listEvents(controller.signal).then(setItems).catch(()=>{if(!controller.signal.aborted)setError(true);});
    return ()=>controller.abort();
  },[]);
  return <div className="min-h-screen bg-background">
    <Navbar/><main className="max-w-7xl mx-auto px-4 sm:px-6 md:px-8 pt-6 pb-20 md:pb-10">
      <BackButton label="Volver a inicio" fallbackTo="/"/><h1 className="my-6 text-3xl font-bold">Eventos</h1>
      {error?<p role="alert">No pudimos consultar los eventos. Intentá nuevamente más tarde.</p>:
        items===null?<p role="status">Cargando eventos…</p>:items.length===0?<p>No hay eventos publicados.</p>:
        <ul className="grid gap-4 md:grid-cols-2">{items.map(event=><li className="rounded-xl border p-6" key={event.slug}>
          <h2 className="text-xl font-semibold"><Link className="underline" to={"/evento/"+encodeURIComponent(event.slug)}>{event.title}</Link></h2>
          <p className="mt-2">{event.location_name}</p><p>{formatEventStart(event.starts_at,event.timezone)}</p>
        </li>)}</ul>}
    </main><Footer/><BottomNavbar/>
  </div>;
}
