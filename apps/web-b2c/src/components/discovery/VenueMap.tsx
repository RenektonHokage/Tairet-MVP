import {
  lazy,
  Suspense,
  useEffect,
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
  Maximize,
  Minus,
  Music2,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import basemap from "../../assets/postlaunch/asuncion-cartografia.webp";
import {
  hasCoordinates,
  singular,
  venueUrl,
  type Kind,
  type Venue,
} from "@/lib/publicDiscovery";
import { VenuePhoto } from "./VenueCard";
import { useMapCamera, type SavedCamera } from "./useMapCamera";
import { buildGoogleMapsDirectionsUrl } from "@/lib/geocode";

import { useMediaPreferences } from "../prelaunch/consent";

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
  | "city"
  | "location"
  | "latitude"
  | "longitude"
> & { cover_url?: string | null; attributes?: string[] };
type Point = { x: number; y: number; venue: MapVenue };

// Pixel space of the reference's contiguous 8 × 6 Web Mercator tiles at z14.
const tileSize = 256,
  zoom = 14,
  firstX = 5567,
  firstY = 9379,
  width = 2048,
  height = 1536;
function locate(venue: MapVenue): Point[] {
  if (!hasCoordinates(venue) || Math.abs(venue.latitude!) > 85.05112878)
    return [];
  const lat = (venue.latitude! * Math.PI) / 180;
  return [
    {
      venue,
      x: tileSize * (((venue.longitude! + 180) / 360) * 2 ** zoom - firstX),
      y:
        tileSize *
        (((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2) * 2 ** zoom - firstY),
    },
  ];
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
      <div ref={plane} className="dis-map-plane" style={{ width, height }}>
        <img
          className="dis-basemap"
          src={basemap}
          alt=""
          draggable={false}
          loading={compact ? "lazy" : "eager"}
        />
        {points.map((p) => (
          <span
            key={p.venue.id}
            className="dis-pin-anchor"
            style={{ left: p.x, top: p.y }}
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
              <VenuePhoto src={current.venue.cover_url} alt="" />
            </div>
            <div>
              <small>
                {[singular[current.venue.type], current.venue.location]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              <strong>{current.venue.name}</strong>
              <small>{current.venue.attributes?.join(" · ")}</small>
              <b>Ver {singular[current.venue.type]}</b>
            </div>
            <ArrowRight size={16} />
          </Link>
          {points.length > 1 && (
            <div className="dis-map-cycle">
              {[-1, 1].map((step) => (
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
          )}
        </div>
      )}
      {current && compact && outside && (
        <a
          className="dis-map-exact"
          target="_blank"
          rel="noopener noreferrer"
          href={buildGoogleMapsDirectionsUrl({
            coords: [current.venue.longitude!, current.venue.latitude!],
          })}
        >
          Cómo llegar
        </a>
      )}
      <small className="dis-attribution">
        <a href="https://openfreemap.org" target="_blank" rel="noreferrer">
          OpenFreeMap
        </a>{" "}
        · ©{" "}
        <a href="https://openmaptiles.org" target="_blank" rel="noreferrer">
          OpenMapTiles
        </a>{" "}
        · ©{" "}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          OpenStreetMap
        </a>
      </small>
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
  const points = venues.filter((v) => !kind || v.type === kind).flatMap(locate);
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
        <Suspense fallback={<p role="status">Cargando mapa…</p>}>
          <ExternalMap
            directGestures
            label="Mapa de establecimientos publicados"
            selectedId={selected?.id}
            onSelect={setExternalId}
            points={points.map((p) => ({
              id: p.venue.id,
              title: p.venue.name,
              pin: {
                venue: p.venue.name,
                latitude: p.venue.latitude!,
                longitude: p.venue.longitude!,
              },
            }))}
          />
        </Suspense>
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
