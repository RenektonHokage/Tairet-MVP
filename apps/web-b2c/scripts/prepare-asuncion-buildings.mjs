// Extract only building outlines from an existing, local OpenFreeMap MVT cache.
// node scripts/prepare-asuncion-buildings.mjs <folder containing base.json and tiles/> <output folder>
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const [input, output] = process.argv.slice(2);
if (!input || !output)
  throw Error("Se necesitan el directorio de mosaicos y el de salida.");
const metadata = JSON.parse(
  fs.readFileSync(path.join(input, "base.json"), "utf8"),
);
const source = new URL(metadata.tiles[0]);
if (
  source.host !== "tiles.openfreemap.org" ||
  !/\/planet\/\d{8}_\d{6}_pt\//.test(source.pathname)
)
  throw Error("Fuente de edificios desconocida.");
const project = createRequire(import.meta.url);
const vectorTools = createRequire(project.resolve("mapbox-gl/package.json"));
const { VectorTile } = await import(
  pathToFileURL(vectorTools.resolve("@mapbox/vector-tile")).href
);
const { default: Pbf } = await import(
  pathToFileURL(vectorTools.resolve("pbf")).href
);

function number(n) {
  let value = n < 0 ? -n * 2 - 1 : n * 2,
    text = "";
  while (value >= 32) {
    text += String.fromCharCode(63 + ((value & 31) | 32));
    value >>>= 5;
  }
  return text + String.fromCharCode(63 + value);
}
function encode(ring) {
  let x = 0,
    y = 0,
    text = "";
  for (const p of ring) {
    text += number(p.x - x) + number(p.y - y);
    x = p.x;
    y = p.y;
  }
  return text;
}
fs.mkdirSync(output, { recursive: true });
let rings = 0,
  tiles = 0;
for (const filename of fs.readdirSync(path.join(input, "tiles")).sort()) {
  const m = /^14-(\d+)-(\d+)\.pbf$/.exec(filename);
  if (!m || +m[1] < 5567 || +m[1] > 5574 || +m[2] < 9379 || +m[2] > 9384)
    continue;
  const data = new VectorTile(
    new Pbf(fs.readFileSync(path.join(input, "tiles", filename))),
  );
  const buildings = data.layers.building;
  if (!buildings) continue;
  if (buildings.extent !== 4096) throw Error("Extensión de mosaico inesperada");
  const groups = new Map();
  for (let i = 0; i < buildings.length; i++) {
    let owner;
    for (const ring of buildings.feature(i).loadGeometry()) {
      if (ring.length < 4) continue;
      let left = Infinity,
        top = Infinity,
        right = -Infinity,
        bottom = -Infinity,
        area = 0;
      for (let j = 0; j < ring.length; j++) {
        const p = ring[j],
          q = ring[(j + 1) % ring.length];
        left = Math.min(left, p.x);
        right = Math.max(right, p.x);
        top = Math.min(top, p.y);
        bottom = Math.max(bottom, p.y);
        area += p.x * q.y - q.x * p.y;
      }
      if (!area) continue;
      // Keep courtyard rings with their exterior, even when their centres fall in different cells.
      if (area > 0 || !owner) {
        const key =
          Math.floor((left + right) / 1024) +
          "/" +
          Math.floor((top + bottom) / 1024);
        owner = groups.get(key);
        if (!owner) {
          owner = { bounds: [left, top, right, bottom], rings: [] };
          groups.set(key, owner);
        }
      }
      const b = owner.bounds;
      b[0] = Math.min(b[0], left);
      b[1] = Math.min(b[1], top);
      b[2] = Math.max(b[2], right);
      b[3] = Math.max(b[3], bottom);
      owner.rings.push(encode(ring.slice(0, -1)));
      rings++;
    }
  }
  fs.writeFileSync(
    path.join(output, m[1] + "-" + m[2] + ".json"),
    JSON.stringify([...groups.values()]),
  );
  tiles++;
}
console.log(
  tiles +
    " mosaicos de detalle, " +
    rings +
    " contornos de edificios y patios.",
);
