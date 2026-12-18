import { retryVenueOriginal, venueSrcSet } from "@/lib/venueImages";
import { Clock } from "lucide-react";
import { useEffect, useLayoutEffect } from "react";
import { recoverAssetsIfSafe } from "@/lib/assetRecovery";
import { observePublicProfile } from "../prelaunch/analyticsRuntime";
import { hoursLabel } from "@/lib/publicDiscovery";
import { Badge } from "@/components/ui/badge";
import { getCover } from "@/lib/gallery";
import { NO_RESERVATIONS } from "@/lib/profileContacts";
import type { LocalInfo } from "@/lib/locals";

export default function ProfileIdentity({ local }: { local: LocalInfo }) {
  useLayoutEffect(() => observePublicProfile(local.slug, local.type), [local.slug, local.type]);
  const informational = local.commercial_mode === "informational";
  useEffect(() => {
    if (informational) void recoverAssetsIfSafe();
  }, [informational, local.slug]);
  const schedule = local.type === "club" ? hoursLabel(local) : null;
  const cover = getCover(local.gallery);
  const affiliated =
    local.commercial_mode === "affiliated" ||
    local.commercial_mode === "affiliated_active";
  const tags = [
    ...(affiliated ? ["Local adherido"] : []),
    ...(local.attributes ?? []),
    ...(local.min_age != null ? [`+${local.min_age}`] : []),
    ...(informational && local.additional_info?.includes(NO_RESERVATIONS) ? [NO_RESERVATIONS] : []),
  ];
  return (
    <header className="space-y-3 [overflow-wrap:anywhere]" data-informational-profile={informational || undefined}>
      <h1 className="flex items-center gap-3 text-2xl sm:text-3xl font-bold">
        {cover && (
          <img
            onError={e => { retryVenueOriginal(e.currentTarget); }} srcSet={venueSrcSet(cover.url, "square")}
            sizes="48px"
            src={cover.url}
            alt=""
            width={48}
            height={48}
            className="h-12 w-12 shrink-0 rounded-lg object-cover"
          />
        )}
        {local.name}
      </h1>
      {(tags.length > 0 || schedule) && <div className="flex flex-wrap gap-2">
        {tags.map((tag) => (
          <Badge key={tag} variant="secondary">
            {tag}
          </Badge>
        ))}
        {schedule && <Badge variant="secondary" className="gap-1">
          <Clock size={12} aria-hidden="true" />{schedule}
        </Badge>}
      </div>}
      {local.description?.trim() && <p>{local.description}</p>}
    </header>
  );
}
