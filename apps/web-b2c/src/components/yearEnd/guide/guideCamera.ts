import { pinOffsets } from "../../discovery/map/pinLayout";
import { constrainMapCamera, mapScale } from "../../discovery/map/projection";

// Fit the actual buttons after nearby parties have separated, including the ones at the edges.
// This only runs at initial fit and reset. Panning preserves the regular geographic anchors.
export function fitGuideCamera(points: readonly { x: number; y: number }[], width: number, height: number) {
  if (!points.length || !width || !height) return;
  const xs = points.map(p => p.x), ys = points.map(p => p.y);
  const left = Math.min(...xs), right = Math.max(...xs);
  const top = Math.min(...ys), bottom = Math.max(...ys);
  const scale = mapScale(Math.min(1.8,
    width * 0.76 / Math.max(100, right - left),
    height * 0.43 / Math.max(80, bottom - top),
  ), width, height);
  const frame = { x: (left + right) / 2, y: (top + bottom) / 2, width, height, scale };
  const offsets = pinOffsets(points, frame, "party");
  const px = xs.map((x, i) => (x - frame.x) * scale + offsets[i].x);
  const py = ys.map((y, i) => (y - frame.y) * scale + offsets[i].y);
  const dx = (Math.min(...px) + Math.max(...px)) / 2;
  const short = height < 265 || width > height * 5 / 3;
  const radius = short ? 17 : 21;
  const credit = short ? 15 : 17;
  // Keep enough space above the pins directly under the zoom toolbar.
  const topEdge = Math.min(...py.map((y, i) => {
    const screenX = width / 2 + px[i] - dx;
    const underTools = short ? screenX < 119 + radius : screenX > width - 124 - radius;
    return y - (underTools ? (short ? 38 : 44) : 0);
  }));
  const dy = (topEdge + Math.max(...py) + credit) / 2;
  return constrainMapCamera({ x: frame.x + dx / scale, y: frame.y + dy / scale, scale }, width, height);
}
