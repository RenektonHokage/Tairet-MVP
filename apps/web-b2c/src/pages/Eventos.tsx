import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { PublicLayout } from "@/components/prelaunch/PublicLayout";
import { listEvents } from "../lib/eventsCatalog";
import { formatEventStart } from "../lib/events-v1-contracts/publicEventPresentation";

export default function Eventos() {
  const events = useQuery({
    queryKey: ["public", "events", "catalog"],
    queryFn: ({ signal }) => listEvents(signal),
    retry: 1,
  });
  return (
    <PublicLayout page="eventos" title="Eventos">
      <section className="discovery dis-events">
        <div className="dis-inner">
          <Link className="dis-event-back" to="/inicio">
            <ArrowLeft size={16} /> Volver a inicio
          </Link>
          <h1>Eventos</h1>
          {events.isError ? (
            <div className="dis-status" role="alert">
              <p>No pudimos consultar los eventos.</p>
              <button onClick={() => void events.refetch()}>Reintentar</button>
            </div>
          ) : events.isPending ? (
            <div className="dis-event-loading" role="status">
              <span className="sr-only">Cargando eventos…</span>
              <i />
              <i />
            </div>
          ) : events.data.length === 0 ? (
            <p>No hay eventos publicados.</p>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2">
              {events.data.map((event) => (
                <li className="rounded-xl border p-6" key={event.slug}>
                  <h2>
                    <Link
                      className="underline"
                      to={"/evento/" + encodeURIComponent(event.slug)}
                    >
                      {event.title}
                    </Link>
                  </h2>
                  <p>{event.location_name}</p>
                  <p>{formatEventStart(event.starts_at, event.timezone)}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </PublicLayout>
  );
}
