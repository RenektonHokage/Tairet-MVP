import type { MapFrame } from "./projection";

type Point = { x: number; y: number };
type PinKind = "venue" | "party";
type Limits = { left: number; right: number; top: number; bottom: number };

// Same fan as the original venue map. A shared address keeps one button
// per venue. Nearby addresses return to their own anchors as we zoom in.
function sharedPinOffsets(points: readonly Point[], scale: number) {
  const offsets = points.map(() => ({ x: 0, y: 0 }));
  const groups: number[][] = [];
  const distance = (i: number, j: number) =>
    Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y);
  points.forEach((_, i) => {
    const group = groups.find(indices => distance(indices[0], i) < 12);
    if (group) group.push(i);
    else groups.push([i]);
  });
  for (const group of groups) {
    if (group.length < 2) continue;
    group.sort((i, j) => points[i].y - points[j].y || points[i].x - points[j].x);
    const radius = 28 / Math.sin(Math.PI / group.length);
    const span = Math.max(...group.map(i => distance(i, group[0]))) * scale;
    const spread = Math.max(0, 1 - span / 56);
    group.forEach((i, index) => {
      const angle = group.length === 2
        ? (index === 0 ? Math.PI : 0)
        : 2 * Math.PI * index / group.length - Math.PI / 2;
      offsets[i] = {
        x: spread * Math.round(radius * Math.cos(angle)),
        y: spread * Math.round(radius * Math.sin(angle)),
      };
    });
  }
  return offsets;
}

// Relative distances depend on zoom alone. Keep offscreen anchors in the
// calculation so dragging past the viewport edge never rearranges a group.
export function pinOffsets(points: readonly Point[], { scale, width, height }: MapFrame, kind: PinKind) {
  const gap = kind === "venue" ? 45 : height < 265 ? 40 : 42;
  const left = Math.min(...points.map(p => p.x));
  const right = Math.max(...points.map(p => p.x));
  // Leave space for the outer buttons at the initial fit. The reference
  // center belongs to the group, so moving the camera cannot change it.
  // Once the site group is wider than the screen, release the initial
  // margin gradually so an outer pair can straddle its own address.
  const margin = Math.abs(width - (right - left) * scale - gap) / 2;
  const ys = points.map(p => p.y);
  const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
  // The mobile guide reserves the toolbar and attribution before centering
  // the separated pins. Limit their spread, independently of pan position.
  const compact = height < 265 || width > height * 5 / 3;
  const reserved = kind === "party" && width <= 720 ? (compact ? 38 + 15 : 44 + 17) : 0;
  const partyInset = (gap + reserved) / 2;
  // A venue sits above its tip. A round party button straddles the anchor.
  // Bounds only limit displacement, never drag an offscreen point onscreen.
  const limits = points.map(p => ({
    left: (left - p.x) * scale - margin,
    right: (right - p.x) * scale + margin,
    top: Math.min(0, (midY - p.y) * scale - height / 2 + (kind === "venue" ? 44 : partyInset)),
    bottom: Math.max(0, (midY - p.y) * scale + height / 2 - (kind === "venue" ? 5 : partyInset)),
  }));
  // Start on geographic axes. In a dense group, neighbours can already
  // provide some of the clearance sideways. Re-project once along those
  // directions to keep each button nearer its actual address.
  const fan = kind === "venue" ? sharedPinOffsets(points, scale) : undefined;
  const first = separate(points, scale, gap, limits, fan, fan);
  if (points.length < 3 || !first.some(p => p.x || p.y)) return first;
  return separate(points, scale, gap, limits, first, fan);
}

function separate(
  points: readonly Point[],
  scale: number,
  gap: number,
  limits: Limits[],
  initial?: Point[],
  fan?: Point[],
) {
  const offsets = points.map((_, i) => {
    const { left, right, top, bottom } = limits[i];
    return {
      x: Math.max(left, Math.min(right, fan?.[i].x ?? 0)),
      y: Math.max(top, Math.min(bottom, fan?.[i].y ?? 0)),
    };
  });
  const pairs = [];
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const dx = (points[j].x - points[i].x) * scale, dy = (points[j].y - points[i].y) * scale;
      const ax = dx + (initial ? initial[j].x - initial[i].x : 0);
      const ay = dy + (initial ? initial[j].y - initial[i].y : 0);
      const distance = Math.hypot(ax, ay);
      const x = distance ? ax / distance : 0, y = distance ? ay / distance : 1;
      pairs.push({ i, j, x, y, space: dx * x + dy * y });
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
      const { left, right, top, bottom } = limits[i];
      o.x = Math.max(left, Math.min(right, o.x));
      o.y = Math.max(top, Math.min(bottom, o.y));
    });
  }
  return offsets;
}

const drawn = new WeakMap<HTMLElement, { points: readonly Point[]; scale: number; width: number; height: number }>();

// Only the buttons and their leader lines move. Camera bounds, directions
// and the anchors themselves always use the original projected coordinates.
export function positionPins(plane: HTMLElement | null, points: readonly Point[], frame: MapFrame, kind: PinKind) {
  if (!plane) return;
  const last = drawn.get(plane);
  if (last?.points === points && last.scale === frame.scale && last.width === frame.width && last.height === frame.height) return;
  drawn.set(plane, { points, scale: frame.scale, width: frame.width, height: frame.height });
  pinOffsets(points, frame, kind).forEach(({ x, y }, i) => {
    const anchor = plane.children[i] as HTMLElement | undefined;
    if (!anchor) return;
    anchor.style.setProperty("--pin-x", x + "px");
    anchor.style.setProperty("--pin-y", y + "px");
    anchor.style.setProperty("--pin-width", Math.hypot(x, y) + "px");
    anchor.style.setProperty("--pin-angle", Math.atan2(y, x) + "rad");
  });
}
