import {
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Martini,
  LocateFixed,
  Maximize,
  Minus,
  Music2,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import {
  mapWidth as width,
  mapHeight as height,
  projectPosition,
  type MapFrame,
} from "./map/projection";
import { positionPins } from "./map/pinLayout";
import { useVectorBasemap } from "./map/useVectorBasemap";
import { CreditLinks, MapCredits } from "./map/MapCredits";
import {
  hasCoordinates, inSanBernardino,
  singular,
  venueUrl,
  type Kind,
  type Venue,
} from "@/lib/publicDiscovery";
import { VenuePhoto } from "./VenueCard";
import { barStatusLabel } from "@/lib/locals";
import { useMapCamera, type SavedCamera } from "./useMapCamera";
import { buildGoogleMapsDirectionsUrl } from "@/lib/geocode";
import { measure } from "../prelaunch/analyticsRuntime";

import { useMediaPreferences } from "../prelaunch/consent";
import { LazySection } from "../layout/LazySection";

const ExternalMap = lazy(() =>
  import("../halloweenPost/CatalogGeoCanvas").then((module) => ({
    default: module.CatalogGeoCanvas,
  })),
);

export type MapVenue = Pick<
  Venue,
  | "id"
  | "name"
  | "slug"
  | "type"
  | "commercial_mode"
  | "is_open_now"
  | "city"
  | "location"
  | "latitude"
  | "longitude"
> & { cover_url?: string | null; attributes?: string[] };
type Point = { x: number; y: number; venue: MapVenue; offset?: [number, number] };

// Mapbox accepts static pixel offsets for markers outside the local atlas.
function separateSharedPins(points: Point[]) {
  const sites = new Map<string, Point[]>();
  const markers = points.map(p => ({ ...p }));
  for (const point of markers) {
    const key = point.venue.latitude + "," + point.venue.longitude;
    // On the lakeside three distinct entrances occupy less than one pin at
    // the initial zoom. Keep each anchor exact and fan out its button only.
    const site = sites.get(key) ?? (inSanBernardino(point.venue)
      ? Array.from(sites.values()).find(([first]) => Math.hypot(first.x - point.x, first.y - point.y) < 12)
      : undefined);
    if (site) site.push(point);
    else sites.set(key, [point]);
  }
  for (const site of sites.values()) {
    if (site.length < 2) continue;
    site.sort((a, b) => a.y - b.y || a.venue.slug.localeCompare(b.venue.slug));
    const radius = 25 / Math.sin(Math.PI / site.length);
    site.forEach((point, index) => {
      const angle = 2 * Math.PI * index / site.length - Math.PI / 2;
      point.offset = [Math.round(radius * Math.cos(angle)), Math.round(radius * Math.sin(angle))];
    });
  }
  return markers;
}

function locate(venue: MapVenue): Point[] {
  if (!hasCoordinates(venue) || Math.abs(venue.latitude!) > 85.05112878)
    return [];
  return [{ venue, ...projectPosition(venue.latitude!, venue.longitude!, inSanBernardino(venue)) }];
}
function MapCanvas({
  points,
  compact,
  expand,
  expanded,
  selectedSlug,
  onSelect,
  group,
  memory,
}: {
  points: Point[];
  group: string;
  memory: MutableRefObject<SavedCamera>;
  compact: boolean;
  expand: () => void;
  expanded: boolean;
  selectedSlug: string | null;
  onSelect: (slug: string) => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const plane = useRef<HTMLDivElement>(null);
  const basemap = useVectorBasemap(surface, inSanBernardino(points[0].venue));
  const drawAtlas = basemap.draw;
  const draw = useCallback((frame: MapFrame) => {
    drawAtlas(frame);
    if (!compact) positionPins(plane.current, points, frame, "venue");
  }, [drawAtlas, points, compact]);
  const xs = points.map((point) => point.x),
    ys = points.map((point) => point.y);
  const camera = useMapCamera(
    surface,
    plane,
    {
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...ys),
      bottom: Math.max(...ys),
    },
    group,
    memory,
    draw,
  );
  const location = useLocation(),
    current = points.find((p) => p.venue.slug === selectedSlug) ?? points[0];
  function choose(point: Point, center = false) {
    if (!compact) onSelect(point.venue.slug);
    if (center) camera.current.center({ x: point.x, y: point.y });
  }
  const outside =
    current &&
    (current.x < 0 || current.x > width || current.y < 0 || current.y > height);
  return (
    <div
      className="dis-map-surface"
      ref={surface}
      tabIndex={0}
      role="region"
      aria-label="Mapa de ubicaciones confirmadas"
    >
      <div className="dis-map-window">
        <canvas
          className="dis-vector-map"
          ref={basemap.canvas}
          aria-hidden="true"
          data-state={basemap.status}
        />
        <div ref={plane} className="dis-map-plane">
          {points.map((p) => (
            <span
              key={p.venue.id}
              className="dis-pin-anchor"
              style={{
                left: "calc(" + p.x + "px * var(--map-scale,1))",
                top: "calc(" + p.y + "px * var(--map-scale,1))",
              }}
            >
              <button
                className={"dis-pin " + p.venue.type}
                aria-label={"Seleccionar " + p.venue.name}
                aria-pressed={p.venue.id === current?.venue.id}
                onClick={() => choose(p)}
              >
                {p.venue.type === "bar" ? (
                  <Martini size={17} />
                ) : (
                  <Music2 size={17} />
                )}
              </button>
          </span>
          ))}
        </div>
      </div>
      <div className="dis-map-zoom">
        <button
          aria-label="Acercar mapa"
          onClick={() => camera.current.zoom(1.2)}
        >
          <Plus size={17} />
        </button>
        <button
          aria-label="Alejar mapa"
          onClick={() => camera.current.zoom(1 / 1.2)}
        >
          <Minus size={17} />
        </button>
      </div>
      <div className="dis-map-tools">
        <MapCredits ready={basemap.status === "ready"} />
        <button
          aria-label="Restablecer mapa"
          onClick={() => camera.current.reset()}
        >
          <RotateCcw size={17} />
        </button>
        <button
          aria-label={expanded ? "Cerrar mapa ampliado" : "Ampliar mapa"}
          onClick={expand}
        >
          {expanded ? <X size={16} /> : <Maximize size={16} />}
        </button>
      </div>
      {basemap.status === "loading" && (
        <span className="dis-map-status" role="status">
          Cargando plano…
        </span>
      )}
      {basemap.status === "error" && (
        <div className="dis-map-status" role="alert">
          No se pudo cargar el plano.{" "}
          <button onClick={basemap.retry}>Reintentar</button>
        </div>
      )}
      {outside && (
        <span className="dis-map-outside">
          Fuera de la cobertura del plano local
        </span>
      )}
      {current && !compact && (
        <div className="dis-map-preview">
          <Link
            to={venueUrl(current.venue)}
            state={{ from: location.pathname + location.search }}
          >
            <div className="dis-map-thumb">
              <VenuePhoto crop="square" sizes="80px" src={current.venue.cover_url} alt="" />
            </div>
            <div>
              <small>
                {[singular[current.venue.type], barStatusLabel(current.venue), current.venue.location]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              <strong>{current.venue.name}</strong>
              <small>{current.venue.attributes?.join(" · ")}</small>
              <b>Ver {singular[current.venue.type]}</b>
            </div>
            <ArrowRight size={16} />
          </Link>
          <div className="dis-map-cycle">
            <button
              aria-label={"Centrar " + current.venue.name + " en el mapa"}
              title="Centrar este local"
              onClick={() => {
                onSelect(current.venue.slug);
                camera.current.center(current, true);
              }}
            >
              <LocateFixed size={16} />
            </button>
            {points.length > 1 &&
              [-1, 1].map((step) => (
                <button
                  key={step}
                  aria-label={step < 0 ? "Local anterior" : "Local siguiente"}
                  onClick={() =>
                    choose(
                      points[
                        (points.indexOf(current) + step + points.length) %
                          points.length
                      ],
                      true,
                    )
                  }
                >
                  {step < 0 ? (
                    <ChevronLeft size={15} />
                  ) : (
                    <ChevronRight size={15} />
                  )}
                </button>
              ))}
          </div>
        </div>
      )}
      {current && compact && outside && (
        <a
          className="dis-map-exact"
          onClick={() => measure({ name: "directions_click", placement: "map" })}
          target="_blank"
          rel="noopener noreferrer"
          href={buildGoogleMapsDirectionsUrl({
            coords: [current.venue.longitude!, current.venue.latitude!],
          })}
        >
          Cómo llegar
        </a>
      )}
    </div>
  );
}

export default function VenueMap({
  venues,
  compact = false,
  loading = false,
}: {
  venues: MapVenue[];
  compact?: boolean;
  loading?: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const requested = params.get("mapType");
  const kind: Kind | "" =
    !compact && (requested === "bar" || requested === "club") ? requested : "";
  const [expanded, setExpanded] = useState(false);
  const memory = useRef<SavedCamera>(null);
  function changeMap(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === "mapType") next.delete("pin");
    setParams(next, { replace: true, preventScrollReset: true });
  }
  const dialog = useRef<HTMLDialogElement>(null);
  const { external, openPreferences } = useMediaPreferences();
  const [externalRequested, setExternalRequested] = useState(false),
    [externalId, setExternalId] = useState("");
  const points = useMemo(
    () => venues.filter((v) => !kind || v.type === kind).flatMap(locate),
    [kind, venues],
  );
  const key = points.map((p) => p.venue.id + ":" + p.x + ":" + p.y).join("|");
  useEffect(() => {
    if (expanded) dialog.current?.showModal();
    else dialog.current?.close();
  }, [expanded]);
  const needsCoverage = points.some(
    (p) => p.x < 0 || p.x > width || p.y < 0 || p.y > height,
  );
  const canLoadExternal =
    Boolean(import.meta.env.VITE_MAPBOX_TOKEN) && needsCoverage;
  const selected =
    points.find((p) => p.venue.id === externalId)?.venue ?? points[0]?.venue;
  const canvas =
    canLoadExternal && externalRequested && external ? (
      <div className="dis-external-map">
        <LazySection pending={<p role="status">Cargando mapa…</p>}
          unavailable={<p role="status">No pudimos cargar el mapa externo.</p>}>
          <ExternalMap
            directGestures
            label="Mapa de establecimientos publicados"
            selectedId={selected?.id}
            onSelect={setExternalId}
            points={separateSharedPins(points).map((p) => ({
              id: p.venue.id,
              title: p.venue.name,
              offset: p.offset,
              pin: {
                venue: p.venue.name,
                latitude: p.venue.latitude!,
                longitude: p.venue.longitude!,
              },
            }))}
          />
        </LazySection>
        {!compact && selected && (
          <Link
            to={venueUrl(selected)}
            state={{ from: location.pathname + location.search }}
          >
            {selected.name} · Ver {singular[selected.type]}
          </Link>
        )}
      </div>
    ) : points.length ? (
      <>
        <MapCanvas
          key={key}
          group={key}
          memory={memory}
          points={points}
          compact={compact}
          selectedSlug={compact ? null : params.get("pin")}
          onSelect={(slug) => changeMap("pin", slug)}
          expanded={expanded}
          expand={() => setExpanded(!expanded)}
        />
        <small className="dis-mobile-map-credit">
          <CreditLinks />
        </small>
      </>
    ) : (
      <div className="dis-map-empty" role="status">
        {loading
          ? "Cargando ubicaciones…"
          : "Sin ubicaciones confirmadas para mostrar."}
      </div>
    );
  return (
    <section className={"dis-map" + (compact ? " dis-map-compact" : "")}>
      {!compact && (
        <header className="dis-map-heading">
          <div>
            <h2>Explorá cerca de vos</h2>
            <p>
              Mové el mapa, explorá cada zona y elegí dónde empieza tu noche.
            </p>
          </div>
          <div className="dis-pills">
            {(["", "bar", "club"] as const).map((k) => (
              <button
                key={k}
                aria-pressed={kind === k}
                onClick={() => changeMap("mapType", k)}
              >
                {k === "bar" ? "Bares" : k === "club" ? "Discotecas" : "Todos"}
              </button>
            ))}
          </div>
        </header>
      )}
      {canLoadExternal && (
        <button
          className="dis-coverage-button"
          onClick={() => {
            if (!external) {
              openPreferences();
              return;
            }
            setExternalRequested((value) => !value);
          }}
        >
          {!external
            ? "Preferencias de mapas externos"
            : externalRequested
              ? "Volver al plano local"
              : "Usar mapa externo"}
        </button>
      )}
      {!expanded && canvas}
      <dialog
        className="dis-map-dialog"
        aria-label="Mapa ampliado"
        ref={dialog}
        onCancel={() => setExpanded(false)}
        onClose={() => setExpanded(false)}
      >
        {expanded && canvas}
      </dialog>
    </section>
  );
}
