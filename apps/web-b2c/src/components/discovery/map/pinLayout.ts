import type { MapFrame } from "./projection";

type Point = { x: number; y: number };
type PinKind = "venue" | "party";
const origin = { x: 0, y: 0 };

// Search from the actual position outwards, up to eight rings. Compute the
// directions once instead of doing trigonometry on every animation frame.
const offsets = [origin, ...Array.from({ length: 8 * 16 }, (_, i) => {
  const radius = (Math.floor(i / 16) + 1) * 22;
  const angle = (i % 16) * Math.PI / 8;
  return { x: Math.round(Math.cos(angle) * radius), y: Math.round(Math.sin(angle) * radius) };
})];

export function pinOffsets(points: readonly Point[], frame: MapFrame, kind: PinKind) {
  const used: Point[] = [];
  // Venue pins point to their bottom tip. Numbered guide buttons are centered.
  const top = kind === "venue" ? 40 : 20;
  const bottom = kind === "venue" ? 10 : 24;
  const gap = kind === "venue" ? 44 : 41;
  return points.map(point => {
    const x = frame.width / 2 + (point.x - frame.x) * frame.scale;
    const y = frame.height / 2 + (point.y - frame.y) * frame.scale;
    if (x < 0 || y < 0 || x > frame.width || y > frame.height) return origin;
    const delta = offsets.find(d => {
      const px = x + d.x, py = y + d.y;
      return px >= 20 && px <= frame.width - 20 && py >= top && py <= frame.height - bottom &&
        used.every(p => (px - p.x) ** 2 + (py - p.y) ** 2 >= gap ** 2);
    }) ?? origin;
    used.push({ x: x + delta.x, y: y + delta.y });
    return delta;
  });
}

// Only the buttons and their leader lines move. Camera bounds, directions
// and the anchors themselves always use the original projected coordinates.
export function positionPins(plane: HTMLElement | null, points: readonly Point[], frame: MapFrame, kind: PinKind) {
  if (!plane) return;
  pinOffsets(points, frame, kind).forEach(({ x, y }, i) => {
    const anchor = plane.children[i] as HTMLElement | undefined;
    if (!anchor) return;
    anchor.style.setProperty("--pin-x", x + "px");
    anchor.style.setProperty("--pin-y", y + "px");
    anchor.style.setProperty("--pin-width", Math.hypot(x, y) + "px");
    anchor.style.setProperty("--pin-angle", Math.atan2(y, x) + "rad");
  });
}
