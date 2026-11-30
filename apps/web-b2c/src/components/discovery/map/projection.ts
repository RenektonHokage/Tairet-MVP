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

export function projectPosition(latitude: number, longitude: number) {
  const radians = (latitude * Math.PI) / 180;
  const tiles = 2 ** grid.z;
  return {
    x: grid.tile * (((longitude + 180) / 360) * tiles - grid.firstX),
    y:
      grid.tile *
      (((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * tiles -
        grid.firstY),
  };
}

export function distanceScale(
  worldY: number,
  scale: number,
  maxPixels: number,
) {
  const latitude = Math.atan(
    Math.sinh(
      Math.PI * (1 - (2 * (grid.firstY + worldY / grid.tile)) / 2 ** grid.z),
    ),
  );
  const metersPerPixel =
    (40075016.686 * Math.cos(latitude)) / (grid.tile * 2 ** grid.z * scale);
  const maximum = metersPerPixel * maxPixels;
  const magnitude = 10 ** Math.floor(Math.log10(maximum));
  const meters =
    (maximum / magnitude >= 5 ? 5 : maximum / magnitude >= 2 ? 2 : 1) *
    magnitude;
  return {
    pixels: Math.round(meters / metersPerPixel),
    label: meters >= 1000 ? meters / 1000 + " km" : meters + " m",
  };
}
