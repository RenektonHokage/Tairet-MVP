import { useState } from "react";
import { CalendarDays, Clock3, IdCard, ShieldCheck, Users, WineOff } from "lucide-react";
import type { EventsV1PublicEventProjection } from "../../lib/events-v1-contracts";
import type { EventPublicProfile } from "../../lib/eventsCatalog";
import { EventLocationMap } from "./EventLocationMap";
import { EventOfferSelector } from "./EventOfferSelector";
import { profileSchedule } from "./profilePresentation";
import "./publicEventProfile.css";

type Props = { event: EventsV1PublicEventProjection; profile?: EventPublicProfile; accessDate?: string };

function Cover({ image, title }: { image: string | null; title: string }) {
  const [failed, setFailed] = useState(false);
  return <div className="ep-hero">
    {image && !failed
      ? <img src={image} alt={"Imagen de " + title} onError={() => setFailed(true)} referrerPolicy="no-referrer" {...{ fetchpriority: "high" }} />
      : <span className="ep-photo-missing">Imagen no disponible</span>}
  </div>;
}

function conditionIcon(text: string) {
  if (/documento|cédula|identidad/i.test(text)) return IdCard;
  if (/(?:no se permite|prohibid).*?(?:bebida|alcohol)/i.test(text)) return WineOff;
  return ShieldCheck;
}

export function EventsV1PublicEventView({ event, profile, accessDate }: Props) {
  const schedule = profileSchedule(event.startAt, profile?.endAt ?? null, event.timeZone);
  const age = event.policy.agePolicyLabel ?? profile?.agePolicyLabel;
  const conditions = profile?.conditions ?? [];
  return <article className="event-profile" aria-labelledby="event-profile-title">
    <div className="ep-layout">
      <Cover key={event.imageUrl} image={event.imageUrl} title={event.title} />
      <div className="ep-content">
        <div className="ep-primary">
          <section className="ep-overview" aria-labelledby="event-profile-title">
            <div className="ep-introduction">
              {!!profile?.tags.length && <p className="ep-eyebrow">{profile.tags.join(" · ")}</p>}
              <h1 id="event-profile-title">{event.title}</h1>
              {event.description && <p className="ep-description">{event.description}</p>}
              <p className="ep-organizer">Organiza {event.organizerName}</p>
            </div>
            <dl className="ep-facts">
              <div className="ep-fact">
                <CalendarDays size={21} strokeWidth={1.5} aria-hidden="true" />
                <div><dt>Fecha</dt><dd className="ep-day">
                  {schedule.day ? <time dateTime={event.startAt}>{schedule.day}</time> : "Fecha no informada"}
                </dd></div>
              </div>
              <div className="ep-facts-row">
                <div className="ep-fact">
                  <Clock3 size={20} strokeWidth={1.5} aria-hidden="true" />
                  <div><dt>Horario</dt><dd>{schedule.hours || "No informado"}{schedule.endNote && <small>{schedule.endNote}</small>}</dd></div>
                </div>
                {age && <div className="ep-fact">
                  <Users size={20} strokeWidth={1.5} aria-hidden="true" />
                  <div><dt>Edad de ingreso</dt><dd>{age}</dd></div>
                </div>}
              </div>
            </dl>
          </section>
          <EventOfferSelector event={event} profile={profile} accessDate={accessDate} day={schedule.day} />
        </div>
        <div className="ep-summary">
          <EventLocationMap venueName={event.venueName}
            address={event.locationLabel === event.venueName ? "" : event.locationLabel}
            coordinates={profile?.coordinates ?? null} />
          {conditions.length > 0 && <section className="ep-conditions" aria-labelledby="event-profile-conditions">
            <h2 id="event-profile-conditions">Condiciones de ingreso</h2>
            <ul>{conditions.map((condition, i) => {
              const Icon = conditionIcon(condition);
              return <li key={i}><Icon size={25} strokeWidth={1.4} aria-hidden="true" /><p>{condition}</p></li>;
            })}</ul>
          </section>}
          {profile?.state === "partial" && <p className="ep-data-note" role="status">Algunos detalles del evento no tienen un formato válido.</p>}
          {profile?.state === "unavailable" && <p className="ep-data-note" role="status">No se pudieron cargar los detalles adicionales del evento.</p>}
        </div>
      </div>
    </div>
  </article>;
}
