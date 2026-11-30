"use client";

import { useEffect, useState, useRef } from "react";
import { useSearchParams, usePathname, useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, Clock, FileSpreadsheet, History, Search, Ticket } from "lucide-react";
import { downloadOrganizerEntries, ENTRY_SEARCH_PLACEHOLDER, operationalError, searchOperationalEventEntries,
  type OperationalEntryPage, type OperationalSearchInput } from "@/lib/eventsPanelOperationalEntries";
import { EntryFactsheet, EntryStatus, entryReference, ticketTone } from "./events/EntryFactsheet";
import { useEventsWorkspace } from "./events/EventsWorkspace";

const PAGE_SIZE=8;
const fmt=(value:string)=>new Intl.NumberFormat("es-PY").format(BigInt(value));
const isRef=(v:string|null)=>!!v && /^acc_[0-9a-f]{32}$/.test(v);
const isEntry=(v:string|null)=>!!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export function EventEntriesSection({eventId}:{eventId:string;className?:string}) {
  const {sessionKey}=useEventsWorkspace();
  const params=useSearchParams();
  const order=params.get("order"),entry=params.get("entry");
  return <Directory key={[sessionKey,eventId,order,entry].join("|")} initialRef={isRef(order)?order!:null} initialEntry={isEntry(entry)?entry!:null}/>;
}

function Directory({initialRef,initialEntry}:{initialRef:string|null;initialEntry:string|null}) {
  const {eventId,role}=useEventsWorkspace();
  const router=useRouter(),pathname=usePathname();
  const [draft,setDraft]=useState(initialRef??""),[needle,setNeedle]=useState(initialRef??"");
  const [product,setProduct]=useState(""),[batch,setBatch]=useState(""),[stage,setStage]=useState<""|"used"|"unused">("");
  const [archive,setArchive]=useState(false),[cursors,setCursors]=useState<(string|undefined)[]>([undefined]);
  const [opened,setOpened]=useState<string|null>(initialEntry),[reload,setReload]=useState(0);
  const [page,setPage]=useState<OperationalEntryPage|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true);
  const [exporting,setExporting]=useState(false),[exportMessage,setExportMessage]=useState("");
  const alive=useRef(true), exportIntent=useRef(false);
  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;};},[]);
  useEffect(()=>{
    const timer=window.setTimeout(()=>{setNeedle(draft.trim());setCursors([undefined]);},220);
    return ()=>window.clearTimeout(timer);
  },[draft]);
  const cursor=cursors[cursors.length-1];
  function filters():OperationalSearchInput {
    return {eventId,expectedRole:role,search:needle?{kind:isRef(needle)?"public_ref":"q",value:needle}:undefined,
      limit:PAGE_SIZE,cursor,status:archive?"voided":"issued",checkinStatus:archive?undefined:stage||undefined,
      productCode:product||undefined,batchCode:batch||undefined,sort:"created_at_desc"};
  }
  useEffect(()=>{
    let current=true;
    setError("");setExportMessage("");setPage(null);setLoading(true);
    if(needle.length>254){setError("La búsqueda admite hasta 254 caracteres.");setLoading(false);return;}
    void searchOperationalEventEntries(filters()).then(value=>{if(current)setPage(value);})
      .catch(err=>{if(current)setError(operationalError(err,"No se pudo cargar el directorio de entradas."));})
      .finally(()=>{if(current)setLoading(false);});
    return ()=>{current=false;};
    // filters() contains only the values enumerated below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[eventId,role,needle,archive,stage,product,batch,cursor,reload]);

  const closeSheet=()=>{setOpened(null);if(initialEntry)router.replace(pathname+(initialRef?"?order="+encodeURIComponent(initialRef):""),{scroll:false});};
  function clear() {
    if(initialRef||initialEntry)router.replace(pathname,{scroll:false});
    setDraft("");setNeedle("");setStage("");setProduct("");setBatch("");setCursors([undefined]);
  }
  async function exportRows() {
    if(role!=="owner" || !page || exportIntent.current)return;
    exportIntent.current=true;setExporting(true);setExportMessage("");
    try {
      const blob=await downloadOrganizerEntries(filters());
      if(!alive.current)return;
      const url=URL.createObjectURL(blob);
      try { const a=document.createElement("a");a.href=url;a.download="events-entradas.xlsx";a.click(); }
      finally {window.setTimeout(()=>URL.revokeObjectURL(url),0);}
      setExportMessage("Archivo Excel descargado.");
    } catch(err){if(alive.current)setExportMessage(operationalError(err,"No se pudo exportar el conjunto filtrado."));}
    finally{exportIntent.current=false;if(alive.current)setExporting(false);}
  }
  const products=new Map<string,string>();
  const batches=new Set<string>();
  for(const op of page?.options??[]) {
    if(op.productCode && !products.has(op.productCode))products.set(op.productCode,op.label);
    if(op.batchCode && (!product||product===op.productCode))batches.add(op.batchCode);
  }
  const totals=page?.editionCounts;
  const count=(key:"issued"|"pending"|"used")=>totals?fmt(totals[key]):"—";
  const total=page?BigInt(page.total):null;
  const totalPages=total===null?null:(total+BigInt(PAGE_SIZE-1))/BigInt(PAGE_SIZE);
  const firstRow=(cursors.length-1)*PAGE_SIZE+1;
  const lastRow=firstRow+(page?.items.length??0)-1;
  return <section className="entry-directory">
    <div className="t-heading"><div><h1>Entradas</h1><p>{role==="owner"?"Un acceso por entrada emitida. Consultá su comprador, tanda y primer ingreso.":"Un acceso por entrada emitida. Consultá la identificación registrada, la tanda y el primer ingreso."}</p></div>
      {role==="owner"&&<div className="t-actions"><button type="button" className="t-btn" disabled={loading || !total || exporting || draft.trim()!==needle}
        onClick={()=>void exportRows()}><FileSpreadsheet size={16}/>{exporting?"Exportando…":"Exportar Excel"}</button></div>}
    </div>
    {exportMessage && <p className="t-notice" role="status">{exportMessage}</p>}
    <div className="entry-kpis" aria-label="Totales de la edición">
      <div><span><Ticket size={21}/></span><div><small>Entradas emitidas</small><b>{count("issued")}</b></div></div>
      <div><span><Clock size={21}/></span><div><small>Pendientes</small><b>{count("pending")}</b></div></div>
      <div><span><CheckCircle2 size={21}/></span><div><small>Usadas</small><b>{count("used")}</b></div></div>
    </div>
    <section className="entry-controls" aria-label="Filtrar entradas">
      <header><div><h2>{archive?"Historial de anulaciones":"Entradas vigentes"}</h2>
        <small aria-live="polite">{loading?"Buscando…":page?fmt(page.total)+" registros":"Lectura no disponible"}</small></div>
        {!archive && <div className="entry-stages" role="group" aria-label="Estado de entrada">
          {([["","Todas","live"],["unused","Pendientes","pending"],["used","Usadas","used"]] as const).map(([v,label,key])=><button key={key} type="button"
            aria-pressed={stage===v} onClick={()=>{setStage(v);setCursors([undefined]);}}>{label}<span>{page?fmt(page.filterCounts[key]):"—"}</span></button>)}</div>}
      </header>
      <div className="entry-filters"><label className="t-search"><Search size={16}/><input type="search" aria-label="Buscar entradas" autoComplete="off" spellCheck={false}
        placeholder={ENTRY_SEARCH_PLACEHOLDER} value={draft} onChange={e=>setDraft(e.target.value)}/></label>
        <select aria-label="Tipo de entrada" value={product} onChange={e=>{setProduct(e.target.value);setBatch("");setCursors([undefined]);}}>
          <option value="">Todos los tipos</option>{product&&!products.has(product)&&<option value={product}>{product}</option>}
          {Array.from(products,([v,label])=><option key={v} value={v}>{label} · {v}</option>)}</select>
        <select aria-label="Tanda" value={batch} onChange={e=>{setBatch(e.target.value);setCursors([undefined]);}}><option value="">Todas las tandas</option>
          {batch&&!batches.has(batch)&&<option value={batch}>{batch}</option>}{Array.from(batches,v=><option key={v} value={v}>{v}</option>)}</select>
        <button type="button" className="t-btn plain" onClick={clear} disabled={!draft&&!stage&&!product&&!batch}>Limpiar</button></div>
    </section>
    <div className="entry-meta"><span>Emisión más reciente primero</span><span>Página {cursors.length}{totalPages!==null?" de "+fmt((totalPages||1n).toString()):""}</span></div>
    {error?<div className="t-empty" role="alert"><h3>{error}</h3><button type="button" className="t-btn" onClick={()=>setReload(r=>r+1)}>Reintentar lectura</button></div>
      :loading?<div role="status" className="t-empty">Cargando entradas…</div>
      :page&&!page.items.length?<div className="t-empty"><Ticket size={25}/><h3>Sin entradas para estos filtros</h3><p>Probá con otra referencia o limpiá los filtros.</p>
        <button type="button" className="t-btn" onClick={clear}>Limpiar filtros</button></div>:null}
    <div className="entry-rows" aria-label="Listado de entradas">
      {page?.items.map(item=><article className="entry-row" key={item.entryId}>
        <div className={"entry-stub "+ticketTone(item.productCode)}><small>{item.ticketLabel}</small>
          <strong title={item.entryId}>{entryReference(item.entryId)}</strong><span className="entry-bars" aria-hidden="true"/></div>
        <div className="entry-holder"><small>{item.buyer?"Comprador":"Identificación registrada"}</small><b>{item.buyer?item.buyer.name+" "+item.buyer.lastName:item.holderDisplayName}</b>
          <small>{item.buyer?"C.I. "+item.buyer.document:"C.I. "+("documentSuffix" in item.registered&&item.registered.documentSuffix?"•••• "+item.registered.documentSuffix:"sin terminación visible")}</small></div>
        <div className="entry-extra"><small>{item.buyer?"Celular":"Tanda"}</small><b>{item.buyer?item.buyer.phone:item.batchCode??"Sin registrar"}</b></div>
        <div className="entry-state"><small>Estado de entrada</small><EntryStatus entry={item}/></div>
        <button className="entry-open" type="button" aria-label={"Ver ficha de "+item.entryId} onClick={()=>setOpened(item.entryId)}>Ver ficha <ChevronRight size={15}/></button>
      </article>)}
    </div>
    <button className="archive-link" type="button" onClick={()=>{clear();setArchive(!archive);}}>{archive?<ArrowLeft size={14}/>:<History size={14}/>}
      {archive?"Volver a entradas vigentes":"Historial de anulaciones"}</button>
    <nav className="t-pages" aria-label="Paginación de entradas"><span>{total===null?"—":total===0n?"0 registros":firstRow+"–"+lastRow+" de "+fmt(String(total))}</span><div>
      <button type="button" className="t-icon" aria-label="Página anterior" disabled={loading||cursors.length<2} onClick={()=>setCursors(c=>c.slice(0,-1))}><ChevronLeft/></button>
      <span>{cursors.length} / {totalPages===null?"—":fmt(String(totalPages||1n))}</span><button type="button" className="t-icon" aria-label="Página siguiente" disabled={loading||!page?.nextCursor}
        onClick={()=>{if(page?.nextCursor)setCursors(c=>[...c,page.nextCursor!]);}}><ChevronRight/></button></div></nav>
    {opened&&<EntryFactsheet key={opened} entryId={opened} onClose={closeSheet}/>}
  </section>;
}
