import atlasUrl from "../../../assets/postlaunch/asuncion-vectors.json?url";
import sanberUrl from "../../../assets/cities/sanber-vectors.json?url";
import { grid, sanberOrigin } from "./projection";

type Area = "park" | "water" | "sand";
type RawTile = Record<Area, string[]> & {
  roads: string[][];
  waterways: string[][];
};
type LabelKind = "place" | "road" | "water" | "park";
type RawLabel = [LabelKind, number, string, number, number, number, number];
type Dataset = {
  zoom: number;
  extent: number;
  overviewStep: number;
  size: number[];
  origin: number[];
  tiles: Record<string, RawTile>;
  labels: RawLabel[];
};

export type SourceTile = Record<Area, Path2D> & {
  roads: Path2D[];
  waterways: Path2D[];
};
export type MapLabel = {
  kind: LabelKind;
  x: number;
  y: number;
  angle: number;
  font: string;
  text: string;
};
type Box = [number, number, number, number];
const toWorld = grid.tile / grid.extent;

function decodePath(lines: string[], closed: boolean, step = 1) {
  const path = new Path2D();
  for (const line of lines) {
    let i = 0,
      x = 0,
      y = 0;
    function delta() {
      let value = 0,
        shift = 0,
        digit;
      do {
        digit = line.charCodeAt(i++) - 63;
        value |= (digit & 31) << shift;
        shift += 5;
      } while (digit >= 32 && i < line.length);
      return value & 1 ? ~(value >>> 1) : value >>> 1;
    }
    while (i < line.length) {
      const first = i === 0;
      x += delta();
      y += delta();
      if (first) path.moveTo(x * step, y * step);
      else path.lineTo(x * step, y * step);
    }
    if (closed) path.closePath();
  }
  return path;
}

export type BuildingBlock = {
  bounds: [number, number, number, number];
  geometry: () => Path2D;
};
const buildingUrls = import.meta.glob<string>(
  "../../../assets/postlaunch/asuncion-buildings/*.json",
  { query: "?url", import: "default", eager: true },
);
const buildingRequests = new Map<string, Promise<BuildingBlock[]>>();
export function loadBuildings(x: number, y: number) {
  const name = grid.firstX + x + "-" + (grid.firstY + y) + ".json";
  const url =
    buildingUrls["../../../assets/postlaunch/asuncion-buildings/" + name];
  if (!url) return;
  let pending = buildingRequests.get(name);
  if (!pending) {
    pending = fetch(url, { priority: "low" })
      .then(async (response) => {
        if (!response.ok)
          throw new Error("No se pudo cargar el detalle del plano.");
        const blocks: { bounds: BuildingBlock["bounds"]; rings: string[] }[] =
          await response.json();
        return blocks.map(({ bounds, rings }) => {
          let path: Path2D | undefined;
          return {
            bounds,
            geometry: () => (path ??= decodePath(rings, true)),
          };
        });
      })
      .catch((error) => {
        buildingRequests.delete(name);
        throw error;
      });
    buildingRequests.set(name, pending);
  }
  return pending;
}

function labelSize(kind: LabelKind, rank: number, zoom: number) {
  if (kind === "place") {
    if (rank === 0) return zoom <= 14 ? 16 : 0;
    return zoom >= 12 && zoom <= 15 ? (rank === 1 ? 13 : 11.5) : 0;
  }
  if (kind === "road") {
    const ranks =
      zoom < 13
        ? -1
        : zoom < 14
          ? 1
          : zoom < 15
            ? 3
            : zoom < 16
              ? 4
              : zoom < 17
                ? 5
                : 6;
    return rank <= ranks ? (zoom >= 16 ? 12 : 10.5) : 0;
  }
  return zoom >= 14 ? 11 : 0;
}

function layoutLabels(
  raw: RawLabel[],
  zoom: number,
  ctx: CanvasRenderingContext2D,
  widths: Map<string, number>,
) {
  const scale = 2 ** (zoom - grid.z),
    bins = new Map<string, Box[]>(),
    named = new Map<string, MapLabel[]>(),
    byTile = new Map<string, MapLabel[]>();
  ctx.save();
  for (const [kind, rank, name, ux, uy, degrees, length] of raw) {
    const size = labelSize(kind, rank, zoom);
    if (!size) continue;
    const x = ux * toWorld,
      y = uy * toWorld;
    const text = kind === "place" ? name.toLocaleUpperCase("es") : name;
    const previous = named.get(text);
    if (
      previous?.some(
        (p) =>
          Math.hypot(p.x - x, p.y - y) * scale < (kind === "place" ? 660 : 325),
      )
    )
      continue;
    const font =
      (kind === "place" ? "650 " : "500 ") +
      size +
      "px Inter, Arial, sans-serif";
    const widthKey = font + "/" + text;
    let width = widths.get(widthKey);
    if (width === undefined) {
      ctx.font = font;
      width = ctx.measureText(text).width;
      widths.set(widthKey, width);
    }
    if (kind === "road" && length * toWorld * scale < width + 18) continue;
    const angle = (degrees * Math.PI) / 180,
      cos = Math.abs(Math.cos(angle)),
      sin = Math.abs(Math.sin(angle));
    const rx = (width * cos + size * sin) / 2 + 6,
      ry = (width * sin + size * cos) / 2 + 4;
    const box: Box = [
      x * scale - rx,
      y * scale - ry,
      x * scale + rx,
      y * scale + ry,
    ];
    const keys = [];
    for (
      let bx = Math.floor(box[0] / 64);
      bx <= Math.floor(box[2] / 64);
      bx++
    ) {
      for (
        let by = Math.floor(box[1] / 64);
        by <= Math.floor(box[3] / 64);
        by++
      )
        keys.push(bx + "/" + by);
    }
    if (
      keys.some((key) =>
        bins
          .get(key)
          ?.some(
            (b) =>
              b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1],
          ),
      )
    )
      continue;
    for (const key of keys) {
      const bucket = bins.get(key);
      if (bucket) bucket.push(box);
      else bins.set(key, [box]);
    }
    const label = { kind, x, y, angle, font, text };
    if (previous) previous.push(label);
    else named.set(text, [label]);
    const key = Math.floor(x / grid.tile) + "/" + Math.floor(y / grid.tile);
    const tile = byTile.get(key);
    if (tile) tile.push(label);
    else byTile.set(key, [label]);
  }
  ctx.restore();
  return byTile;
}

const sectorUrls = import.meta.glob<string>(
  "../../../assets/postlaunch/asuncion-streets/*.json",
  {
    query: "?url",
    import: "default",
    eager: true,
  },
);

function openDataset(data: Dataset, sanber: boolean) {
  const origin = sanber ? sanberOrigin : grid;
  if (
    data.zoom !== grid.z ||
    data.overviewStep !== (sanber ? 1 : 8) ||
    data.extent !== grid.extent ||
    data.origin[0] !== origin.firstX ||
    data.origin[1] !== origin.firstY ||
    data.size[0] !== grid.columns ||
    data.size[1] !== grid.rows ||
    Object.keys(data.tiles).length !== grid.columns * grid.rows
  )
    throw new Error("La cartografía no corresponde a esta ciudad.");
  const accurateGeometry = new Map<string, RawTile>();
  const sectorRequests = new Map<string, Promise<void>>();
  const accurateTiles = new Map<string, SourceTile>();
  const tiles = new Map<string, SourceTile>(),
    widths = new Map<string, number>(),
    layouts = new Map<number, ReturnType<typeof layoutLabels>>();
  // Geometry can paint immediately. Remeasure fallback labels once the site font arrives.
  const fonts = ["500 12px Inter", "650 13px Inter"];
  const labelsReady = fonts.every((font) => document.fonts.check(font))
    ? undefined
    : Promise.all(fonts.map((font) => document.fonts.load(font)))
        .then(() => {
          widths.clear();
          layouts.clear();
        })
        .catch(() => {});
  return {
    labelsReady,
    hasDetailLayers: !sanber,
    embedded: /^(data|blob):/.test(sanber ? sanberUrl : atlasUrl),
    loadSector(x: number, y: number) {
      // The original street sectors start at tile 5567/9379. Margins use
      // the overview geometry and must never borrow a neighbouring sector.
      const columnOffset = 5567 - grid.firstX;
      const rowOffset = 9379 - grid.firstY;
      const sectorX = x - columnOffset / 2;
      const sectorY = y - rowOffset / 2;
      const key = sectorX + "-" + sectorY;
      let request = sectorRequests.get(key);
      if (!request) {
        const url =
          sectorUrls[
            "../../../assets/postlaunch/asuncion-streets/calles-" +
              key +
              ".json"
          ];
        if (!url) return;
        request = fetch(url)
          .then(async (response) => {
            if (!response.ok)
              throw new Error("No se pudo cargar el detalle de calles.");
            const sector: Record<string, RawTile> = await response.json();
            for (let tx = 2 * sectorX; tx < 2 * sectorX + 2; tx++) {
              for (let ty = 2 * sectorY; ty < 2 * sectorY + 2; ty++) {
                const tile = sector[tx + "/" + ty];
                if (
                  !tile ||
                  ![
                    tile.park,
                    tile.water,
                    tile.sand,
                    tile.waterways,
                    tile.roads,
                  ].every(Array.isArray)
                ) {
                  throw new Error("Sector de calles incompleto.");
                }
                accurateGeometry.set((tx + columnOffset) + "/" + (ty + rowOffset), tile);
              }
            }
          })
          .catch((error) => {
            sectorRequests.delete(key);
            throw error;
          });
        sectorRequests.set(key, request);
      }
      return request;
    },
    tile(x: number, y: number, detailed: boolean) {
      const key = x + "/" + y;
      const exact = detailed ? accurateGeometry.get(key) : undefined;
      const cache = exact ? accurateTiles : tiles;
      let tile = cache.get(key);
      if (!tile) {
        const raw = exact ?? data.tiles[key];
        const step = exact ? 1 : data.overviewStep;
        tile = {
          park: decodePath(raw.park, true, step),
          sand: decodePath(raw.sand, true, step),
          water: decodePath(raw.water, true, step),
          roads: raw.roads.map((lines) => decodePath(lines, false, step)),
          waterways: raw.waterways.map((lines) =>
            decodePath(lines, false, step),
          ),
        };
        cache.set(key, tile);
      }
      return tile;
    },
    labels(level: number, ctx: CanvasRenderingContext2D) {
      let labels = layouts.get(level);
      if (!labels) {
        labels = layoutLabels(data.labels, level, ctx, widths);
        layouts.set(level, labels);
      }
      return labels;
    },
  };
}

export type VectorAtlas = ReturnType<typeof openDataset>;
const requests = new Map<string, Promise<VectorAtlas>>();

export function loadAtlas(sanber = false): Promise<VectorAtlas> {
  const url = sanber ? sanberUrl : atlasUrl;
  const cached = requests.get(url);
  if (cached) return cached;
  const request = fetch(url).then(async response => {
    if (!response.ok) throw new Error("No se pudo leer el plano de la ciudad.");
    return openDataset(await response.json(), sanber);
  }).catch(error => {
    requests.delete(url);
    throw error;
  });
  requests.set(url, request);
  return request;
}
