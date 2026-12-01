import { Card } from "@/components/ui/card";

export function clubProfileNotes(info: string[]) {
  const tickets: string[] = [],
    tables: string[] = [],
    additional: string[] = [];
  for (const line of info) {
    const match = /^(entradas|mesas):\s*(.+)$/i.exec(line.trim());
    if (!match) additional.push(line);
    else
      (match[1].toLowerCase() === "entradas" ? tickets : tables).push(match[2]);
  }
  return { tickets, tables, additional };
}

export function ClubOfferRows({ items }: { items: string[] }) {
  return (
    <>
      {items.map((item, index) => {
        const [name, price, ...benefits] = item.split(" · ");
        return (
          <Card
            key={index}
            className="rounded-xl border border-border/60 p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <strong>{name}</strong>
              {price && <span className="text-lg font-semibold">{price}</span>}
            </div>
            {benefits.length > 0 && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-muted-foreground">
                  Ver beneficios
                </summary>
                <p className="mt-2">{benefits.join(" · ")}</p>
              </details>
            )}
          </Card>
        );
      })}
    </>
  );
}

export default function ClubEditorialOffers({
  title,
  items,
  unavailable,
}: {
  title: "Entradas" | "Mesas";
  items: string[];
  unavailable: boolean;
}) {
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
          items.length === 0 && (
            <Card className="p-5 text-muted-foreground">
              Información de {title.toLowerCase()} pendiente de confirmar.
            </Card>
          )
        )}
        <ClubOfferRows items={items} />
      </div>
    </section>
  );
}
