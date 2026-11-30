"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Clock, Copy, Eye, Mail, QrCode, ScanLine, ShoppingBag, Ticket, UserRound, XCircle } from "lucide-react";
import { getCanonicalEventEntryQrBlob } from "@/lib/eventsCanonicalEntries";
import { getOrganizerEntryCode, getOrganizerEntryDetail, operationalError, type OperationalEventEntry, type OrganizerEntryDetail } from "@/lib/eventsPanelOperationalEntries";
import { useEventsWorkspace } from "./EventsWorkspace";
import { EventsDialog } from "./EventsDialog";

export function formatGateTime(value:string | null, zone:string): string {
  return value ? new Intl.DateTimeFormat("es-PY",{dateStyle:"short",timeStyle:"short",timeZone:zone}).format(new Date(value)) : "—";
}
export function ticketTone(code:string | null) {
  const value=Array.from(code ?? "").reduce((hash,c)=>(hash*31+c.charCodeAt(0))>>>0,0);
  return ["","entry-stub-v","entry-stub-e","entry-stub-d"][value%4];
}
export function EntryStatus({entry}:{entry:OperationalEventEntry}) {
  const voided=entry.issueStatus==="voided", used=entry.checkInStatus==="used";
  const Icon=voided?XCircle:used?Check:Clock;
  return <span className={"entry-status "+(voided?"void":used?"used":"pending")}><Icon size={13}/>{voided?"Anulada":used?"Usada":"Pendiente"}</span>;
}

export function EntryCodeDialog({eventId,entryId,onClose,onUse}:{eventId:string;entryId:string;onClose:()=>void;onUse?:(value:string)=>void}) {
  const [code,setCode]=useState(""),[url,setUrl]=useState(""),[error,setError]=useState(""),[copy,setCopy]=useState("");
  useEffect(()=>{
    let active=true; let objectUrl="";
    void Promise.all([getOrganizerEntryCode(eventId,entryId),getCanonicalEventEntryQrBlob({eventId,entryId})])
      .then(([value,blob])=>{if(!active)return;objectUrl=URL.createObjectURL(blob);setCode(value);setUrl(objectUrl);})
      .catch(err=>{if(active)setError(operationalError(err,"No se pudo cargar el código de esta entrada."));});
    return ()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
  },[eventId,entryId]);
  async function copyCode() {
    try { await navigator.clipboard.writeText(code);setCopy("Código copiado."); }
    catch { setCopy("Seleccioná el código y usá la opción de copiar de tu dispositivo."); }
  }
  return <EventsDialog title="Código individual" subtitle="Entrada emitida" onClose={onClose}>
    <p className="gate-confirm-ref">Entrada {entryId}</p>
    {error?<p role="alert" className="t-notice">{error}</p>:!code?<p role="status">Cargando código…</p>:<>
      <img src={url} alt="QR de esta entrada" width={200} height={200} className="organizer-qr"/>
      <label className="t-field">Código existente<input readOnly value={code} autoComplete="off" spellCheck={false} onFocus={e=>e.currentTarget.select()} /></label>
      <p className="gate-help">Consultar o copiar el código conserva el estado de la entrada.</p>
      {copy && <p role="status">{copy}</p>}
      <div className="t-actions"><button type="button" className="t-btn" onClick={()=>void copyCode()}><Copy size={16}/>Copiar código</button>
        {onUse && <button type="button" className="t-btn primary" onClick={()=>onUse(code)}>Usar en código manual</button>}</div>
    </>}
  </EventsDialog>;
}

export function EntryFactsheet({entryId,onClose}:{entryId:string;onClose:()=>void}) {
  const {eventId,role,event}=useEventsWorkspace();
  const [detail,setDetail]=useState<OrganizerEntryDetail|null>(null),[error,setError]=useState(""),[showCode,setShowCode]=useState(false);
  useEffect(()=>{
    let active=true;
    void getOrganizerEntryDetail(eventId,entryId,role).then(v=>{if(active)setDetail(v);})
      .catch(e=>{if(active)setError(operationalError(e,"No se pudo leer la ficha de esta entrada."));});
    return ()=>{active=false;};
  },[eventId,entryId,role]);
  const e=detail?.entry;
  const sale=detail?.sale;
  const saleHref=sale?"/panel/events/"+eventId+"/sales?order="+encodeURIComponent(sale.orderId):null;
  if (showCode) return <EntryCodeDialog eventId={eventId} entryId={entryId} onClose={()=>setShowCode(false)}/>;
  return <EventsDialog title={entryId} subtitle="Ficha de entrada" onClose={onClose} className="t-drawer"
    footer={<div className="sheet-footer"><div className="sheet-footer-buttons">
      <button type="button" className="t-btn" onClick={onClose}>Cerrar</button>
      {e?.issueStatus==="issued" && <button type="button" className="t-btn" onClick={()=>setShowCode(true)}><QrCode size={16}/>Ver QR y código</button>}
      {role==="owner" && saleHref && <Link className="t-btn primary" href={saleHref+"&resend=1"}><Mail size={16}/>Consultar reenvío</Link>}
    </div></div>}>
    {error?<p role="alert" className="t-notice">{error}</p>:!detail||!e?<p role="status">Cargando ficha…</p>:
    <div className="entry-factsheet">
      <section className={"sheet-paper "+ticketTone(e.productCode)} aria-label="Entrada individual">
        <div className="sheet-paper-main"><div className="sheet-edition"><b>{event.title}</b><span>{e.accessDate}</span></div>
          <h3>{e.ticketLabel}</h3><p>{e.batchCode??"Tanda sin registrar"}</p></div>
        <div className="sheet-coupon" aria-label={"Acceso "+detail.position+" de "+detail.issuedInOrder+" emitidos en la orden"}>
          <span>Acceso</span><strong>{detail.position.padStart(2,"0")}<small> / {detail.issuedInOrder.padStart(2,"0")}</small></strong>
          <i className="entry-bars" aria-hidden="true"/></div>
      </section>
      <section className="sheet-trace" aria-label="Estado de la entrada">
        <div><h3><Ticket size={15}/>Emisión</h3><span className={"t-badge "+(e.issueStatus==="issued"?"good":"bad")}><i/>{e.issueStatus==="issued"?"Emitida":"Anulada"}</span>
          <div className="sheet-trace-date"><span>Fecha de emisión</span><time dateTime={e.issuedAt}>{formatGateTime(e.issuedAt,event.timezone)}</time></div>
          {detail.voidedAt && <div className="sheet-trace-date"><span>Anulación registrada</span><time dateTime={detail.voidedAt}>{formatGateTime(detail.voidedAt,event.timezone)}</time></div>}</div>
        <div><h3><ScanLine size={15}/>Ingreso</h3><EntryStatus entry={e}/>
          {e.checkedInAt && <div className="sheet-trace-date"><span>Primer ingreso · {e.firstUseMethod==="qr"?"QR":"manual"}</span>
            <time dateTime={e.checkedInAt}>{formatGateTime(e.checkedInAt,event.timezone)}</time>
            {detail.operatorName && <small>Operador · {detail.operatorName}</small>}</div>}</div>
      </section>
      {e.buyer && <section className="sheet-card"><header className="sheet-cardhead"><span className="sheet-icon"><UserRound size={18}/></span><div><h3>Comprador</h3><strong>{e.buyer.name} {e.buyer.lastName}</strong></div></header>
        <dl className="sheet-rows"><div><dt>Cédula</dt><dd>{e.buyer.document}</dd></div><div><dt>Celular</dt><dd>{e.buyer.phone}</dd></div>
          <div><dt>Correo</dt><dd>{e.buyer.email}</dd></div></dl></section>}
      <section className="sheet-card"><header className="sheet-cardhead"><span className="sheet-icon"><Eye size={18}/></span><div><h3>Identificación registrada en la entrada</h3>
        <strong>{e.registered.name} {e.registered.lastName}</strong></div></header>
        <dl className="sheet-rows"><div><dt>Cédula</dt><dd>{"document" in e.registered?e.registered.document:e.registered.documentSuffix?"•••• "+e.registered.documentSuffix:"Sin terminación visible"}</dd></div>
          {"email" in e.registered && <><div><dt>Correo registrado</dt><dd>{e.registered.email}</dd></div><div><dt>Celular registrado</dt><dd>{e.registered.phone}</dd></div></>}
        </dl></section>
      <section className="sheet-card sheet-card-order"><header className="sheet-cardhead"><span className="sheet-icon"><ShoppingBag size={18}/></span>
        <div><h3>Compra asociada</h3>{saleHref?<Link className="sheet-order-link" href={saleHref}>{e.orderPublicRef}<ArrowUpRight size={14}/></Link>:
          <strong className="sheet-order-ref">{e.orderPublicRef}</strong>}</div></header>
        {sale && <><span className="t-badge good"><i/>Pago reconocido</span><dl className="sheet-rows">
          <div><dt>Precio por unidad comercial</dt><dd>{new Intl.NumberFormat("es-PY").format(BigInt(sale.unitPriceGs))} PYG</dd></div>
          <div><dt>Accesos por unidad comercial</dt><dd>{sale.entriesPerUnit}</dd></div></dl></>}
      </section>
    </div>}
  </EventsDialog>;
}
