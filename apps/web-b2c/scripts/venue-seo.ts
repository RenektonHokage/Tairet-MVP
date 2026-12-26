import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import names from "../src/content/venues.public.json";
import widths from "../src/lib/venuePreviewWidths.json";
import { buildOpeningHoursWeekRows, datedHoursParts, profileHours, type LocalInfo } from "../src/lib/locals";
import { clubTicketLinks } from "../src/components/club-profile/clubTicketLinks";
import type { VenueDetail as Detail } from "../src/lib/publicSeo";
import { publicVenueAttributes } from "../src/lib/search";
import { barReservationOptions } from "../src/lib/profileContacts";

// An offline projection of approved public details. Never serialize the API response.
type Profile = Pick<Detail, "id" | "city" | "address" | "description"> & Partial<Pick<LocalInfo,
  "attributes" | "min_age" | "location" | "latitude" | "longitude" | "opening_hours" | "hours" |
  "whatsapp" | "phone" | "additional_info"
>> & {
  slug: string;
  name: string;
  type: string;
  commercial_mode?: string | null;
  visibility?: string;
  is_published?: boolean;
  is_club_catalog_hidden?: boolean;
  gallery: Array<{ kind: string; path: string }>;
};
const previews: Record<string, number[]> = widths;
const target = "src/content/venueDetails.public.json";

// Use the same civil dates and ranges as ProfileHours. A dated announcement
// is not a recurring weekly opening.
function schedule(row: Profile, prior?: Detail) {
  if (row.opening_hours === undefined && row.hours === undefined) {
    return { regularHours: prior?.regularHours ?? [], dates: prior?.dates ?? [] };
  }
  const local: Pick<LocalInfo, "type" | "slug" | "city" | "commercial_mode" | "opening_hours" | "hours"> = {
    type: row.type === "club" ? "club" : "bar", slug: row.slug, city: row.city,
    commercial_mode: row.commercial_mode === "informational" ? "informational" : undefined,
    opening_hours: row.opening_hours ?? null, hours: row.hours ?? [],
  };
  if (local.opening_hours) {
    assert(buildOpeningHoursWeekRows(local.opening_hours).length === 7, "Revisar semana de " + row.slug);
  }
  const { weeks, dates } = profileHours(local);
  assert(new Set(dates.map(d => d.iso)).size === dates.length, "Fecha repetida en " + row.slug);
  const regularHours: string[] = [];
  // Skip incomplete or month-specific schedules and never project a UI fallback.
  const week = weeks[0];
  if ((local.opening_hours || local.commercial_mode === "informational") &&
      weeks.length === 1 && !week.month && week.rows.length === 7 && !week.notes.length) {
    const rows = week.rows;
    for (let first = 0; first < rows.length;) {
      let last = first;
      while (rows[last + 1]?.hours === rows[first].hours) last++;
      const days = first === last ? rows[first].label : rows[first].label + " a " + rows[last].label;
      regularHours.push(days + ": " + rows[first].hours);
      first = last + 1;
    }
  }
  const tickets = clubTicketLinks({ ...local, id: row.id });
  const calendar = dates.map(({ iso, hours }) => {
    if (local.type !== "club") return { iso, hours };
    const parts = datedHoursParts(hours);
    // Only a date with a visible ticket listing has a separate announcement.
    const announcement = tickets?.has(iso) && parts.announcement;
    return { iso, hours: parts.hours, ...(announcement && { announcement }) };
  });
  return { regularHours, dates: calendar };
}

function publicFacts(row: Profile, prior?: Detail) {
  const samePlace = prior && row.address.trim() === prior.address && row.city.trim() === prior.city;
  const location = row.location === undefined ? (samePlace ? prior.area : null) : row.location?.trim();
  let geo = samePlace ? prior.geo ?? null : null;
  if (row.latitude !== undefined || row.longitude !== undefined) {
    const { latitude, longitude } = row;
    if (latitude === null && longitude === null) geo = null;
    else {
      assert(typeof latitude === "number" && Math.abs(latitude) <= 90 &&
        typeof longitude === "number" && Math.abs(longitude) <= 180, "Revisar coordenadas de " + row.slug);
      geo = [latitude, longitude];
    }
  }
  // An affiliated profile may no longer display its former editorial terms.
  // Keep the venue identity, but project mutable fields only when supplied.
  const editorial = row.commercial_mode === "affiliated" || row.commercial_mode === "affiliated_active"
    ? undefined : prior;
  const attributes = row.attributes ?? editorial?.attributes ?? [];
  const minAge = row.min_age === undefined ? editorial?.minAge ?? null : row.min_age;
  // A partial export without a mode is not a legacy runtime profile. Never
  // infer an online flow or carry an old booking channel across an update.
  const mode = row.commercial_mode;
  const barService = row.type === "bar" && Array.isArray(row.additional_info) &&
    (mode === "informational" || mode === "affiliated" || mode === "affiliated_active" || mode === null)
    ? barReservationOptions({
        commercial_mode: mode, opening_hours: row.opening_hours ?? null,
        additional_info: row.additional_info, phone: row.phone ?? null, whatsapp: row.whatsapp ?? null,
      }).service : null;
  assert(Array.isArray(attributes) && attributes.every(tag => typeof tag === "string" && tag.trim()), "Revisar atributos de " + row.slug);
  assert(minAge === null || (Number.isInteger(minAge) && minAge > 0), "Revisar edad de " + row.slug);
  return {
    area: location && location !== row.city.trim() ? location : null,
    geo,
    attributes: [...new Set(publicVenueAttributes(attributes).map(tag => tag.trim()))],
    minAge,
    ...(barService && { barService }),
    ...schedule(row, editorial),
  };
}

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
        ...publicFacts(row, prior),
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
