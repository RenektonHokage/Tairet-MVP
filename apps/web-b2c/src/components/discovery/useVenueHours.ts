import { useQueries, useQuery } from "@tanstack/react-query";
import { profileQuery } from "@/hooks/usePublicProfile";
import { catalogClubDate, editorialHoursToday, publishedCalendar } from "@/lib/locals";
import { dateLabel } from "@/lib/catalogDates";
import { getAsuncionOperationalDayIso } from "@/lib/operationalDay";
import { hoursLabel, inSanBernardino, venueReference, type Venue } from "@/lib/publicDiscovery";
import { matchesCatalogQuery } from "@/lib/catalogQuery";

// An announced opening without an end time is eligible for "Abierto hoy".
// Fetch only missing schedules while that filter is active, reusing the card cache.
export function useEditorialOpenings(venues: Venue[], enabled: boolean, search: Parameters<typeof matchesCatalogQuery>[1]) {
  // Check possible matches first. A query about bars never needs a club's calendar.
  const missing = enabled ? venues.filter(v => v.type === "club" &&
    v.commercial_mode === "informational" && v.is_open_today == null &&
    !publishedCalendar(v) && matchesCatalogQuery(v, search, venueReference(v), true)) : [];
  const details = useQueries({ queries: missing.map(v => profileQuery(v.slug)) });
  const open = new Set<string>();
  const now = new Date();
  details.forEach(({ data, isError }, i) => {
    if (isError || !data || data.id !== missing[i].id || data.commercial_mode !== "informational" ||
        data.opening_hours || data.is_open_today === false) return;
    const hours = editorialHoursToday(data, now);
    if (hours && hours !== "Cerrado" && hours !== "Solo eventos privados") open.add(data.id);
  });
  return { open, pending: details.some(result => result.isPending) };
}

// The API owns live availability. Use indexed dates to avoid loading a
// separate profile for every seasonal venue on the category page.
export function useVenueHours(venue?: Venue, category = false) {
  const summary = venue && hoursLabel(venue);
  const seasonal = category && venue?.commercial_mode === "informational" && inSanBernardino(venue);
  const calendar = venue && publishedCalendar(venue);
  const needDetail = !summary && !calendar && venue?.commercial_mode === "informational" &&
    (inSanBernardino(venue) || venue.type === "club");
  const { data } = useQuery({
    ...profileQuery(needDetail ? venue.slug : undefined),
    enabled: needDetail,
    refetchOnWindowFocus: true,
  });
  if (seasonal && venue.type === "club" && calendar?.dates.length && venue.is_open_today !== false) {
    const day = venue.operational_date || getAsuncionOperationalDayIso();
    const next = calendar.dates.find(d => d.iso >= day);
    if (next) return dateLabel(next.iso, next.hours);
  }
  if (!needDetail || data?.id !== venue.id || data.commercial_mode !== "informational") return summary;
  return (seasonal ? catalogClubDate(venue, data) : null) ?? hoursLabel(data);
}
