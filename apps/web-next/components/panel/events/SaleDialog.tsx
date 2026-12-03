"use client";

import Link from "next/link";
import styles from "./organizerCommerce.module.css";
import {useCallback,useEffect,useRef,useState} from "react";
import {Check,Clock,History,Info,Ticket,XCircle} from "lucide-react";
import {EventsDialog} from "./EventsDialog";
import {Badge,Notice,issuanceTone,useCommercialRead} from "./commerceUi";
import {commerceError,deliveryLabels,eventDate,gs,issueLabels,numberText,organizerFetch,reasonLabels,resendLabels,
  type CommercialFilters,type CommercialOrder,type OrganizerResend} from "@/lib/eventsOrganizerCommerce";

function readPending(key:string) {
  try { const v=sessionStorage.getItem(key); return v && /^[0-9a-f-]{36}$/i.test(v)?v:null; } catch { return null; }
}
function remember(key:string,id:string) {
  try {sessionStorage.setItem(key,id);return readPending(key)===id;}catch{return false;}
}
function forget(key:string,id:string) {
  try {if(readPending(key)===id)sessionStorage.removeItem(key);}catch{}
}
function firstLabel(s:string|null) {
  return s==="sent"?"Correo enviado":s==="processing"?"En proceso":s==="failed"?"Fallo de entrega":
    s==="manual_review"?"En revisión":s==="pending"?"Pendiente":"Sin iniciar";
}
const reason=(status:OrganizerResend["blockingReason"])=>status?reasonLabels[status]:null;
interface Props {eventId:string;sessionKey:string;orderId:string;filters:CommercialFilters;resend:boolean;onClose:()=>void;onMode:(resend:boolean)=>void;zone:string}

export function SaleDialog({eventId,sessionKey,orderId,filters,resend,onClose,onMode,zone}:Props){
  const detail=useCommercialRead<{order:CommercialOrder}>(eventId,sessionKey,"sales/"+orderId+"/detail",{filters});
  const storageKey="tairet.events.request."+sessionKey+"."+eventId+"."+orderId;
  const [pending,setPending]=useState<string|null>(()=>readPending(storageKey));
  const [status,setStatus]=useState<OrganizerResend|null>(null),[err,setErr]=useState(""),[notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false),[readEpoch,setReadEpoch]=useState(0);
  const locked=useRef(false),alive=useRef(true),sendController=useRef<AbortController|null>(null);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;sendController.current?.abort();};},[]);
  const refresh=useCallback(()=>setReadEpoch(v=>v+1),[]);
  useEffect(()=>{
    const abort=new AbortController();
    let timer:ReturnType<typeof setTimeout>|undefined;let reads=0;
    const poll=async()=>{
      try{
        const data=await organizerFetch<OrganizerResend>(eventId,"orders/"+orderId+"/email-resends/status",pending?{requestId:pending}:{},abort.signal);
        if(abort.signal.aborted)return;
        setStatus(data);setErr("");
        if(pending&&data.decision?.requestId===pending){
          forget(storageKey,pending);
          setNotice(data.decision.status==="requested"?"Solicitud registrada.":reasonLabels[data.decision.status]);
          setPending(null);return;
        }
        if(++reads<6&&(pending||["requested","leased","claimed","admitted"].includes(data.latest?.state??""))) timer=setTimeout(poll,2500);
      }catch(ex){if(!abort.signal.aborted){setErr(commerceError(ex));setStatus(null);}}
    };
    void poll();return()=>{abort.abort();clearTimeout(timer);};
  },[eventId,orderId,sessionKey,storageKey,pending,readEpoch]);

  async function submit(){
    if(locked.current||!status||(!pending&&!status.allowed))return;
    locked.current=true;setBusy(true);setNotice("");
    const id=readPending(storageKey)??pending??crypto.randomUUID();
    if(!remember(storageKey,id)){setErr("El navegador no puede conservar el identificador de esta solicitud. Habilitá el almacenamiento de esta sesión para continuar.");locked.current=false;setBusy(false);return;}
    setPending(id);const abort=new AbortController();sendController.current=abort;
    try{
      const answer=await organizerFetch<{status:"requested";requestId:string;eligibleCount:number}>(eventId,"orders/"+orderId+"/email-resends",{requestId:id},abort.signal);
      if(!alive.current||abort.signal.aborted)return;
      if(answer.status!=="requested"||answer.requestId!==id)throw Error("unknown_ack");
      setNotice("Solicitud registrada. La aceptación por el proveedor se consulta por separado.");onMode(false);
    }catch(ex){
      if(!alive.current||abort.signal.aborted)return;
      setNotice("Consultá el estado de esta solicitud antes de intentar otra. "+commerceError(ex));
    }finally{if(alive.current){locked.current=false;setBusy(false);refresh();}}
  }

  if(!detail.data)return <EventsDialog title="Compra" onClose={onClose}><Notice retry={detail.error?detail.retry:undefined}>{detail.error??"Cargando la compra…"}</Notice></EventsDialog>;
  const o=detail.data.order;
  const root="/panel/events/"+encodeURIComponent(eventId)+"/entries?order="+encodeURIComponent(o.publicRef);
  const unavailable=status && !status.allowed?reason(status.blockingReason):"";
  const expected=o.items.reduce((n,item)=>n+BigInt(item.expectedEntries),0n);
  const paidWhen=eventDate(o.paidAt,zone,{year:"numeric",month:"short",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false});
  if(resend) return <EventsDialog title="Confirmar reenvío de entradas" onClose={onClose}>
    <p>Compra <strong>{o.publicRef}</strong></p>
    {err&&<Notice retry={refresh}>{err}</Notice>}{!status&&!err&&<Notice>Cargando el estado de entrega…</Notice>}
    {status&&<><label className="t-field"><span>Correo original del comprador</span><input readOnly value={status.recipient}/></label>
      <h3>Entradas de la compra</h3>
      {status.entries.map(x=><div className="t-listline" key={x.entryId}><span title={x.entryId}>Entrada {x.entryId.slice(0,8)} · {x.ticketName}</span>
        <Badge tone={x.status==="voided"?"bad":x.checkInStatus==="used"||status.allowed?"good":"wait"}>{x.status==="voided"?"Anulada":x.checkInStatus==="used"?"Usada":status.allowed?"Elegible":"Emitida sin usar"}</Badge></div>)}
      <p className="t-notice"><Info size={16}/>{status.allowed
        ? status.eligibleCount+" de "+status.entryCount+" accesos vigentes y sin utilizar se incluirán en la solicitud al correo original. Se mantienen los códigos emitidos."
        : status.eligibleCount+" de "+status.entryCount+" entradas emitidas sin usar. Se mantienen los códigos emitidos."}</p>
      {status.entryCount>status.entries.length&&<Link className="t-btn plain" href={root}>Ver las {status.entryCount} entradas</Link>}
      {unavailable&&<p className="t-notice">{unavailable}</p>}{notice&&<p role="status" className="t-note">{notice}</p>}
      {pending&&!status.decision&&<p className="t-notice">La respuesta del intento anterior sigue sin acreditarse. Podés releer su estado o reintentar el mismo identificador.</p>}
      <div className="t-actions"><button className="t-btn primary" disabled={busy||(!pending&&!status.allowed)} onClick={submit}>{busy?"Registrando…":pending?"Reintentar la misma solicitud":"Confirmar solicitud"}</button>
        {pending&&<button className="t-btn" onClick={refresh}>Releer estado</button>}<button className="t-btn" onClick={()=>onMode(false)}>Volver</button></div>
    </>}
  </EventsDialog>;
  return <EventsDialog title={"Compra "+o.publicRef} onClose={onClose} wide className={styles.saleDetail}>
    <div className="ev-detailtop"><div><small>Importe reconocido</small><h3>{gs(o.orderTotalGs)}</h3></div><span>{paidWhen}</span></div>
    <dl className="t-dl">{[["Estado del pago","Reconocido"],["Comprador",o.buyer.firstName+" "+o.buyer.lastName],["Cédula",o.buyer.document],
      ["Correo original",o.buyer.email],["Teléfono",o.buyer.phone]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value||"Sin registro"}</dd></div>)}</dl>
    <h3>Productos adquiridos</h3>{o.items.map(i=><div className="t-listline" key={i.orderItemId}><div><b>{i.name}</b>
      <small title={i.productCode??undefined}>{i.batchCode} · {numberText(i.quantity)} × {gs(i.unitPriceGs)} · {numberText(i.expectedEntries)} {i.expectedEntries==="1"?"acceso":"accesos"}</small></div><b>{gs(i.subtotalGs)}</b></div>)}
    {(filters.ticketTypeId||filters.productCode||filters.batchCode)&&<p className="t-note">Subtotal de los ítems filtrados: {gs(o.filteredSubtotalGs)}</p>}
    <dl className="t-dl"><div><dt>Emisión</dt><dd><Badge tone={issuanceTone(o.issuanceStatus)}>{issueLabels[o.issuanceStatus]}</Badge></dd></div>
      <div><dt>Primer envío por correo</dt><dd><Badge tone={o.emailStatus==="sent"?"good":"wait"}>{firstLabel(status?.firstDeliveryStatus??o.emailStatus)}</Badge></dd></div></dl>
    {status?.firstDeliveryStatus==="sent"&&<p className="t-note">El primer envío de esta compra figura registrado.</p>}
    <h3>Entradas asociadas · {status?.entryCount??numberText(o.issuedEntries)} de {numberText(expected.toString())}</h3>
    {err&&<Notice retry={refresh}>{err}</Notice>}{!status&&!err&&<Notice>Cargando entradas asociadas…</Notice>}
    {status&&<>{!status.entries.length&&<p className="t-note">Las entradas aparecerán al completarse la emisión.</p>}
      {status.entries.map(x=>{
        const voided=x.status==="voided",used=x.checkInStatus==="used",Icon=voided?XCircle:used?Check:Clock;
        return <div className="t-listline" key={x.entryId}><span title={x.entryId}>Entrada {x.entryId.slice(0,8)} · Acceso {x.position}
          <small className="linked-entry-state">{x.ticketName}<span className={"entry-status "+(voided?"void":used?"used":"pending")}>
            <Icon size={13}/>{voided?"Anulada":used?"Usada":"Pendiente"}</span></small></span>
          <Link className="t-btn plain" href={root+"&entry="+x.entryId}>Ver entrada</Link></div>;
      })}
      {status.latest&&<p className="t-notice"><History size={16}/> Último reenvío · {resendLabels[status.latest.state]} · {status.latest.entryCount} accesos{status.latest.providerOutcome&&status.latest.state!==status.latest.providerOutcome?" · Proveedor: "+deliveryLabels[status.latest.providerOutcome]:""}</p>}
      {unavailable&&<p className="t-note">{unavailable}</p>}
      {status.latest&&["requested","leased","claimed","admitted","ambiguous","review","failed"].includes(status.latest.state)&&<button type="button" className="t-btn plain" onClick={refresh}>Actualizar estado</button>}
      {notice&&<p className="t-notice" role="status"><Check size={15}/>{notice}</p>}
      <div className="t-actions"><button type="button" className="t-btn" disabled={!pending&&!status.allowed} onClick={()=>onMode(true)}><Ticket size={16}/>
        {pending?"Revisar solicitud pendiente":"Solicitar reenvío"}</button><Link className="t-btn plain" href={root}>Ver entradas</Link>
        <button className="t-btn plain" onClick={onClose}>Cerrar</button></div></>}
  </EventsDialog>;
}
