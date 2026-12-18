// Local world coordinates are CSS pixels at the source zoom in spherical Web Mercator.
export const grid = {
  z: 14,
  tile: 256,
  extent: 4096,
  firstX: 5565,
  firstY: 9377,
  columns: 12,
  rows: 10,
} as const;
export const mapWidth = grid.columns * grid.tile;
export const mapHeight = grid.rows * grid.tile;
export const maxScale = 2 ** (18 - grid.z);

export type MapFrame = {
  x: number;
  y: number;
  scale: number;
  width: number;
  height: number;
};

// Keep one CSS pixel of cartography beyond each edge for fractional viewports.
const bleed = 1;
// Keep the original eight-column view. Two additional columns on either
// side are for dragging, including at minimum zoom.
const side = 2 * grid.tile;
const originalWidth = mapWidth - 2 * side;

export function mapScale(requested: number, width: number, height: number) {
  const cover = Math.max((width + 2 * bleed) / originalWidth, (height + 2 * bleed) / mapHeight);
  return Math.max(cover, Math.min(maxScale, requested));
}

// Trackpad pinch produces small Ctrl+wheel deltas. Cap a physical wheel
// notch so it cannot zoom several levels in one event.
export function wheelFactor(pixels: number, pinch: boolean) {
  const delta = pixels * (pinch ? 0.009 : 0.0018);
  return Math.exp(-Math.max(-0.22, Math.min(0.22, delta)));
}

type Point = Pick<MapFrame, "x" | "y">;

export function dragCamera(
  view: Pick<MapFrame, "x" | "y" | "scale">,
  from: Point,
  to: Point,
  factor: number,
  width: number,
  height: number,
) {
  const scale = mapScale(view.scale * factor, width, height);
  return {
    scale,
    x: view.x + (from.x - width / 2) / view.scale - (to.x - width / 2) / scale,
    y: view.y + (from.y - height / 2) / view.scale - (to.y - height / 2) / scale,
  };
}

export function constrainMapCamera(candidate: Pick<MapFrame, "x" | "y" | "scale">, width: number, height: number, initial = false) {
  const scale = mapScale(candidate.scale, width, height);
  const halfWidth = (width / 2 + bleed) / scale + (initial ? side : 0);
  const halfHeight = (height / 2 + bleed) / scale;
  return {
    scale,
    x: Math.max(halfWidth, Math.min(mapWidth - halfWidth, candidate.x)),
    y: Math.max(halfHeight, Math.min(mapHeight - halfHeight, candidate.y)),
  };
}

export const sanberOrigin = {firstX:5579,firstY:9378} as const;
export function projectPosition(latitude: number, longitude: number, sanber = false) {
  const origin = sanber ? sanberOrigin : grid;
  const radians = (latitude * Math.PI) / 180;
  const tiles = 2 ** grid.z;
  return {
    x: grid.tile * (((longitude + 180) / 360) * tiles - origin.firstX),
    y:
      grid.tile *
      (((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * tiles -
        origin.firstY),
  };
}
