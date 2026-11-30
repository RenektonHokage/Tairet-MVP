"use client";

import {useEffect,useRef,useState} from "react";
import {usePathname,useRouter,useSearchParams} from "next/navigation";
import {CheckCircle2,ChevronRight,Clock,FileSpreadsheet,Layers3,ListFilter,Mail,Search,ShieldCheck,ShoppingBag,Ticket,TriangleAlert,Wallet,X} from "lucide-react";
import {useEventsWorkspace} from "./EventsWorkspace";
import {Badge,CursorPager,Field,issuanceTone,Notice,ProductFilters,useCommercialRead,offerOptions,batchFilters} from "./commerceUi";
import {commerceError,deliveryLabels,downloadOrganizerSales,eventDate,gs,issueLabels,numberText,
  type CommercialCursor,type CommercialFilters,type OrganizerDelivery,type OrganizerIssuance,type OrganizerSalesPage,type OrganizerSummary} from "@/lib/eventsOrganizerCommerce";
import {SaleDialog} from "./SaleDialog";
import styles from "./organizerCommerce.module.css";

const empty={q:"",from:"",to:"",product:"",batch:"",issue:"",delivery:""};
type Filters=typeof empty;
const filterLabels:Record<keyof Filters,string>={q:"Búsqueda",from:"Desde",to:"Hasta",product:"Producto",batch:"Tanda",issue:"Emisión",delivery:"Entrega"};
const pageSize=8;

function DeliveryLine({state,origin}:{state:OrganizerDelivery;origin:"first"|"resend"}){
  const failed=state==="failed", pending=["pending","processing","ambiguous","review"].includes(state);
  const accepted=origin==="resend"&&state==="accepted";
  const Icon=failed?TriangleAlert:pending?Clock:accepted?CheckCircle2:Mail;
  const label=origin==="first"&&state==="accepted"?"Correo enviado":accepted?"Reenvío aceptado":
    (origin==="resend"?"Reenvío · ":"")+deliveryLabels[state];
  return <small className={failed?"mail-danger":pending?"mail-wait":accepted?"mail-accepted":""}><Icon size={12}/>{label}</small>;
}

function SalesBody({eventId,sessionKey}:{eventId:string;sessionKey:string}){
  const [controls,setControls]=useState<Filters>(empty),[search,setSearch]=useState("");
  const [more,setMore]=useState(false),[index,setIndex]=useState(0);
  const [cursors,setCursors]=useState<(CommercialCursor|undefined)[]>([undefined]);
  const [exporting,setExporting]=useState(false),[downloadNote,setDownloadNote]=useState("");
  const exportController=useRef<AbortController|null>(null);
  const params=useSearchParams(),pathname=usePathname(),router=useRouter();
  const order=params.get("order"),showResend=params.get("resend")==="1";
  const validId=!!order&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(order);
  useEffect(()=>()=>exportController.current?.abort(),[]);
  useEffect(()=>{
    const t=setTimeout(()=>setSearch(controls.q.trim()),240);return()=>clearTimeout(t);
  },[controls.q]);
  function change(key:keyof Filters,value:string) {
    setControls(f=>({...f,[key]:value,...(key==="product"?{batch:""}:{})}));
    setIndex(0);setCursors([undefined]);setDownloadNote("");
  }
  function clear(){setControls(empty);setSearch("");setIndex(0);setCursors([undefined]);setDownloadNote("");}
  const filters:CommercialFilters={dateField:"paidAt",...(search?{search}:{}),...(controls.from?{dateFrom:controls.from}:{}),
    ...(controls.to?{dateTo:controls.to}:{}),...(controls.product?{productCode:controls.product}:{}),...batchFilters(controls.batch),
    ...(controls.issue?{issuanceStatus:controls.issue as OrganizerIssuance}:{}),...(controls.delivery?{deliveryStatus:controls.delivery as OrganizerDelivery}:{})};
  const valid=!controls.from||!controls.to||controls.from<=controls.to;
  const settled=controls.q.trim()===search;
  const list=useCommercialRead<OrganizerSalesPage>(eventId,sessionKey,"sales/search",{filters,limit:pageSize,cursor:cursors[index]},valid&&settled);
  const options=useCommercialRead<OrganizerSummary>(eventId,sessionKey,"summary",{filters:{dateField:"paidAt"}});
  const view=list.data, offering=offerOptions(options.data), zone=options.data?.event.timezone;
  const downloaded=downloadNote==="Archivo Excel descargado.";
  const active=Object.entries(controls).filter(([,v])=>v) as [keyof Filters,string][];
  const byItem=!!(filters.productCode||filters.batchCode||filters.ticketTypeId);
  const onOrder=(id?:string,resend=false,replace=false)=>{
    const href=id?pathname+"?order="+encodeURIComponent(id)+(resend?"&resend=1":""):pathname;
    if(replace) router.replace(href,{scroll:false});else router.push(href,{scroll:false});
  };
  async function exportFile(){
    if(exporting||!valid||!settled||!view?.orders.length)return;
    setExporting(true);setDownloadNote("");const abort=new AbortController();exportController.current=abort;
    try {await downloadOrganizerSales(eventId,filters,abort.signal);if(!abort.signal.aborted)setDownloadNote("Archivo Excel descargado.");}
    catch(ex){if(!abort.signal.aborted)setDownloadNote(commerceError(ex));}
    finally{if(!abort.signal.aborted)setExporting(false);}
  }
  return <div className="sale-directory">
    <div className="t-heading"><div><h1>Ventas</h1><p>Compras reconocidas, importes y entrega de entradas.</p></div>
      <div className="t-actions"><button type="button" className="t-btn" onClick={exportFile} disabled={exporting||!view?.orders.length||!settled}>
        <FileSpreadsheet size={16}/>{exporting?"Preparando Excel…":"Exportar Excel"}</button></div></div>
    {downloaded?<div className="ev-toast" role="status"><CheckCircle2 size={16}/> {downloadNote}
      <button className={styles.toastClose} onClick={()=>setDownloadNote("")} aria-label="Cerrar notificación"><X size={14}/></button></div>:
      downloadNote?<Notice>{downloadNote}</Notice>:null}
    {view&&<div className="sales-ledger"><div className="ledger-gross"><span><Wallet size={17}/>{byItem?"Bruto de los productos filtrados":"Ingresos brutos reconocidos"}</span><strong>{gs(view.totals.grossGs)}</strong></div>
      <div><span><ShoppingBag size={16}/>Compras confirmadas</span><strong>{numberText(view.totals.paidOrders)}</strong></div>
      <div><span><Layers3 size={16}/>Unidades comerciales</span><strong>{numberText(view.totals.soldUnits)}</strong></div>
      <div><span><Ticket size={16}/>Accesos vendidos</span><strong>{numberText(view.totals.soldAccesses)}</strong></div></div>}
    <section className="t-card ledger-card"><div className="t-blockhead"><div><h2>Registro de compras</h2>
      {view&&<p>{numberText(view.totals.paidOrders)} {view.totals.paidOrders==="1"?"compra reconocida":"compras reconocidas"}</p>}</div>
      <span className="recognition"><ShieldCheck size={14}/> Pago reconocido</span></div>
      <div className="ledger-toolbar"><label className="t-search"><Search size={16}/><input aria-label="Buscar compras" type="search"
        autoComplete="off" maxLength={200} placeholder="Nombre, apellido, cédula o referencia de compra" value={controls.q} onChange={e=>change("q",e.target.value)}/></label>
      <button className="t-btn" aria-expanded={more} onClick={()=>setMore(!more)}><ListFilter size={16}/> Filtros{active.filter(([k])=>k!=="q").length?" · "+active.filter(([k])=>k!=="q").length:""}</button></div>
      {more&&<div className="sales-filters"><Field label="Pago desde"><input type="date" aria-label="Pago desde" max={controls.to||undefined} value={controls.from} onChange={e=>change("from",e.target.value)}/></Field>
        <Field label="Pago hasta"><input type="date" aria-label="Pago hasta" min={controls.from||undefined} value={controls.to} onChange={e=>change("to",e.target.value)}/></Field>
        <ProductFilters availability={offering} product={controls.product} batch={controls.batch} onProduct={v=>change("product",v)} onBatch={v=>change("batch",v)}/>
        <Field label="Emisión"><select aria-label="Emisión" value={controls.issue} onChange={e=>change("issue",e.target.value)}><option value="">Toda emisión</option>
          {Object.entries(issueLabels).map(([id,v])=><option value={id} key={id}>{v}</option>)}</select></Field>
        <Field label="Entrega por correo"><select aria-label="Entrega por correo" value={controls.delivery} onChange={e=>change("delivery",e.target.value)}><option value="">Toda entrega</option>
          {Object.entries(deliveryLabels).map(([id,v])=><option value={id} key={id}>{v}</option>)}</select></Field></div>}
      {more&&options.error&&<Notice retry={options.retry}>{options.error}</Notice>}
      {active.length>0&&<div className="ev-query">{active.map(([k,v])=><button key={k} type="button" aria-label={"Quitar "+filterLabels[k]} onClick={()=>change(k,"")}>
        {filterLabels[k]} · {k==="issue"?issueLabels[v as OrganizerIssuance]:k==="delivery"?deliveryLabels[v as OrganizerDelivery]:k==="batch"?(batchFilters(v).batchCode??"Sin tanda"):v}<X size={12}/></button>)}
        <button className="t-btn plain" onClick={clear}>Limpiar filtros</button></div>}
      {!valid?<Notice>Revisá el intervalo de pago.</Notice>:list.error?<Notice retry={list.retry}>{list.error}</Notice>:!view?<Notice>Cargando ventas…</Notice>:<>
        {!view.orders.length?<div className="t-empty"><Search size={25}/><h3>Sin compras para estos filtros</h3><p>Probá otra fecha o referencia.</p>
          {!!active.length&&<button className="t-btn plain" onClick={clear}>Limpiar filtros</button>}</div>:
          <div className="t-tablewrap"><table className="t-table responsive sales-table"><thead><tr>{["Compra / comprador","Productos adquiridos","Pago confirmado","Total de compra","Emisión y correo",""].map((col,i)=><th key={i}>{col}</th>)}</tr></thead>
          <tbody>{view.orders.map(o=><tr key={o.orderId}><td data-label="Compra"><b className={"order-ref "+styles.tableRef} title={o.publicRef}>{o.publicRef}</b><small>{o.buyer.firstName} {o.buyer.lastName}</small></td>
            <td data-label="Productos">{o.items.map(i=><div className="order-item" key={i.orderItemId}><b>{i.name} × {numberText(i.quantity)}</b>
              <small>{i.batchCode} · {numberText(i.expectedEntries)} {i.expectedEntries==="1"?"acceso":"accesos"}</small></div>)}</td>
            <td data-label="Pago">{zone?eventDate(o.paidAt,zone,{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false}).replace(","," ·"):o.paidAt}</td><td data-label="Total"><b className="order-money">{gs(o.orderTotalGs)}</b>
              {byItem&&<small>Filtrado {gs(o.filteredSubtotalGs)}</small>}</td>
            <td data-label="Entrega"><Badge tone={issuanceTone(o.issuanceStatus)}>{issueLabels[o.issuanceStatus]}</Badge>
              <DeliveryLine state={o.latestDeliveryStatus} origin={o.latestDeliveryOrigin}/></td>
            <td data-label=""><button className="entry-open" aria-label={"Ver compra "+o.publicRef} onClick={()=>onOrder(o.orderId)}>Ver compra <ChevronRight size={14}/></button></td></tr>)}</tbody></table></div>}
        <CursorPager index={index} size={pageSize} shown={view.orders.length} total={view.totals.paidOrders} hasNext={!!view.nextCursor} prev={()=>setIndex(i=>Math.max(0,i-1))}
          next={()=>{if(view.nextCursor){const next=view.nextCursor;setCursors(c=>[...c.slice(0,index+1),next]);setIndex(i=>i+1);}}}/>
      </>}
    </section>
    {order&&!validId&&<Notice>La referencia interna de compra no es válida.</Notice>}
    {validId&&order&&<SaleDialog key={sessionKey+"/"+order} eventId={eventId} orderId={order} sessionKey={sessionKey}
      filters={filters} resend={showResend} zone={zone??"UTC"} onClose={()=>onOrder(undefined,false,true)} onMode={v=>onOrder(order,v,true)}/>}
  </div>;
}
export default function OrganizerSales(){
  const {eventId,role,sessionKey}=useEventsWorkspace();
  return role==="owner"?<SalesBody key={sessionKey} eventId={eventId} sessionKey={sessionKey}/>:<Notice>Esta sección requiere el rol Owner del evento.</Notice>;
}
