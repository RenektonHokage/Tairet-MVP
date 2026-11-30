import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Link } from "react-router-dom";
import cityPhoto from "../../assets/prelaunch/asuncion-noche.webp";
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

const MapView = lazy(() => import("./VenueMap"));
function CityPromos({ venues }: { venues: Venue[] }) {
  const track = useRef<HTMLDivElement>(null);
  const promos = venues.flatMap((venue) =>
    (venue.promotions ?? []).map((promo) => ({ promo, venue })),
  );
  useEffect(() => {
    const rail = track.current;
    if (!rail || promos.length < 2) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    const observe = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    observe.observe(rail);
    const timer = window.setInterval(() => {
      if (
        !visible ||
        document.hidden ||
        motion.matches ||
        rail.matches(":hover, :focus-within") ||
        rail.scrollWidth <= rail.clientWidth
      )
        return;
      const step =
        rail.firstElementChild?.getBoundingClientRect().width ??
        rail.clientWidth;
      rail.scrollTo({
        left:
          rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 2
            ? 0
            : rail.scrollLeft + step + 14,
        behavior: "smooth",
      });
    }, 6500);
    return () => {
      observe.disconnect();
      window.clearInterval(timer);
    };
  }, [promos.length]);
  if (!promos.length) return null;
  return (
    <section className="dis-promos">
      <header className="dis-section-head">
        <h2>Promociones</h2>
        {promos.length > 1 && (
          <div className="dis-promo-buttons">
            <button
              aria-label="Promoción anterior"
              onClick={() =>
                track.current?.scrollBy({ left: -340, behavior: "smooth" })
              }
            >
              <ChevronLeft size={17} />
            </button>
            <button
              aria-label="Promoción siguiente"
              onClick={() =>
                track.current?.scrollBy({ left: 340, behavior: "smooth" })
              }
            >
              <ChevronRight size={17} />
            </button>
          </div>
        )}
      </header>
      <div className="dis-promo-track" ref={track}>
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
                <img src={cityPhoto} alt="Asunción de noche" decoding="async" />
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
                  <div className="dis-tonight-grid">
                    {featured.map((v) => (
                      <VenueCard venue={v} city key={v.id} />
                    ))}
                  </div>
                ) : (
                  <CatalogStatus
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
            <Suspense fallback={<p role="status">Cargando mapa…</p>}>
              <MapView venues={venues} loading={query.isPending} />
            </Suspense>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
