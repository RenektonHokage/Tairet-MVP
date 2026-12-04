import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowRight, Ticket, X } from "lucide-react";
import { Link } from "react-router-dom";
import { AccessPaidCheckout } from "../shared/AccessPaidCheckout";
import {
  createAccessBancardSingleBuy, AccessBancardSingleBuyError, getAccessBancardSingleBuyErrorMessage,
} from "../../lib/accessPayments";
import { EventsCheckoutSession, type EventCheckoutRequest } from "../../lib/eventsCheckoutSession";
import { useCertificationSession } from "../../lib/certificationAccess";
import { fetchAccessPublicStatus } from "../../lib/accessPublicStatus";
import { getApiBase } from "../../lib/api";
import type { EventsV1PublicEventProjection } from "../../lib/events-v1-contracts";
import { formatPygAmount } from "../../lib/events-v1-contracts/publicEventPresentation";
import "./event-checkout.css";

type Props = {
  event: EventsV1PublicEventProjection;
  accessDate: string;
  productId?: string;
  quantity: number;
  className?: string;
};

const fields = [
  ["name", "Nombre", "text", "given-name"],
  ["last_name", "Apellido", "text", "family-name"],
  ["email", "Email de entrega", "email", "email"],
  ["phone", "Teléfono", "tel", "tel"],
  ["document", "Documento", "text", "off"],
] as const;

export function EventsV1Checkout({ event, accessDate, productId, quantity, className }: Props) {
  const cert = useCertificationSession();
  const session = useMemo(() => new EventsCheckoutSession(event.id, sessionStorage, {
    create: request => createAccessBancardSingleBuy(request, cert?.token),
    readStatus: (ref, signal) => fetchAccessPublicStatus(getApiBase(), ref, signal),
    describeError: error => error instanceof AccessBancardSingleBuyError
      ? { message: getAccessBancardSingleBuyErrorMessage(error.code), definitiveNoDispatch: error.definitiveNoDispatch }
      : { message: "No pudimos confirmar el resultado. Conservamos el mismo intento.", definitiveNoDispatch: false },
  }, cert?.storageScope), [event.id, cert?.token, cert?.storageScope]);
  const { attempt, busy, error, checking, closure, previousRef, blocked } =
    useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  useEffect(() => () => session.dispose(), [session]);

  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [hosted, setHosted] = useState(false);
  const selected = event.products.find(p => p.id === productId);
  const canSubmit = selected?.availability === "available" && Number.isInteger(quantity) && quantity >= 1 && quantity <= 10;

  async function start(request: EventCheckoutRequest) {
    if (await session.start(request) && dialog.current?.open) setHosted(true);
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (attempt || busy || blocked || !canSubmit || !selected) return;
    const data = new FormData(e.currentTarget);
    const value = (name: string) => String(data.get(name) ?? "").trim();
    void start({
      source_type: "event", event_id: event.id, local_id: null, access_date: accessDate,
      buyer: { name: value("name"), last_name: value("last_name"), email: value("email"), phone: value("phone"), document: value("document") },
      items: [{ access_ticket_type_id: selected.id, quantity }], idempotency_key: crypto.randomUUID(),
    });
  }
  const statusPath = (ref: string) => "/payments/access/status?ref=" + encodeURIComponent(ref);

  return <>
    <button type="button" className={className} disabled={!canSubmit && !attempt && !blocked && !previousRef}
      onClick={() => dialog.current?.showModal()}>
      {attempt || blocked ? "Retomar mi compra" : "Continuar con entradas"}<ArrowRight size={16} aria-hidden="true"/>
    </button>
    <dialog ref={dialog} className="ep-checkout-dialog" aria-labelledby={title} data-hosted={hosted || undefined}
      onClose={() => setHosted(false)}>
      <div className="ep-checkout-body">
        <button className="ep-checkout-close" type="button" aria-label="Cerrar checkout" onClick={() => dialog.current?.close()}><X size={18}/></button>
        <h2 id={title}>{attempt ? "Tu compra" : "Tu selección"}</h2>
        <p className="ep-checkout-caption">{event.title} · {event.venueName}</p>
        {previousRef && <p><Link to={statusPath(previousRef)}>Consultar la compra anterior</Link></p>}
        {attempt ? <div className="ep-checkout-recovery">
          <p>Tu intento de compra está guardado en esta pestaña. Recargar no inicia otro pago.</p>
          {attempt.response ? <>
            <strong>Total confirmado por el servidor · {formatPygAmount({ amountMinor: attempt.response.amount_gs, currency: "PYG" })}</strong>
            {!closure && <button type="button" className="ep-action" onClick={() => setHosted(true)}>Continuar con Bancard</button>}
            <Link to={statusPath(attempt.response.public_ref)}>Consultar pago y entrega</Link>
            {!closure && <button type="button" className="ep-checkout-secondary" disabled={checking || busy} onClick={() => void session.checkStatus()}>
              {checking ? "Consultando estado…" : "Comprobar si terminó"}
            </button>}
          </> : !closure && <button type="button" className="ep-action" disabled={busy} onClick={() => void start(attempt.request)}>
            {busy ? "Consultando…" : "Reintentar el mismo checkout"}
          </button>}
          {closure && <>
            <p>{closure === "delivered" ? "La compra está confirmada y sus entradas fueron enviadas." : "Este intento venció antes de iniciar el pago."} Podés iniciar una selección nueva.</p>
            <button type="button" className="ep-checkout-secondary" onClick={() => { if (session.beginNewSelection()) dialog.current?.close(); }}>Elegir otra compra</button>
          </>}
        </div> : !blocked && selected && canSubmit && <form className="ep-checkout-form" onSubmit={submit}>
          <div className="ep-checkout-selection">
            <Ticket size={22}/><div><strong>{selected.displayName}</strong><small>{selected.commercialBatchCode} · {quantity} {quantity === 1 ? "unidad" : "unidades"} · {quantity * selected.entriesPerUnit} {quantity * selected.entriesPerUnit === 1 ? "acceso" : "accesos"}</small></div>
            <span>{formatPygAmount(selected.price)} por unidad</span>
          </div>
          <div className="ep-checkout-fields">
            {fields.map(([name, label, type, autoComplete]) =>
              <label key={name}>{label}<input name={name} type={type} autoComplete={autoComplete} maxLength={name === "email" ? 254 : 120} required/></label>)}
          </div>
          <p className="ep-checkout-caption">El precio y el stock se confirman al iniciar el checkout. Al volver de Bancard podés consultar el estado de tu compra.</p>
          <button type="submit" className="ep-action" disabled={busy}>{busy ? "Iniciando…" : "Ir a Bancard"}<ArrowRight size={16}/></button>
        </form>}
        {error && <p role="alert" className="ep-checkout-error">{error}</p>}
      </div>
      {hosted && attempt?.response && !closure &&
        <AccessPaidCheckout publicRef={attempt.response.public_ref} processId={attempt.response.process_id} onClose={() => setHosted(false)}/>}
    </dialog>
  </>;
}
