"use client";

import {useEffect,useState,type ReactNode} from "react";
import {ChevronLeft,ChevronRight} from "lucide-react";
import {commerceError, organizerFetch, type CommercialFilters, type OrganizerSummary} from "@/lib/eventsOrganizerCommerce";

export function useCommercialRead<T>(eventId:string,scope:string,path:string,body:unknown,enabled=true) {
  const serialized=JSON.stringify(body);
  const [attempt,setAttempt]=useState(0);
  const key=JSON.stringify([scope,eventId,path,serialized,enabled,attempt]);
  const [state,setState]=useState<{key:string;data?:T;error?:string}>({key:""});
  useEffect(()=>{
    if(!enabled) return;
    const abort=new AbortController();
    organizerFetch<T>(eventId,path,JSON.parse(serialized),abort.signal).then(data=>{
      if(!abort.signal.aborted) setState({key,data});
    }).catch(error=>{if(!abort.signal.aborted)setState({key,error:commerceError(error)});});
    return ()=>abort.abort();
  },[enabled,eventId,path,serialized,key]);
  return {data:enabled && state.key===key?state.data:undefined, error:enabled && state.key===key?state.error:undefined,
    retry:()=>setAttempt(n=>n+1)};
}
export function Notice({children,retry}:{children:ReactNode;retry?:()=>void}) {
  return <div className="t-notice" role={retry?"alert":"status"}>{children} {retry && <button type="button" className="t-btn plain" onClick={retry}>Reintentar</button>}</div>;
}
export function Badge({children,tone=""}:{children:ReactNode;tone?:string}) {
  return <span className={"t-badge "+tone}><i aria-hidden="true"/>{children}</span>;
}
export function issuanceTone(state:string) {return state==="complete"?"good":state==="manual_review"?"bad":"wait";}
export function deliveryTone(state:string) {return state==="accepted"?"good":["failed","ambiguous","review"].includes(state)?"bad":"wait";}
export function Field({label,children}:{label:string;children:ReactNode}){
  return <label className="t-field"><span>{label}</span>{children}</label>;
}
type Offer = Pick<OrganizerSummary["availability"][number],"productCode"|"name"|"batchCode"|"ticketTypeId">;
function FilterLabel({inline,label,children}:{inline:boolean;label:string;children:ReactNode}) {
  return inline ? <label>{label}{children}</label> : <Field label={label}>{children}</Field>;
}
export function offerOptions(summary:OrganizerSummary | undefined):Offer[] {
  const options = new Map<string,Offer>();
  for (const o of [...(summary?.distribution??[]),...(summary?.availability??[])]) {
    options.set(batchKey(o),o);
  }
  return [...options.values()];
}
function batchKey(a:Offer){ return [a.ticketTypeId,a.productCode??"",a.batchCode??""].join("|"); }
export function batchFilters(key:string):Pick<CommercialFilters,"ticketTypeId"|"batchCode"|"productCode">{
  if (!key) return {};
  const [ticketTypeId,productCode,batchCode]=key.split("|");
  return {ticketTypeId,...(productCode?{productCode}:{}),...(batchCode?{batchCode}:{})};
}
export function TicketMark({tone}:{tone:string}) {
  return <span className={"t-mark "+tone} aria-hidden="true"><svg width="32" height="27" viewBox="0 0 42 32">
    <g transform="rotate(-13 21 16)"><path fill="currentColor" d="M2 5h38v7a4 4 0 0 0 0 8v7H2v-7a4 4 0 0 0 0-8z"/>
      <path d="M29 6v20" stroke="var(--ticket-ink)" strokeDasharray="2 2"/>
      <path fill="var(--ticket-ink)" d="m15 10 1.4 3.7 4 .2-3.1 2.5 1 4-3.3-2.2-3.4 2.2 1.1-4-3.1-2.5 4-.2z"/></g></svg></span>;
}
export function ProductFilters({availability,product,batch,onProduct,onBatch,inline=false}:{availability:Offer[];product:string;batch:string;
  onProduct:(s:string)=>void;onBatch:(s:string)=>void;inline?:boolean}) {
  const products=new Map<string,string>();
  for(const a of availability) if(a.productCode) products.set(a.productCode,a.name);
  const scope=availability.filter(a=>!product||a.productCode===product);
  return <><FilterLabel inline={inline} label="Producto"><select aria-label="Producto" value={product} onChange={e=>onProduct(e.target.value)}>
    <option value="">Todos los productos</option>{[...products].map(([code,name])=><option key={code} value={code}>{name} · {code}</option>)}
  </select></FilterLabel><FilterLabel inline={inline} label="Tanda"><select aria-label="Tanda" value={batch} onChange={e=>onBatch(e.target.value)}>
    <option value="">Todas las tandas</option>{scope.map(a=><option key={batchKey(a)} value={batchKey(a)}>{a.batchCode??"Sin tanda"} · {a.name} ({a.productCode})</option>)}
  </select></FilterLabel></>;
}
export function CursorPager({index,size,shown,total,hasNext,prev,next}:{index:number;size:number;shown:number;total:string;hasNext:boolean;prev:()=>void;next:()=>void}){
  const pages=(BigInt(total)+BigInt(size)-1n)/BigInt(size);
  return <div className="t-pages"><span>{shown?index*size+1+"–"+(index*size+shown)+" de "+total:"0 resultados"}</span>
    <div><button type="button" className="t-icon" aria-label="Página anterior" disabled={!index} onClick={prev}><ChevronLeft size={16}/></button>
      <span>{index+1} / {pages.toString()==="0"?"1":pages.toString()}</span>
      <button type="button" className="t-icon" aria-label="Página siguiente" disabled={!hasNext} onClick={next}><ChevronRight size={16}/></button></div></div>;
}
