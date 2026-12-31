import { useId, useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronDown, Users } from "lucide-react";
import type { ClubSeason } from "./clubTicketLinks";
import { profileContacts } from "@/lib/profileContacts";
import { clubConditions } from "@/lib/clubConditions";
import { ReservationLink } from "@/components/discovery/ProfileActions";
import { measure } from "@/components/prelaunch/analyticsRuntime";
import { Card } from "@/components/ui/card";
import { datedHoursParts, type LocalInfo } from "@/lib/locals";
import { buildWhatsAppReservationMessage } from "@/lib/whatsapp";


type OfferProps = {
  local: LocalInfo;
  title: "Entradas" | "Mesas";
  items: string[];
  season?: ClubSeason;
};

function OfferPrice({ value }: { value: string }) {
  const currency = /^(Desde\s+)?Gs\.\s*([\d.]+)$/i.exec(value);
  return (
    <span className="dis-offer-price">
      {currency ? (
        <>
          {currency[1] && <small>Desde </small>}
          {currency[2]} <small>Gs</small>
        </>
      ) : (
        value
      )}
    </span>
  );
}

type TicketProps = {
  name: string;
  price: ReactNode;
  paid: boolean;
  detail?: string;
};

function TicketCard({ name, price, paid, detail, children }: TicketProps & { children?: ReactNode }) {
  return (
    <article className="dis-offer dis-offer-ticket" data-paid={paid || undefined}>
      <div className="dis-offer-title">
        <h4>{paid && name === "Entrada" ? "Entrada general" : name}</h4>
        {detail && <span>{detail}</span>}
      </div>
      <div className="dis-offer-action">
        {price}
        {children}
      </div>
    </article>
  );
}

function DatedTicket({ season, ...ticket }: TicketProps & { season: ClubSeason }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const { dates, provider } = season;
  const door = provider === "Linke-Arte" && dates.length ? datedHoursParts(dates[0].hours).hours : "";
  const sharedDoor = door && dates.every(d => d.hours.startsWith(door + " · "));
  return (
    <>
      <TicketCard {...ticket}>
        {dates.length > 0 && (
          <button className="dis-dates-toggle" type="button" aria-expanded={open} aria-controls={panelId}
            onClick={() => setOpen(value => !value)}>
            {open ? "Ocultar fechas" : "Ver fechas"}
            <ChevronDown size={17} aria-hidden="true" />
          </button>
        )}
      </TicketCard>
      {dates.length > 0 && (
        <div id={panelId} className="dis-ticket-dates" hidden={!open}>
          <div className="dis-ticket-provider">
            {sharedDoor ? "Apertura de puertas · " + door : "Venta externa · " + provider}
          </div>
          {dates.map(({ iso, label, hours, url }) => (
            <a key={iso} href={url} target="_blank" rel="noopener noreferrer"
              onClick={() => measure({ name: "venue_ticket_click" })}
              aria-label={`${label} · ${hours} · Venta externa en ${provider}, abre en otra pestaña`}>
              <time dateTime={iso}>{label}</time>
              <span>{sharedDoor ? datedHoursParts(hours).announcement : hours}</span>
              <ArrowUpRight size={16} aria-hidden="true" />
            </a>
          ))}
        </div>
      )}
    </>
  );
}

export function ClubOfferRows(props: OfferProps) {
  const { local, title } = props;
  const conditions = clubConditions(local.additional_info ?? [], title, local.min_age);
  const rows = <OfferRows {...props} />;
  if (!conditions.size) return rows;
  const notes = (
    <div className="text-sm">
      {Array.from(conditions, ([label, lines]) => {
        const content = lines.map(line => <p key={line} className="text-muted-foreground">{line}</p>);
        return label ? (
          <details className="dis-regulation" key={label}>
            <summary>{label}</summary>
            {content}
          </details>
        ) : <div key="reservation">{content}</div>;
      })}
    </div>
  );
  return title === "Entradas" ? <>{rows}{notes}</> : <>{notes}{rows}</>;
}

function OfferRows({ local, title, items, season }: OfferProps) {
  const ticket = title === "Entradas";
  if (ticket) {
    if (!items.length) return null;
    // The opening's Hot Tickets rate is not a season-wide price.
    if (season?.provider === "Linke-Arte") {
      if (season.opening && !season.opening.onSale) {
        return <TicketCard name="Entrada general" paid price={null} detail="Linke-Arte desde el 23/12" />;
      }
      return <DatedTicket key={local.id} season={season} name="Entrada general" paid
        detail="Venta externa" price={<OfferPrice value={season.provider} />} />;
    }
    const rates = items.map(item => {
      const [name, price = ""] = item.split(" · ");
      const normalized = price.trim().replace(/^Desde\s+/i, "").trim();
      const free = /^(?:gratis|sin (?:cargo|costo)|gratuit[oa])$/i;
      const numeric = /^(?:(?:gs\.?|₲)\s*)?(\d{1,3}(?:\.\d{3})+|\d+)(?:\s*(?:gs\.?|₲))?$/i.exec(normalized);
      const amount = free.test(normalized) || (!normalized && free.test(name)) ? 0
        : numeric ? Number(numeric[1].replaceAll(".", "")) : null;
      return {name, price, amount};
    });
    const amounts = rates.flatMap(rate => rate.amount == null ? [] : [rate.amount]);
    const lowest = amounts.length ? Math.min(...amounts) : null;
    const offer = {
      name: rates.length === 1 ? rates[0].name : "Entrada",
      paid: local.commercial_mode === "informational" && lowest !== null && lowest > 0,
      price: lowest !== null
        ? <OfferPrice value={"Desde Gs. " + lowest.toLocaleString("es-PY")} />
        : rates.length === 1 && rates[0].price,
    };
    return season
      ? <DatedTicket key={local.id} season={season} {...offer} />
      : <TicketCard {...offer} />;
  }
  const instagram = season?.opening && profileContacts(local.additional_info, local.phone).instagram;
  return (
    <>
      {items.map((item, index) => {
        const [name, price, ...benefits] = item.split(" · ");
        const detailLines: string[] = [];
        const drinks = new Map<string, string[]>();
        for (const benefit of benefits) {
          const line = benefit.trim();
          const group = /^(?:bebidas\s+)?(con|sin) alcohol\s*:\s*(.*)$/i.exec(line);
          if (!group) {
            if (line) detailLines.push(line);
            continue;
          }
          const value = group[2].trim();
          if (!value || /^(?:no especificad[oa]s?|por confirmar)\.?$/i.test(value)) continue;
          const label = group[1].toLowerCase() === "con" ? "Con alcohol" : "Sin alcohol";
          drinks.set(label, [...(drinks.get(label) ?? []), value]);
        }
        for (const [label, values] of drinks) detailLines.push(label + ": " + values.join(" · "));
        const access = benefits
          .find((b) => /^Accesos: \d+$/.test(b))
          ?.split(": ")[1];
        return (
          <article
            className="dis-offer dis-offer-table"
            key={index}
          >
            <div className="dis-offer-title">
              <h4>{name}</h4>
              {access && (
                <span>
                  <Users size={15} aria-hidden="true" /> {access}<span className="sr-only"> accesos incluidos</span>
                </span>
              )}
            </div>
            <div className="dis-offer-action">
              {price && <OfferPrice value={price} />}
              {instagram ? (
                <a className="dis-reserve-link" href={instagram} target="_blank" rel="noopener noreferrer"
                  aria-label={"Reservar " + name + " por mensaje directo en Instagram"}>
                  Instagram <ArrowUpRight size={16} aria-hidden="true" />
                </a>
              ) : (
                <ReservationLink localId={local.id} placement="club_table" whatsapp={local.whatsapp} context={name + " en " + local.name}
                  message={buildWhatsAppReservationMessage({venueType: "club", venueName: local.name, tableType: name})} />
              )}
            </div>
            {detailLines.length > 0 && (
              <details className="dis-offer-benefits">
                <summary>
                  <span className="closed-label">Ver beneficios</span>
                  <span className="open-label">Ocultar beneficios</span>{" "}
                  <ChevronDown size={14} />
                </summary>
                {detailLines.map((line, i) => {
                  const sep = line.indexOf(": ");
                  return sep < 0 ? (
                    <p key={i}>{line}</p>
                  ) : (
                    <div key={i}>
                      <strong>{line.slice(0, sep)}</strong>
                      <p>{line.slice(sep + 2)}</p>
                    </div>
                  );
                })}
              </details>
            )}
          </article>
        );
      })}
    </>
  );
}

type SectionProps = OfferProps & { unavailable: boolean };

export default function ClubEditorialOffers({
  local,
  title,
  items,
  unavailable,
  season,
}: SectionProps) {
  if (!unavailable && !items.length && local.commercial_mode === "informational") return null;
  if (season && title === "Mesas" && !season.tables) return null;
  if (season && title === "Entradas" && !season.dates.length &&
    !(season.opening && !season.opening.ended && !season.opening.onSale)) return null;
  return (
    <section className="space-y-4" aria-label={title}>
      <h3 className="text-lg font-semibold text-foreground">{title}</h3>
      <div className="grid gap-4">
        {title === "Mesas" && season?.opening &&
          <p className="text-sm text-muted-foreground">Opciones para la apertura del 2 de enero.</p>}
        {unavailable ? (
          <p role="status">
            La disponibilidad de {title.toLowerCase()} no se pudo cargar.
            Intentá nuevamente en unos minutos.
          </p>
        ) : (
          !items.length && (
            <Card className="p-5 text-muted-foreground">
              Información de {title.toLowerCase()} pendiente de confirmar.
            </Card>
          )
        )}
        <ClubOfferRows local={local} title={title} items={items} season={season} />
      </div>
    </section>
  );
}
