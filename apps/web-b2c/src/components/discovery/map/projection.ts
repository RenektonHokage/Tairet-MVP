// Local world coordinates are CSS pixels at the source zoom in spherical Web Mercator.
export const grid = {
  z: 14,
  tile: 256,
  extent: 4096,
  firstX: 5567,
  firstY: 9377,
  columns: 8,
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

export function mapScale(requested: number, width: number, height: number) {
  const cover = Math.max((width + 2 * bleed) / mapWidth, (height + 2 * bleed) / mapHeight);
  return Math.max(cover, Math.min(maxScale, requested));
}

export function constrainMapCamera(candidate: Pick<MapFrame, "x" | "y" | "scale">, width: number, height: number) {
  const scale = mapScale(candidate.scale, width, height);
  const halfWidth = (width / 2 + bleed) / scale;
  const halfHeight = (height / 2 + bleed) / scale;
  return {
    scale,
    x: Math.max(halfWidth, Math.min(mapWidth - halfWidth, candidate.x)),
    y: Math.max(halfHeight, Math.min(mapHeight - halfHeight, candidate.y)),
  };
}

export const sanberOrigin = {firstX:5581,firstY:9378} as const;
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
