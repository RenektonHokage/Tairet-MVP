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
import { normalizeDiscoveryText, normalizeForSearch } from "./search";
import { rememberPublishedVenues } from "@/components/prelaunch/analyticsRuntime";

export type Venue = LocalListItem;
export type Kind = Venue["type"];
export const categoryName = { bar: "Bares", club: "Discotecas" } as const;
const featuredSlug: Record<Kind, string> = { bar: "kilkenny", club: "ce-la-vie" };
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
  normalizeForSearch(venue.city ?? "") === "asuncion";
export const inSanBernardino = (venue: Pick<Venue, "city">) =>
  ["san bernardino", "sanber", "san ber"].includes(normalizeForSearch(venue.city ?? ""));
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
export function matchesQuery(venue: Pick<Venue, "name" | "location" | "city" | "attributes" | "type">, raw: string) {
  const text = normalizeDiscoveryText(
    [
      venue.name,
      venue.location,
      venue.city,
      inSanBernardino(venue) ? "sanber san bernardino" : "",
      venue.type === "club" ? "boliche boliches" : "",
      ...venue.attributes,
      singular[venue.type],
      categoryName[venue.type],
    ]
      .filter(Boolean)
      .join(" "),
  );
  return normalizeDiscoveryText(raw)
    .split(/\s+/)
    .every((word) => text.includes(word));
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
        venues.set(row.id, row);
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
