import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// The PNG is the original 256 × 256 image embedded in the approved ICO.
// Pin both files so a transparent replacement cannot pass by keeping the name.
const approved = {
  "favicon.ico": "a189d12c5e64661c8fc0323095dfb7be3d98a7171d308b3217f2ac81ada12ce5",
  "favicon.png": "ee12305e9f29031d7d76e1344a60a553ef5aaca072e6d8e3184d269aca42c855",
};

function verifyHead(html: string, file: string) {
  const head = html.split(/<\/head\s*>/i, 1)[0];
  const links = (head.match(/<link\b[^>]*>/gi) ?? []).filter(tag =>
    /\brel\s*=\s*(?:"[^"]*\bicon\b|'[^']*\bicon\b|[^\s"'>]*icon\b)/i.test(tag),
  );
  const valid = links.length === 2 && ["icon", "apple-touch-icon"].every(rel =>
    links.some(tag => tag.includes('rel="' + rel + '"') &&
      tag.includes('href="/favicon.png"') && tag.includes('sizes="256x256"')),
  );
  if (!valid) throw new Error("Declaraciones de favicon incorrectas en " + file);
}

export function verifyFavicons(dir: string) {
  for (const [file, expected] of Object.entries(approved)) {
    const hash = createHash("sha256").update(readFileSync(join(dir, file))).digest("hex");
    if (hash !== expected) throw new Error("El favicon publicado difiere del aprobado: " + file);
  }
  for (const file of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
    if (/^(?:favicon|tairet-favicon|tairet-icon|apple-touch-icon)[.-]/i.test(file) && !Object.hasOwn(approved, file)) {
      throw new Error("Variante de favicon no autorizada en " + file);
    }
    // This private measurement frame has no public page head.
    if (file.endsWith(".html") && file !== "tairet-measurement.html") {
      verifyHead(readFileSync(join(dir, file), "utf8"), file);
    }
  }
}
