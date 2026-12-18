import { useEffect, useRef, useCallback, useMemo } from "react";
import { Plus, Minus, RotateCcw } from "lucide-react";
import { useMapCamera, type SavedCamera } from "../../discovery/useMapCamera";
import { useVectorBasemap } from "../../discovery/map/useVectorBasemap";
import { projectPosition, type MapFrame } from "../../discovery/map/projection";
import { positionPins } from "../../discovery/map/pinLayout";
import { CreditLinks } from "../../discovery/map/MapCredits";
import type { Holiday } from "./program";

export function GuideAtlas({
  events,
  selected,
  onSelect,
}: {
  events: Holiday[];
  selected: Holiday;
  onSelect: (id: string) => void;
}) {
  const surface = useRef<HTMLDivElement>(null),
    plane = useRef<HTMLDivElement>(null);
  const memory = useRef<SavedCamera>(null);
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
  const camera = useMapCamera(
    surface,
    plane,
    {
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...ys),
      bottom: Math.max(...ys),
    },
    events.map((e) => e.id).join(),
    memory,
    draw,
  );
  const previous = useRef(selected.id);
  const active = points.find((p) => p.event.id === selected.id)!;
  useEffect(() => {
    if (previous.current !== selected.id) camera.current.center({ x: active.x, y: active.y });
    previous.current = selected.id;
  }, [camera, selected.id, active.x, active.y]);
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
        {points.map((p, i) => {
          return (
            <span
              className="dis-pin-anchor"
              key={p.event.id}
              style={{
                transform:
                  "translate3d(calc(" +
                  p.x +
                  "px * var(--map-scale,1)),calc(" +
                  p.y +
                  "px * var(--map-scale,1)),0)",
              }}
            >
              <button
                type="button"
                className="guide-pin"
                aria-pressed={selected.id === p.event.id}
                onClick={() => onSelect(p.event.id)}
                aria-label={p.event.title}
              >
                {i + 1}
              </button>
            </span>
          );
        })}
      </div>
      <div className="dis-map-tools">
        <button aria-label="Alejar mapa" onClick={() => camera.current.zoom(0.75)}>
          <Minus size={16} />
        </button>
        <button aria-label="Acercar mapa" onClick={() => camera.current.zoom(1.35)}>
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
