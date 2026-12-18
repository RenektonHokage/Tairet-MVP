// Local world coordinates are CSS pixels at the source zoom in spherical Web Mercator.
export const grid = {
  z: 14,
  tile: 256,
  extent: 4096,
  firstX: 5567,
  firstY: 9379,
  columns: 8,
  rows: 6,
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

export const sanberOrigin = {firstX:5581,firstY:9380} as const;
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
