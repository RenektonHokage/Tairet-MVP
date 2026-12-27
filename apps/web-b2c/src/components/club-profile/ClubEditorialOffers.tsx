import { useId, useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronDown, Users } from "lucide-react";
import { availableTicketDates, clubTicketLinks, hasOpeningOffer, openingOffer } from "./clubTicketLinks";
import { profileContacts } from "@/lib/profileContacts";
import { clubConditions } from "@/lib/clubConditions";
import { useProfileDay } from "@/components/discovery/ProfileHours";
import { ReservationLink } from "@/components/discovery/ProfileActions";
import { measure } from "@/components/prelaunch/analyticsRuntime";
import { Card } from "@/components/ui/card";
import type { LocalInfo } from "@/lib/locals";
import { buildWhatsAppReservationMessage } from "@/lib/whatsapp";

export function clubProfileNotes(info: string[]) {
  const tickets: string[] = [],
    tables: string[] = [],
    additional: string[] = [];
  let previousWasTable = false;
  for (const line of info) {
    const extra = /^Beneficio de mesa:\s*(.+)$/i.exec(line.trim());
    if (previousWasTable && extra) {
      tables[tables.length - 1] += " · " + extra[1];
      continue;
    }
    const match = /^(entradas|mesas):\s*(.+)$/i.exec(line.trim());
    previousWasTable = match?.[1].toLowerCase() === "mesas";
    if (!match && !extra) {
      additional.push(line.trim());
    } else if (match)
      (match[1].toLowerCase() === "entradas" ? tickets : tables).push(match[2]);
  }
  return { tickets, tables, additional };
}

type OfferProps = {
  local: LocalInfo;
  title: "Entradas" | "Mesas";
  items: string[];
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

function DatedTicket({ local, ...ticket }: TicketProps & { local: LocalInfo }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const { serviceDay, date } = useProfileDay(local);
  const dates = availableTicketDates(local, serviceDay, date);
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
          <div className="dis-ticket-provider">Venta externa · Passline</div>
          {dates.map(({ iso, label, hours, url }) => (
            <a key={iso} href={url} target="_blank" rel="noopener noreferrer"
              onClick={() => measure({ name: "venue_ticket_click" })}
              aria-label={`${label} · ${hours} · Venta externa en Passline, abre en otra pestaña`}>
              <time dateTime={iso}>{label}</time>
              <span>{hours}</span>
              <ArrowUpRight size={16} aria-hidden="true" />
            </a>
          ))}
        </div>
      )}
    </>
  );
}

type RowsProps = OfferProps & { opening?: ReturnType<typeof openingOffer> };

export function ClubOfferRows(props: RowsProps) {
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

function OfferRows({ local, title, items, opening }: RowsProps) {
  const ticket = title === "Entradas";
  if (ticket) {
    if (!items.length) return null;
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
    if (opening) return (
      <TicketCard {...offer} detail={opening.onSale ? "Venta externa" : "Linke-Arte desde el 23/12"}>
        {opening.onSale && (
          <a className="dis-dates-toggle" href={opening.url} target="_blank" rel="noopener noreferrer"
            onClick={() => measure({ name: "venue_ticket_click" })}
            aria-label="Ver entradas de Amelia en Linke-Arte, abre en otra pestaña">
            Linke-Arte <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        )}
      </TicketCard>
    );
    return clubTicketLinks(local)
      ? <DatedTicket key={local.id} local={local} {...offer} />
      : <TicketCard {...offer} />;
  }
  const instagram = opening && profileContacts(local.additional_info, local.phone).instagram;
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

export default function ClubEditorialOffers(props: SectionProps) {
  return hasOpeningOffer(props.local) ? <OpeningSection {...props} /> : <OffersSection {...props} />;
}

function OpeningSection(props: SectionProps) {
  const { serviceDay, date } = useProfileDay(props.local);
  const opening = openingOffer(props.local, serviceDay, date);
  return !opening || opening.ended ? null : <OffersSection {...props} opening={opening} />;
}

function OffersSection({
  local,
  title,
  items,
  unavailable,
  opening,
}: SectionProps & { opening?: ReturnType<typeof openingOffer> }) {
  if (!unavailable && !items.length && local.commercial_mode === "informational") return null;
  return (
    <section className="space-y-4" aria-label={title}>
      <h3 className="text-lg font-semibold text-foreground">{title}</h3>
      <div className="grid gap-4">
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
        <ClubOfferRows local={local} title={title} items={items} opening={opening} />
      </div>
    </section>
  );
}
