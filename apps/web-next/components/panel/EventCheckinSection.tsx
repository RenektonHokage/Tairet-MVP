"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Camera, Check, CheckCircle2, ChevronRight, Clock, FileImage, History, ScanLine, Search, Ticket, TicketCheck, TriangleAlert, XCircle } from "lucide-react";
import { checkInEventEntryByToken, checkInEventEntryManually, describeEventQrRequestError, parseEventCheckinToken, type EventCheckinResponse } from "@/lib/eventsCanonicalCheckin";
import { ENTRY_SEARCH_PLACEHOLDER, getOperationalGateCounts, operationalError, searchOperationalEventEntries, type GateCounts, type OperationalEventEntry } from "@/lib/eventsPanelOperationalEntries";
import { EventCheckinScanner } from "./EventCheckinScanner";
import { useEventsWorkspace } from "./events/EventsWorkspace";
import { EventsDialog } from "./events/EventsDialog";
import { EntryCodeDialog, EntryFactsheet, entryReference, gateOrderReference, formatGateTime } from "./events/EntryFactsheet";

type Method="camera"|"image"|"code"|"search";
const methods=[
  ["camera","Cámara",Camera],["image","Imagen",FileImage],["code","Código manual",Ticket],["search","Buscar entradas",Search],
] as const;
type GateResult={title:string;message:string;tone:"good"|"wait"|"bad";entryId?:string;holder?:string;ticket?:string;time?:string|null;method?:string|null};

function fromResponse(r:EventCheckinResponse):GateResult {
  const statuses:Record<EventCheckinResponse["status"],[string,string,GateResult["tone"]]>={
    valid:["Ingreso confirmado","Se registró el primer ingreso de esta entrada.","good"],
    already_used:["Entrada ya utilizada","La entrada conserva su primer registro de ingreso.","wait"],
    invalid:["Entrada inválida","El código no corresponde a una entrada válida de la edición.","bad"],
    outside_window:["Fuera del horario de ingreso","La ventana de acceso de esta entrada está cerrada.","wait"],
    voided:["Entrada anulada","La entrada figura en el historial de anulaciones.","bad"],
    not_valid_status:["Entrada no habilitada","El estado actual de esta entrada impide el ingreso.","wait"],
    event_not_operable:["Evento no habilitado","La edición no permite el check-in en este momento.","wait"],
  };
  const [title,message,tone]=statuses[r.status];
  return {title,message,tone,entryId:r.entry?.id,holder:r.holderDisplayName,ticket:r.entry?.ticket_name??undefined,time:r.entry?.used_at,method:r.firstUseMethod};
}

function GateSearch({disabled,onBegin,onOpen,onCode,onChoose}:{
  disabled:boolean;onBegin:()=>void;onOpen:(id:string)=>void;onCode:(row:OperationalEventEntry)=>void;onChoose:(row:OperationalEventEntry)=>void;
}) {
  const {eventId,role,event}=useEventsWorkspace();
  const [draft,setDraft]=useState(""),[submitted,setSubmitted]=useState("");
  const [rows,setRows]=useState<OperationalEventEntry[]>([]),[cursor,setCursor]=useState<string|null>(null),[total,setTotal]=useState("0");
  const [error,setError]=useState(""),[loading,setLoading]=useState(false);
  const serial=useRef(0);
  useEffect(()=>()=>{serial.current++;},[]);
  async function load(more:boolean) {
    const term=(more?submitted:draft).trim();
    if(disabled || !term)return;
    onBegin();setError("");
    const id=++serial.current;
    if(!more){setRows([]);setCursor(null);setSubmitted(term);}
    if(term.length>254){setLoading(false);setError("La búsqueda admite hasta 254 caracteres.");return;}
    setLoading(true);
    try {
      const result=await searchOperationalEventEntries({eventId,expectedRole:role,search:{kind:"q",value:term},limit:8,cursor:more?cursor??undefined:undefined});
      if(serial.current!==id)return;
      setRows(old=>more?[...old,...result.items.filter(r=>!old.some(o=>o.entryId===r.entryId))]:result.items);
      setTotal(result.total);setCursor(result.nextCursor);
    } catch(err){if(serial.current===id)setError(operationalError(err,"No se pudo completar la búsqueda."));}
    finally{if(serial.current===id)setLoading(false);}
  }
  function edit(value:string){serial.current++;setLoading(false);setDraft(value);setSubmitted("");setRows([]);setCursor(null);setError("");onBegin();}
  return <div className="gate-search">
    <form onSubmit={e=>{e.preventDefault();void load(false);}}>
      <label className="t-field"><span>Buscar entrada</span><input autoComplete="off" spellCheck={false} type="search"
        value={draft} onChange={e=>edit(e.target.value)} placeholder={ENTRY_SEARCH_PLACEHOLDER}/></label>
      <button type="submit" className="t-btn primary" disabled={disabled||loading||!draft.trim()}><Search size={16}/>Buscar</button>
    </form>
    <div className="search-sample"><span>Nombre, apellido, cédula, correo, celular o referencia.</span></div>
    {error && <p className="t-notice" role="alert">{error}</p>}
    {loading && <p role="status" className="gate-help">Buscando entradas…</p>}
    {!error && submitted && !loading && <section className="gate-matches" aria-label="Accesos encontrados">
      <p className="gate-count" role="status">{total==="0"?"Sin coincidencias":total==="1"?"1 acceso encontrado":BigInt(total).toLocaleString("es-PY")+" accesos encontrados"}</p>
      {!rows.length && <p className="gate-help">Revisá el dato o buscá con otra referencia.</p>}
      {rows.map(row=>{
        const voided=row.issueStatus==="voided", used=row.checkInStatus==="used";
        return <article key={row.entryId} className="gate-match" aria-label={"Acceso "+row.entryId}>
          <header><div><small>{row.ticketLabel}</small><h3>{row.holderDisplayName}</h3></div>
            <b className="gate-ref" title={row.entryId}>{entryReference(row.entryId)}</b></header>
          <dl>
            <div><dt>Cédula</dt><dd>{"document" in row.registered?row.registered.document:row.registered.documentSuffix?"•••• "+row.registered.documentSuffix:"Sin terminación visible"}</dd></div>
            <div><dt>Tanda</dt><dd>{row.batchCode??"Sin registrar"}</dd></div>
            <div><dt>Noche de acceso</dt><dd>{row.accessDate}</dd></div>
            <div><dt>Compra</dt><dd title={row.orderPublicRef}>{gateOrderReference(row.orderPublicRef)}</dd></div>
            <div><dt>Unidad</dt><dd>{row.unitIndex}</dd></div>
            <div><dt>Estado de la entrada</dt><dd><span className={"t-badge "+(voided?"bad":"good")}><i/>{voided?"Anulada":"Emitida"}</span></dd></div>
            <div><dt>Utilización</dt><dd><span className={"t-badge "+(voided?"bad":used?"good":"wait")}><i/>{voided?"Inhabilitada":used?"Usada":"Pendiente"}</span></dd></div>
            {row.checkedInAt && <div><dt>Primer ingreso</dt><dd>{formatGateTime(row.checkedInAt,event.timezone)}</dd></div>}
          </dl>
          <footer><button type="button" className="t-btn plain" disabled={disabled} onClick={()=>onOpen(row.entryId)}>Ver ficha</button>
            {!voided && <button type="button" className="t-btn plain" disabled={disabled} onClick={()=>onCode(row)}>Consultar código</button>}
            {!voided && !used && <button type="button" className="t-btn primary" disabled={disabled} onClick={()=>onChoose(row)}><Check size={16}/>Validar ingreso</button>}
          </footer>
        </article>;
      })}
      {cursor && <button type="button" className="t-btn" disabled={loading||disabled} onClick={()=>void load(true)}>Ver más resultados<ChevronRight size={16}/></button>}
    </section>}
  </div>;
}

export function EventCheckinSection({eventId}:{eventId:string;className?:string}) {
  const {sessionKey}=useEventsWorkspace();
  return <Gate key={sessionKey+"|"+eventId}/>;
}
function Gate() {
  const {eventId,event}=useEventsWorkspace();
  const [method,setMethod]=useState<Method>("camera"),[code,setCode]=useState(""),[result,setResult]=useState<GateResult|null>(null);
  const [counts,setCounts]=useState<GateCounts|null>(null),[countError,setCountError]=useState(""),[refresh,setRefresh]=useState(0);
  const [loading,setLoading]=useState(false),[sheet,setSheet]=useState<string|null>(null),[showCode,setShowCode]=useState<OperationalEventEntry|null>(null);
  const [selected,setSelected]=useState<OperationalEventEntry|null>(null);
  const active=useRef(true),busy=useRef(false),feedback=useRef<HTMLDivElement>(null);
  const [searchVersion,setSearchVersion]=useState(0);
  useEffect(()=>{active.current=true;return ()=>{active.current=false;};},[]);
  useEffect(()=>{
    let current=true;
    void getOperationalGateCounts(eventId).then(v=>{if(current){setCounts(v);setCountError("");}})
      .catch(e=>{if(current){setCounts(null);setCountError(operationalError(e,"No se pudieron leer los contadores de puerta."));}});
    return ()=>{current=false;};
  },[eventId,refresh]);
  useEffect(()=>{
    if(result && window.matchMedia("(max-width: 760px)").matches){
      feedback.current?.focus({preventScroll:true});
      feedback.current?.scrollIntoView({block:"nearest",behavior:"auto"});
    }
  },[result]);
  const clearResult=useCallback(()=>setResult(null),[]);
  const fault=useCallback((title:string,message:string)=>{setResult({title,message,tone:"bad"});},[]);
  async function validate(call:()=>Promise<EventCheckinResponse>,knownEntry?:string) {
    if(busy.current)return;
    busy.current=true;setLoading(true);clearResult();
    try {const response=await call();if(active.current)setResult(fromResponse(response));}
    catch(err){if(active.current){
      const message=describeEventQrRequestError(err),certain=message.startsWith("El servidor rechazó");
      setResult({title:certain?"Solicitud rechazada":"Resultado sin confirmar",message,tone:certain?"bad":"wait",entryId:knownEntry});
    }}finally{
      busy.current=false;
      if(active.current){setLoading(false);setRefresh(v=>v+1);setSearchVersion(v=>v+1);}
    }
  }
  async function byCode(raw:string) {
    const parsed=parseEventCheckinToken(raw);
    if(!parsed.ok){fault("Código inválido","Ingresá el código individual o el enlace de acceso de la entrada.");return;}
    await validate(()=>checkInEventEntryByToken({eventId,token:parsed.token}));
  }
  function switchMethod(next:Method){if(busy.current)return;setMethod(next);setCode("");setSelected(null);setShowCode(null);clearResult();}
  function manual(e:FormEvent){e.preventDefault();const value=code;setCode("");void byCode(value);}
  function confirmSelection(){if(!selected||busy.current)return;const id=selected.entryId;setSelected(null);void validate(()=>checkInEventEntryManually({eventId,entryId:id}),id);}
  const count=(key:keyof GateCounts)=>counts?BigInt(counts[key]).toLocaleString("es-PY"):"—";
  return <>
    <div className="t-heading"><div><h1>Check-in</h1><p>Validá un acceso de {event.title} y consultá el resultado de puerta.</p></div>
      <div className="t-actions"><span className="door-session"><i aria-hidden="true"/>Control de puerta</span></div></div>
    <div className="gate-totals gate-stats"><span><CheckCircle2 size={17}/><span><small>Primeros ingresos</small><b>{count("usedCount")}</b></span></span>
      <span><Clock size={17}/><span><small>Pendientes</small><b>{count("pendingCount")}</b></span></span><span><Ticket size={17}/><span><small>Entradas vigentes</small><b>{count("liveCount")}</b></span></span></div>
    {countError&&<p role="alert" className="t-notice">{countError} <button type="button" className="t-btn" onClick={()=>setRefresh(n=>n+1)}>Reintentar lectura</button></p>}
    <div className="gate-grid"><section className="t-card gate-work"><div className="t-blockhead"><h2>Validación de accesos</h2><ScanLine size={18}/></div>
      <div className="gate-methods gate-methods-four" role="group" aria-label="Método de Check-in">{methods.map(([m,label,Icon])=><button key={m} type="button"
        aria-pressed={method===m} disabled={loading} onClick={()=>{if(m!==method)switchMethod(m);}}><Icon size={16}/>{label}</button>)}</div>
      {(method==="camera"||method==="image")&&<EventCheckinScanner key={method} method={method} disabled={loading}
        onBegin={clearResult} onRead={byCode} onFault={fault}/>}
      {method==="code"&&<form className="gate-manual" onSubmit={manual}><label className="t-field"><span>Código de ingreso o enlace</span>
        <input spellCheck={false} autoCapitalize="off" autoComplete="off" value={code} disabled={loading} placeholder="Pegá el código individual o su enlace" onChange={e=>{setCode(e.target.value);clearResult();}}/></label>
        <button type="submit" className="t-btn primary" disabled={!code.trim()||loading}><Check size={16}/>{loading?"Validando…":"Validar código"}</button></form>}
      {method==="search"&&<GateSearch key={searchVersion} disabled={loading} onBegin={clearResult} onOpen={setSheet} onCode={setShowCode} onChoose={setSelected}/>}
    </section><aside className="gate-side"><section className="t-card"><div className="t-blockhead"><h2>Resultado de puerta</h2></div>
      {result?<div role="status" aria-live="polite" tabIndex={-1} ref={feedback} className={"ev-verdict "+result.tone}>
        {result.tone==="good"?<CheckCircle2 size={27}/>:result.title==="Entrada ya utilizada"?<History size={27}/>:
          result.title==="Fuera del horario de ingreso"?<Clock size={27}/>:result.title.includes("cámara")||result.title.includes("Cámara")?<Camera size={27}/>:
          result.title==="QR ilegible"?<FileImage size={27}/>:result.tone==="bad"?<XCircle size={27}/>:<TriangleAlert size={27}/>}
        <div><h3>{result.title}</h3><p>{result.message}</p>
          {result.holder&&<div className="result-ticket"><b>{result.holder}</b>
            <span title={result.entryId}>{result.entryId?entryReference(result.entryId)+" · ":""}{result.ticket}</span></div>}
          {result.time&&<p>Primer ingreso · {formatGateTime(result.time,event.timezone)} · {result.method==="qr"?"QR":"Manual"}</p>}
          <div className="t-actions"><button type="button" className="t-btn" onClick={clearResult}><ScanLine size={16}/>Siguiente entrada</button>
            {result.entryId&&<button type="button" className="t-btn plain" onClick={()=>setSheet(result.entryId!)}><Search size={16}/>Consultar esta entrada</button>}</div></div></div>:
        <div className="ev-waiting" role="status"><TicketCheck size={30}/><h3>{loading?"Validando entrada…":"Esperando una entrada"}</h3>
          <p>{loading?"Esperando la respuesta del servidor.":"El resultado de la lectura o validación aparecerá aquí."}</p></div>}
    </section></aside></div>
    {selected&&<EventsDialog title="Confirmar ingreso manual" onClose={()=>setSelected(null)} className="ev-gate-selection">
      <p>Vas a registrar un ingreso para la entrada de <strong>{selected.holderDisplayName}</strong>.</p>
      <p className="gate-selection-ref" aria-label={"Entrada "+selected.entryId}><span title={selected.entryId}>{entryReference(selected.entryId)}</span> · {selected.ticketLabel} · {selected.batchCode??"Sin tanda registrada"} · <span title={selected.orderPublicRef}>Compra {gateOrderReference(selected.orderPublicRef)}</span> · Acceso {selected.unitIndex}</p>
      <div className="t-actions"><button type="button" className="t-btn primary" disabled={loading} onClick={confirmSelection}><Check size={16}/>Confirmar ingreso</button>
        <button type="button" className="t-btn" onClick={()=>setSelected(null)}>Cancelar</button></div></EventsDialog>}
    {sheet&&<EntryFactsheet key={sheet} entryId={sheet} onClose={()=>setSheet(null)}/>}
    {showCode&&<EntryCodeDialog key={showCode.entryId} eventId={eventId} entry={showCode} onClose={()=>setShowCode(null)}
      onUse={value=>{switchMethod("code");setCode(value);}}/>}
  </>;
}
