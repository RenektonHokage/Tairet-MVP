import { ArrowUpRight, ChevronDown, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import type { LocalInfo } from "@/lib/locals";
import {
  buildWhatsAppInquiryMessage,
  buildPublicWhatsAppUrl,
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

export function ClubOfferRows({ local, title, items }: OfferProps) {
  const ticket = title === "Entradas";
  return (
    <>
      {items.map((item, index) => {
        const [name, price, ...benefits] = item.split(" · ");
        const access = benefits
          .find((b) => /^Accesos: \d+$/.test(b))
          ?.split(": ")[1];
        const message = buildWhatsAppInquiryMessage({
          venueType: "club",
          venueName: local.name,
          ...(ticket ? { ticketType: name } : { tableType: name }),
        });
        const url = buildPublicWhatsAppUrl(local.whatsapp, message);
        const phone = local.phone?.replace(/[ ()-]/g, "");
        const call = !url && phone && /^\+?[1-9]\d{7,14}$/.test(phone) ? "tel:" + phone : null;
        return (
          <article
            className={
              "dis-offer " + (ticket ? "dis-offer-ticket" : "dis-offer-table")
            }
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
              {url && (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={
                    (ticket ? "Consultar entrada" : "Consultar mesa") +
                    " por WhatsApp: " +
                    name
                  }
                >
                  Consultar <ArrowUpRight size={15} aria-hidden="true" />
                </a>
              )}
              {call && <a href={call} aria-label={"Llamar para consultar " + name}>
                Llamar <ArrowUpRight size={15} aria-hidden="true" />
              </a>}
            </div>
            {benefits.length > 0 && (
              <details className="dis-offer-benefits">
                <summary>
                  <span className="closed-label">Ver beneficios</span>
                  <span className="open-label">Ocultar beneficios</span>{" "}
                  <ChevronDown size={14} />
                </summary>
                {benefits.map((line, i) => {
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
