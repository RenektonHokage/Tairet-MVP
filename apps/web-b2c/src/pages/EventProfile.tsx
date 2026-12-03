import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { EventsV1PublicEventView } from "../components/event-profile/EventsV1PublicEventView";
import { PublicLayout } from "../components/prelaunch/PublicLayout";
import { readEventProfile, type EventProfileResponse } from "../lib/eventsCatalog";

function ProfileBySlug({ slug }: { slug: string }) {
  const [catalog, setCatalog] = useState<EventProfileResponse | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setCatalog(null);
    readEventProfile(slug, controller.signal)
      .then(next => { if (!controller.signal.aborted) setCatalog(next); })
      .catch(() => { if (!controller.signal.aborted) setCatalog({ result: { kind: "unavailable" } }); });
    return () => controller.abort();
  }, [slug, revision]);

  const result = catalog?.result;
  const event = result?.kind === "found" ? result.value : null;
  const missing = result?.kind === "not_found";
  const invalid = result?.kind === "invalid_data";
  return <PublicLayout page="perfil" title={event?.title ?? "Evento"}>
    {event ? <EventsV1PublicEventView key={event.id} event={event} profile={catalog?.profile} accessDate={catalog?.accessDate} />
      : <div className="event-profile ep-state">
          {!result ? <p role="status">Cargando evento…</p> : <>
            <h1>{missing ? "Evento no encontrado" : invalid ? "Información del evento no disponible" : "Evento no disponible"}</h1>
            <p role={missing ? "status" : "alert"}>{missing ? "No encontramos un evento publicado con esta referencia."
              : invalid ? "La información recibida del evento no es válida." : "No se pudo cargar la información pública del evento."}</p>
            {!missing && <button type="button" onClick={() => setRevision(n => n + 1)}>Reintentar</button>}
            <Link to="/eventos">Volver a Eventos</Link>
          </>}
        </div>}
  </PublicLayout>;
}

export default function EventProfile() {
  const { eventId } = useParams();
  return <ProfileBySlug key={eventId} slug={eventId ?? ""} />;
}
