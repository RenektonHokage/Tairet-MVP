import {
  useLayoutEffect,
  useRef,
  type RefObject,
  type MutableRefObject,
} from "react";

import { constrainMapCamera, dragCamera, wheelFactor, type MapFrame } from "./map/projection";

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
    // Pins determine the initial framing, never the limits of the underlying map.
    const constrain = (candidate: Camera) => constrainMapCamera(candidate, w, h);
    const fit = (): Camera =>
      constrainMapCamera({
        x: (left + right) / 2,
        y: (top + bottom) / 2,
        scale: Math.min(
          1.8,
          Math.min(w * (w < h ? 0.86 : 0.68), Math.max(1, w - 48)) / Math.max(100, right - left),
          // Leave room for the controls and preview on short phone screens.
          (h * (w < 560 && h < 480 ? 0.43 : 0.55)) / Math.max(80, bottom - top),
        ),
      }, w, h, true);
    let view =
      memory.current?.group === group ? constrain(memory.current.view) : fit();
    let target = view,
      frame = 0,
      last = 0;
    const pointers = new Map<number, Position>();
    let origin: Position = { x: 0, y: 0 },
      span = 0,
      horizontalOnly = false,
      moved = false,
      drawnScale = 0;
    const project = () => {
      if (!w || !h) return;
      const ox = w / 2 - view.x * view.scale,
        oy = h / 2 - view.y * view.scale;
      layer.style.transform = "translate3d(" + ox + "px," + oy + "px,0)";
      if (drawnScale !== view.scale) {
        drawnScale = view.scale;
        layer.style.setProperty("--map-scale", String(view.scale));
      }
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
      const limited = constrain(next);
      if (limited.x === target.x && limited.y === target.y && limited.scale === target.scale) return;
      target = limited;
      memory.current = { group, view: target };
      if (direct || motion.matches) view = target;
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    }
    function zoom(factor: number, point = { x: w / 2, y: h / 2 }) {
      move(dragCamera(target, point, point, factor, w, h));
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
        )
      )
        return;
      if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault();
        const dx = e.deltaX * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? w : 1);
        move({ ...target, x: target.x + dx / target.scale }, true);
        return;
      }
      if (!e.deltaY || (!e.ctrlKey && !e.metaKey && allowsPageScroll())) return;
      e.preventDefault();
      const pixels =
        e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1);
      zoom(wheelFactor(pixels, e.ctrlKey), offset(e));
    }
    function rebase() {
      const g = gesture(pointers);
      origin = g.center;
      span = g.distance;
      if (target !== view && memory.current) memory.current = { group, view };
      target = view;
    }
    function down(e: PointerEvent) {
      if (
        e.button !== 0 ||
        pointers.size >= 2 ||
        (e.target as Element).closest("a,button:not(.dis-pin,.guide-pin),.dis-map-preview")
      )
        return;
      if (!pointers.size) {
        moved = false;
        // pan-y leaves vertical scrolling to the page. Horizontal drags
        // still belong to the map, even with a single finger.
        horizontalOnly = e.pointerType === "touch" && allowsPageScroll();
      }
      pointers.set(e.pointerId, offset(e));
      rebase();
      (
        (e.target as Element).closest(".dis-pin,.guide-pin") ??
        (e.currentTarget as Element)
      ).setPointerCapture(e.pointerId);
    }
    function drag(e: PointerEvent) {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, offset(e));
      const g = gesture(pointers);
      if (horizontalOnly && pointers.size === 1) {
        if (!moved && Math.abs(g.center.x - origin.x) <= Math.abs(g.center.y - origin.y)) return;
        g.center = { x: g.center.x, y: origin.y };
      }
      if (
        !moved &&
        !span &&
        Math.hypot(g.center.x - origin.x, g.center.y - origin.y) < (e.pointerType === "touch" ? 6 : 3)
      )
        return;
      moved = true;
      // Start each step at the *clamped* position. Reversing at an edge
      // must not require dragging back through the discarded distance.
      move(dragCamera(view, origin, g.center, span > 0 ? g.distance / span : 1, w, h), true);
      origin = g.center;
      span = g.distance;
    }
    function up(e: PointerEvent) {
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size) rebase();
    }
    function click(e: MouseEvent) {
      if (moved && e.detail > 0 && (e.target as Element).closest(".dis-pin,.guide-pin")) {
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
      if (w === el.clientWidth && h === el.clientHeight) return;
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
