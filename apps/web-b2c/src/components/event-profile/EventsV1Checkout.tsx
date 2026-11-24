import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { Button } from "../ui/button";
import { AccessPaidCheckout } from "../shared/AccessPaidCheckout";
import {
  createAccessBancardSingleBuy, AccessBancardSingleBuyError, getAccessBancardSingleBuyErrorMessage,
} from "../../lib/accessPayments";
import { EventsCheckoutSession, type EventCheckoutRequest } from "../../lib/eventsCheckoutSession";
import { fetchAccessPublicStatus } from "../../lib/accessPublicStatus";
import { getApiBase } from "../../lib/api";
import type { EventsV1PublicEventProjection } from "../../lib/events-v1-contracts";
import { formatPygAmount } from "../../lib/events-v1-contracts/publicEventPresentation";

export function EventsV1Checkout({event, accessDate}:{event:EventsV1PublicEventProjection;accessDate:string}) {
  const session=useMemo(()=>new EventsCheckoutSession(event.id,sessionStorage,{
    create:createAccessBancardSingleBuy,
    readStatus:(ref,signal)=>fetchAccessPublicStatus(getApiBase(),ref,signal),
    describeError:error=>error instanceof AccessBancardSingleBuyError
      ? {message:getAccessBancardSingleBuyErrorMessage(error.code),definitiveNoDispatch:error.definitiveNoDispatch}
      : {message:"No pudimos confirmar el resultado. Conservamos el mismo intento.",definitiveNoDispatch:false},
  }),[event.id]);
  const state=useSyncExternalStore(session.subscribe,session.getSnapshot,session.getSnapshot);
  useEffect(()=>()=>session.dispose(),[session]);
  const {attempt,busy,error,checking,closure,previousRef,blocked}=state;
  const [productId,setProductId]=useState(event.products.find(p=>p.availability==="available")?.id??"");
  const [open,setOpen]=useState(false);
  const selected=event.products.find(p=>p.id===productId);
  const start=async(request:EventCheckoutRequest)=>{
    if(await session.start(request))setOpen(true);
  };
  return <section className="mx-auto max-w-5xl px-4 pb-8" aria-labelledby="event-buy-title">
    <h2 id="event-buy-title" className="text-2xl font-semibold">Comprar entradas</h2>
    {previousRef&&<p className="mt-4"><Link className="underline" to={"/payments/access/status?ref="+encodeURIComponent(previousRef)}>Consultar la compra anterior</Link></p>}
    {attempt ? <div className="mt-4 space-y-4 rounded-xl border p-5">
      <p>Tu intento de compra está guardado en esta pestaña. Recargar no inicia otro pago.</p>
      {attempt.response ? <>
        <p>Total confirmado por el servidor: {formatPygAmount({amountMinor:attempt.response.amount_gs,currency:"PYG"})}</p>
        {!closure&&<Button onClick={()=>setOpen(true)}>Continuar con Bancard</Button>}{" "}
        <Link className="underline" to={"/payments/access/status?ref="+encodeURIComponent(attempt.response.public_ref)}>Consultar pago y entrega</Link>
        {!closure&&<div><Button variant="outline" disabled={checking||busy} onClick={()=>void session.checkStatus()}>{checking?"Consultando estado…":"Comprobar si terminó"}</Button></div>}
        {open&&!closure&&<AccessPaidCheckout publicRef={attempt.response.public_ref} processId={attempt.response.process_id} onClose={()=>setOpen(false)}/>}
      </> : !closure&&<Button disabled={busy} onClick={()=>void start(attempt.request)}>{busy?"Consultando…":"Reintentar el mismo checkout"}</Button>}
      {closure&&<div className="space-y-3">
        <p>{closure==="delivered"?"La compra está confirmada y sus entradas fueron enviadas.":"Este intento venció antes de iniciar el pago."} Podés iniciar una selección nueva.</p>
        <Button onClick={()=>{if(session.beginNewSelection())setOpen(false);}}>Elegir otra compra</Button>
      </div>}
    </div> : !blocked&&<form className="mt-4 grid gap-4 rounded-xl border p-5 sm:grid-cols-2" onSubmit={e=>{
      e.preventDefault();if(busy||!selected||selected.availability!=="available")return;
      const data=new FormData(e.currentTarget);
      const value=(name:string)=>String(data.get(name)??"").trim();
      const request:EventCheckoutRequest={
        source_type:"event",event_id:event.id,local_id:null,access_date:accessDate,
        buyer:{name:value("name"),last_name:value("last_name"),email:value("email"),phone:value("phone"),document:value("document")},
        items:[{access_ticket_type_id:selected.id,quantity:Number(data.get("quantity"))}],idempotency_key:crypto.randomUUID(),
      };void start(request);
    }}>
      <label className="grid gap-1">Entrada y tanda
        <select className="rounded border bg-background p-2" value={productId} onChange={e=>setProductId(e.target.value)} required>
          <option value="" disabled>Seleccionar entrada</option>
          {event.products.map(p=><option key={p.id} value={p.id} disabled={p.availability!=="available"}>{p.displayName} · {p.commercialBatchCode} · {formatPygAmount(p.price)}</option>)}
        </select>
      </label>
      <label className="grid gap-1">Cantidad<input className="rounded border bg-background p-2" name="quantity" type="number" min="1" max="10" defaultValue="1" required/></label>
      {([["name","Nombre","text"],["last_name","Apellido","text"],["email","Email de entrega","email"],["phone","Teléfono","tel"],["document","Documento","text"]] as const).map(([name,label,type])=>
        <label key={name} className="grid gap-1">{label}<input className="rounded border bg-background p-2" name={name} type={type} maxLength={name==="email"?254:120} required/></label>)}
      <p className="text-sm text-muted-foreground sm:col-span-2">El precio y el stock se confirman al iniciar el checkout. Volver desde Bancard no confirma el pago: consultá el estado de tu orden.</p>
      <Button type="submit" disabled={busy||!selected||selected.availability!=="available"}>{busy?"Iniciando…":"Ir a Bancard"}</Button>
    </form>}
    {error&&<p role="alert" className="mt-4 text-destructive">{error}</p>}
  </section>;
}
