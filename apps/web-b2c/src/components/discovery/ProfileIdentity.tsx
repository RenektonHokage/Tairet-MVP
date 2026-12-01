import { Badge } from "@/components/ui/badge";
import { getCover } from "@/lib/gallery";
import type { LocalInfo } from "@/lib/locals";

export default function ProfileIdentity({
  local,
  overlay = false,
}: {
  local: LocalInfo;
  overlay?: boolean;
}) {
  const cover = getCover(local.gallery);
  const affiliated =
    local.commercial_mode === "affiliated" ||
    local.commercial_mode === "affiliated_active";
  const tags = [
    ...(affiliated ? ["Local adherido"] : []),
    ...(local.attributes?.length
      ? local.attributes
      : [
          local.type === "bar"
            ? "Especialidad por confirmar"
            : "Estilo musical por confirmar",
        ]),
    ...(local.min_age != null ? [`+${local.min_age}`] : []),
  ];
  return (
    <header className={overlay ? "space-y-2 text-white [overflow-wrap:anywhere]" : "space-y-3 [overflow-wrap:anywhere]"}>
      <h1 className="flex items-center gap-3 text-2xl sm:text-3xl font-bold">
        {cover && (
          <img
            src={cover.url}
            alt=""
            width={48}
            height={48}
            className="h-12 w-12 shrink-0 rounded-lg object-cover"
          />
        )}
        {local.name}
      </h1>
      <div className="flex flex-wrap gap-2">
        {tags.map((tag) => (
          <Badge
            key={tag}
            variant="secondary"
            className={overlay ? "bg-black/65 text-white" : undefined}
          >
            {tag}
          </Badge>
        ))}
      </div>
      <p>{local.description || "Descripción pendiente de confirmar."}</p>
    </header>
  );
}
