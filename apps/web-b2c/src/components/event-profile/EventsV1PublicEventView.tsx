import * as React from "react";

import type {
  EventsV1PublicEventProjection,
  EventsV1ReadResult,
} from "../../lib/events-v1-contracts/index";
import {
  formatAgePolicy,
  formatEntriesPerUnit,
  formatEventStart,
  formatPygAmount,
  getProductAvailabilityLabel,
} from "../../lib/events-v1-contracts/publicEventPresentation";

export interface EventsV1PublicEventViewProps {
  readonly result: EventsV1ReadResult<EventsV1PublicEventProjection>;
}

interface PublicReadStateProps {
  readonly title: string;
  readonly message: string;
}

function PublicReadState({
  title,
  message,
}: PublicReadStateProps): React.ReactElement {
  return (
    <section
      className="mx-auto max-w-3xl px-4 py-16 text-center"
      aria-labelledby="events-v1-public-state-title"
    >
      <h1
        id="events-v1-public-state-title"
        className="text-3xl font-bold text-foreground"
      >
        {title}
      </h1>
      <p className="mt-4 text-muted-foreground">{message}</p>
    </section>
  );
}

function FoundPublicEvent({
  event,
}: {
  readonly event: EventsV1PublicEventProjection;
}): React.ReactElement {
  return (
    <article
      className="mx-auto max-w-5xl space-y-8 px-4 py-8"
      aria-labelledby="events-v1-public-event-title"
    >
      <header className="space-y-6">
        {event.imageUrl !== null ? (
          <img
            src={event.imageUrl}
            alt={"Afiche de " + event.title}
            className="aspect-[16/9] w-full rounded-xl object-cover"
            loading="lazy"
          />
        ) : (
          <div
            role="img"
            aria-label={"Imagen no disponible para " + event.title}
            className="flex aspect-[16/9] w-full items-center justify-center rounded-xl bg-muted text-muted-foreground"
          >
            Imagen no disponible
          </div>
        )}

        <div className="space-y-3">
          <h1
            id="events-v1-public-event-title"
            className="text-3xl font-bold text-foreground md:text-4xl"
          >
            {event.title}
          </h1>

          <dl className="grid gap-3 text-sm text-muted-foreground sm:grid-cols-2">
            <div>
              <dt className="font-medium text-foreground">Organiza</dt>
              <dd>{event.organizerName}</dd>
            </div>
            <div>
              <dt className="font-medium text-foreground">Lugar</dt>
              <dd>
                {event.venueName} · {event.locationLabel}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-foreground">Fecha y hora</dt>
              <dd>
                <time dateTime={event.startAt}>
                  {formatEventStart(event.startAt, event.timeZone)}
                </time>
              </dd>
            </div>
            <div>
              <dt className="font-medium text-foreground">Política de edad</dt>
              <dd>{formatAgePolicy(event.policy.agePolicyLabel)}</dd>
            </div>
          </dl>
        </div>
      </header>

      <section aria-labelledby="events-v1-public-description-title">
        <h2
          id="events-v1-public-description-title"
          className="text-2xl font-semibold text-foreground"
        >
          Acerca del evento
        </h2>
        <p className="mt-3 text-muted-foreground">
          {event.description ?? "Descripción no informada."}
        </p>
      </section>

      <section aria-labelledby="events-v1-public-products-title">
        <h2
          id="events-v1-public-products-title"
          className="text-2xl font-semibold text-foreground"
        >
          Productos y tandas
        </h2>

        {event.products.length > 0 ? (
          <ul className="mt-4 grid gap-4" aria-label="Catálogo del evento">
            {event.products.map((product) => (
              <li
                key={product.id}
                className="rounded-xl border border-border bg-card p-5"
              >
                <h3 className="text-lg font-semibold text-card-foreground">
                  {product.displayName}
                </h3>
                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="font-medium text-foreground">Producto</dt>
                    <dd className="text-muted-foreground">
                      {product.eventProductCode}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-foreground">Tanda</dt>
                    <dd className="text-muted-foreground">
                      {product.commercialBatchCode}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-foreground">Precio</dt>
                    <dd className="text-muted-foreground">
                      {formatPygAmount(product.price)}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-foreground">
                      Estado de catálogo
                    </dt>
                    <dd className="text-muted-foreground">
                      {getProductAvailabilityLabel(product.availability)}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium text-foreground">Accesos</dt>
                    <dd className="text-muted-foreground">
                      {formatEntriesPerUnit(product.entriesPerUnit)}
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-muted-foreground">
            Catálogo no disponible.
          </p>
        )}

        <p className="mt-4 text-sm text-muted-foreground">
          Los estados mostrados son informativos y no representan
          disponibilidad en tiempo real.
        </p>
      </section>
    </article>
  );
}

function assertNever(result: never): never {
  void result;
  throw new Error("Unhandled Events V1 public read result.");
}

export function EventsV1PublicEventView({
  result,
}: EventsV1PublicEventViewProps): React.ReactElement {
  switch (result.kind) {
    case "found":
      return <FoundPublicEvent event={result.value} />;
    case "not_found":
      return (
        <PublicReadState
          title="Evento no encontrado"
          message="No encontramos un evento publicado con esta referencia."
        />
      );
    case "unavailable":
      return (
        <PublicReadState
          title="Evento no disponible"
          message="La información pública de este evento no está disponible."
        />
      );
    case "forbidden":
      return (
        <PublicReadState
          title="Evento no disponible"
          message="La información pública de este evento no está disponible."
        />
      );
    case "invalid_data":
      return (
        <PublicReadState
          title="Información del evento no disponible"
          message="No pudimos presentar información válida para este evento."
        />
      );
    default:
      return assertNever(result);
  }
}
