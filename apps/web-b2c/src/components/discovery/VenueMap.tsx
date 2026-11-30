import { lazy, Suspense, useEffect, useRef, useState } from "react";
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
type Camera = { x: number; y: number; scale: number };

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
function fit(points: Point[], w: number, h: number): Camera {
  if (!points.length) return { x: width / 2, y: height / 2, scale: 1 };
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const left = Math.min(...xs),
    right = Math.max(...xs),
    top = Math.min(...ys),
    bottom = Math.max(...ys);
  return {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    scale: Math.min(
      1.8,
      (w * 0.68) / Math.max(100, right - left),
      (h * 0.55) / Math.max(80, bottom - top),
    ),
  };
}
function MapCanvas({
  points,
  compact,
  expand,
  expanded,
  selectedSlug,
  onSelect,
}: {
  points: Point[];
  compact: boolean;
  expand: () => void;
  expanded: boolean;
  selectedSlug: string | null;
  onSelect: (slug: string) => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; camera: Camera } | null>(null);
  const [size, setSize] = useState({ w: 640, h: 420 }),
    [override, setOverride] = useState<Camera | null>(null);
  const location = useLocation(),
    current = points.find((p) => p.venue.slug === selectedSlug) ?? points[0];
  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      setSize({ w: entry.contentRect.width, h: entry.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fitted = fit(points, size.w, size.h),
    camera = override ?? fitted;
  const px = (coord: number, center: number, extent: number) =>
    extent / 2 + (coord - center) * camera.scale;
  function changeZoom(factor: number) {
    setOverride({
      ...camera,
      scale: Math.min(
        Math.max(4, fitted.scale),
        Math.max(fitted.scale / 3, camera.scale * factor),
      ),
    });
  }
  function pan(dx: number, dy: number) {
    setOverride({
      ...camera,
      x: camera.x + dx / camera.scale,
      y: camera.y + dy / camera.scale,
    });
  }
  function choose(point: Point, center = false) {
    if (!compact) onSelect(point.venue.slug);
    if (center) setOverride({ ...camera, x: point.x, y: point.y });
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
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "+" || e.key === "=") changeZoom(1.4);
        else if (e.key === "-") changeZoom(1 / 1.4);
        else if (e.key === "Home") setOverride(null);
        else if (e.key === "ArrowLeft") pan(-80, 0);
        else if (e.key === "ArrowRight") pan(80, 0);
        else if (e.key === "ArrowUp") pan(0, -80);
        else if (e.key === "ArrowDown") pan(0, 80);
        else return;
        e.preventDefault();
      }}
      onPointerDown={(e) => {
        if (
          e.button !== 0 ||
          (e.target as Element).closest("button,a,.dis-map-preview")
        )
          return;
        drag.current = { x: e.clientX, y: e.clientY, camera };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const start = drag.current;
        if (start)
          setOverride({
            ...start.camera,
            x: start.camera.x - (e.clientX - start.x) / start.camera.scale,
            y: start.camera.y - (e.clientY - start.y) / start.camera.scale,
          });
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      <img
        className="dis-basemap"
        src={basemap}
        alt=""
        draggable={false}
        loading="lazy"
        style={{
          left: px(0, camera.x, size.w),
          top: px(0, camera.y, size.h),
          width: width * camera.scale,
          height: height * camera.scale,
        }}
      />
      {points.map((p) => (
        <button
          className={"dis-pin " + p.venue.type}
          key={p.venue.id}
          aria-label={"Seleccionar " + p.venue.name}
          aria-pressed={p.venue.id === current?.venue.id}
          onClick={() => choose(p)}
          style={{
            left: px(p.x, camera.x, size.w),
            top: px(p.y, camera.y, size.h),
          }}
        >
          {p.venue.type === "bar" ? (
            <Martini size={17} />
          ) : (
            <Music2 size={17} />
          )}
        </button>
      ))}
      <div className="dis-map-zoom">
        <button aria-label="Acercar mapa" onClick={() => changeZoom(1.45)}>
          <Plus size={17} />
        </button>
        <button aria-label="Alejar mapa" onClick={() => changeZoom(1 / 1.45)}>
          <Minus size={17} />
        </button>
      </div>
      <div className="dis-map-tools">
        <button aria-label="Restablecer mapa" onClick={() => setOverride(null)}>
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
