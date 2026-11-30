"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Clock, Copy, Mail, QrCode, ScanLine, ShoppingBag, Ticket, UserRound, XCircle } from "lucide-react";
import { getCanonicalEventEntryQrBlob } from "@/lib/eventsCanonicalEntries";
import { organizerFetch, reasonLabels, type OrganizerResend } from "@/lib/eventsOrganizerCommerce";
import { getOrganizerEntryCode, getOrganizerEntryDetail, operationalError, type OperationalEventEntry, type OrganizerEntryDetail } from "@/lib/eventsPanelOperationalEntries";
import { useEventsWorkspace } from "./EventsWorkspace";
import { EventsDialog } from "./EventsDialog";
import "./organizerDoor.css";

export function formatGateTime(value: string | null, zone: string): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("es-PY", {
    day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone,
  }).format(new Date(value));
}

export function entryReference(id: string) {
  return "#" + id.slice(0, 8).toUpperCase();
}
export function gateOrderReference(publicRef: string) {
  return publicRef.length > 19 ? publicRef.slice(0, 8) + "…" + publicRef.slice(-5) : publicRef;
}

export function ticketTone(code: string | null) {
  if (!code) return "entry-stub-g";
  let hash = 0x811c9dc5;
  for (const char of code) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  const palette = ["entry-stub-l", "entry-stub-d", "entry-stub-v", "entry-stub-g"];
  return palette[((hash ^ (hash >>> 16)) >>> 0) % palette.length];
}

export function EntryStatus({ entry }: { entry: OperationalEventEntry }) {
  const voided = entry.issueStatus === "voided", used = entry.checkInStatus === "used";
  const Icon = voided ? XCircle : used ? Check : Clock;
  return <span className={"entry-status " + (voided ? "void" : used ? "used" : "pending")}>
    <Icon size={13}/>{voided ? "Anulada" : used ? "Usada" : "Pendiente"}
  </span>;
}

interface CodeDialogProps {
  eventId: string;
  entry: OperationalEventEntry;
  onClose: () => void;
  onUse?: (value: string) => void;
  showQr?: boolean;
}

export function EntryCodeDialog({ eventId, entry, onClose, onUse, showQr = false }: CodeDialogProps) {
  const [code, setCode] = useState(""), [url, setUrl] = useState(""), [error, setError] = useState("");
  const [copy, setCopy] = useState<"idle" | "copied" | "manual">("idle");
  useEffect(() => {
    let active = true, objectUrl = "";
    void Promise.all([getOrganizerEntryCode(eventId, entry.entryId), getCanonicalEventEntryQrBlob({ eventId, entryId: entry.entryId })])
      .then(([value, blob]) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setCode(value); setUrl(objectUrl);
      })
      .catch(err => { if (active) setError(operationalError(err, "No se pudo cargar el código de esta entrada.")); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [eventId, entry.entryId]);
  async function copyCode() {
    try { await navigator.clipboard.writeText(code); setCopy("copied"); }
    catch { setCopy("manual"); }
  }
  return <EventsDialog title="Código de ingreso" onClose={onClose}>
    <div className="gate-confirm-ref">
      <b title={entry.entryId}>{entryReference(entry.entryId)} · {entry.holderDisplayName}</b>
      <span>{entry.ticketLabel}{entry.batchCode && " · " + entry.batchCode}</span>
    </div>
    {error ? <p role="alert" className="t-notice">{error}</p> : !code ? <p role="status">Cargando código…</p> : <>
      <label className="t-field"><span>Código individual</span><input aria-label="Código existente" readOnly value={code}
        autoComplete="off" spellCheck={false} onFocus={e => e.currentTarget.select()}/></label>
      <div className="t-actions">
        <button type="button" className="t-btn" onClick={() => void copyCode()}>
          {copy === "copied" ? <Check size={16}/> : <Copy size={16}/>} {copy === "copied" ? "Copiado" : "Copiar código"}
        </button>
        {onUse && <button type="button" className="t-btn primary" onClick={() => onUse(code)}>Usar en código manual</button>}
      </div>
      {copy === "copied" && <p className="ev-screen-reader" role="status">Código copiado.</p>}
      {copy === "manual" && <p className="t-note" role="status">Seleccioná el código y usá la opción de copiar de tu dispositivo.</p>}
      <details className="gate-qr-disclosure" open={showQr || undefined}>
        <summary><QrCode size={15}/>Ver QR de la entrada</summary>
        <img src={url} alt="QR de esta entrada" width={200} height={200} className="organizer-qr"/>
      </details>
    </>}
  </EventsDialog>;
}

function RegisteredIdentity({ entry }: { entry: OperationalEventEntry }) {
  const person = entry.registered;
  return <>
    <header className="sheet-cardhead"><span className="sheet-icon"><UserRound size={18}/></span>
      <div><h3>Identificación registrada en la entrada</h3><strong className="sheet-buyer-name">{person.name} {person.lastName}</strong></div>
    </header>
    <dl className="sheet-rows"><div><dt>Cédula</dt><dd>{"document" in person ? person.document : person.documentSuffix ? "•••• " + person.documentSuffix : "Sin terminación visible"}</dd></div>
      {"email" in person && <><div><dt>Celular registrado</dt><dd>{person.phone}</dd></div>
        <div><dt>Correo registrado</dt><dd>{person.email}</dd></div></>}
    </dl>
  </>;
}

export function EntryFactsheet({ entryId, onClose }: { entryId: string; onClose: () => void }) {
  const { eventId, role, event } = useEventsWorkspace();
  const [detail, setDetail] = useState<OrganizerEntryDetail | null>(null), [error, setError] = useState(""), [showCode, setShowCode] = useState(false);
  const [delivery, setDelivery] = useState<OrganizerResend | null>(null), [deliveryError, setDeliveryError] = useState(false);
  useEffect(() => {
    let active = true;
    void getOrganizerEntryDetail(eventId, entryId, role).then(value => { if (active) setDetail(value); })
      .catch(err => { if (active) setError(operationalError(err, "No se pudo leer la ficha de esta entrada.")); });
    return () => { active = false; };
  }, [eventId, entryId, role]);
  const entry = detail?.entry, sale = detail?.sale, orderId = sale?.orderId;
  useEffect(() => {
    if (role !== "owner" || !orderId) return;
    const abort = new AbortController();
    void organizerFetch<OrganizerResend>(eventId, "orders/" + orderId + "/email-resends/status", {}, abort.signal)
      .then(value => { if (!abort.signal.aborted && value.orderId === orderId) setDelivery(value); })
      .catch(() => { if (!abort.signal.aborted) setDeliveryError(true); });
    return () => abort.abort();
  }, [eventId, orderId, role]);
  const saleHref = sale ? "/panel/events/" + eventId + "/sales?order=" + encodeURIComponent(sale.orderId) : null;
  const resendAction = <><Mail size={16}/>Reenviar</>;
  let eligibility = deliveryError ? "Estado de entrega no disponible" : "Consultando elegibilidad…";
  if (delivery) {
    const count = delivery.eligibleCount;
    if (!delivery.allowed) eligibility = count === 1 ? "1 entrada emitida sin usar" : count + " entradas emitidas sin usar";
    else eligibility = count === 1 ? "1 entrada elegible" : count + " entradas elegibles";
  }
  if (showCode && entry) return <EntryCodeDialog eventId={eventId} entry={entry} showQr onClose={() => setShowCode(false)}/>;
  return <EventsDialog title={entryReference(entryId)} subtitle="Ficha de entrada" onClose={onClose} className="t-drawer ev-entry-drawer"
    footer={<div className="sheet-footer">
      {saleHref && role === "owner" && <div className="sheet-delivery-note" aria-live="polite">
        <b>Reenvío de la compra</b><span>{eligibility}</span>
        {delivery?.blockingReason && <small>{reasonLabels[delivery.blockingReason]}</small>}
      </div>}
      <div className="sheet-footer-buttons"><button type="button" className="t-btn" onClick={onClose}>Cerrar</button>
        {saleHref && role === "owner" && (delivery?.allowed ? <Link className="t-btn primary" href={saleHref + "&resend=1"}>{resendAction}</Link>
          : <button type="button" className="t-btn primary" disabled>{resendAction}</button>)}
      </div></div>}>
    {error ? <p role="alert" className="t-notice">{error}</p> : !detail || !entry ? <p role="status">Cargando ficha…</p> :
      <div className="entry-factsheet">
        <section className={"sheet-paper " + ticketTone(entry.productCode)} aria-label="Entrada individual">
          <div className="sheet-paper-main"><div className="sheet-edition"><b>{event.title}</b>
            <span>{new Intl.DateTimeFormat("es-PY", {day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(entry.accessDate + "T12:00:00Z"))}</span>
          </div><h3>{entry.ticketLabel}</h3><p>{entry.batchCode ?? "Tanda sin registrar"}</p></div>
          <div className="sheet-coupon" role="group" aria-label={"Acceso " + detail.position + " de " + detail.issuedInOrder + " emitidos en la orden"}>
            <span aria-hidden="true">Acceso</span><strong aria-hidden="true">{detail.position.padStart(2,"0")}<small> / {detail.issuedInOrder.padStart(2,"0")}</small></strong>
            <i className="entry-bars" aria-hidden="true"/>
          </div>
        </section>
        <section className="sheet-trace" aria-label="Estado de la entrada">
          <div><h3><Ticket size={15}/>Emisión</h3><span className={"t-badge " + (entry.issueStatus === "issued" ? "good" : "bad")}><i/>{entry.issueStatus === "issued" ? "Emitida" : "Anulada"}</span>
            <div className="sheet-trace-date"><span>Fecha de emisión</span><time dateTime={entry.issuedAt}>{formatGateTime(entry.issuedAt,event.timezone)}</time></div>
            {detail.voidedAt && <div className="sheet-trace-date"><span>Anulación registrada</span><time dateTime={detail.voidedAt}>{formatGateTime(detail.voidedAt,event.timezone)}</time></div>}
          </div>
          <div><h3><ScanLine size={15}/>Ingreso</h3>{entry.issueStatus === "voided" ? <span className="t-badge bad"><i/>Inhabilitada</span> : <EntryStatus entry={entry}/>}
            {entry.checkedInAt && <div className="sheet-trace-date"><span>Primer ingreso · {entry.firstUseMethod === "qr" ? "QR" : "manual"}</span>
              <time dateTime={entry.checkedInAt}>{formatGateTime(entry.checkedInAt,event.timezone)}</time>
              {detail.operatorName && <small>Operador · {detail.operatorName}</small>}</div>}
          </div>
        </section>
        {entry.buyer ? <section className="sheet-card"><header className="sheet-cardhead"><span className="sheet-icon"><UserRound size={18}/></span>
          <div><h3>Comprador</h3><strong className="sheet-buyer-name">{entry.buyer.name} {entry.buyer.lastName}</strong></div></header>
          <dl className="sheet-rows"><div><dt>Cédula</dt><dd>{entry.buyer.document}</dd></div><div><dt>Celular</dt><dd>{entry.buyer.phone}</dd></div>
            <div><dt>Correo</dt><dd>{entry.buyer.email}</dd></div></dl>
        </section> : <section className="sheet-card"><RegisteredIdentity entry={entry}/></section>}
        <section className="sheet-card sheet-card-order"><header className="sheet-cardhead"><span className="sheet-icon"><ShoppingBag size={18}/></span>
          <div><h3>Compra asociada</h3>{saleHref ? <Link className="sheet-order-link" href={saleHref} aria-label={"Abrir compra " + entry.orderPublicRef} title={entry.orderPublicRef}>
            {gateOrderReference(entry.orderPublicRef)}<ArrowUpRight size={14}/></Link> :
            <strong className="sheet-order-ref" title={entry.orderPublicRef}>{gateOrderReference(entry.orderPublicRef)}</strong>}</div>
          {sale && <span className="t-badge good"><i/>Pago reconocido</span>}</header>
          {sale && <dl className="sheet-rows"><div><dt>Precio por unidad comercial</dt><dd>₲ {BigInt(sale.unitPriceGs).toLocaleString("es-PY")}</dd></div>
            <div><dt>Accesos por unidad comercial</dt><dd>{sale.entriesPerUnit}</dd></div></dl>}
        </section>
        <details className="sheet-card ev-entry-record"><summary>{entry.buyer ? "Identificación registrada y referencias" : "Referencias completas"}</summary>
          {entry.buyer && <RegisteredIdentity entry={entry}/>}
          <dl className="sheet-rows"><div><dt>Entrada</dt><dd>{entry.entryId}</dd></div><div><dt>Compra</dt><dd>{entry.orderPublicRef}</dd></div></dl>
        </details>
        {entry.issueStatus === "issued" && <div className="t-actions"><button type="button" className="t-btn" onClick={() => setShowCode(true)}>
          <QrCode size={16}/>Ver QR y código</button></div>}
      </div>}
  </EventsDialog>;
}
