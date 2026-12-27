import { useQueries, useQuery } from "@tanstack/react-query";
import { profileQuery } from "@/hooks/usePublicProfile";
import { catalogClubDate, editorialHoursToday } from "@/lib/locals";
import { hoursLabel, inSanBernardino, venueReference, type Venue } from "@/lib/publicDiscovery";
import { matchesCatalogQuery } from "@/lib/catalogQuery";

// An announced opening without an end time is eligible for "Abierto hoy".
// Fetch only missing schedules while that filter is active, reusing the card cache.
export function useEditorialOpenings(venues: Venue[], enabled: boolean, search: Parameters<typeof matchesCatalogQuery>[1]) {
  // Check possible matches first. A query about bars never needs a club's calendar.
  const missing = enabled ? venues.filter(v => v.type === "club" &&
    v.commercial_mode === "informational" && v.is_open_today == null &&
    matchesCatalogQuery(v, search, venueReference(v), true)) : [];
  const details = useQueries({ queries: missing.map(v => profileQuery(v.slug)) });
  const open = new Set<string>();
  const now = new Date();
  details.forEach(({ data, isError }, i) => {
    if (isError || !data || data.id !== missing[i].id || data.commercial_mode !== "informational" ||
        data.opening_hours || data.is_open_today === false) return;
    const hours = editorialHoursToday(data, now);
    if (hours && hours !== "Cerrado") open.add(data.id);
  });
  return { open, pending: details.some(result => result.isPending) };
}

// The list only reports structured hours. Sanber's seasonal schedules and
// individual dates live on the public detail, shared with the profile cache.
export function useVenueHours(venue?: Venue, category = false) {
  const summary = venue && hoursLabel(venue);
  const seasonal = category && venue?.commercial_mode === "informational" && inSanBernardino(venue);
  const needDetail = !summary && venue?.commercial_mode === "informational" &&
    (inSanBernardino(venue) || venue.type === "club");
  const { data } = useQuery({
    ...profileQuery(needDetail ? venue.slug : undefined),
    enabled: needDetail,
    refetchOnWindowFocus: true,
  });
  if (seasonal && venue.today_hours === "Solo eventos privados") return venue.today_hours;
  if (!needDetail || data?.id !== venue.id || data.commercial_mode !== "informational") return summary;
  return (seasonal ? catalogClubDate(venue, data) : null) ?? hoursLabel(data);
}
