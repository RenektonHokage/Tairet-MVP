import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { z } from "zod";
import { validateOpeningHoursV1 } from "../src/services/openingHours";
import {
  CITIES, GALLERY_KINDS, MAX_GALLERY_ITEMS, MIN_AGES, ZONES,
  getAttributesAllowlist, validateGalleryItems,
} from "../src/services/localProfile";

const editorialMinAges: readonly number[] = [...MIN_AGES, 19, 20];
const shortText = z.string().trim().min(1).max(120);
const mediaUrl = z.string().url().refine(value => {
  const url = new URL(value);
  return !url.username && !url.password && (url.protocol === "https:" ||
    (url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)));
}, "Se requiere una URL pública HTTPS o un fixture en loopback");
const galleryItem = z.object({
  id: shortText, kind: z.enum(GALLERY_KINDS), url: mediaUrl,
  path: z.string().trim().min(1).max(512), order: z.number().int().nonnegative(),
}).strict();
const promo = z.object({
  id: z.string().uuid(), title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).nullable().optional(),
  image_url: mediaUrl.nullable().optional(),
  start_date: z.string().datetime({ offset: true }).nullable().optional(),
  end_date: z.string().datetime({ offset: true }).nullable().optional(),
  is_active: z.boolean(), sort_order: z.number().int().nonnegative(),
}).strict().refine(p => !p.start_date || !p.end_date || Date.parse(p.start_date) <= Date.parse(p.end_date),
  "La promoción termina antes de comenzar");
const openingDay = z.object({
  closed: z.boolean(),
  ranges: z.array(z.object({
    start: z.string(), end: z.string(), start_day_offset: z.literal(1).optional(),
  }).strict()),
}).strict();

const profile = z.object({
  id: z.string().uuid(), slug: z.string().min(1).max(100).regex(/^[a-z0-9-]+$/),
  type: z.enum(["bar", "club"]), commercial_mode: z.literal("informational"),
  visibility: z.enum(["hidden", "published"]), name: shortText,
  attributes: z.array(shortText).max(3).optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  additional_info: z.array(shortText).max(20).optional(),
  address: z.string().trim().max(300).nullable().optional(),
  location: z.enum([...ZONES, "Ciudad Nueva"]).nullable().optional(), city: z.enum(CITIES).nullable().optional(),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  hours: z.array(shortText).max(14).optional(),
  opening_hours: z.object({
    version: z.literal(1), timezone: z.literal("America/Asuncion"),
    days: z.record(openingDay),
  }).strict().nullable().optional(),
  min_age: z.number().int().refine(v => editorialMinAges.includes(v)).nullable().optional(),
  phone: z.string().trim().max(40).regex(/^\+?[\d ()-]+$/).refine(value => value.replace(/\D/g, "").length >= 6).nullable().optional(),
  whatsapp: z.string().regex(/^\+?[1-9]\d{7,14}$/, "Usar el WhatsApp confirmado con código de país").nullable().optional(),
  gallery: z.array(galleryItem).max(MAX_GALLERY_ITEMS).optional(), promotions: z.array(promo).optional(),
}).strict();

function distinct(values: string[], field: string) {
  if (new Set(values).size !== values.length) throw new Error("Valores duplicados en " + field);
}

export function parseProfile(input: unknown) {
  const data = profile.parse(input);
  const allowlist = getAttributesAllowlist(data.type);
  if ((data.attributes ?? []).some(item => !allowlist.includes(item))) throw new Error("Atributo no admitido para este tipo de local");
  distinct(data.attributes ?? [], "attributes");
  if ((data.latitude == null) !== (data.longitude == null) || ("latitude" in data) !== ("longitude" in data)) {
    throw new Error("Indicar ambas coordenadas juntas");
  }
  if (data.opening_hours != null) {
    for (const day of Object.values(data.opening_hours.days)) {
      if (day.ranges.some(r => r.start_day_offset === 1 && (day.closed || data.type !== "club" || r.start !== "00:00"))) {
        throw new Error("El inicio en el día siguiente requiere una discoteca y una apertura a las 00:00");
      }
    }
    const checked = validateOpeningHoursV1(data.opening_hours);
    if (!checked.ok) throw new Error(checked.errors.join(", "));
    data.opening_hours.days = checked.value.days;
  }
  if (data.gallery) {
    distinct(data.gallery.map(item => item.id), "gallery.id");
    const gallery = validateGalleryItems(data.gallery, data.type);
    if (gallery.length !== data.gallery.length) throw new Error("Galería inválida para el tipo de local");
    data.gallery = gallery;
  }
  distinct((data.promotions ?? []).map(item => item.id.toLowerCase()), "promotions.id");
  return data;
}

function main(args: string[]) {
  const [action, file, flag] = args;
  if (!["validate", "create", "update", "visibility", "verify"].includes(action) || !file ||
      args.length > 3 || (flag !== undefined && (flag !== "--dry-run" || !["create","update","visibility"].includes(action)))) {
    throw new Error("Uso: informationalLocal.ts validate|create|update|visibility|verify ficha.json [--dry-run]");
  }
  const data = parseProfile(JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")));
  if (action === "validate") {
    console.log(JSON.stringify({ valid: true, id: data.id, slug: data.slug }));
    return;
  }
  if (action === "create" && data.visibility !== "hidden") throw new Error("La creación inicial requiere visibility=hidden");

  // Keep values in stdin. psql receives only a base64 token and a fixed action.
  const token = Buffer.from(JSON.stringify(data), "utf8").toString("base64");
  const sql = readFileSync(resolve(__dirname, "../../../infra/sql/admin/informational_local.sql"), "utf8");
  const input = "\\set payload " + token + "\n" + sql + (flag === "--dry-run" ? "\nROLLBACK;\n" : "\nCOMMIT;\n");
  const result = spawnSync(process.env.PSQL_BIN || "psql", ["-X", "-qAt", "-w", "-v", "ON_ERROR_STOP=1", "-v", "action=" + action], {
    input, encoding: "utf8", stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, PGCLIENTENCODING: "UTF8" },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Operación administrativa cancelada");
  if (!result.stdout.trim()) throw new Error("No existe una ficha informativa con ese UUID, slug y tipo");
  console.log(JSON.stringify({ action, dry_run: flag === "--dry-run", record: JSON.parse(result.stdout) }, null, 2));
}

if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; }
}
