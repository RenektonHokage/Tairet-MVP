import { useEffect, useRef, useCallback, useMemo, type MutableRefObject } from "react";
import { Plus, Minus, RotateCcw } from "lucide-react";
import { useMapCamera, type SavedCamera } from "../../discovery/useMapCamera";
import { useVectorBasemap } from "../../discovery/map/useVectorBasemap";
import { projectPosition, type MapFrame } from "../../discovery/map/projection";
import { positionPins } from "../../discovery/map/pinLayout";
import { CreditLinks } from "../../discovery/map/MapCredits";
import { season, type Holiday } from "./program";
import { fitGuideCamera } from "./guideCamera";

function HolidaySymbol({ christmas }: { christmas: boolean }) {
  return christmas ? (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24">
      <path fill="#eb4440" stroke="#8e2225" strokeWidth=".75"
        d="M3 16C5 6 9 2.4 14.4 3.4c4 .7 6.3 4 6.6 8.5l-2.4.7-3.2-3.2 2.4 7.2Z" />
      <path fill="#b12830" d="M15.4 9.4 12 7.3l4.3 7.7 1.5 1.6Z" />
      <g fill="#fff" stroke="#dedcda" strokeWidth=".75">
        <circle cx="20" cy="13.2" r="2.45" />
        <rect x="1.5" y="14.6" width="17" height="5" rx="2.25" transform="rotate(5 10 17)" />
      </g>
    </svg>
  ) : (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24"
      fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 1v2M7.5 2.1l1 1.4m8-1.4-1 1.4" />
      {[false, true].map(mirror => (
        <g key={String(mirror)} transform={mirror ? "translate(24 0) scale(-1 1)" : undefined}>
          <path d="m6 5 5 1.8-2.5 6a2.5 2.5 0 0 1-4.7-1.7Z" />
          <path d="M5 9h5l-1.6 3.6a2.3 2.3 0 0 1-4.4-1.4Z" fill="currentColor" stroke="none" />
          <path d="m5.3 14.2-2 5.6M1 19l4.7 1.7" />
        </g>
      ))}
    </svg>
  );
}

export function GuideAtlas({
  events,
  selected,
  onSelect,
  memory,
}: {
  events: Holiday[];
  selected: Holiday;
  onSelect: (id: string) => void;
  memory: MutableRefObject<SavedCamera>;
}) {
  const surface = useRef<HTMLDivElement>(null),
    plane = useRef<HTMLDivElement>(null);
  const atlas = useVectorBasemap(surface);
  const drawAtlas = atlas.draw;
  const points = useMemo(
    () => events.map((e) => ({ ...projectPosition(e.geo[0], e.geo[1]), event: e })),
    [events],
  );
  const draw = useCallback(
    (frame: MapFrame) => {
      drawAtlas(frame);
      positionPins(plane.current, points, frame, "party");
    },
    [drawAtlas, points],
  );
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const group = events.map((e) => e.id).join();
  const initialView = useCallback(
    (width: number, height: number) =>
      matchMedia("(max-width: 720px)").matches ? fitGuideCamera(points, width, height) : undefined,
    [points],
  );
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
    initialView,
  );
  const previous = useRef({ group, id: selected.id });
  const active = points.find((p) => p.event.id === selected.id)!;
  useEffect(() => {
    if (previous.current.group === group && previous.current.id !== selected.id) {
      camera.current.center({ x: active.x, y: active.y });
    }
    previous.current = { group, id: selected.id };
  }, [camera, group, selected.id, active.x, active.y]);
  return (
    <div
      ref={surface}
      className="dis-map-surface guide-map"
      role="region"
      aria-label="Mapa de fiestas en Asunción y Luque"
      tabIndex={0}
    >
      <canvas ref={atlas.canvas} className="dis-vector-map" aria-hidden="true" data-state={atlas.status} />
      <div ref={plane} className="dis-map-plane">
        {points.map((p) => {
          const occasion = season(p.event);
          const label = p.event.title + " · " + occasion;
          return (
            <span
              className="dis-pin-anchor"
              key={p.event.id}
              style={{
                left: "calc(" + p.x + "px * var(--map-scale,1))",
                top: "calc(" + p.y + "px * var(--map-scale,1))",
              }}
            >
              <button
                type="button"
                className="guide-pin"
                aria-pressed={selected.id === p.event.id}
                onClick={() => {
                  // Only the previous/next controls should move the map.
                  previous.current = { group, id: p.event.id };
                  onSelect(p.event.id);
                }}
                aria-label={label}
                title={label}
              >
                <HolidaySymbol christmas={occasion === "Navidad"} />
              </button>
            </span>
          );
        })}
      </div>
      <div className="dis-map-tools">
        <button aria-label="Alejar mapa" onClick={() => camera.current.zoom(1 / 1.2)}>
          <Minus size={16} />
        </button>
        <button aria-label="Acercar mapa" onClick={() => camera.current.zoom(1.2)}>
          <Plus size={16} />
        </button>
        <button aria-label="Restablecer mapa" onClick={() => camera.current.reset()}>
          <RotateCcw size={16} />
        </button>
      </div>
      {atlas.status === "error" && (
        <button className="dis-map-status" onClick={atlas.retry}>
          Reintentar mapa
        </button>
      )}
      <small className="guide-credit">
        <CreditLinks />
      </small>
    </div>
  );
}
