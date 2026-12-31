import { queryOptions, useQuery } from "@tanstack/react-query";
import {
  DEFAULT_CLUB_SCHEDULE,
  venueStatusLabel,
  datedHoursParts,
  editorialHoursToday,
  getDetailTodayScheduleLabel,
  type LocalInfo,
  getLocalsList,
  getTodayScheduleLabel,
  type LocalListItem,
} from "./locals";
import { catalogCity } from "./catalogQuery";
import { indexedVenue } from "./publicSeo";
import { placeReference } from "./venueCategories";
import { rememberPublishedVenues } from "@/components/prelaunch/analyticsRuntime";

export type Venue = LocalListItem & { district?: string };
export type Kind = Venue["type"];
export const categoryName = { bar: "Bares", club: "Discotecas" } as const;
const featuredSlug: Partial<Record<Kind, string>> = { club: "ce-la-vie" };
export function categoryFeaturedVenue(kind: Kind, venues: Venue[]) {
  return venues.find((venue) => venue.type === kind && venue.slug === featuredSlug[kind]);
}

// This selection feeds editorial cards only. Catalog results and map pins use all published venues.
export function editorialCandidates(venues: Venue[]) {
  const wynwood = venues.find((venue) => venue.slug === "wynwood-asuncion");
  const others = venues.filter((venue) => venue.slug !== "constitucion" && venue !== wynwood);
  return wynwood ? [wynwood, ...others] : others;
}
export const singular = { bar: "bar", club: "discoteca" } as const;
export const categoryCityLink = (kind: Kind) => ({
  to: "/ciudades?type=" + kind,
  state: { fromCategory: true },
});
export const categoryUrl = (kind: Kind, city: "/asuncion" | "/san-bernardino" = "/asuncion") =>
  city + "/" + categoryName[kind].toLowerCase();
export const venueUrl = (venue: Pick<Venue, "type" | "slug">) =>
  "/" + venue.type + "/" + encodeURIComponent(venue.slug);
export const venueLocation = (venue: Pick<Venue, "location" | "city">) =>
  [venue.location, venue.city].filter(Boolean).join(" · ");
export const inAsuncion = (venue: Pick<Venue, "city">) =>
  catalogCity(venue.city) === "asuncion";
export const inSanBernardino = (venue: Pick<Venue, "city">) =>
  catalogCity(venue.city) === "san bernardino";
export const affiliated = (v: Venue) =>
  v.commercial_mode === "affiliated" ||
  v.commercial_mode === "affiliated_active";
export const hasCoordinates = (v: Pick<Venue, "latitude" | "longitude">) =>
  typeof v.latitude === "number" &&
  Number.isFinite(v.latitude) &&
  Math.abs(v.latitude) <= 90 &&
  typeof v.longitude === "number" &&
  Number.isFinite(v.longitude) &&
  Math.abs(v.longitude) <= 180;
export function hoursLabel(v: Pick<Venue, "slug" | "type" | "commercial_mode" | "is_open_today" | "is_open_now" | "today_hours" | "city"> & Partial<Pick<LocalInfo, "opening_hours" | "hours">>) {
  if (v.today_hours === "Solo eventos privados") return "Cerrado";
  if (v.is_open_today === false) return getTodayScheduleLabel(v);
  const status = venueStatusLabel(v);
  const today = v.today_hours?.trim();
  if (today) {
    const range = v.type === "club" ? datedHoursParts(today).hours : today;
    return [status, range].filter(Boolean).join(" · ");
  }
  if (v.commercial_mode === "informational" && !v.opening_hours) {
    return v.hours?.length ? editorialHoursToday({ ...v, opening_hours: null, hours: v.hours }) : null;
  }
  if (v.opening_hours || v.hours?.length) {
    const known = getDetailTodayScheduleLabel(v.opening_hours, v.hours);
    if (known === "Horario no disponible") return null;
    if (known === "Hoy: Cerrado") return known;
    return [status, known.replace(/^Hoy: /, "")].filter(Boolean).join(" · ");
  }
  return v.type === "club" && !inSanBernardino(v) ? DEFAULT_CLUB_SCHEDULE : null;
}

// A previously reviewed area and its street belong to one site, even if the
// venue keeps the same ID when it moves.
function discoveryDetail(venue: Pick<Venue, "type" | "slug" | "id" | "name" | "city" | "latitude" | "longitude">) {
  const detail = indexedVenue(venueUrl(venue), venue.id, venue.name, venue.city?.trim() ?? "");
  if (detail?.discoveryArea && (!detail.geo ||
      detail.geo[0] !== venue.latitude || detail.geo[1] !== venue.longitude)) return;
  return detail;
}

function withDiscoveryArea(venue: Venue): Venue {
  if (venue.location?.trim() || venue.type !== "bar" || venue.commercial_mode !== "informational") return venue;
  const detail = discoveryDetail(venue);
  return detail?.discoveryArea ? { ...venue, location: detail.discoveryArea, district: detail.district } : venue;
}

export function profileArea(local: LocalInfo) {
  if (local.location?.trim() || local.type !== "bar" || local.commercial_mode !== "informational") return local.location;
  const detail = discoveryDetail(local);
  return detail && detail.address === local.address?.trim() ? detail.district : null;
}

// Keep the original street reference searchable alongside a catalog zone.
export function venueReference(venue: Venue) {
  const city = venue.city?.trim() ?? "";
  const detail = discoveryDetail(venue);
  const area = venue.commercial_mode === "informational" && detail?.discoveryArea === venue.location
    ? null : venue.location;
  return placeReference(city, area, detail?.address);
}

export async function readPublishedVenues(
  signal?: AbortSignal,
): Promise<Venue[]> {
  const venues = new Map<string, Venue>();
  const seen = new Set<string>();
  for (let offset = 0; ; offset += 100) {
    const page = await getLocalsList(undefined, 100, offset, {
      discovery: true,
      signal,
    });
    const previousSize = seen.size;
    for (const row of page) {
      seen.add(row.id);
      if (
        row.slug &&
        (row.type === "club" ||
          (row.type === "bar" && row.is_published === true))
      )
        venues.set(row.id, withDiscoveryArea(row));
    }
    if (page.length < 100) {
      const published = [...venues.values()];
      rememberPublishedVenues(published);
      return published;
    }
    if (seen.size === previousSize)
      throw new Error("El catálogo no avanzó de página");
  }
}

// A response from 22:59 must not remain fresh across a 23:00 opening.
const untilNextMinute = (time: number) => 60_000 - (time % 60_000);

export const discoveryQuery = queryOptions({
  queryKey: ["public", "locals", "discovery"],
  queryFn: ({ signal }) => readPublishedVenues(signal),
  staleTime: query => Math.min(45_000, untilNextMinute(query.state.dataUpdatedAt)),
  retry: 1,
});

export function usePublishedVenues(enabled = true) {
  return useQuery({
    ...discoveryQuery,
    enabled,
    refetchInterval: () => untilNextMinute(Date.now()) + 100,
    refetchOnWindowFocus: true,
  });
}
