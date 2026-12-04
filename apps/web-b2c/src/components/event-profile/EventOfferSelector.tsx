import { useId, useState } from "react";
import { Check, Minus, Plus, Ticket, Users, ArrowUpRight } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import type { EventsV1PublicEventProjection, EventsV1PublicEventProductProjection as Product } from "../../lib/events-v1-contracts";
import { getProductAvailabilityLabel } from "../../lib/events-v1-contracts/publicEventPresentation";
import type { EventPublicProfile } from "../../lib/eventsCatalog";
import { useCertificationSession } from "../../lib/certificationAccess";
import { EventsV1Checkout } from "./EventsV1Checkout";
import { money, tableInquiry, type EditorialTable } from "./profilePresentation";

type Offers = {
  event: EventsV1PublicEventProjection;
  profile?: EventPublicProfile;
  accessDate?: string;
  day: string;
};

function OptionCard({ name, value, chosen, text, onChoose, disabled, heading, basis, price }: {
  name: string; value: string; chosen: boolean; text: string; onChoose: () => void; disabled?: boolean;
  heading: string; basis: string; price: string;
}) {
  return <label className="ep-option" data-selected={chosen || undefined} data-disabled={disabled || undefined}>
    <input className="sr-only" type="radio" name={name} value={value} checked={chosen} disabled={disabled} onChange={onChoose} />
    <span className="ep-option-heading"><strong>{heading}</strong><span className="ep-choice" aria-hidden="true">{chosen && <Check size={11} />}</span></span>
    <span className="ep-option-info">{text}</span>
    <span className="ep-option-price"><small>{basis}</small><strong>{price}</strong></span>
  </label>;
}

function Quantity({ value, maximum, onChange, label, detail, subject }: {
  value: number; maximum: number; onChange: (n: number) => void; label: string; detail: string; subject: string;
}) {
  return <div className="ep-quantity">
    <div><p className="ep-quantity-label">{label}</p><small>{detail}</small></div>
    <div className="ep-stepper" role="group" aria-label={label}>
      <button type="button" disabled={value <= 1} onClick={() => onChange(value - 1)} aria-label={"Reducir " + subject}><Minus size={16} aria-hidden="true" /></button>
      <output aria-live="polite">{value}</output>
      <button type="button" disabled={value >= maximum} onClick={() => onChange(value + 1)} aria-label={"Aumentar " + subject}><Plus size={16} aria-hidden="true" /></button>
    </div>
  </div>;
}

function Details({ heading, items }: { heading: string; items: readonly string[] }) {
  if (!items.length) return null;
  return <div className="ep-includes"><p>{heading}</p><ul>
    {items.map((item, i) => <li key={i}><Check size={13} aria-hidden="true" /><span>{item}</span></li>)}
  </ul></div>;
}

function Amount({ label, value }: { label: string; value: string }) {
  return <div className="ep-total"><span>{label}</span><strong aria-live="polite">{value}</strong></div>;
}

function TableChoice({ table, people, day, title, contact, setPeople }: {
  table: EditorialTable; people: number; day: string; title: string; contact: string | null; setPeople: (n: number) => void;
}) {
  const href = tableInquiry(contact, title, day, table, people);
  const basis = table.priceBasis === "person" ? "por persona" : "por mesa";
  return <>
    <Details heading="Incluye" items={table.benefits} />
    <Details heading="Condiciones de la mesa" items={table.conditions} />
    <Quantity value={people} maximum={table.capacity} onChange={setPeople} label="Personas en la consulta"
      detail={"Hasta " + table.capacity + (table.capacity === 1 ? " persona" : " personas")} subject="personas" />
    <Amount label={"Precio referencial" + (table.priceBasis ? " " + basis : "")} value={table.priceGs === null ? "A consultar" : money(table.priceGs)} />
    {href ? <a className="ep-action" target="_blank" rel="noopener noreferrer" href={href}>
      Consultar esta mesa <ArrowUpRight size={16} aria-hidden="true"/>
    </a> : <p className="ep-unavailable" role="status">La consulta por WhatsApp no está disponible.</p>}
    <p className="ep-disclosure">Consultá disponibilidad con la organización. Esta consulta no reserva la mesa.</p>
  </>;
}

function ticketDetails(product: Product) {
  const n = product.entriesPerUnit;
  return [n === 1 ? "1 acceso individual por unidad" : n + " accesos individuales por unidad"];
}

export function EventOfferSelector({ event, profile, accessDate, day }: Offers) {
  const radioId = useId();
  const quantityLimit = useCertificationSession() ? 1 : 10;
  const tables = profile?.tables ?? [];
  const [tab, setTab] = useState("tickets");
  const [productId, setProductId] = useState(event.products.find(p => p.availability === "available")?.id);
  const [tableId, setTableId] = useState(tables[0]?.id);
  const [quantity, setQuantity] = useState(1);
  const [people, setPeople] = useState(1);
  const selected = event.products.find(p => p.id === productId && p.availability === "available");
  const selectedTable = tables.find(t => t.id === tableId) ?? tables[0];
  const activeTab = tables.length ? tab : "tickets";
  const ticket = <>
    <fieldset className="ep-options"><legend className="sr-only">Entradas y tandas</legend>
      {event.products.map(p => <OptionCard key={p.id} value={p.id} name={radioId + "-ticket"} chosen={p.id === selected?.id}
        disabled={p.availability !== "available"} onChoose={() => setProductId(p.id)} heading={p.displayName}
        text={p.commercialBatchCode + " · " + getProductAvailabilityLabel(p.availability)}
        basis={p.entriesPerUnit === 1 ? "Por entrada" : "Por unidad"} price={money(p.price.amountMinor)} />)}
    </fieldset>
    {selected ? <>
      <Details heading="Incluye" items={ticketDetails(selected)} />
      <Quantity value={quantity} maximum={quantityLimit} onChange={setQuantity} label="Unidades"
        detail={`Máximo ${quantityLimit} · ` + quantity * selected.entriesPerUnit + (quantity * selected.entriesPerUnit === 1 ? " acceso" : " accesos")} subject="unidades" />
      <Amount label="Total de la selección" value={money(BigInt(selected.price.amountMinor) * BigInt(quantity))} />
    </> : <p className="ep-unavailable" role="status">No hay entradas disponibles para esta selección.</p>}
    {accessDate && <EventsV1Checkout event={event} accessDate={accessDate} productId={selected?.id} quantity={quantity} className="ep-action" />}
  </>;
  const table = selectedTable && <>
    <fieldset className="ep-options"><legend className="sr-only">Mesas informativas</legend>
      {tables.map(t => <OptionCard key={t.id} value={t.id} name={radioId + "-table"} chosen={selectedTable.id === t.id}
        onChoose={() => { setTableId(t.id); setPeople(previous => Math.min(previous, t.capacity)); }}
        heading={t.name} text={"Hasta " + t.capacity + (t.capacity === 1 ? " persona" : " personas") + " · Consultar disponibilidad"}
        basis={t.priceBasis ? t.priceBasis === "person" ? "Referencia por persona" : "Referencia por mesa" : "Precio referencial"}
        price={t.priceGs === null ? "A consultar" : money(t.priceGs)} />)}
    </fieldset>
    <TableChoice table={selectedTable} people={people} day={day} title={event.title} contact={profile?.contactWhatsapp ?? null} setPeople={setPeople} />
  </>;
  return <section className="ep-access" aria-labelledby="ep-access-title">
    <header className="ep-access-heading">
      <p className="ep-eyebrow">Tu acceso</p>
      <h2 id="ep-access-title">{tables.length ? "Elegí cómo vivirlo." : "Elegí tu entrada."}</h2>
      <p className="ep-help">{activeTab === "tickets" ? "Elegí tu entrada, su tanda y las unidades." : "Seleccioná una mesa e indicá cuántas personas quieren consultar."}</p>
    </header>
    {tables.length ? <Tabs value={activeTab} onValueChange={setTab}>
      <TabsList className="ep-tabs" aria-label="Tipo de acceso">
        <TabsTrigger className="ep-tab" value="tickets"><Ticket size={16} aria-hidden="true" />Entradas</TabsTrigger>
        <TabsTrigger className="ep-tab" value="tables"><Users size={16} aria-hidden="true" />Mesas</TabsTrigger>
      </TabsList>
      <TabsContent className="ep-tabpanel" value="tickets" forceMount>{ticket}</TabsContent>
      <TabsContent className="ep-tabpanel" value="tables" forceMount>{table}</TabsContent>
    </Tabs> : ticket}
  </section>;
}
