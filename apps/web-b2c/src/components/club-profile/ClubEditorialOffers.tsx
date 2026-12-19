import { ArrowUpRight, ChevronDown, Users } from "lucide-react";
import { availableTicketDates, clubTicketLinks } from "./clubTicketLinks";
import { useProfileDay } from "@/components/discovery/ProfileHours";
import { ReservationLink } from "@/components/discovery/ProfileActions";
import { Card } from "@/components/ui/card";
import type { LocalInfo } from "@/lib/locals";
import {
  buildWhatsAppInquiryMessage,

} from "@/lib/whatsapp";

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
    if (!match && !extra) additional.push(line);
    else if (match)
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

function ExternalTickets({ local }: { local: LocalInfo }) {
  const { serviceDay, date } = useProfileDay(local);
  const dates = availableTicketDates(local, serviceDay, date);
  if (!dates.length) return null;
  return (
    <div className="dis-ticket-dates">
      <h4>Entradas por fecha en All Ingressos</h4>
      {dates.map(({ iso, label, hours, url }) => (
        <a key={iso} href={url} target="_blank" rel="noopener noreferrer"
          aria-label={`Entradas en All Ingressos · ${label} · ${hours}`}>
          <time dateTime={iso}>{label}</time>
          <span>{hours}</span>
          <ArrowUpRight size={16} aria-hidden="true" />
        </a>
      ))}
    </div>
  );
}

export function ClubOfferRows({ local, title, items }: OfferProps) {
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
    const dated = clubTicketLinks(local);
    const includesFee = dated && local.additional_info?.some(line =>
      /^El primer lote de All Ingressos incluye Gs\. [\d.]+ de servicio\.?$/i.test(line.trim()));
    return (
      <>
        <article className="dis-offer dis-offer-ticket">
          <div className="dis-offer-title">
            <h4>{rates.length === 1 ? rates[0].name : "Entrada"}</h4>
            {includesFee && <span>Primer lote con servicio incluido</span>}
          </div>
          <div className="dis-offer-action">{lowest !== null
            ? <OfferPrice value={"Desde Gs. " + lowest.toLocaleString("es-PY")} />
            : rates.length === 1 && rates[0].price}</div>
        </article>
        {dated && <ExternalTickets local={local} />}
      </>
    );
  }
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
              <ReservationLink localId={local.id} placement="club_table" whatsapp={local.whatsapp} context={name + " en " + local.name}
                message={buildWhatsAppInquiryMessage({venueType: "club", venueName: local.name, tableType: name})} />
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

export default function ClubEditorialOffers({
  local,
  title,
  items,
  unavailable,
}: OfferProps & { unavailable: boolean }) {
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
        <ClubOfferRows local={local} title={title} items={items} />
      </div>
    </section>
  );
}
