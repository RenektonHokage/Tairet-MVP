import wordmark from "@/assets/postlaunch/tairet-wordmark.png";
import { Skeleton } from "@/components/ui/skeleton";

export default function ProfileSkeleton({
  venue,
}: { venue?: "bar" | "club" } = {}) {
  if (venue) return (
    <div role="status" aria-label={venue === "bar" ? "Abriendo el bar" : "Abriendo la discoteca"}
      className="mx-auto max-w-screen-2xl px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
      <div className="venue-skeleton" data-kind={venue} aria-hidden="true">
        <i className="vs-back" />
        <div className="vs-name"><i/><i/></div>
        <div className="vs-tags"><i/><i/><i/></div>
        <i className="vs-description"/>
        <div className="vs-gallery">
          <i><span className="vs-brand"><img src={wordmark} width="139" height="57" alt=""/></span></i>
          <i/><i/><i/><i/>
        </div>
        <div className="vs-next"><div><i/><i/></div><i/></div>
      </div>
    </div>
  );
  return (
    <div
      role="status"
      aria-label="Cargando perfil"
      className="dis-profile-skeleton mx-auto max-w-screen-2xl px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-6 sm:space-y-8"
    >
      <div className="space-y-3">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-[320px] w-full rounded-2xl sm:h-[420px] lg:h-[520px]" />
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
