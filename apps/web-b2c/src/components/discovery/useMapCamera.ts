import {
  useLayoutEffect,
  useRef,
  type RefObject,
  type MutableRefObject,
} from "react";

import { mapWidth, mapHeight, maxScale, type MapFrame } from "./map/projection";

type Position = { x: number; y: number };
type Camera = Position & { scale: number };
type Bounds = { left: number; right: number; top: number; bottom: number };
export type SavedCamera = { group: string; view: Camera } | null;
type Controls = {
  zoom: (factor: number) => void;
  reset: () => void;
  center: (position: Position, neighborhood?: boolean) => void;
};
const inertControls: Controls = { zoom() {}, reset() {}, center() {} };

function gesture(pointers: Map<number, Position>) {
  const [a, b] = pointers.values();
  if (!b) return { center: a, distance: 0 };
  return {
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    distance: Math.hypot(b.x - a.x, b.y - a.y),
  };
}

// Camera frames move pin anchors and repaint the cartography. Icon artwork stays at native size.
export function useMapCamera(
  surface: RefObject<HTMLDivElement>,
  plane: RefObject<HTMLDivElement>,
  { left, right, top, bottom }: Bounds,
  group: string,
  memory: MutableRefObject<SavedCamera>,
  drawMap: (frame: MapFrame) => void,
) {
  const controls = useRef<Controls>(inertControls);
  useLayoutEffect(() => {
    const el = surface.current,
      layer = plane.current;
    if (!el || !layer) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let w = el.clientWidth,
      h = el.clientHeight;
    // Keep the mapped area covered at the edges while still admitting real
    // pins outside the local extract. Very wide distributions must still fit together.
    const west = Math.min(0, left),
      east = Math.max(mapWidth, right);
    const north = Math.min(0, top),
      south = Math.max(mapHeight, bottom);
    const minScale = () =>
      Math.max(
        0.000001,
        Math.min(
          Math.max(w / (east - west), h / (south - north)),
          // Allow room for the outer pins when fitting the whole group.
          Math.max(1, w - 48) / Math.max(1, right - left),
          (h * 0.9) / Math.max(1, bottom - top),
          maxScale,
        ),
      );
    const atScale = (n: number) => Math.max(minScale(), Math.min(maxScale, n));
    function axis(
      value: number,
      extent: number,
      minPin: number,
      maxPin: number,
      half: number,
    ) {
      const near = Math.min(half, extent / 2, minPin),
        far = Math.max(extent - half, extent / 2, maxPin);
      return Math.max(near, Math.min(far, value));
    }
    function constrain(candidate: Camera): Camera {
      const scale = atScale(candidate.scale);
      return {
        scale,
        x: axis(candidate.x, mapWidth, left, right, w / (2 * scale)),
        y: axis(candidate.y, mapHeight, top, bottom, h / (2 * scale)),
      };
    }
    const fit = (): Camera =>
      constrain({
        x: (left + right) / 2,
        y: (top + bottom) / 2,
        scale: Math.min(
          1.8,
          (w * 0.68) / Math.max(100, right - left),
          (h * 0.55) / Math.max(80, bottom - top),
        ),
      });
    let view =
      memory.current?.group === group ? constrain(memory.current.view) : fit();
    let target = view,
      frame = 0,
      last = 0;
    const pointers = new Map<number, Position>();
    let start = view,
      origin: Position = { x: 0, y: 0 },
      span = 0,
      scrollPage = false,
      moved = false;
    const project = () => {
      if (!w || !h) return;
      const ox = w / 2 - view.x * view.scale,
        oy = h / 2 - view.y * view.scale;
      layer.style.transform = "translate3d(" + ox + "px," + oy + "px,0)";
      layer.style.setProperty("--map-scale", String(view.scale));
      drawMap({ ...view, width: w, height: h });
    };
    const offset = (e: MouseEvent): Position => {
      const box = el.getBoundingClientRect();
      return {
        x: e.clientX - box.left - el.clientLeft,
        y: e.clientY - box.top - el.clientTop,
      };
    };
    function tick(now: number) {
      frame = 0;
      const blend = motion.matches
        ? 1
        : 1 - Math.exp(-Math.min(48, now - last || 16) / 42);
      last = now;
      const gap = Math.max(
        Math.abs(view.x - target.x) * view.scale,
        Math.abs(view.y - target.y) * view.scale,
        Math.abs(view.scale - target.scale) * Math.max(w, h),
      );
      if (gap < 0.2 || blend === 1) view = target;
      else {
        const s = view.scale + (target.scale - view.scale) * blend;
        view = {
          scale: s,
          x:
            (view.x * view.scale * (1 - blend) +
              target.x * target.scale * blend) /
            s,
          y:
            (view.y * view.scale * (1 - blend) +
              target.y * target.scale * blend) /
            s,
        };
      }
      project();
      if (view !== target) frame = requestAnimationFrame(tick);
    }
    function move(next: Camera, direct = false) {
      target = constrain(next);
      memory.current = { group, view: target };
      if (direct || motion.matches) view = target;
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    }
    function zoom(factor: number, point = { x: w / 2, y: h / 2 }) {
      const scale = atScale(target.scale * factor);
      const delta = 1 / target.scale - 1 / scale;
      move({
        scale,
        x: target.x + (point.x - w / 2) * delta,
        y: target.y + (point.y - h / 2) * delta,
      });
    }
    function reset() {
      move(fit());
      memory.current = null;
    }
    const allowsPageScroll = () => getComputedStyle(el).touchAction.includes("pan-y");
    function wheel(e: WheelEvent) {
      if (
        (e.target as Element).closest(
          "a,.dis-map-preview,.dis-map-tools,.dis-map-zoom",
        ) ||
        !e.deltaY ||
        (!e.ctrlKey && !e.metaKey && allowsPageScroll())
      )
        return;
      e.preventDefault();
      const pixels =
        e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1);
      zoom(
        Math.exp(
          -Math.max(-160, Math.min(160, pixels)) * (e.ctrlKey ? 0.009 : 0.0018),
        ),
        offset(e),
      );
    }
    function rebase() {
      const g = gesture(pointers);
      start = view;
      origin = g.center;
      span = g.distance;
      target = view;
    }
    function down(e: PointerEvent) {
      if (
        e.button !== 0 ||
        pointers.size >= 2 ||
        (e.target as Element).closest("a,button:not(.dis-pin),.dis-map-preview")
      )
        return;
      if (!pointers.size) {
        moved = false;
        // On embedded maps, let one finger scroll the page and keep two for the camera.
        scrollPage = e.pointerType === "touch" && allowsPageScroll();
      }
      pointers.set(e.pointerId, offset(e));
      if (scrollPage && pointers.size === 1) return;
      rebase();
      (
        (e.target as Element).closest(".dis-pin") ??
        (e.currentTarget as Element)
      ).setPointerCapture(e.pointerId);
    }
    function drag(e: PointerEvent) {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, offset(e));
      if (scrollPage && pointers.size === 1) return;
      const g = gesture(pointers);
      if (
        !moved &&
        !span &&
        Math.hypot(g.center.x - origin.x, g.center.y - origin.y) < 3
      )
        return;
      moved = true;
      const scale = atScale(
        span > 0 ? (start.scale * g.distance) / span : start.scale,
      );
      move(
        {
          scale,
          x:
            start.x +
            (origin.x - w / 2) / start.scale -
            (g.center.x - w / 2) / scale,
          y:
            start.y +
            (origin.y - h / 2) / start.scale -
            (g.center.y - h / 2) / scale,
        },
        true,
      );
    }
    function up(e: PointerEvent) {
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size) rebase();
    }
    function click(e: MouseEvent) {
      if (moved && e.detail > 0 && (e.target as Element).closest(".dis-pin")) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      moved = false;
    }
    function key(e: KeyboardEvent) {
      if (e.target !== el) return;
      const step = 64 / target.scale;
      switch (e.key) {
        case "+":
        case "=":
          zoom(1.2);
          break;
        case "-":
          zoom(1 / 1.2);
          break;
        case "Home":
          reset();
          break;
        case "ArrowLeft":
          move({ ...target, x: target.x - step });
          break;
        case "ArrowRight":
          move({ ...target, x: target.x + step });
          break;
        case "ArrowUp":
          move({ ...target, y: target.y - step });
          break;
        case "ArrowDown":
          move({ ...target, y: target.y + step });
          break;
        default:
          return;
      }
      e.preventDefault();
    }
    const resize = new ResizeObserver(() => {
      w = el.clientWidth;
      h = el.clientHeight;
      if (!memory.current || memory.current.group !== group)
        view = target = fit();
      else view = target = constrain(memory.current.view);
      project();
    });
    controls.current = {
      zoom,
      reset,
      center: (point, neighborhood = false) =>
        move({
          x: point.x,
          y: point.y,
          scale: neighborhood ? Math.max(2, target.scale) : target.scale,
        }),
    };
    project();
    resize.observe(el);
    const events = new AbortController();
    el.addEventListener("wheel", wheel, {
      passive: false,
      signal: events.signal,
    });
    el.addEventListener("pointerdown", down, { signal: events.signal });
    el.addEventListener("pointermove", drag, { signal: events.signal });
    for (const type of [
      "pointerup",
      "pointercancel",
      "lostpointercapture",
    ] as const)
      el.addEventListener(type, up, { signal: events.signal });
    el.addEventListener("click", click, {
      capture: true,
      signal: events.signal,
    });
    el.addEventListener("keydown", key, { signal: events.signal });
    return () => {
      events.abort();
      cancelAnimationFrame(frame);
      resize.disconnect();
      controls.current = inertControls;
    };
  }, [surface, plane, left, right, top, bottom, group, memory, drawMap]);
  return controls;
}
