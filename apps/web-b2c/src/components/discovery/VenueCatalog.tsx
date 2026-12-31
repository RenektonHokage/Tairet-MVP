import { useLayoutEffect, useRef, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Clock,
  Search,
  SlidersHorizontal,
  Star,
  Tag,
  X,
} from "lucide-react";
import { Link, Navigate, parsePath, useLocation, useSearchParams } from "react-router-dom";
import { PublicLayout } from "../prelaunch/PublicLayout";
import {
  categoryFeaturedVenue,
  categoryName,
  editorialCandidates,
  inAsuncion, inSanBernardino,
  venueReference,
  singular,
  usePublishedVenues,
  venueUrl,
  type Kind,
  type Venue,
} from "@/lib/publicDiscovery";
import { normalizeDiscoveryText, normalizeForSearch, parseSearchParams } from "@/lib/search";
import { nextOpeningDay, requestedOpenings } from "@/lib/catalogDates";
import { catalogCity, catalogQuery, matchesCatalogQuery } from "@/lib/catalogQuery";
import { categoryIntro, categoryLocation, venueCategoryPage } from "@/lib/venueCategories";
import { CatalogStatus, VenueCard, VenuePhoto } from "./VenueCard";
import { useVenueEntrance } from "./useVenueEntrance";
import { useEditorialOpenings, useVenueHours } from "./useVenueHours";

import barScene from "../../assets/prelaunch/bares.webp";
import clubScene from "../../assets/prelaunch/discotecas.webp";

const headlines = {
  bar: "Un bar para cada plan.",
  club: "La noche en modo club.",
};

function CatalogHero({
  kind,
  intro,
  venues,
  firstCards,
  feature,
  shifts,
  pending,
}: {
  kind: Kind;
  intro: ReactNode;
  venues: Venue[];
  firstCards: Venue[];
  feature?: Venue;
  shifts?: Map<string, string>;
  pending: boolean;
}) {
  const shortlist = feature && categoryFeaturedVenue(kind, [feature])
    ? [feature, ...venues.filter((venue) => venue.id !== feature.id).slice(0, 2)]
    : venues.slice(0, 3);
  const here = useLocation(),
    from = here.pathname + here.search;
  const currentSchedule = useVenueHours(feature);
  const schedule = (feature && shifts?.get(feature.id)) ?? currentSchedule;
  const featureDetails = feature && (
    <div className="dis-feature">
      <small className="dis-selection-label">Selección de TAIRET</small>
      <h2>{feature.name}</h2>
      {feature.city && <p>{categoryLocation(feature.city, feature.location)}</p>}
      <div className="dis-facts">
        {schedule && (
          <span>
            <Clock size={15} />
            {schedule}
          </span>
        )}
        {feature.commercial_mode !== "informational" &&
          feature.average_rating != null && (
            <span>
              <Star size={14} />
              {feature.average_rating.toFixed(1)}
            </span>
          )}
        {feature.attributes.length > 0 && (
          <span>{feature.attributes.join(" · ")}</span>
        )}
      </div>
      <Link className="dis-primary" to={venueUrl(feature)} state={{ from }}>
        Ver {singular[kind]} <ArrowRight size={18} />
      </Link>
    </div>
  );
  return (
    <>
      <div
        className={
          "dis-catalog-hero " +
          kind +
          (!feature && !pending ? " dis-category-only" : "")
        }
      >
        <div className="dis-hero-copy">
          <div className="dis-category-headline">{headlines[kind]}</div>
          <p>{intro}</p>
          {kind === "club" && featureDetails}
        </div>
        <div className="dis-feature-photo">
          {pending ? (
            <div aria-hidden="true" className="dis-hero-skeleton" />
          ) : (
            <VenuePhoto
              src={
                feature
                  ? feature.cover_url
                  : kind === "bar"
                    ? barScene
                    : clubScene
              }
              alt={feature?.name ?? ""}
              sizes="(max-width: 860px) 1px, 58vw"
              priority={matchMedia("(min-width: 861px)").matches}
            />
          )}
        </div>
        {kind === "bar" && featureDetails}
      </div>
      <div className="dis-mobile-intro">
        <div className="dis-category-headline">{headlines[kind]}</div>
        <p>{intro}</p>
        {pending && (
          <div className="dis-shortlist-skeleton" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
        )}
        {venues.length > 0 && (
          <>
            <h2>Selección de TAIRET</h2>
            <div className="dis-shortlist">
              {shortlist.map((v) => (
                <Link key={v.id} to={venueUrl(v)} state={{ from }}>
                  <div>
                    <VenuePhoto
                      sizes={firstCards.includes(v) ? "(max-width: 700px) 90vw, (max-width: 860px) 44vw, 1px" : "(max-width: 860px) 29vw, 1px"}
                      priority={firstCards[0] === v && matchMedia("(max-width: 860px)").matches}
                      src={v.cover_url}
                      alt=""
                    />
                  </div>
                  <strong>{v.name}</strong>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}

function latestCatalogParams(pathname: string) {
  const current = parsePath(window.location.hash.slice(1));
  return current.pathname === pathname ? new URLSearchParams(current.search) : null;
}

const zoneKey = (zone: string) => normalizeDiscoveryText(zone).replace(/^zona\s+/, "");

export default function VenueCatalog({
  kind,
  cityOnly = false,
}: {
  kind?: Kind;
  cityOnly?: boolean;
}) {
  const query = usePublishedVenues();
  const [params, setParams] = useSearchParams(),
    state = parseSearchParams(params);
  const searchField = useRef<HTMLInputElement>(null);
  const { key: navigationKey, pathname } = useLocation();
  const category = kind && venueCategoryPage(pathname);
  const search = catalogQuery(state.q);
  const city = cityOnly ? undefined : catalogCity(state.city);
  const sanber = pathname.startsWith("/san-bernardino/");
  const urlQuery = params.get("q") ?? "";
  useLayoutEffect(() => {
    const field = searchField.current;
    // An older router render can commit between keystrokes. Only restore a URL
    // from Back, a filter reset or a new link when it is still the browser's URL.
    if (!field || field.value === urlQuery) return;
    const current = latestCatalogParams(pathname);
    if (current && (current.get("q") ?? "") === urlQuery) field.value = urlQuery;
  }, [navigationKey, pathname, urlQuery]);
  const sheet = useRef<HTMLDialogElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const type =
    kind ??
    (state.type === "bar" || state.type === "club" ? state.type : undefined);
  const venues = (query.isError ? [] : (query.data ?? [])).filter(
    (v) =>
      (!type || v.type === type) &&
      (!cityOnly || (sanber ? inSanBernardino(v) : inAsuncion(v))) &&
      (!city || catalogCity(v.city) === city),
  );
  const tags = [...new Set(venues.flatMap((v) => v.attributes))].sort((a, b) =>
    a.localeCompare(b, "es"),
  );
  const references = new Map(venues.map(v => [v.id, venueReference(v)]));
  const zones = [...new Set(venues.flatMap(v => v.location?.trim() ? [v.location.trim()] : []))]
    .sort((a, b) => a.localeCompare(b, "es"));
  // Keep earlier links by district usable without listing the same zone twice.
  const selectedZones = state.zones.map(value => {
    const key = zoneKey(value);
    return zones.find(zone => zoneKey(zone) === key)
      ?? venues.find(v => v.district && zoneKey(v.district) === key)?.location
      ?? value;
  });
  const dated = search.when !== undefined;
  const openValue = dated ? "" : search.hours ??
    (params.get("openNow") === "1" ? "now" : state.openToday ? "today" : "");
  const editorial = useEditorialOpenings(venues, openValue === "today", search);
  const pending = query.isPending || editorial.pending;
  const shifts = requestedOpenings(venues, search.when);
  const displayedHours = shifts ?? new Map<string, string>();
  const activeQuery = openValue ? { ...search, hours: openValue } as const : search;
  const eligible = (v: Venue, text = activeQuery, artistShifts?: Map<string, string>) =>
      matchesCatalogQuery(v, text, references.get(v.id) ?? "", editorial.open.has(v.id), artistShifts) &&
      (!state.tags.length ||
        state.tags.some((t) =>
          v.attributes.some(
            (a) => normalizeForSearch(a) === normalizeForSearch(t),
          ),
        )) &&
      (!selectedZones.length ||
        selectedZones.some(
          (z) => normalizeForSearch(z) === normalizeForSearch(v.location ?? "") ||
            normalizeForSearch(z) === normalizeForSearch(references.get(v.id) ?? ""),
        )) &&
      (!state.promos || !!v.promotions?.length);
  const selected = venues.filter(v =>
    (!shifts || shifts.has(v.id)) && eligible(v, activeQuery, displayedHours) &&
    (openValue !== "today" || v.is_open_today === true || editorial.open.has(v.id)) &&
    (openValue !== "now" || v.is_open_now === true),
  );
  selected.sort(
    (a, b) =>
      (state.sort === "rating"
        ? (b.average_rating ?? 0) - (a.average_rating ?? 0)
        : 0) ||
      (state.sort === "za" ? -1 : 1) * a.name.localeCompare(b.name, "es") ||
      a.id.localeCompare(b.id),
  );
  useVenueEntrance(results, selected.map((v) => v.id).join(","), false);
  const title = kind ? categoryName[kind] : "Explorar";
  const count =
    selected.length +
    " " +
    (type
      ? selected.length === 1
        ? singular[type]
        : categoryName[type].toLowerCase()
      : selected.length === 1
        ? "local"
        : "locales");
  function patch(entries: Record<string, string>) {
    const next = latestCatalogParams(pathname);
    if (!next) return;
    if (cityOnly) next.delete("city");
    if (entries.q && (next.has("openToday") || next.has("openNow"))) {
      const typed = catalogQuery(entries.q);
      if (typed.when !== undefined || typed.hours) {
        next.delete("openToday");
        next.delete("openNow");
      }
    }
    if (entries.q !== undefined && searchField.current && searchField.current.value !== entries.q) {
      searchField.current.value = entries.q;
    }
    for (const [key, value] of Object.entries(entries)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true, preventScrollReset: true });
  }
  const timeInSearch = dated || !!search.hours;
  const filters = (
    <>
      <label className="dis-select">
        <span className="sr-only">
          {kind === "bar"
            ? "Especialidad"
            : kind === "club"
              ? "Género"
              : "Atributo"}
        </span>
        <select
          aria-label={
            kind === "bar"
              ? "Especialidad"
              : kind === "club"
                ? "Género"
                : "Atributo"
          }
          value={state.tags[0] ?? ""}
          onChange={(e) => patch({ tags: e.target.value })}
        >
          <option value="">
            {kind === "bar"
              ? "Especialidad"
              : kind === "club"
                ? "Género"
                : "Atributo"}
          </option>
          {tags.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label className="dis-select">
        <span className="sr-only">Zona</span>
        <select
          aria-label="Zona"
          disabled={!zones.length}
          value={selectedZones[0] ?? ""}
          onChange={(e) => patch({ zones: e.target.value })}
        >
          <option value="">Zona</option>
          {zones.map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
      </label>
      <label className="dis-select">
        <span className="sr-only">Horario</span>
        <select
          aria-label="Horario"
          disabled={timeInSearch}
          value={openValue}
          onChange={(e) =>
            patch({
              openToday: e.target.value === "today" ? "1" : "",
              openNow: e.target.value === "now" ? "1" : "",
            })
          }
        >
          <option value="">Horario</option>
          <option value="now">Abierto ahora</option>
          <option value="today">Abierto hoy</option>
        </select>
        <CalendarDays size={16} />
      </label>
      <button
        type="button"
        aria-pressed={state.promos}
        onClick={() => patch({ promos: state.promos ? "" : "1" })}
      >
        Promociones <Tag size={16} />
      </button>
    </>
  );
  const sort = (
    <label className="dis-select dis-sort">
      <span className="sr-only">Ordenar</span>
      <select
        aria-label="Ordenar"
        value={["az", "za", "rating"].includes(state.sort) ? state.sort : ""}
        onChange={(e) => patch({ sort: e.target.value })}
      >
        <option value="">Ordenar</option>
        <option value="az">Nombre A–Z</option>
        <option value="za">Nombre Z–A</option>
        {venues.some((v) => v.average_rating != null) && (
          <option value="rating">Mejor valorados</option>
        )}
      </select>
    </label>
  );
  const filtering = !!(
    state.q ||
    state.tags.length ||
    state.zones.length ||
    openValue ||
    state.promos ||
    city
  );
  const onlyToday = openValue === "today";
  const next = onlyToday && !selected.length && !pending && venues.length
    ? nextOpeningDay(venues, undefined, (v, date) => eligible(v, { ...search, hours: undefined, when: { date } }))
    : undefined;
  // When filtering, the highlight and thumbnails must belong to the same
  // result set. Reuse the larger rendition if a cover also appears above the fold.
  const featured = filtering ? selected : kind === "club" ? editorialCandidates(venues) : venues;
  const feature = kind ? categoryFeaturedVenue(kind, featured) ??
    featured.find((v) => v.cover_url && v.is_open_now) ??
    featured.find((v) => v.cover_url) ?? featured[0] : undefined;
  if (!kind && state.type === "evento")
    return <Navigate to="/eventos" replace />;
  function radioGroup(
    label: string,
    field: "zones" | "tags",
    values: string[],
    all: string,
  ) {
    const chosen = field === "zones" ? selectedZones : state.tags;
    return (
      <fieldset>
        <legend>{label}</legend>
        <div>
          {["", ...values].map((value) => (
            <label key={value}>
              <input
                type="radio"
                name={field}
                checked={value ? chosen.includes(value) : chosen.length === 0}
                onChange={() => patch({ [field]: value })}
              />
              {value || all}
            </label>
          ))}
        </div>
      </fieldset>
    );
  }
  return (
    <PublicLayout page="catalogo" title={title}>
      <div className="discovery dis-page">
        {!kind && (
          <nav className="dis-wide dis-back">
            <Link to="/ciudades">
              <ArrowLeft size={16} aria-hidden="true" /> Volver a explorar
            </Link>
          </nav>
        )}
        {kind ? (
          <div className="dis-wide">
            <CatalogHero
              kind={kind}
              intro={category ? categoryIntro(pathname).map(part => typeof part === "string" ? part : (
                <Link className="dis-city-link" key={part.href} to={part.href} aria-label={part.label}>
                  {part.text}
                </Link>
              )) : title}
              venues={featured}
              firstCards={selected.slice(0, 3)}
              feature={feature}
              shifts={displayedHours}
              pending={query.isPending}
            />
          </div>
        ) : (
          <header className="dis-inner dis-search-intro">
            <h1>Explorar</h1>
            <div className="dis-pills">
              {(["", "bar", "club"] as const).map((k) => (
                <button
                  key={k}
                  aria-pressed={(type ?? "") === k}
                  onClick={() => patch({ type: k })}
                >
                  {k ? categoryName[k] : "Todos"}
                </button>
              ))}
            </div>
          </header>
        )}
        <div className="dis-inner">
          <div className="dis-toolbar">
            <label className="dis-search">
              <Search size={18} />
              <input
                aria-label="Buscar en el catálogo"
                type="search"
                placeholder={
                  "Buscar" +
                  (kind ? " " + categoryName[kind].toLowerCase() : " locales")
                }
                ref={searchField}
                defaultValue={urlQuery}
                onChange={(e) => patch({ q: e.target.value })}
              />
            </label>
            <div className="dis-desktop-filters" data-long-zone={(selectedZones[0]?.length ?? 0) > 16 || undefined}>
              {filters}
              {sort}
            </div>
            <button
              className="dis-mobile-filter"
              onClick={() => sheet.current?.showModal()}
            >
              <SlidersHorizontal size={16} />
              Filtros
            </button>
          </div>
          <dialog
            ref={sheet}
            className="dis-dialog dis-filter-sheet"
            aria-labelledby="dis-filters-title"
          >
            <header>
              <h2 id="dis-filters-title">Filtros</h2>
              <button
                autoFocus
                aria-label="Cerrar filtros"
                onClick={() => sheet.current?.close()}
              >
                <X size={18} />
              </button>
            </header>
            <div className="dis-filter-body">
              {zones.length > 0 && radioGroup("Zona", "zones", zones, "Todas las zonas")}
              {radioGroup(
                kind === "bar"
                  ? "Especialidad"
                  : kind === "club"
                    ? "Género"
                    : "Atributo",
                "tags",
                tags,
                "Todos",
              )}
              <fieldset className="dis-switches">
                <legend>Preferencias</legend>
                <label>
                  Abierto hoy
                  <input
                    type="checkbox"
                    disabled={timeInSearch}
                    checked={openValue === "today"}
                    onChange={(e) =>
                      patch({
                        openToday: e.target.checked ? "1" : "",
                        openNow: "",
                      })
                    }
                  />
                </label>
                <label>
                  Abierto ahora
                  <input
                    type="checkbox"
                    disabled={timeInSearch}
                    checked={openValue === "now"}
                    onChange={(e) =>
                      patch({
                        openNow: e.target.checked ? "1" : "",
                        openToday: "",
                      })
                    }
                  />
                </label>
                <label>
                  Con promociones
                  <input
                    type="checkbox"
                    checked={state.promos}
                    onChange={(e) =>
                      patch({ promos: e.target.checked ? "1" : "" })
                    }
                  />
                </label>
              </fieldset>
            </div>
            <footer>
              <button
                onClick={() =>
                  patch({
                    zones: "",
                    tags: "",
                    openNow: "",
                    openToday: "",
                    promos: "",
                  })
                }
              >
                Limpiar
              </button>
              <button
                className="dis-primary"
                onClick={() => sheet.current?.close()}
              >
                Ver {count} <ArrowRight size={16} />
              </button>
            </footer>
          </dialog>
          <div className="dis-count">
            <span role="status">
              {pending
                ? "\u00a0"
                : query.isError
                  ? ""
                  : count + (cityOnly ? (sanber ? " en San Bernardino" : " en Asunción") : "")}
            </span>
            <div className="dis-mobile-sort">{sort}</div>
            {filtering && (
              <button
                onClick={() =>
                  patch({
                    q: "",
                    zones: "",
                    tags: "",
                    openNow: "",
                    openToday: "",
                    promos: "",
                    city: "",
                  })
                }
              >
                Limpiar filtros
              </button>
            )}
          </div>
          {kind ? <h1 className="dis-list-title" id="catalog-title" itemProp={category ? "name" : undefined}>{category?.heading ?? title}</h1>
            : <h2 className="dis-list-title">Resultados</h2>}
          {pending || query.isError || selected.length === 0 ? (
            <CatalogStatus
              loading={pending}
              error={query.isError}
              retry={() => void query.refetch()}
              empty={
                next ? "Hoy no hay aperturas confirmadas. Próxima fecha · " + next :
                shifts || search.hours || openValue
                  ? "No hay aperturas confirmadas para esa búsqueda. Probá con otro día."
                  : filtering ? "No encontramos locales con esos filtros."
                  : "Todavía no hay locales publicados en este catálogo."
              }
            />
          ) : (
            <div className="dis-results" ref={results} itemScope={!!category}
              itemType={category ? "https://schema.org/ItemList" : undefined}
              itemRef={category ? "catalog-title" : undefined}>
              {selected.map((v, i) => (
                <VenueCard
                  venue={v}
                  key={v.id}
                  position={category ? i + 1 : undefined}
                  requestedHours={displayedHours.get(v.id)}
                  featured={feature === v}
                  place={categoryLocation(v.city ?? "", v.location)}
                />
              ))}
            </div>
          )}
          {category && (
            <nav className="dis-related" aria-label="Otras categorías y ciudades">
              {category.related.map(path => (
                <Link key={path} to={path}>
                  {venueCategoryPage(path)?.heading} <ArrowRight size={16} aria-hidden="true" />
                </Link>
              ))}
            </nav>
          )}
        </div>
      </div>
    </PublicLayout>
  );
}
