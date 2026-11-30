import { useRef, useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { Link } from "react-router-dom";
import barPhoto from "../../assets/prelaunch/bares.webp";
import clubPhoto from "../../assets/prelaunch/discotecas.webp";
import {
  categoryName,
  categoryUrl,
  inAsuncion,
  usePublishedVenues,
  venueUrl,
  type Venue,
} from "@/lib/publicDiscovery";
import { VenueCard, VenuePhoto, CatalogStatus } from "./VenueCard";
import { PublicLayout } from "../prelaunch/PublicLayout";
import { cityCover } from "../prelaunch/coverPhotos";

import MapView from "./VenueMap";
import { useSnapRail } from "./useSnapRail";
import { useVenueEntrance } from "./useVenueEntrance";
function CityPromos({ venues }: { venues: Venue[] }) {
  const promos = venues.flatMap((venue) =>
    (venue.promotions ?? []).map((promo) => ({ promo, venue })),
  );
  const { rail } = useSnapRail(promos.length, true);
  useVenueEntrance(rail, promos.map(({ promo }) => promo.id).join(","), true);
  if (!promos.length) return null;
  return (
    <section className="dis-promos">
      <header className="dis-section-head">
        <h2>Promociones</h2>
      </header>
      <div
        className="dis-promo-track"
        ref={rail}
        aria-label="Promociones vigentes"
      >
        {promos.map(({ venue, promo }) => (
          <Link
            className="dis-promo"
            key={promo.id}
            state={{ from: "/asuncion" }}
            to={venueUrl(venue)}
          >
            {promo.image_url && <VenuePhoto src={promo.image_url} alt="" />}
            <span>
              <small>Promoción</small>
              <strong>{promo.title}</strong>
              <span>
                {venue.name}
                {promo.description ? " · " + promo.description : ""}
              </span>
            </span>
            <ArrowRight size={16} />
          </Link>
        ))}
      </div>
    </section>
  );
}

const cityClock = new Intl.DateTimeFormat("en", {
  timeZone: "America/Asuncion",
  hour: "2-digit",
  hourCycle: "h23",
});

export function CityDiscovery({ mapOnly = false }: { mapOnly?: boolean }) {
  const query = usePublishedVenues(),
    chooser = useRef<HTMLDialogElement>(null);
  const [choosing, setChoosing] = useState(false);
  const [door, setDoor] = useState<"bar" | "club">("bar");
  const venues = (query.isError ? [] : (query.data ?? [])).filter(inAsuncion);
  const hour = Number(cityClock.format(Date.now()));
  const tonight =
    hour >= 18 || hour < 6 ? venues.filter((v) => v.is_open_now === true) : [];
  const eligible = tonight.length ? tonight : venues;
  const recommendations = [...eligible].sort(
    (a, b) => Number(b.is_open_now === true) - Number(a.is_open_now === true),
  );
  const mixed = (["club", "bar"] as const).flatMap((kind) =>
    recommendations.filter((v) => v.type === kind).slice(0, 2),
  );
  const featured = [
    ...mixed,
    ...recommendations.filter((v) => !mixed.includes(v)),
  ].slice(0, 4);
  const cards = useSnapRail(mapOnly ? 0 : featured.length);
  useVenueEntrance(
    cards.rail,
    mapOnly ? "" : featured.map((v) => v.id).join(","),
    true,
  );
  return (
    <PublicLayout
      page={mapOnly ? "mapa" : "asuncion"}
      title={mapOnly ? "Mapa de Asunción" : "Asunción"}
    >
      <div className={"discovery dis-city" + (mapOnly ? " dis-map-only" : "")}>
        <div className="dis-wide">
          {!mapOnly && (
            <>
              <section className="dis-city-hero">
                <picture>
                  <source type="image/avif" media={cityCover.media} srcSet={cityCover.compact} />
                  <source type="image/avif" srcSet={cityCover.wide} />
                  <img src={cityCover.original} alt="Asunción de noche" decoding="async" {...{ fetchpriority: "high" }} />
                </picture>
                <div>
                  <h1>
                    Asunción
                    <br />
                    no duerme
                  </h1>
                  <p>Elegí dónde empieza tu noche.</p>
                </div>
              </section>
              <section className="dis-tonight">
                <header className="dis-section-head">
                  <h2>
                    {tonight.length ? "Para esta noche" : "Para explorar"}
                  </h2>
                  <button
                    onClick={() => {
                      setChoosing(true);
                      chooser.current?.showModal();
                    }}
                  >
                    Ver todos <ArrowRight size={17} />
                  </button>
                </header>
                {featured.length ? (
                  <>
                    <div
                      className="dis-tonight-grid"
                      ref={cards.rail}
                      id="city-featured-cards"
                    >
                      {featured.map((v) => (
                        <VenueCard venue={v} city key={v.id} />
                      ))}
                    </div>
                    {featured.length > 1 && cards.overflow && (
                      <div
                        className="dis-rail-dots"
                        role="group"
                        aria-label="Establecimientos destacados"
                      >
                        {featured.map((venue, i) => (
                          <button
                            key={venue.id}
                            aria-controls="city-featured-cards"
                            aria-label={`Mostrar ${venue.name}, ${i + 1} de ${featured.length}`}
                            aria-current={
                              cards.active === i ? "true" : undefined
                            }
                            onClick={() => cards.go(i)}
                          >
                            <span />
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <CatalogStatus
                    city
                    loading={query.isPending}
                    error={query.isError}
                    retry={() => void query.refetch()}
                    empty="Todavía no hay locales publicados en Asunción."
                  />
                )}
              </section>
              <CityPromos venues={venues} />
              <dialog
                className="dis-dialog dis-chooser"
                ref={chooser}
                onClose={() => setChoosing(false)}
                aria-labelledby="dis-choice-title"
              >
                {choosing && (
                  <img
                    className="dis-chooser-backdrop"
                    alt=""
                    src={
                      venues.find((v) => v.type === door && v.cover_url)
                        ?.cover_url || (door === "bar" ? barPhoto : clubPhoto)
                    }
                  />
                )}
                <button
                  className="dis-dialog-x"
                  aria-label="Cerrar categorías"
                  onClick={() => chooser.current?.close()}
                >
                  <X size={19} />
                </button>
                <div className="dis-chooser-content">
                  <small>Explorar TAIRET</small>
                  <h2 id="dis-choice-title">¿Qué te pinta hoy?</h2>
                  {(["bar", "club"] as const).map((kind) => (
                    <Link
                      to={categoryUrl(kind)}
                      key={kind}
                      onPointerEnter={() => setDoor(kind)}
                      onFocus={() => setDoor(kind)}
                    >
                      <strong>{categoryName[kind]}</strong>
                      <span>
                        {kind === "bar"
                          ? "Tomar algo, comer, terraza."
                          : "Música, pista y noche."}
                      </span>
                    </Link>
                  ))}
                </div>
              </dialog>
            </>
          )}
          {mapOnly && query.isError ? (
            <CatalogStatus error retry={() => void query.refetch()} />
          ) : (
            <MapView venues={venues} loading={query.isPending} />
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
