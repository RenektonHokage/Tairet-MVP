"use client";

import Link from "next/link";
import styles from "./organizerCommerce.module.css";
import {useState,type CSSProperties} from "react";
import {ArrowRight,ArrowUpRight,CalendarDays,Clock,Eye,MapPin,ScanLine,ShoppingBag,Ticket,Users,Wallet} from "lucide-react";
import {useEventsWorkspace} from "./EventsWorkspace";
import {Badge,Notice,ProductFilters,useCommercialRead,offerOptions,batchFilters,TicketMark} from "./commerceUi";
import {calendarLabel,CommercialDistribution,SalesChart,scalePart} from "./CommercialCharts";
import {eventDate,gs,numberText,percentage,quotaLabels,type CommercialFilters,type OrganizerSummary as Summary} from "@/lib/eventsOrganizerCommerce";

function dayAtZone(zone:string, cutoff:string) {
  const parts=new Intl.DateTimeFormat("en-CA",{year:"numeric",month:"2-digit",day:"2-digit",timeZone:zone}).formatToParts(new Date(cutoff));
  const get=(type:string)=>parts.find(x=>x.type===type)?.value;
  return get("year")+"-"+get("month")+"-"+get("day");
}
function shift(day:string,days:number){const dt=new Date(day+"T12:00:00Z");dt.setUTCDate(dt.getUTCDate()+days);return dt.toISOString().slice(0,10);}
type DailyMetric = "grossGs" | "orders" | "accesses";
type DailySeries = { rows: Summary["daily"]; metric: DailyMetric };

function MiniSeries({ series, title }: { series: DailySeries; title: string }) {
  const points = series.rows.slice(-14);
  if (!points.length) return null;

  const describe = (row: Summary["daily"][number]) =>
    calendarLabel(row.date) + " · " + (series.metric === "grossGs" ? gs(row[series.metric]) : numberText(row[series.metric]));
  const caption = title + " por fecha de pago: " + points.map(describe).join("; ");
  const values = points.map(row => BigInt(row[series.metric]));
  const max = values.reduce((largest, value) => value > largest ? value : largest, 0n);
  const step = Math.min(9, 64 / points.length);
  return <svg className={"ev-kpi-series " + styles.miniSeries} viewBox="0 0 68 18" role="img" aria-label={caption}>
    <title>{caption}</title>
    {points.length === 1 && <text x="51" y="14" textAnchor="end" aria-hidden="true">{calendarLabel(points[0].date)}</text>}
    {points.map((row, i) => {
      const x = 66 - (points.length - i) * step;
      const barWidth = step * 0.72;
      if (values[i] === 0n) return <line key={row.date} x1={x} x2={x + barWidth} y1="16.5" y2="16.5" stroke="currentColor"><title>{describe(row)}</title></line>;
      const height = Math.max(1, 15 * scalePart(values[i], max) / 100);
      return <rect key={row.date} x={x} y={17 - height} width={barWidth} height={height} rx="0.9"><title>{describe(row)}</title></rect>;
    })}
  </svg>;
}

function Kpi({title,value,note,Icon,tone,series,share}:{title:string;value:string;note:string;Icon:typeof Wallet;tone:string;series?:DailySeries;share?:string|null}) {
  const groups = value.split(".");
  return <div className={["ev-kpi", tone, styles.kpi].join(" ")}>
    <div className={styles.kpiHead}><span><Icon size={16} aria-hidden="true"/></span><b>{title}</b></div>
    <strong className={styles.kpiValue} data-long={value.length > 12 || undefined} style={{"--characters": value.length} as CSSProperties}>
      {groups.map((group, i) => <span key={i}>{group}{i < groups.length - 1 && <>.<wbr/></>}</span>)}
    </strong>
    <small className={styles.kpiNote}>{note}</small>
    {series && <MiniSeries series={series} title={title}/>}
    {share != null && <span className="kpi-attendance-track" aria-hidden="true"><i style={{width:share+"%"}}/></span>}
  </div>;
}
function SummaryBody({eventId,sessionKey,publicUrl}:{eventId:string;sessionKey:string;publicUrl:string|null}) {
  const [period,setPeriod]=useState("edition"),[from,setFrom]=useState(""),[to,setTo]=useState("");
  const [product,setProduct]=useState(""),[batch,setBatch]=useState("");
  const base=useCommercialRead<Summary>(eventId,sessionKey,"summary",{filters:{dateField:"paidAt"}});
  const initial=base.data;
  const today=initial?dayAtZone(initial.event.timezone,initial.asOf):"";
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
  const attendanceLabel = attendance?.percent == null ? "—" : Math.round(Number(attendance.percent)) + "%";
  const liveEntries = attendance ? numberText(attendance.live) + (attendance.live === "1" ? " entrada vigente" : " entradas vigentes") : "";
  const asOf=new Date((display??initial).asOf).getTime(),starts=new Date(info.startsAt).getTime(),ends=info.endsAt?new Date(info.endsAt).getTime():null;
  const temporalLabel=info.status!=="published"?statusLabel[info.status]??info.status
    :asOf<starts?"Próxima":ends!==null&&asOf<=ends?"En curso":ends!==null?"Finalizada":"Publicada";
  const clock=(v:string)=>eventDate(v,info.timezone,{hour:"2-digit",minute:"2-digit",hour12:false});
  const fromDay=period==="edition"?initial.daily[0]?.date:filters.dateFrom;
  const toDay=period==="edition"?initial.daily[initial.daily.length-1]?.date:filters.dateTo;
  const dates=fromDay&&toDay?calendarLabel(fromDay)+(fromDay!==toDay?" – "+calendarLabel(toDay):""):
    fromDay?"Desde "+calendarLabel(fromDay):toDay?"Hasta "+calendarLabel(toDay):"Toda la edición";
  const limited=display?.availability.filter(a=>a.capacityUnits!==null)??[];
  const capacity=limited.reduce((n,a)=>n+BigInt(a.capacityUnits!),0n), sold=limited.reduce((n,a)=>n+BigInt(a.editionUnits),0n);
  const unlimited=display?.availability.some(a=>a.stockMode==="unlimited");
  return <>
    <div className="t-heading"><div><h1>Resumen del evento</h1><p>Ventas y operación de esta edición.</p></div>
      <div className="t-actions"><span className="ev-cut"><Clock size={14}/> Corte · {eventDate((display??initial).asOf,info.timezone,{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false}).replace(","," ·")}</span></div></div>
    <section className="ev-hero t-poster"><div className="ev-hero-content">
      <div className="ev-hero-meta"><span><i/>{temporalLabel}</span><b>EDICIÓN {year} · {(statusLabel[info.status]??info.status).toLocaleUpperCase("es-PY")}</b></div><h2>{info.title}</h2>
      <div className="ev-when"><span><CalendarDays size={15}/>{eventDate(info.startsAt,info.timezone,{weekday:"long",day:"numeric",month:"long"})}</span>
      <span title={info.timezone} aria-label={clock(info.startsAt)+(info.endsAt?" – "+clock(info.endsAt):"")+" · "+info.timezone}><Clock size={15}/>{clock(info.startsAt)}{info.endsAt?" – "+clock(info.endsAt):""}</span>
      {info.locationName&&<span><MapPin size={15}/>{info.locationName}</span>}{info.organizerName&&<span><Users size={15}/>{info.organizerName}</span>}</div>
      {info.address&&<p className="hero-address">{info.address}</p>}
      <div className="ev-hero-actions"><Link className="t-btn" href={root+"/checkin"}><ScanLine size={15}/> Abrir check-in</Link>
        {publicUrl&&info.status==="published"?<a className="t-btn" href={publicUrl} target="_blank" rel="noopener noreferrer">Ficha pública <ArrowUpRight size={15}/></a>:
          <button type="button" className={styles.heroUnavailable} disabled aria-label="Ficha pública no disponible en este entorno" title="Ficha pública no disponible en este entorno">Ficha no disponible <ArrowUpRight size={15}/></button>}</div>
    </div><div className="ev-stub" aria-hidden="true"><div/><small>{eventDate(info.startsAt,info.timezone,{day:"2-digit",month:"2-digit",year:"2-digit"})}</small></div></section>
    <div className={styles.indicators}>
    <div className={"ev-sec-title "+styles.indicatorsHeading}><h2>Indicadores de la edición</h2><span aria-hidden="true"/>
      <small className={styles.interval} aria-label={"Intervalo de ventas: "+dates}><CalendarDays size={14} aria-hidden="true"/>{dates}</small>
    </div>
    <div className={"summary-controls "+styles.periodFilters}><label>Período de ventas<select value={period} aria-label="Período de ventas" onChange={e=>setPeriod(e.target.value)}>
      <option value="edition">Toda la edición</option><option value="recent">Últimos 3 días</option><option value="today">{eventDate(initial.asOf,info.timezone,{day:"numeric",month:"long"})}</option><option value="custom">Personalizado</option></select></label>
    {period==="custom"&&<><label>Desde<input type="date" aria-label="Desde" value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)}/></label>
      <label>Hasta<input type="date" aria-label="Hasta" value={to} min={from||undefined} onChange={e=>setTo(e.target.value)}/></label></>}
    <ProductFilters inline availability={offerOptions(initial)} product={product} batch={batch} onProduct={v=>{setProduct(v);setBatch("");}} onBatch={setBatch}/>
    {(period!=="edition"||product||batch)&&<button type="button" className="t-btn plain" onClick={()=>{setPeriod("edition");setFrom("");setTo("");setProduct("");setBatch("");}}>Limpiar</button>}
    </div></div>
    {!valid?<Notice>Revisá el intervalo de fechas.</Notice>:!display||!attendance?<Notice retry={scoped.error?scoped.retry:undefined}>{scoped.error??"Cargando indicadores…"}</Notice>:<>
    <div className={"ev-kpis "+styles.cards}>
      <Kpi title="Ingresos reconocidos" value={gs(display.metrics.grossGs)} note="Ingresos brutos en guaraníes" Icon={Wallet} tone="revenue" series={{rows:display.daily,metric:"grossGs"}}/>
      <Kpi title="Compras confirmadas" value={numberText(display.metrics.paidOrders)} note="Una compra por referencia" Icon={ShoppingBag} tone="blue" series={{rows:display.daily,metric:"orders"}}/>
      <Kpi title="Accesos vendidos" value={numberText(display.metrics.soldAccesses)} note={numberText(display.metrics.soldUnits)+(display.metrics.soldUnits==="1"?" unidad comercial":" unidades comerciales")} Icon={Ticket} tone="purple" series={{rows:display.daily,metric:"accesses"}}/>
      <Kpi title="Primeros ingresos" value={numberText(attendance.used)} note={attendance.percent===null?"Sin entradas vigentes":attendanceLabel+" de "+liveEntries} Icon={ScanLine} tone="attendance-kpi" share={attendance.percent}/>
    </div><div className="ev-grid2"><SalesChart summary={display} fromDay={fromDay} toDay={toDay}/><CommercialDistribution data={display.distribution}/></div>
    <SalesChart summary={display} fromDay={fromDay} toDay={toDay} trend/>
    <div className="ev-sec-title"><h2>Productos y tandas</h2><span/><small>Consulta comercial</small></div>
    <section className="t-card"><div className="t-blockhead"><div><h2>Disponibilidad comercial</h2><p>Totales de la edición y disponibilidad actual. Los cupos comprometidos se descuentan de la venta.</p></div>
      <span className="ev-readonly"><Eye size={14}/> Solo lectura</span></div>
      {!display.availability.length?<p className="t-note">Sin oferta para esta selección.</p>:<div className="t-tablewrap"><table className="t-table responsive ev-producttable"><thead><tr>
        {["Producto y tanda","Precio vigente","Unidades vendidas","Accesos vendidos","Disponibilidad","Ingresos","Estado"].map(t=><th key={t}>{t}</th>)}</tr></thead>
        <tbody>{display.availability.map((a,i)=>{
          const cap=a.capacityUnits===null?null:BigInt(a.capacityUnits);
          return <tr key={a.ticketTypeId}><td data-label="Producto y tanda"><strong className="ev-product-name" title={a.productCode??undefined}>
            <TicketMark tone={["sky","lav","peach","mint"][i%4]}/>{a.name}</strong><small>{a.batchCode}{BigInt(a.entriesPerUnit)>1n?" · "+a.entriesPerUnit+" accesos por unidad":""}</small></td>
            <td data-label="Precio vigente">{gs(a.currentPriceGs)}</td><td data-label="Unidades">{numberText(a.editionUnits)}</td><td data-label="Accesos">{numberText(a.editionAccesses)}</td>
            <td className="ev-stock-cell" data-label="Disponibilidad"><b>{a.availableUnits!==null?numberText(a.availableUnits)+" disponibles":a.stockMode==="unlimited"&&a.state==="available"?"Ilimitada":"No calculable"}</b>
              <small>{cap===null?(a.stockMode==="unlimited"?"Stock ilimitado":"Cupo no definido"):(cap>0n?Math.round(scalePart(BigInt(a.editionUnits),cap))+"% vendido de ":"")+numberText(a.capacityUnits!)+" unidades"}{BigInt(a.committedUnits)>0n?" · "+numberText(a.committedUnits)+" comprometidas":""}</small>
              {cap!==null&&cap>0n&&<div className={"ev-stock-track "+["sky","lav","peach","mint"][i%4]} aria-label={a.consumedUnits+" consumidas, "+a.committedUnits+" comprometidas"}>
                <span style={{width:Math.min(100,scalePart(BigInt(a.consumedUnits),cap))+"%"}}/><i style={{width:Math.min(100,scalePart(BigInt(a.committedUnits),cap))+"%"}}/></div>}</td>
            <td data-label="Ingresos">{gs(a.editionGrossGs)}</td><td data-label="Estado"><Badge tone={a.state==="available"?"good":a.state==="not_started"?"wait":""}>{quotaLabels[a.state]}</Badge></td></tr>;
        })}</tbody></table></div>}
      {(limited.length>0||unlimited)&&<p className="t-note">{limited.length>0?"Tandas limitadas · "+numberText(sold.toString())+" de "+numberText(capacity.toString())+" unidades vendidas"+(capacity?" ("+Math.round(scalePart(sold,capacity))+"%)":"")+". ":""}{unlimited?"La oferta seleccionada incluye stock ilimitado.":""}</p>}
    </section>
    <section className="t-card attendance-summary"><div className="t-blockhead"><h2>Estado de las entradas</h2><Link className="t-btn plain" href={root+"/entries"}>Ver entradas <ArrowRight size={15}/></Link></div>
      <div className="attendance-breakdown"><div className="attendance-share"><div className={"ev-attendance-ring "+styles.ring} role="img" aria-label={"Asistencia: "+percentage(attendance.percent)}
          style={{"--used-arc":(attendance.percent??"0")+"%"} as CSSProperties}><strong>{attendanceLabel}</strong></div>
        <div><b>Asistencia</b><small>{numberText(attendance.used)} de {liveEntries}</small></div></div>
        <dl className="attendance-counts">{[["Emitidas",attendance.issued,"issued"],["Pendientes",(BigInt(attendance.live)-BigInt(attendance.used)).toString(),"pending"],["Usadas",attendance.used,"used"]].map(([title,count,tone])=><div key={title}><dt><i className={tone} aria-hidden="true"/>{title}</dt><dd>{numberText(count)}</dd></div>)}</dl>
      </div></section></>}
  </>;
}
export default function OrganizerSummary(){
  const {eventId,role,publicUrl,sessionKey}=useEventsWorkspace();
  if(role!=="owner")return <Notice>Esta sección requiere el rol Owner del evento.</Notice>;
  return <SummaryBody key={sessionKey} eventId={eventId} sessionKey={sessionKey} publicUrl={publicUrl??null}/>;
}
