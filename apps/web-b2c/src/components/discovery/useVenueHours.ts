import { useQuery } from "@tanstack/react-query";
import { profileQuery } from "@/hooks/usePublicProfile";
import { hoursLabel, inSanBernardino, type Venue } from "@/lib/publicDiscovery";

// The list only reports structured hours. Sanber's seasonal schedules and
// individual dates live on the public detail, shared with the profile cache.
export function useVenueHours(venue?: Venue) {
  const summary = venue && hoursLabel(venue);
  const needDetail = !summary && venue?.commercial_mode === "informational" && inSanBernardino(venue);
  const { data } = useQuery({
    ...profileQuery(needDetail ? venue.slug : undefined),
    enabled: needDetail,
    refetchOnWindowFocus: true,
  });
  return needDetail && data?.id === venue.id && data.commercial_mode === "informational"
    ? hoursLabel(data)
    : summary;
}
