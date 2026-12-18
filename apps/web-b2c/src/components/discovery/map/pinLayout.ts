import type { MapFrame } from "./projection";

type Point = { x: number; y: number };
type PinKind = "venue" | "party";

// Relative distances depend on zoom alone. Keep offscreen anchors in the
// calculation so dragging past the viewport edge never rearranges a group.
export function pinOffsets(points: readonly Point[], { scale, width }: MapFrame, kind: PinKind) {
  const gap = kind === "venue" ? 45 : 42;
  const offsets = points.map(() => ({ x: 0, y: 0 }));
  const left = Math.min(...points.map(p => p.x));
  const right = Math.max(...points.map(p => p.x));
  // Leave space for the outer buttons at the initial fit. The reference
  // center belongs to the group, so moving the camera cannot change it.
  const margin = Math.max(0, (width - (right - left) * scale - gap) / 2);
  const pairs = [];
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const dx = points[j].x - points[i].x, dy = points[j].y - points[i].y;
      const distance = Math.hypot(dx, dy);
      // Shared locations stack vertically in a stable order.
      pairs.push({
        i, j,
        x: distance ? dx / distance : 0,
        y: distance ? dy / distance : 1,
        space: distance * scale,
      });
    }
  }

  // Split only the missing space along a fixed axis. Unlike jumping between
  // candidate slots, the displacement goes continuously to zero on zoom-in.
  for (let pass = 0; pass < 48; pass++) {
    let moved = false;
    for (const { i, j, x, y, space } of pairs) {
      const a = offsets[i], b = offsets[j];
      const separation = space + (b.x - a.x) * x + (b.y - a.y) * y;
      if (separation >= gap - 0.01) continue;
      const push = (gap - separation) / 2;
      a.x -= x * push;
      a.y -= y * push;
      b.x += x * push;
      b.y += y * push;
      moved = true;
    }
    if (!moved) break;
    offsets.forEach((o, i) => {
      const min = (left - points[i].x) * scale - margin;
      const max = (right - points[i].x) * scale + margin;
      o.x = Math.max(min, Math.min(max, o.x));
    });
  }
  return offsets;
}

const drawn = new WeakMap<HTMLElement, { points: readonly Point[]; scale: number; width: number }>();

// Only the buttons and their leader lines move. Camera bounds, directions
// and the anchors themselves always use the original projected coordinates.
export function positionPins(plane: HTMLElement | null, points: readonly Point[], frame: MapFrame, kind: PinKind) {
  if (!plane) return;
  const last = drawn.get(plane);
  if (last?.points === points && last.scale === frame.scale && last.width === frame.width) return;
  drawn.set(plane, { points, scale: frame.scale, width: frame.width });
  pinOffsets(points, frame, kind).forEach(({ x, y }, i) => {
    const anchor = plane.children[i] as HTMLElement | undefined;
    if (!anchor) return;
    anchor.style.setProperty("--pin-x", x + "px");
    anchor.style.setProperty("--pin-y", y + "px");
    anchor.style.setProperty("--pin-width", Math.hypot(x, y) + "px");
    anchor.style.setProperty("--pin-angle", Math.atan2(y, x) + "rad");
  });
}
