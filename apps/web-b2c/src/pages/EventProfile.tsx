import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import Navbar from "@/components/layout/Navbar";
import BottomNavbar from "@/components/layout/BottomNavbar";
import { EventsV1PublicEventView } from "../components/event-profile/EventsV1PublicEventView";
import { EventsV1Checkout } from "../components/event-profile/EventsV1Checkout";
import { readEventCatalog, type EventCatalogResponse } from "../lib/eventsCatalog";

function EventContent({slug}:{slug:string}) {
  const [catalog,setCatalog]=useState<EventCatalogResponse|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    void readEventCatalog(slug,controller.signal).then(setCatalog).catch(()=>{
      if(!controller.signal.aborted)setCatalog({result:{kind:"unavailable"}});
    });
    return ()=>controller.abort();
  },[slug]);
  if(!catalog)return <p role="status" className="p-8 text-center">Cargando evento…</p>;
  return <>
    <EventsV1PublicEventView result={catalog.result}/>
    {catalog.result.kind==="found"&&catalog.accessDate&&
      <EventsV1Checkout key={catalog.result.value.id} event={catalog.result.value} accessDate={catalog.accessDate}/>}
  </>;
}
export default function EventProfile() {
  const {eventId}=useParams();
  return <div className="min-h-screen bg-background pb-20">
    <Navbar/><main><div className="mx-auto max-w-5xl px-4 pt-6"><Link to="/eventos" className="underline">Volver a eventos</Link></div>
      <EventContent key={eventId} slug={eventId??""}/>
    </main><BottomNavbar/>
  </div>;
}
