import sanberImage from "../../assets/cities/sanber.webp";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import barPhoto from "../../assets/prelaunch/bares.webp";
import clubPhoto from "../../assets/prelaunch/discotecas.webp";
import {
  categoryName,
  categoryUrl,
  editorialCandidates,
  inAsuncion,
  inSanBernardino,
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

// A stable way to reach every public profile, independent of the featured
// carousel and the current map position. Reuse the city's catalog request.
function CityDirectory({ venues, city, path }: { venues: Venue[]; city: string; path: "/asuncion" | "/san-bernardino" }) {
  if (!venues.length) return null;
  return (
    <nav className="dis-directory" aria-label={"Locales de " + city + " por nombre"}>
      {(["bar", "club"] as const).map(kind => {
        const places = venues.filter(v => v.type === kind).sort((a, b) => a.name.localeCompare(b.name, "es"));
        if (!places.length) return null;
        return (
          <section key={kind}>
            <h2>
              <Link to={categoryUrl(kind, path)} aria-label={categoryName[kind] + " en " + city}>
                {categoryName[kind]} en {city} <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </h2>
            <ul>
              {places.map(v => (
                <li key={v.id}><Link to={venueUrl(v)} state={{ from: path }}>{v.name}</Link></li>
              ))}
            </ul>
          </section>
        );
      })}
    </nav>
  );
}

function CityPromos({ venues }: { venues: Venue[] }) {
  const promos = venues.flatMap((venue) => (venue.promotions ?? []).map((promo) => ({ promo, venue })));
  const revision = promos.map(({ promo }) => promo.id).join(",");
  const { rail, strip, copies } = usePromoMarquee(revision);
  useVenueEntrance(strip, revision, true, rail);
  if (!promos.length) return null;
  const cards =
    promos.length > 1
      ? promos.concat(Array.from({ length: copies }, (_, i) => promos[i % promos.length]))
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
              data-promo-copy={i >= promos.length ? i % promos.length : undefined}
              aria-hidden={i >= promos.length || undefined}
              tabIndex={i >= promos.length ? -1 : undefined}
              state={{ from: inSanBernardino(venue) ? "/san-bernardino" : "/asuncion" }}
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
  const selected = citySelection
    .map((slug) => venues.find((venue) => venue.slug === slug))
    .filter((venue): venue is Venue => venue !== undefined);
  if (selected.length === citySelection.length) return selected;

  const remaining = venues.filter((venue) => !selected.includes(venue)).sort(openFirst);
  const mixed = (["club", "bar"] as const).flatMap((kind) =>
    remaining.filter((v) => v.type === kind).slice(0, 2),
  );
  const fallback = editorialCandidates([...mixed, ...remaining.filter((venue) => !mixed.includes(venue))]);
  if (isNight) fallback.sort(openFirst);
  return selected.concat(fallback.slice(0, citySelection.length - selected.length));
}

function CategoryChooser({ sanber, cityPath }: { sanber: boolean; cityPath: "/asuncion" | "/san-bernardino" }) {
  type Door = "bar" | "club";
  const [hover] = useState(() => matchMedia("(any-hover: hover) and (any-pointer: fine)"));
  const [preview, setPreview] = useState<Door | null>(null);
  const [ready, setReady] = useState({ bar: false, club: false });
  // Without hover, load on keyboard focus and keep decoded photos for the crossfade.
  const photos = (["bar", "club"] as const).filter(kind => hover.matches || preview === kind || ready[kind]);
  // Keep the last decoded photo through a switch or a fade back to the city.
  const [layer, setLayer] = useState<{ kind: Door; mix: boolean } | null>(null);
  const pair = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const timer = useRef(0);
  const pending = useRef<Door | null>(null);
  const usingPointer = useRef(false);
  const navigate = useNavigate();
  const fromCity = useLocation().state?.fromCity === true;
  const visible = preview && layer ? layer.kind : null;

  useLayoutEffect(() => {
    if (!preview) {
      // With reduced motion there may be no transitionend.
      if (!pair.current?.getAnimations().length) setLayer(null);
      return;
    }
    if (!ready[preview]) return;
    setLayer((last) => (last?.kind === preview ? last : { kind: preview, mix: !!last }));
  }, [preview, ready]);

  function cancelWait() {
    window.clearTimeout(timer.current);
    pending.current = null;
  }
  const reset = useCallback(() => {
    cancelWait();
    setPreview(null);
  }, []);
  function inspect(kind: Door, pointer: string) {
    if (pointer !== "mouse" || !hover.matches) return;
    if (kind === preview || kind === pending.current) return;
    cancelWait();
    // Dwell only on the first entry. Both links share one hover region.
    if (preview) {
      setPreview(kind);
      return;
    }
    pending.current = kind;
    timer.current = window.setTimeout(() => {
      pending.current = null;
      setPreview(kind);
    }, 120);
  }
  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
    const keys = () => {
      usingPointer.current = false;
      cancelWait();
    };
    const pointer = () => {
      usingPointer.current = true;
      cancelWait();
    };
    const resetView = () => reset();
    window.addEventListener("blur", resetView);
    window.addEventListener("keydown", keys, true);
    window.addEventListener("pointerdown", pointer, true);
    document.addEventListener("visibilitychange", resetView);
    window.addEventListener("pagehide", resetView);
    return () => {
      cancelWait();
      window.removeEventListener("blur", resetView);
      window.removeEventListener("keydown", keys, true);
      window.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("pagehide", resetView);
      document.removeEventListener("visibilitychange", resetView);
    };
  }, [reset]);
  function close() {
    if (fromCity) navigate(-1);
    else navigate(cityPath, { replace: true });
  }
  return (
    <section
      className="dis-chooser"
      data-door={visible ?? undefined}
      aria-labelledby="dis-choice-title"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          close();
        }
      }}
    >
      <div className="tm-choice-scene" aria-hidden="true">
        {sanber ? (
          <img className="tm-city-night dis-lake" src={sanberImage} alt="" />
        ) : (
          <picture>
            <source type="image/avif" media={cityCover.media} srcSet={cityCover.compact} />
            <source type="image/avif" srcSet={cityCover.wide} />
            <img className="tm-city-night" src={cityCover.original} alt="" decoding="async" />
          </picture>
        )}
        <div
          className="tm-choice-pair"
          ref={pair}
          data-top={layer?.kind}
          data-mixing={layer?.mix ? "" : undefined}
          onTransitionEnd={(e) => {
            if (!preview && e.target === e.currentTarget && e.propertyName === "opacity") setLayer(null);
          }}
        >
          {photos.map((kind) => (
            <img
              className="tm-option-photo"
              data-kind={kind}
              key={kind}
              src={kind === "bar" ? barPhoto : clubPhoto}
              alt=""
              decoding="async"
              onLoad={(e) => {
                const img = e.currentTarget;
                const loaded = () => {
                  if (img.isConnected && img.naturalWidth) setReady((last) => ({ ...last, [kind]: true }));
                };
                img.decode().then(loaded, loaded);
              }}
            />
          ))}
        </div>
      </div>
      <div className="dis-chooser-content">
        <button type="button" className="dis-chooser-back" onClick={close}>
          <span className="dis-back-desktop">
            <ArrowLeft size={16} aria-hidden="true" /> Volver
            <span className="sr-only"> a {sanber ? "San Bernardino" : "Asunción"}</span>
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
        <div
          className="tm-choice-links"
          onPointerLeave={reset}
          onPointerCancel={reset}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) reset();
          }}
        >
          {(["bar", "club"] as const).map((kind) => (
            <Link
              key={kind}
              data-choice={kind}
              to={categoryUrl(kind, cityPath)}
              onPointerEnter={(e) => {
                if (preview) inspect(kind, e.pointerType);
              }}
              onPointerMove={(e) => inspect(kind, e.pointerType)}
              onPointerDown={(e) => {
                if (e.pointerType !== "mouse") reset();
              }}
              onFocus={(e) => {
                if (!usingPointer.current && e.currentTarget.matches(":focus-visible")) {
                  cancelWait();
                  setPreview(kind);
                }
              }}
            >
              <i className="tm-rule" aria-hidden="true" />
              <strong>{categoryName[kind]}</strong>
              <span>{kind === "bar" ? "Tomar algo, comer, terraza." : "Música, pista y noche."}</span>
              {kind === "club" && <i className="tm-rule tm-rule-end" aria-hidden="true" />}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

export function CityDiscovery({
  sanber = false,
  mapOnly = false,
  categories = false,
}: {
  sanber?: boolean;
  mapOnly?: boolean;
  categories?: boolean;
}) {
  const cityName = sanber ? "San Bernardino" : "Asunción";
  const cityPath = sanber ? "/san-bernardino" : "/asuncion";
  const navigate = useNavigate();
  const query = usePublishedVenues();
  const openLink = useRef<HTMLAnchorElement>(null);
  const wasChoosing = useRef(false);
  useLayoutEffect(() => {
    if (!categories && wasChoosing.current) openLink.current?.focus({ preventScroll: true });
    wasChoosing.current = categories;
  }, [categories]);
  const venues = useMemo(
    () => (query.isError ? [] : (query.data ?? [])).filter(sanber ? inSanBernardino : inAsuncion),
    [query.data, query.isError, sanber],
  );
  const showCards = !mapOnly && !categories;
  const hour = Number(cityClock.format(Date.now()));
  const isNight = hour >= 18 || hour < 6;
  const featured = showCards ? cityFeaturedVenues(venues, isNight) : [];
  const allOpenTonight =
    isNight && featured.length > 0 && featured.every((venue) => venue.is_open_now === true);
  const cards = useSnapRail(showCards ? featured.length : 0);
  useVenueEntrance(cards.rail, showCards ? featured.map((v) => v.id).join(",") : "", true);
  if (categories)
    return (
      <PublicLayout page="asuncion" title={"Categorías de " + cityName}>
        <CategoryChooser sanber={sanber} cityPath={cityPath} />
      </PublicLayout>
    );
  return (
    <PublicLayout page={mapOnly ? "mapa" : "asuncion"} title={mapOnly ? "Mapa de " + cityName : cityName}>
      <div className={"discovery dis-city" + (mapOnly ? " dis-map-only" : "")}>
        <div className="dis-wide">
          {mapOnly && <h1 className="sr-only">Mapa de {cityName}</h1>}
          <div className="tc-change">
            <Link
              to={mapOnly ? "/mapa" : "/ciudades"}
              replace
              onClick={event => {
                if (window.history.state?.idx > 0 && event.button === 0 &&
                    !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
                  event.preventDefault();
                  navigate(-1);
                }
              }}
            >
              <ArrowLeft size={16} aria-hidden="true" /> Atrás
            </Link>
            <Link className={mapOnly ? undefined : "tc-map-link"} to={mapOnly ? cityPath : "/mapa" + cityPath}>
              {mapOnly ? cityName : "Ver mapa"} <ArrowRight size={16} />
            </Link>
          </div>
          {!mapOnly && (
            <>
              <section className="dis-city-hero">
                {sanber ? (
                  <img className="dis-lake" src={sanberImage} alt="Lago Ypacaraí en San Bernardino" />
                ) : (
                  <picture>
                    <source type="image/avif" media={cityCover.media} srcSet={cityCover.compact} />
                    <source type="image/avif" srcSet={cityCover.wide} />
                    <img
                      src={cityCover.original}
                      alt="Asunción de noche"
                      decoding="async"
                      {...{ fetchpriority: "high" }}
                    />
                  </picture>
                )}
                <div>
                  <h1>
                    <span>{sanber ? "San" : "Asunción"}</span>
                    <br />
                    <span>{sanber ? "Bernardino" : "no duerme"}</span>
                  </h1>
                  <p>{sanber ? "Bares y discotecas en Sanber." : "Elegí dónde empieza tu noche."}</p>
                </div>
              </section>
              <section className="dis-tonight">
                <header className="dis-section-head">
                  <h2>{allOpenTonight ? "Para esta noche" : "Para explorar"}</h2>
                  <Link ref={openLink} to={cityPath + "/categorias"} state={{ fromCity: true }}>
                    Ver todos <ArrowRight size={17} />
                  </Link>
                </header>
                {featured.length ? (
                  <>
                    <div className="dis-tonight-grid" ref={cards.rail} id="city-featured-cards">
                      {featured.map((v, i) => (
                        <VenueCard priority={i === 0} venue={v} city key={v.id} />
                      ))}
                    </div>
                    {featured.length > 1 && cards.overflow && (
                      <div className="dis-rail-dots" role="group" aria-label="Establecimientos destacados">
                        {featured.map((venue, i) => (
                          <button
                            key={venue.id}
                            aria-controls="city-featured-cards"
                            aria-label={`Mostrar ${venue.name}, ${i + 1} de ${featured.length}`}
                            aria-current={cards.active === i ? "true" : undefined}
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
                    empty={"Todavía no hay locales publicados en " + cityName + "."}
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
          {showCards && <CityDirectory venues={venues} city={cityName} path={cityPath} />}
        </div>
      </div>
    </PublicLayout>
  );
}
