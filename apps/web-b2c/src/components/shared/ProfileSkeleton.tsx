import { useEffect, useState } from "react";
import wordmark from "@/assets/postlaunch/tairet-wordmark.png";
import { Skeleton } from "@/components/ui/skeleton";

export default function ProfileSkeleton({
  venue,
}: { venue?: "bar" | "club" } = {}) {
  const [showBrand, setShowBrand] = useState(false);
  useEffect(() => {
    if (!venue) return;
    const timer = window.setTimeout(() => setShowBrand(true), 180);
    return () => window.clearTimeout(timer);
  }, [venue]);
  return (
    <div
      role="status"
      aria-label={
        venue === "bar"
          ? "Abriendo el bar"
          : venue === "club"
            ? "Abriendo la discoteca"
            : "Cargando perfil"
      }
      className="dis-profile-skeleton mx-auto max-w-screen-2xl px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-6 sm:space-y-8"
    >
      <div className="space-y-3">
        <Skeleton className="h-5 w-36" />
        {venue ? (
          <div
            className="profile-skeleton-hero aspect-video w-full rounded-xl sm:h-[400px] lg:h-[500px]"
            aria-hidden="true"
          >
            {showBrand && (
              <>
                <img
                  className="profile-loading-mark"
                  src={wordmark}
                  alt=""
                  width="139"
                  height="57"
                />
                <span className="profile-loading-caption">
                  {venue === "bar"
                    ? "Abriendo el bar…"
                    : "Abriendo la discoteca…"}
                </span>
              </>
            )}
          </div>
        ) : (
          <Skeleton className="h-[320px] w-full rounded-2xl sm:h-[420px] lg:h-[520px]" />
        )}
      </div>

      <div className="space-y-4">
        <Skeleton className="h-10 w-72 max-w-[85%]" />
        <Skeleton className="h-5 w-56 max-w-[70%]" />
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-7 w-24 rounded-full" />
          <Skeleton className="h-7 w-28 rounded-full" />
          <Skeleton className="h-7 w-20 rounded-full" />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Skeleton className="h-44 w-full rounded-2xl" />
          <Skeleton className="h-44 w-full rounded-2xl" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-32 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}
