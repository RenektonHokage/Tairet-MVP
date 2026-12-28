import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import names from "../src/content/venues.public.json";
import widths from "../src/lib/venuePreviewWidths.json";
import { buildOpeningHoursWeekRows, datedHoursParts, profileHours, type LocalInfo } from "../src/lib/locals";
import { clubTicketLinks, hasOpeningOffer, openingNight } from "../src/components/club-profile/clubTicketLinks";
import { clubProfileNotes } from "../src/lib/clubConditions";
import type { VenueDetail as Detail } from "../src/lib/publicSeo";
import { publicVenueAttributes } from "../src/lib/search";
import { barReservationOptions } from "../src/lib/profileContacts";

// An offline projection of approved public details. Never serialize the API response.
type Profile = Pick<Detail, "id" | "city" | "address" | "description"> & Partial<Pick<LocalInfo,
  "attributes" | "min_age" | "location" | "latitude" | "longitude" | "opening_hours" | "hours" |
  "whatsapp" | "phone" | "additional_info" | "ticket_price"
>> & {
  slug: string;
  name: string;
  type: string;
  commercial_mode?: string | null;
  visibility?: string;
  seasonalHours?: boolean; // Projection-only flag for a seasonal week without a confirmed end.
  is_published?: boolean;
  is_club_catalog_hidden?: boolean;
  gallery: Array<{ kind: string; path: string }>;
};
const previews: Record<string, number[]> = widths;
const target = "src/content/venueDetails.public.json";
const weekdays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

// The detail accepts free text. Only project hours, never contact details or
// announcements, into the schedule used by the discovery filters.
function publicShift(value: string) {
  if (value === "Cerrado" || value === "Solo eventos privados") return true;
  return value.split(/\s*\/\s*/).every(part =>
    /^(?:Desde las )?(?:[01]\d|2[0-3]):[0-5]\d(?:[–-](?:[01]\d|2[0-3]):[0-5]\d)?(?: hs)?$/.test(part),
  );
}

// Use the same civil dates and ranges as ProfileHours. A dated announcement
// is not a recurring weekly opening.
function schedule(row: Profile, prior?: Detail) {
  const seasonalHours = row.seasonalHours ?? prior?.seasonalHours;
  if (row.opening_hours === undefined && row.hours === undefined) {
    return {
      regularHours: prior?.regularHours ?? [],
      ...(prior?.midnightNextDays && { midnightNextDays: prior.midnightNextDays }),
      ...(seasonalHours && { seasonalHours: true }),
      ...(row.commercial_mode === "informational" && prior?.editorialHours && { editorialHours: prior.editorialHours }),
      dates: prior?.dates ?? [],
    };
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
  // Keep a Friday business night searchable as Friday while describing
  // the civil opening day (Saturday 00:00) to search engines.
  const midnightNextDays = local.type === "club" && local.opening_hours
    ? Object.entries(local.opening_hours.days).filter(([, day]) => !day.closed &&
        day.ranges.some(range => range.start === "00:00" && range.start_day_offset === 1))
      .map(([key]) => key) : [];
  const regularHours: string[] = [];
  // A partial week may have gaps. Never bridge a missing weekday or project
  // a month-specific shift as a permanent schedule.
  const week = weeks[0];
  if ((local.opening_hours || local.commercial_mode === "informational") &&
      weeks.length === 1 && !week.month && !week.notes.length &&
      (local.opening_hours || week.rows.every(r => publicShift(r.hours)))) {
    const rows = week.rows;
    for (let first = 0; first < rows.length;) {
      let last = first;
      while (rows[last + 1]?.hours === rows[first].hours &&
        !midnightNextDays.includes(rows[last].dayKey) && !midnightNextDays.includes(rows[last + 1].dayKey) &&
        weekdays.indexOf(rows[last + 1].dayKey) === weekdays.indexOf(rows[last].dayKey) + 1) last++;
      const days = first === last ? rows[first].label : rows[first].label + " a " + rows[last].label;
      regularHours.push(days + ": " + rows[first].hours);
      first = last + 1;
    }
  }
  // Editorial weeks are absent from the summary API. Keep their original
  // grouping for service-day filters. Standalone club dates already have dates.
  const needsCalendar = weeks.some(w => w.rows.length > 0) || (local.type === "bar" && dates.length > 0);
  const editorialHours = !local.opening_hours && local.commercial_mode === "informational" && needsCalendar
    ? local.hours.flatMap(raw => {
        const line = profileHours({ ...local, hours: [raw] });
        if (line.dates.length) {
          const clean = datedHoursParts(line.dates[0].hours).hours;
          return publicShift(clean) ? [datedHoursParts(raw.trim()).hours] : [];
        }
        const rows = line.weeks[0]?.rows;
        return rows?.length && rows.every(r => publicShift(r.hours)) ? [raw.trim()] : [];
      }) : [];
  const tickets = clubTicketLinks({ ...local, id: row.id });
  const calendar = dates.flatMap(({ iso, hours }) => {
    const parts = datedHoursParts(hours);
    if (!publicShift(parts.hours)) return [];
    // Only a date with a visible ticket listing has a separate announcement.
    const announcement = tickets?.has(iso) && parts.announcement;
    // An opening act named in both the dated program and public profile is
    // searchable for that night. It does not create a ticket or a weekly shift.
    const name = /^Apertura con ([\p{L}\p{M}][\p{L}\p{M} .'-]{0,59})$/u.exec(parts.announcement)?.[1];
    const artist = !announcement && name && local.type === "club" &&
      local.commercial_mode === "informational" && row.description.includes(name) ? name : undefined;
    return [{ iso, hours: parts.hours, ...(announcement && { announcement }), ...(artist && { artist }) }];
  });
  return {
    regularHours,
    ...(midnightNextDays.length && { midnightNextDays }),
    ...(seasonalHours && { seasonalHours: true }),
    ...(editorialHours.length > 0 && { editorialHours }), dates: calendar,
  };
}

// Only project section presence. Prices, contacts and ticket providers stay out
// of search metadata. Regenerate from the full approved gallery and notes.
function profileTopics(row: Profile, dates: Detail["dates"]): Detail["topics"] {
  if (row.commercial_mode !== "informational") return;
  if (row.type === "bar") {
    return row.gallery.some(g => g.kind === "menu" && g.path.trim()) ? { menu: true } : undefined;
  }
  if (row.type !== "club") return;
  const { tickets, tables } = clubProfileNotes(row.additional_info ?? []);
  const showTickets = tickets.length > 0 || (row.ticket_price ?? 0) > 0;
  if (!showTickets && !tables.length) return;
  const opening = hasOpeningOffer({ id: row.id, slug: row.slug, type: row.type, commercial_mode: row.commercial_mode });
  if (opening && !dates.some(date => date.iso === openingNight)) return;
  return {
    ...(showTickets && { tickets: true }), ...(tables.length && { tables: true }),
    ...(opening && { until: openingNight }),
  };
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
  const calendar = schedule(row, editorial);
  const topics = profileTopics(row, calendar.dates);
  return {
    area: location && location !== row.city.trim() ? location : null,
    geo,
    attributes: [...new Set(publicVenueAttributes(attributes).map(tag => tag.trim()))],
    minAge,
    ...(barService && { barService }),
    ...calendar,
    ...(topics && { topics }),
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
