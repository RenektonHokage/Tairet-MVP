// Optional, offline preparation. The build only reads existing derivatives.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import program from "../src/components/yearEnd/guide/program.json";
import { archivedParty } from "../src/components/yearEnd/guide/calendar";

const widths = [480, 864];

export function holidayPreviews(root: string, generate = false) {
  const previews: Record<string, string> = {};
  for (const party of program) {
    const { art, width, height } = party;
    if (archivedParty(party) || width !== 1080 || height !== 1350 ||
        !/^\/fin-de-ano\/\d{4}\/fiestas\/[a-z0-9-]+\.jpg$/.test(art)) continue;
    const source = join(root, art);
    if (!existsSync(source)) continue;
    const original = readFileSync(source);
    const hash = createHash("sha256").update(original).digest("hex").slice(0, 16);
    const prefix = art.replace("/fiestas/", "/tarjetas/").replace(".jpg", "-" + hash);
    const variants: string[] = [];
    for (const size of widths) {
      const url = prefix + "-" + size + ".webp";
      const file = join(root, url);
      if (generate) {
        const bytes = execFileSync("ffmpeg", [
          "-v", "error", "-i", source, "-frames:v", "1", "-vf", "scale=" + size + ":-1:flags=lanczos",
          "-c:v", "libwebp", "-q:v", "91", "-compression_level", "6", "-f", "webp", "pipe:1",
        ], { maxBuffer: 4 * 1024 * 1024 });
        if (bytes.length >= original.length) continue;
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, bytes);
      }
      if (existsSync(file) && statSync(file).size < original.length) variants.push(url + " " + size + "w");
    }
    // A replaced poster can never pick up a previous version's thumbnail.
    if (variants.length) previews[art] = [...variants, art + " " + width + "w"].join(", ");
  }
  return previews;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const previews = holidayPreviews(join(process.cwd(), "public"), true);
  console.log("Flyers con versiones para tarjetas:", Object.keys(previews).length);
}
