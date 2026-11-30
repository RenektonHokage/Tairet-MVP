"use client";

import Link from "next/link";
import styles from "./organizerCommerce.module.css";
import {useState,type CSSProperties} from "react";
import {ArrowRight,ArrowUpRight,CalendarDays,Clock,Eye,MapPin,ScanLine,ShoppingBag,Ticket,Users,Wallet} from "lucide-react";
import {useEventsWorkspace} from "./EventsWorkspace";
import {Badge,Notice,ProductFilters,useCommercialRead,offerOptions,batchFilters,TicketMark} from "./commerceUi";
import {CommercialDistribution,SalesChart,scalePart} from "./CommercialCharts";
import {eventDate,gs,numberText,percentage,quotaLabels,type CommercialFilters,type OrganizerSummary as Summary} from "@/lib/eventsOrganizerCommerce";

function dayAtZone(zone:string) {
  const parts=new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:zone}).formatToParts(new Date());
  const get=(type:string)=>parts.find(x=>x.type===type)?.value;
  return get("year")+"-"+get("month")+"-"+get("day");
}
function shift(day:string,days:number){const dt=new Date(day+"T12:00:00Z");dt.setUTCDate(dt.getUTCDate()+days);return dt.toISOString().slice(0,10);}
function Kpi({title,value,note,Icon,tone,series,share}:{title:string;value:string;note:string;Icon:typeof Wallet;tone:string;series?:string[];share?:string|null}) {
  const data=series?.slice(-14).map(v=>BigInt(v))??[];const max=data.reduce((a,b)=>b>a?b:a,1n);
  return <div className={"ev-kpi "+tone}><div><span><Icon size={16}/></span>{title}</div><strong>{value}</strong><small>{note}</small>
    {data.length>0&&<svg viewBox="0 0 112 24" className="ev-kpi-series" aria-hidden="true">{data.map((v,i)=>{
      const h=Math.max(1,scalePart(v,max)*.22);const width=112/data.length;
      return <rect key={i} x={i*width} y={24-h} width={Math.max(1,width-3)} height={h} rx="1.5" opacity={.48+i/(data.length*2)}/>;
    })}</svg>}{share!=null&&<span className="kpi-attendance-track" aria-hidden="true"><i style={{width:share+"%"}}/></span>}</div>;
}
function SummaryBody({eventId,sessionKey,publicUrl}:{eventId:string;sessionKey:string;publicUrl:string|null}) {
  const [period,setPeriod]=useState("edition"),[from,setFrom]=useState(""),[to,setTo]=useState("");
  const [product,setProduct]=useState(""),[batch,setBatch]=useState("");
  const base=useCommercialRead<Summary>(eventId,sessionKey,"summary",{filters:{dateField:"paidAt"}});
  const initial=base.data;
  const today=initial?dayAtZone(initial.event.timezone):"";
  const filters:CommercialFilters={dateField:"paidAt"};
  if(product) filters.productCode=product;
  Object.assign(filters,batchFilters(batch));
  if(today && (period==="recent"||period==="today")) { filters.dateFrom=period==="today"?today:shift(today,-2);filters.dateTo=today; }
  if(period==="custom") {if(from) filters.dateFrom=from;if(to) filters.dateTo=to;}
  const valid=!filters.dateFrom||!filters.dateTo||filters.dateFrom<=filters.dateTo;
  const extra=Object.keys(filters).length>1;
  const scoped=useCommercialRead<Summary>(eventId,sessionKey,"summary",{filters},!!initial&&extra&&valid);
  if(!initial) return <Notice retry={base.error?base.retry:undefined}>{base.error??"Cargando resumen…"}</Notice>;
  const display=extra?scoped.data:initial;const info=initial.event;const root="/panel/events/"+encodeURIComponent(eventId);
  const statusLabel:Record<string,string>={draft:"Borrador",published:"Publicada",paused:"Pausada",finished:"Finalizada"};
  const year=eventDate(info.startsAt,info.timezone,{year:"numeric"});
  const attendance=display?.attendance;
  return <>
    <div className="t-heading"><div><h1>Resumen del evento</h1><p>Ventas y operación de esta edición.</p></div>
      <span className="ev-cut"><Clock size={14}/> Corte · {eventDate((display??initial).asOf,info.timezone)}</span></div>
    <section className="ev-hero t-poster"><div className="ev-hero-content">
      <div className="ev-hero-meta"><span><i/>{statusLabel[info.status]??info.status}</span><b>EDICIÓN {year}</b></div><h2>{info.title}</h2>
      <div className="ev-when"><span><CalendarDays size={15}/>{eventDate(info.startsAt,info.timezone,{dateStyle:"long"})}</span>
      <span><Clock size={15}/>{eventDate(info.startsAt,info.timezone,{hour:"2-digit",minute:"2-digit"})} · {info.timezone}</span>
      {info.locationName&&<span><MapPin size={15}/>{info.locationName}</span>}{info.organizerName&&<span><Users size={15}/>{info.organizerName}</span>}</div>
      {info.address&&<p className="hero-address">{info.address}</p>}
      <div className="ev-hero-actions"><Link className="t-btn" href={root+"/checkin"}><ScanLine size={15}/> Abrir check-in</Link>
        {publicUrl&&info.status==="published"?<a className="t-btn" href={publicUrl} target="_blank" rel="noopener noreferrer">Ficha pública <ArrowUpRight size={15}/></a>:
          <span className={styles.heroUnavailable}>Ficha pública no disponible en este entorno.</span>}</div>
    </div><div className="ev-stub" aria-hidden="true"><div/><small>{eventDate(info.startsAt,info.timezone,{day:"2-digit",month:"2-digit",year:"2-digit"})}</small></div></section>
    <div className="ev-sec-title"><h2>Indicadores de la edición</h2><span/></div>
    <div className={"summary-controls "+styles.periodFilters}><label>Período de ventas<select value={period} aria-label="Período de ventas" onChange={e=>setPeriod(e.target.value)}>
      <option value="edition">Toda la edición</option><option value="recent">Últimos 3 días</option><option value="today">Hoy</option><option value="custom">Personalizado</option></select></label>
    {period==="custom"&&<><label>Desde<input type="date" aria-label="Desde" value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)}/></label>
      <label>Hasta<input type="date" aria-label="Hasta" value={to} min={from||undefined} onChange={e=>setTo(e.target.value)}/></label></>}
    <ProductFilters availability={offerOptions(initial)} product={product} batch={batch} onProduct={v=>{setProduct(v);setBatch("");}} onBatch={setBatch}/>
    <button type="button" className="t-btn plain" onClick={()=>{setPeriod("edition");setFrom("");setTo("");setProduct("");setBatch("");}}>Limpiar</button></div>
    {!valid?<Notice>Revisá el intervalo de fechas.</Notice>:!display||!attendance?<Notice retry={scoped.error?scoped.retry:undefined}>{scoped.error??"Cargando indicadores…"}</Notice>:<>
    <div className="ev-kpis">
      <Kpi title="Ingresos reconocidos" value={gs(display.metrics.grossGs)} note="Ingresos brutos en guaraníes" Icon={Wallet} tone="revenue" series={display.daily.map(v=>v.grossGs)}/>
      <Kpi title="Compras confirmadas" value={numberText(display.metrics.paidOrders)} note="Una compra por referencia" Icon={ShoppingBag} tone="blue" series={display.daily.map(v=>v.orders)}/>
      <Kpi title="Accesos vendidos" value={numberText(display.metrics.soldAccesses)} note={numberText(display.metrics.soldUnits)+" unidades comerciales"} Icon={Ticket} tone="purple" series={display.daily.map(v=>v.accesses)}/>
      <Kpi title="Primeros ingresos" value={numberText(attendance.used)} note={numberText(attendance.live)+" entradas vigentes · edición"} Icon={ScanLine} tone="attendance-kpi" share={attendance.percent}/>
    </div><div className="ev-grid2"><SalesChart summary={display}/><CommercialDistribution data={display.distribution}/></div>
    <SalesChart summary={display} trend/>
    <div className="ev-sec-title"><h2>Productos y tandas</h2><span/><small>Consulta comercial</small></div>
    <section className="t-card"><div className="t-blockhead"><div><h2>Disponibilidad comercial</h2><p>Totales de la edición y disponibilidad actual. El stock se mide en unidades comerciales.</p></div>
      <span className="ev-readonly"><Eye size={14}/> Solo lectura</span></div>
      {!display.availability.length?<p className="t-note">Sin oferta para esta selección.</p>:<div className="t-tablewrap"><table className="t-table responsive ev-producttable"><thead><tr>
        {["Producto y tanda","Precio vigente","Unidades vendidas","Accesos vendidos","Disponibilidad","Ingresos","Estado"].map(t=><th key={t}>{t}</th>)}</tr></thead>
        <tbody>{display.availability.map((a,i)=>{
          const cap=a.capacityUnits===null?null:BigInt(a.capacityUnits);
          return <tr key={a.ticketTypeId}><td data-label="Producto y tanda"><strong className="ev-product-name">
            <TicketMark tone={["sky","lav","peach","mint"][i%4]}/>{a.name}</strong><small>{a.productCode} · {a.batchCode} · {a.entriesPerUnit} accesos/unidad</small></td>
            <td data-label="Precio vigente">{gs(a.currentPriceGs)}</td><td data-label="Unidades">{numberText(a.editionUnits)}</td><td data-label="Accesos">{numberText(a.editionAccesses)}</td>
            <td className="ev-stock-cell" data-label="Disponibilidad"><b>{a.availableUnits!==null?numberText(a.availableUnits)+" disponibles":a.stockMode==="unlimited"&&a.state==="available"?"Ilimitada":"No calculable"}</b>
              <small>{cap===null?(a.stockMode==="unlimited"?"Stock ilimitado":"Cupo no definido"):numberText(a.capacityUnits!)+" unidades de cupo"} · {numberText(a.committedUnits)} comprometidas</small>
              {cap!==null&&cap>0n&&<div className={"ev-stock-track "+["sky","lav","peach","mint"][i%4]} aria-label={a.consumedUnits+" consumidas, "+a.committedUnits+" comprometidas"}>
                <span style={{width:Math.min(100,scalePart(BigInt(a.consumedUnits),cap))+"%"}}/><i style={{width:Math.min(100,scalePart(BigInt(a.committedUnits),cap))+"%"}}/></div>}</td>
            <td data-label="Ingresos">{gs(a.editionGrossGs)}</td><td data-label="Estado"><Badge tone={a.state==="available"?"good":a.state==="not_started"?"wait":""}>{quotaLabels[a.state]}</Badge></td></tr>;
        })}</tbody></table></div>}
    </section>
    <section className="t-card attendance-summary"><div className="t-blockhead"><h2>Estado de las entradas</h2><Link className="t-btn plain" href={root+"/entries"}>Ver entradas <ArrowRight size={15}/></Link></div>
      <div className="attendance-breakdown"><div className="attendance-share"><div className="ev-attendance-ring" aria-hidden="true" style={{"--used-arc":(attendance.percent??"0")+"%"} as CSSProperties}><div><strong>{attendance.percent===null?"—":percentage(attendance.percent)}</strong></div></div>
        <div><b>Asistencia</b><small>{numberText(attendance.used)} de {numberText(attendance.live)} entradas vigentes</small><small>Edición completa</small></div></div>
        <dl className="attendance-counts">{[["Emitidas",attendance.issued,"issued"],["Pendientes",(BigInt(attendance.live)-BigInt(attendance.used)).toString(),"pending"],["Usadas",attendance.used,"used"],["Anuladas",attendance.voided,"voided"]].map(([title,count,tone])=><div key={title} className={tone}><dt><i className={tone} aria-hidden="true"/>{title}</dt><dd>{numberText(count)}</dd></div>)}</dl>
      </div></section></>}
  </>;
}
export default function OrganizerSummary(){
  const {eventId,role,publicUrl,sessionKey}=useEventsWorkspace();
  if(role!=="owner")return <Notice>Esta sección requiere el rol Owner del evento.</Notice>;
  return <SummaryBody key={sessionKey} eventId={eventId} sessionKey={sessionKey} publicUrl={publicUrl??null}/>;
}
