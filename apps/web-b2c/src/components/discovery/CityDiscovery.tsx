import { retryVenueOriginal, venueSrcSet } from "@/lib/venueImages";
import { useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import barPhoto from "../../assets/prelaunch/bares.webp";
import clubPhoto from "../../assets/prelaunch/discotecas.webp";
import {
  categoryFeaturedVenue,
  categoryName,
  categoryUrl,
  editorialCandidates,
  inAsuncion,
  usePublishedVenues,
  venueUrl,
  type Venue,
} from "@/lib/publicDiscovery";
import { VenueCard, CatalogStatus } from "./VenueCard";
import { PromoSummary } from "./PromoSummary";
import { PublicLayout } from "../prelaunch/PublicLayout";
import { cityCover } from "../prelaunch/coverPhotos";

import MapView from "./VenueMap";
import { useSnapRail } from "./useSnapRail";
import { usePromoMarquee } from "./usePromoMarquee";
import { useVenueEntrance } from "./useVenueEntrance";
function CityPromos({ venues }: { venues: Venue[] }) {
  const promos = venues.flatMap((venue) =>
    (venue.promotions ?? []).map((promo) => ({ promo, venue })),
  );
  const revision = promos.map(({ promo }) => promo.id).join(",");
  const { rail, strip, copies } = usePromoMarquee(revision);
  useVenueEntrance(strip, revision, true, rail);
  if (!promos.length) return null;
  const cards =
    promos.length > 1
      ? promos.concat(
          Array.from({ length: copies }, (_, i) => promos[i % promos.length]),
        )
      : promos;
  return (
    <section className="dis-promos">
      <header className="dis-section-head">
        <h2>Promociones</h2>
      </header>
      <div
        className="dis-promo-track"
        ref={rail}
        role="region"
        aria-roledescription="carrusel"
        aria-label="Promociones vigentes"
      >
        <div className="dis-promo-strip" ref={strip}>
          {cards.map(({ venue, promo }, i) => (
            <Link
              className="dis-promo"
              key={i < promos.length ? promo.id : "copy-" + i + "-" + promo.id}
              data-promo-copy={
                i >= promos.length ? i % promos.length : undefined
              }
              aria-hidden={i >= promos.length || undefined}
              tabIndex={i >= promos.length ? -1 : undefined}
              state={{ from: "/asuncion" }}
              to={venueUrl(venue)}
            >
              <PromoSummary promo={promo} />
              <span className="sr-only">en {venue.name}</span>
              <ArrowRight size={16} />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

const cityClock = new Intl.DateTimeFormat("en", {
  timeZone: "America/Asuncion",
  hour: "2-digit",
  hourCycle: "h23",
});

const openFirst = (a: Venue, b: Venue) => Number(b.is_open_now === true) - Number(a.is_open_now === true);

const citySelection = ["wynwood-asuncion", "mala-vecina", "ce-la-vie", "koape-rooftop"];

function cityFeaturedVenues(venues: Venue[], isNight: boolean): Venue[] {
  const selected = citySelection.map(slug => venues.find(venue => venue.slug === slug))
    .filter((venue): venue is Venue => venue !== undefined);
  if (selected.length === citySelection.length) return selected;

  const remaining = venues.filter(venue => !selected.includes(venue)).sort(openFirst);
  const mixed = (["club", "bar"] as const).flatMap(kind => remaining.filter(v => v.type === kind).slice(0, 2));
  const fallback = editorialCandidates([...mixed, ...remaining.filter(venue => !mixed.includes(venue))]);
  if (isNight) fallback.sort(openFirst);
  return selected.concat(fallback.slice(0, citySelection.length - selected.length));
}

function CategoryChooser({
  venues,
  loading,
}: {
  venues: Venue[];
  loading: boolean;
}) {
  const [door, setDoor] = useState<"bar" | "club">("bar");
  const covers = {
    bar:
      categoryFeaturedVenue("bar", venues)?.cover_url ||
      venues.find((v) => v.type === "bar" && v.cover_url)?.cover_url ||
      (loading ? undefined : barPhoto),
    club:
      categoryFeaturedVenue("club", venues)?.cover_url ||
      venues.find((v) => v.type === "club" && v.cover_url)?.cover_url ||
      (loading ? undefined : clubPhoto),
  };
  const [loaded, setLoaded] = useState<Partial<Record<"bar" | "club", string>>>(
    {},
  );
  const other = door === "bar" ? "club" : "bar";
  const active =
    covers[door] && loaded[door] === covers[door]
      ? door
      : covers[other] && loaded[other] === covers[other]
        ? other
        : door;
  const title = useRef<HTMLHeadingElement>(null);
  const navigate = useNavigate();
  const fromCity = useLocation().state?.fromCity === true;
  function close() {
    if (fromCity) navigate(-1);
    else navigate("/asuncion", { replace: true });
  }
  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, []);
  return (
    <section
      className="dis-chooser"
      aria-labelledby="dis-choice-title"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          close();
        }
      }}
    >
      {(["bar", "club"] as const).map(
        (kind) =>
          covers[kind] && (
            <img
              key={kind}
              className="dis-chooser-backdrop"
              alt=""
              srcSet={venueSrcSet(covers[kind])}
              sizes="100vw"
              src={covers[kind]}
              data-active={active === kind ? "" : undefined}
              onError={({ currentTarget }) => {
                if (retryVenueOriginal(currentTarget)) return;
                const fallback = kind === "bar" ? barPhoto : clubPhoto;
                if (currentTarget.getAttribute("src") !== fallback)
                  currentTarget.src = fallback;
              }}
              onLoad={() =>
                setLoaded((previous) => ({ ...previous, [kind]: covers[kind] }))
              }
            />
          ),
      )}
      <div className="dis-chooser-content">
        <button type="button" className="dis-chooser-back" onClick={close}>
          <span className="dis-back-desktop">
            <ArrowLeft size={16} aria-hidden="true" /> Volver
            <span className="sr-only"> a Asunción</span>
          </span>
          <span className="dis-back-mobile">
            <X size={16} strokeWidth={1.5} aria-hidden="true" />
            <span className="sr-only">Cerrar categorías</span>
          </span>
        </button>
        <small>Explorar TAIRET</small>
        <h1 id="dis-choice-title" tabIndex={-1} ref={title}>
          ¿Qué te pinta hoy?
        </h1>
        {(["bar", "club"] as const).map((kind) => (
          <Link
            key={kind}
            to={categoryUrl(kind)}
            onPointerEnter={() => setDoor(kind)}
            onPointerDown={() => setDoor(kind)}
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
    </section>
  );
}

export function CityDiscovery({
  mapOnly = false,
  categories = false,
}: {
  mapOnly?: boolean;
  categories?: boolean;
}) {
  const query = usePublishedVenues();
  const openLink = useRef<HTMLAnchorElement>(null);
  const wasChoosing = useRef(false);
  useLayoutEffect(() => {
    if (!categories && wasChoosing.current)
      openLink.current?.focus({ preventScroll: true });
    wasChoosing.current = categories;
  }, [categories]);
  const venues = (query.isError ? [] : (query.data ?? [])).filter(inAsuncion);
  const showCards = !mapOnly && !categories;
  const hour = Number(cityClock.format(Date.now()));
  const isNight = hour >= 18 || hour < 6;
  const featured = showCards ? cityFeaturedVenues(venues, isNight) : [];
  const allOpenTonight = isNight && featured.length > 0 && featured.every((venue) => venue.is_open_now === true);
  const cards = useSnapRail(showCards ? featured.length : 0);
  useVenueEntrance(
    cards.rail,
    showCards ? featured.map((v) => v.id).join(",") : "",
    true,
  );
  if (categories)
    return (
      <PublicLayout page="asuncion" title="Categorías de Asunción">
        <CategoryChooser venues={venues} loading={query.isPending} />
      </PublicLayout>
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
                  <source
                    type="image/avif"
                    media={cityCover.media}
                    srcSet={cityCover.compact}
                  />
                  <source type="image/avif" srcSet={cityCover.wide} />
                  <img
                    src={cityCover.original}
                    alt="Asunción de noche"
                    decoding="async"
                    {...{ fetchpriority: "high" }}
                  />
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
                    {allOpenTonight ? "Para esta noche" : "Para explorar"}
                  </h2>
                  <Link
                    ref={openLink}
                    to="/asuncion/categorias"
                    state={{ fromCity: true }}
                  >
                    Ver todos <ArrowRight size={17} />
                  </Link>
                </header>
                {featured.length ? (
                  <>
                    <div
                      className="dis-tonight-grid"
                      ref={cards.rail}
                      id="city-featured-cards"
                    >
                      {featured.map((v, i) => (
                        <VenueCard priority={i === 0} venue={v} city key={v.id} />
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
                    empty={venues.length ? "Todavía no hay locales destacados en Asunción." : "Todavía no hay locales publicados en Asunción."}
                  />
                )}
              </section>
              <CityPromos venues={venues} />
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
