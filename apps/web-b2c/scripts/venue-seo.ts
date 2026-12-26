import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import names from "../src/content/venues.public.json";
import widths from "../src/lib/venuePreviewWidths.json";

// An offline projection of approved public details. Never serialize the API response.
type Detail = { id: string; city: string; address: string; description: string; image: string };
type Profile = Omit<Detail, "image"> & {
  slug: string;
  name: string;
  type: string;
  visibility?: string;
  is_published?: boolean;
  is_club_catalog_hidden?: boolean;
  gallery: Array<{ kind: string; path: string }>;
};
const previews: Record<string, number[]> = widths;
const target = "src/content/venueDetails.public.json";

export function venueIndex(rows: Profile[], previous: Record<string, Detail>) {
  const source = new Map<string, Profile>();
  const approved: Record<string, string> = names;
  for (const row of rows) {
    const path = "/" + row.type + "/" + row.slug;
    assert(Object.hasOwn(approved, path) && row.name === approved[path], "Revisar nombre y ruta de " + path);
    // The club flag is independent of is_published, which only controls bars.
    const visible = row.type === "club" ? !row.is_club_catalog_hidden : row.is_published !== false;
    assert(visible && (row.visibility === undefined || row.visibility === "published"), "Ficha oculta en " + path);
    assert(!source.has(path), "Ficha repetida en " + path);
    source.set(path, row);
  }
  const ids = new Set<string>();
  const result: Record<string, Detail> = {};
  for (const path of Object.keys(names)) {
    const row = source.get(path);
    const prior = previous[path];
    if (row && prior) assert.equal(row.id, prior.id, "Cambio de identidad en " + path);
    if (row) {
      const photo = row.gallery.find(g => g.kind === "hero") ?? row.gallery.find(g => g.kind === "cover");
      const hash = photo?.path?.match(/-([a-f0-9]{12})\.(?:jpe?g|webp|png|avif)$/i)?.[1];
      const size = hash && previews[hash]?.slice(1).at(-1);
      assert(hash && size && photo?.path.startsWith("locales/" + row.slug + "/"), "Revisar portada de " + path);
      result[path] = {
        id: row.id, city: row.city.trim(), address: row.address.trim(), description: row.description.trim(),
        image: "/venue-previews/" + hash + "-" + size + ".webp",
      };
    } else {
      assert(prior, "Falta el detalle público de " + path);
      result[path] = prior;
    }
    const detail = result[path];
    assert(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(detail.id) && !ids.has(detail.id),
      "Identidad inválida o duplicada en " + path);
    ids.add(detail.id);
    assert(["Asunción", "San Bernardino"].includes(detail.city) && detail.description && detail.address,
      "Revisar ciudad, dirección y descripción de " + path);
    assert(/^\/venue-previews\/[a-f0-9]{12}-\d+\.webp$/.test(detail.image) && existsSync("public" + detail.image),
      "Falta la imagen local de " + path);
  }
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [, , file, mode] = process.argv;
  assert(file && (!mode || mode === "--write"), "Uso: tsx scripts/venue-seo.ts perfiles.json [--write]");
  const previous = existsSync(target) ? JSON.parse(readFileSync(target, "utf8")) : {};
  const rows = JSON.parse(readFileSync(file, "utf8"));
  const index = venueIndex(Array.isArray(rows) ? rows : [rows], previous);
  const changes = [...new Set([...Object.keys(previous), ...Object.keys(index)])].filter(
    path => JSON.stringify(previous[path]) !== JSON.stringify(index[path]),
  );
  console.log("Fichas:", Object.keys(index).length, "Cambios:", changes.length, changes.join(" "));
  if (mode === "--write" && changes.length) writeFileSync(target, JSON.stringify(index, null, 2) + "\n");
}
