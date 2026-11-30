"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, Eye, ScanLine, Search, ShoppingBag, Ticket } from "lucide-react";
import { ACTIVITY_CATEGORIES, getEventActivity, type EventActivityCategory, type EventActivityResponse } from "@/lib/eventActivity";
import { ApiError } from "@/lib/api";
import { EventsLoading } from "./events/EventsLoading";
import { useEventsWorkspace } from "./events/EventsWorkspace";

const icons={sale:ShoppingBag,issuance:Ticket,delivery:ArrowUpRight,gate:ScanLine};
export function EventActivitySection({ eventId }: {eventId:string}) {
  const {event,role,sessionKey}=useEventsWorkspace();
  const [search,setSearch]=useState(""),[text,setText]=useState(""),[category,setCategory]=useState<EventActivityCategory|"">("");
  const [from,setFrom]=useState(""),[to,setTo]=useState(""),[page,setPage]=useState(1),[retry,setRetry]=useState(0);
  const [data,setData]=useState<EventActivityResponse|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true);
  const revision=useRef(0);
  useEffect(()=>{const timer=window.setTimeout(()=>{setText(search.trim());setPage(1);},260);return()=>clearTimeout(timer);},[search]);
  useEffect(()=>{
    const id=++revision.current;setLoading(true);setError("");setData(null);
    if(from && to && from>to){setError("La fecha inicial supera la final.");setLoading(false);return;}
    getEventActivity(eventId,{search:text||undefined,category:category||undefined,from:from||undefined,to:to||undefined},page)
      .then(result=>{if(revision.current===id)setData(result);})
      .catch(err=>{if(revision.current===id)setError(err instanceof ApiError&&err.status===403?"Tu rol no permite esta consulta.":err instanceof ApiError&&err.status===401?"La sesión venció. Volvé a iniciar sesión.":"No se pudo cargar la actividad.");})
      .finally(()=>{if(revision.current===id)setLoading(false);});
    return()=>{++revision.current;};
  },[eventId,sessionKey,text,category,from,to,page,retry]);
  const format=new Intl.DateTimeFormat("es-PY",{timeZone:event.timezone,day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false});
  const permitted=data?.filters.categories??(role==="owner"?["sale","issuance","delivery","gate"] as const:["issuance","gate"] as const);
  const total=data?.pagination.total??0;
  function clear(){setSearch("");setText("");setCategory("");setFrom("");setTo("");setPage(1);}
  return <>
    <div className="t-heading"><div><h1>Actividad</h1><p>{role==="owner"?"Historial de ventas, emisión, entrega y puerta de la edición.":"Historial operativo de emisión y puerta."}</p></div></div>
    <section className="t-card feed-card" aria-label="Registro de actividad" aria-busy={loading}>
      <div className="t-blockhead"><div><h2>Registro de actividad</h2><p aria-live="polite">{data ? total+" "+(total===1?"operación":"operaciones")+" · más recientes primero" : loading?"Consultando el registro…":"Consulta pendiente"}</p></div><span className="ev-readonly"><Eye size={13}/>Solo lectura</span></div>
      <div className="feed-filters"><label className="t-search"><Search size={16}/><input aria-label="Buscar en actividad" placeholder="Acción, operador o referencia" type="search" maxLength={160} value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <label className="t-field"><span>Categoría</span><select value={category} onChange={e=>{setCategory(e.target.value as EventActivityCategory|"");setPage(1);}}><option value="">Todas</option>{permitted.map(k=><option key={k} value={k}>{ACTIVITY_CATEGORIES[k]}</option>)}</select></label>
        <label className="t-field"><span>Actividad desde</span><input type="date" max={to||undefined} value={from} onChange={e=>{setFrom(e.target.value);setPage(1);}}/></label>
        <label className="t-field"><span>Actividad hasta</span><input type="date" min={from||undefined} value={to} onChange={e=>{setTo(e.target.value);setPage(1);}}/></label>
        {(text||search||category||from||to) && <button type="button" className="t-btn plain" onClick={clear}>Limpiar</button>}
      </div>
      {error ? <div className="t-empty" role="alert"><Search size={25}/><h3>{error}</h3><button className="t-btn" onClick={()=>setRetry(n=>n+1)}>Reintentar</button></div> :
        loading ? <EventsLoading>Cargando actividad…</EventsLoading> :
        !data?.items.length ? <div className="t-empty"><Search size={25}/><h3>Sin actividad para estos filtros</h3>{(text||category||from||to)&&<button className="t-btn" onClick={clear}>Limpiar filtros</button>}</div> :
        <ol className="activity-timeline">{data.items.map(i=>{
          const Icon=icons[i.category];
          return <li key={i.source+":"+i.id} data-category={ACTIVITY_CATEGORIES[i.category]}><span className="log-icon"><Icon size={17}/></span>
            <div><small>{ACTIVITY_CATEGORIES[i.category]}</small><b>{i.message}</b><span>
              <span title={i.actor.nameSource==="current_membership"?"Nombre visible en la membresía actual":undefined}>{i.actor.label}</span>
              {i.actor.role ? " · "+(i.actor.role==="owner"?"Owner":"Staff") : ""}{i.method ? " · "+(i.method==="qr"?"QR":"Manual") : ""} · <strong className="events-ref">{i.publicRef}</strong>
            </span></div><time dateTime={i.created_at} title={event.timezone}>{format.format(new Date(i.created_at)).replace(",", " ·")}</time></li>;
        })}</ol>}
      {data && <div className="t-pages"><span>{total ? ((page-1)*12+1)+"–"+Math.min(page*12,total)+" de "+total : "0 resultados"}</span><div>
        <button className="t-icon" type="button" aria-label="Actividad anterior" disabled={page<=1||loading} onClick={()=>setPage(n=>n-1)}><ChevronLeft size={18}/></button>
        <span>{page} / {Math.max(1,data.pagination.total_pages)}</span><button className="t-icon" type="button" aria-label="Actividad siguiente" disabled={page>=data.pagination.total_pages||loading} onClick={()=>setPage(n=>n+1)}><ChevronRight size={18}/></button>
      </div></div>}
    </section></>;
}
