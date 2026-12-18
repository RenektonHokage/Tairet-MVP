import { grid, mapWidth, mapHeight, type MapFrame } from "./projection";
import {
  loadBuildings,
  type BuildingBlock,
  type VectorAtlas,
} from "./vectorAtlas";

const day = {
  outside: "#e4e7e3",
  land: "#f1efe9",
  park: "#d4e3cf",
  sand: "#efe4d4",
  water: "#bad8df",
  river: "#9fc8d3",
  avenue: "#f6dcad",
  avenueEdge: "#d3b88e",
  street: "#fffefb",
  streetEdge: "#d1d5d0",
  path: "#c5c9bf",
  building: "#e1dcd2",
  buildingEdge: "#cbc6bc",
  ink: "#465259",
  district: "#55685e",
  waterText: "#36707f",
  parkText: "#50774f",
  halo: "#faf9f4",
};
const night: typeof day = {
  outside: "#171e24",
  land: "#252c34",
  park: "#2c443d",
  sand: "#434038",
  water: "#233f51",
  river: "#365b6c",
  avenue: "#c5a880",
  avenueEdge: "#6e614f",
  street: "#59656e",
  streetEdge: "#1d252c",
  path: "#54635f",
  building: "#34404a",
  buildingEdge: "#48545d",
  ink: "#d3d9db",
  district: "#b6c7bf",
  waterText: "#96c4d3",
  parkText: "#a8c7ac",
  halo: "#242c32",
};
const roadWidths = [6.4, 5.6, 4.7, 3.5, 2.6, 1.7, 1.1];
const clampIndex = (index: number, max: number) =>
  Math.min(max, Math.max(0, index));

function paintTile(
  atlas: VectorAtlas,
  tx: number,
  ty: number,
  factor: number,
  ratio: number,
  colors: typeof day,
  precise: boolean,
  buildings: Map<string, BuildingBlock[]> | null,
) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = Math.round(grid.tile * ratio);
  const ctx = tile.getContext("2d");
  if (!ctx) throw new Error("Canvas no disponible");
  const px = tile.width / grid.tile;
  const left = (tx * grid.tile) / factor,
    top = (ty * grid.tile) / factor;
  const srcScale = (grid.tile / grid.extent) * factor;
  const zoom = grid.z + Math.log2(factor);
  const widths = roadWidths.map((w) => Math.max(0.7, w * factor ** 0.43));
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const endX = Math.min(grid.columns, Math.ceil((tx + 1) / factor)),
    endY = Math.min(grid.rows, Math.ceil((ty + 1) / factor));
  for (let x = Math.max(0, Math.floor(tx / factor)); x < endX; x++) {
    for (let y = Math.max(0, Math.floor(ty / factor)); y < endY; y++) {
      const source = atlas.tile(x, y, precise);
      ctx.save();
      ctx.setTransform(
        px * srcScale,
        0,
        0,
        px * srcScale,
        (x * grid.tile - left) * factor * px,
        (y * grid.tile - top) * factor * px,
      );
      ctx.beginPath();
      ctx.rect(0, 0, grid.extent, grid.extent);
      ctx.clip();
      ctx.fillStyle = colors.land;
      ctx.fillRect(0, 0, grid.extent, grid.extent);
      for (const area of ["park", "sand", "water"] as const) {
        ctx.fillStyle = colors[area];
        ctx.fill(source[area]);
      }
      ctx.strokeStyle = colors.river;
      source.waterways.forEach((path, i) => {
        ctx.lineWidth =
          Math.max(0.75, (i ? 1.15 : 3.4) * factor ** 0.42) / srcScale;
        ctx.stroke(path);
      });
      const blocks = buildings?.get(x + "/" + y);
      if (blocks) {
        const unit = grid.extent / grid.tile,
          x0 = (left - x * grid.tile) * unit,
          y0 = (top - y * grid.tile) * unit;
        const span = grid.extent / factor;
        ctx.fillStyle = colors.building;
        ctx.strokeStyle = colors.buildingEdge;
        ctx.lineWidth = 0.65 / srcScale;
        for (const { bounds: b, geometry } of blocks) {
          if (b[2] < x0 || b[0] > x0 + span || b[3] < y0 || b[1] > y0 + span)
            continue;
          const path = geometry();
          ctx.fill(path);
          if (zoom >= 16) ctx.stroke(path);
        }
      }
      // Continuous junctions across streets of the same class, including across tile boundaries.
      for (const casing of [true, false]) {
        for (let rank = 6; rank >= 0; rank--) {
          if ((rank >= 5 && zoom < 14.5) || (rank >= 4 && zoom < 12.5))
            continue;
          ctx.lineWidth = (widths[rank] + (casing ? 1.2 : 0)) / srcScale;
          ctx.strokeStyle = casing
            ? rank <= 2
              ? colors.avenueEdge
              : colors.streetEdge
            : rank <= 2
              ? colors.avenue
              : rank === 6
                ? colors.path
                : colors.street;
          ctx.setLineDash(rank === 6 ? [3 / srcScale, 3 / srcScale] : []);
          ctx.stroke(source.roads[rank]);
        }
      }
      ctx.restore();
    }
  }
  return tile;
}

export function createVectorPainter(
  canvas: HTMLCanvasElement,
  atlas: VectorAtlas,
  dark: boolean,
  detailReady: (retryAt?: number) => void,
) {
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("El navegador no pudo abrir la cartografía.");
  const colors = dark ? night : day;
  // Cache street geometry at the next half zoom at or above the displayed resolution.
  // Text is drawn separately, once per frame, in device pixels at its actual screen size.
  type CachedTile = {
    image: HTMLCanvasElement;
    left: number;
    top: number;
    span: number;
  };
  const cache = new Map<string, CachedTile>();
  const buildings = new Map<string, BuildingBlock[]>(),
    nextRequest = new Map<string, number>();
  const retryDelay = new Map<string, number>();

  function requestLayer(
    key: string,
    x: number,
    y: number,
    size: number,
    load: () => Promise<void> | undefined,
  ) {
    const allowed = nextRequest.get(key) ?? 0;
    if (allowed > Date.now()) {
      if (Number.isFinite(allowed)) detailReady(allowed);
      return;
    }
    if (!navigator.onLine && !atlas.embedded) return;
    nextRequest.set(key, Infinity);
    load()
      ?.then(() => {
        retryDelay.delete(key);
        // Tile coordinates here are in source-grid units. Other neighbourhoods remain cached.
        for (const [id, tile] of cache) {
          if (
            tile.left < x + size &&
            tile.top < y + size &&
            tile.left + tile.span > x &&
            tile.top + tile.span > y
          )
            cache.delete(id);
        }
        detailReady();
      })
      .catch(() => {
        const delay = Math.min((retryDelay.get(key) ?? 1500) * 2, 60_000);
        const retryAt = Date.now() + delay;
        retryDelay.set(key, delay);
        nextRequest.set(key, retryAt);
        detailReady(retryAt);
      });
  }
  let settledScale = 1;
  return (frame: MapFrame, moving = false) => {
    const { width: w, height: h, scale } = frame;
    if (!w || !h) return;
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      3,
      Math.sqrt(12_000_000 / (w * h)),
    );
    const bitmapW = Math.max(1, Math.round(w * ratio)),
      bitmapH = Math.max(1, Math.round(h * ratio));
    if (canvas.width !== bitmapW || canvas.height !== bitmapH) {
      canvas.width = bitmapW;
      canvas.height = bitmapH;
    }
    const dx = w / 2 - frame.x * scale,
      dy = h / 2 - frame.y * scale;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = colors.outside;
    ctx.fillRect(0, 0, bitmapW, bitmapH);
    const minX = Math.max(0, -dx / scale),
      minY = Math.max(0, -dy / scale);
    const maxX = Math.min(mapWidth, (w - dx) / scale),
      maxY = Math.min(mapHeight, (h - dy) / scale);
    if (minX >= maxX || minY >= maxY) return;
    // Keep using warm tiles during a gesture and refine only the neighbourhood where it ends.
    if (!moving) settledScale = scale;
    const geometryScale = moving ? Math.max(scale / 2, Math.min(scale, settledScale)) : scale;
    const precise = geometryScale >= 1;
    const detailed = geometryScale >= 2;
    if (atlas.hasDetailLayers && precise && !moving) {
      for (
        let x = Math.floor(minX / grid.tile);
        x < Math.ceil(maxX / grid.tile);
        x++
      ) {
        for (
          let y = Math.floor(minY / grid.tile);
          y < Math.ceil(maxY / grid.tile);
          y++
        ) {
          const sx = Math.floor(x / 2),
            sy = Math.floor(y / 2);
          requestLayer("streets/" + sx + "/" + sy, 2 * sx, 2 * sy, 2, () =>
            atlas.loadSector(sx, sy),
          );
          if (detailed) {
            const cell = x + "/" + y;
            requestLayer("buildings/" + cell, x, y, 1, () =>
              loadBuildings(x, y)?.then((blocks) => {
                buildings.set(cell, blocks);
              }),
            );
          }
        }
      }
    }
    const halfLevel = Math.max(
      -6,
      Math.min(8, Math.ceil(2 * Math.log2(geometryScale) - 1e-8)),
    );
    const factor = 2 ** (halfLevel / 2),
      worldTile = grid.tile / factor;
    const firstX = Math.floor(minX / worldTile),
      firstY = Math.floor(minY / worldTile);
    const endX = Math.ceil(maxX / worldTile),
      endY = Math.ceil(maxY / worldTile);
    const limit = Math.max(
      (endX - firstX) * (endY - firstY) + 4,
      Math.min(72, Math.floor(9_000_000 / (grid.tile * ratio) ** 2)),
    );
    ctx.imageSmoothingEnabled = true;
    for (let x = firstX; x < endX; x++)
      for (let y = firstY; y < endY; y++) {
        const key = [
          halfLevel,
          x,
          y,
          Math.round(grid.tile * ratio),
          detailed ? 2 : precise ? 1 : 0,
        ].join("/");
        const tile = cache.get(key) ?? {
          image: paintTile(
            atlas,
            x,
            y,
            factor,
            ratio,
            colors,
            precise,
            detailed ? buildings : null,
          ),
          left: x / factor,
          top: y / factor,
          span: 1 / factor,
        };
        cache.delete(key);
        cache.set(key, tile);
        const px = Math.round((x * worldTile * scale + dx) * ratio),
          py = Math.round((y * worldTile * scale + dy) * ratio);
        const right = Math.round(((x + 1) * worldTile * scale + dx) * ratio),
          bottom = Math.round(((y + 1) * worldTile * scale + dy) * ratio);
        ctx.drawImage(tile.image, px, py, right - px, bottom - py);
      }
    while (cache.size > limit) cache.delete(cache.keys().next().value!);

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const level = Math.max(
      11,
      Math.min(18, Math.floor(grid.z + Math.log2(geometryScale) + 1e-8)),
    );
    const labels = atlas.labels(level, ctx);
    const margin = 170 / scale;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 3;
    ctx.strokeStyle = colors.halo;
    for (
      let x = clampIndex(
        Math.floor((minX - margin) / grid.tile),
        grid.columns - 1,
      );
      x <=
      clampIndex(Math.floor((maxX + margin) / grid.tile), grid.columns - 1);
      x++
    ) {
      for (
        let y = clampIndex(
          Math.floor((minY - margin) / grid.tile),
          grid.rows - 1,
        );
        y <= clampIndex(Math.floor((maxY + margin) / grid.tile), grid.rows - 1);
        y++
      ) {
        for (const label of labels.get(x + "/" + y) ?? []) {
          const sx = label.x * scale + dx,
            sy = label.y * scale + dy;
          if (sx < -170 || sx > w + 170 || sy < -100 || sy > h + 100) continue;
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(label.angle);
          ctx.font = label.font;
          ctx.fillStyle =
            label.kind === "place"
              ? colors.district
              : label.kind === "park"
                ? colors.parkText
                : label.kind === "water"
                  ? colors.waterText
                  : colors.ink;
          ctx.strokeText(label.text, 0, 0);
          ctx.fillText(label.text, 0, 0);
          ctx.restore();
        }
      }
    }
  };
}
