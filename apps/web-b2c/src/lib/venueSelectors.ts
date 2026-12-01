import { normalizeForSearch } from "@/lib/search";
import { slugify } from "@/lib/slug";
import { getLocalsList, type LocalListItem } from "@/lib/locals";
import type { Club } from "@/lib/types";

export type PublicClub = Pick<Club, "id" | "name" | "genres" | "customImage"> & {
  slug: string;
  rating?: string;
  minAge: number | null;
  commercialMode: LocalListItem["commercial_mode"];
};

export type VenueSelectorType = "bar" | "club";
export type VenueSelectorScope = "zone" | "all";
export type VenueSelectorCity = "asuncion" | "san-bernardino" | "ciudad-del-este";

interface VenueSelectorOptions {
  city?: VenueSelectorCity;
  scope?: VenueSelectorScope;
}

const OPERATIVE_CITIES: ReadonlySet<VenueSelectorCity> = new Set(["asuncion"]);

export function isCityOperative(city: VenueSelectorCity): boolean {
  return OPERATIVE_CITIES.has(city);
}

export async function getPublicClubSelection(options: VenueSelectorOptions = {}): Promise<{
  clubs: PublicClub[];
  locals: LocalListItem[];
}> {
  const { city = "asuncion" } = options;
  if (!isCityOperative(city)) return { clubs: [], locals: [] };

  const bySlug = new Map<string, LocalListItem>();
  const seen = new Set<string>();
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    const page = await getLocalsList("club", pageSize, offset);
    const previousCount = seen.size;
    for (const local of page) {
      seen.add(local.id);
      if (local.type === "club" && local.slug) bySlug.set(local.slug, local);
    }
    if (page.length < pageSize) break;
    if (seen.size === previousCount) throw new Error("La paginación del catálogo no avanzó");
  }

  const locals = [...bySlug.values()].filter(v => options.scope !== "zone" || slugify(normalizeForSearch(v.city ?? "")) === city);
  const clubs = locals.map(v => ({
    id: v.id, slug: v.slug, name: v.name, genres: v.attributes,
    customImage: v.cover_url ?? undefined, minAge: v.min_age, commercialMode: v.commercial_mode,
  }));
  return { clubs, locals };
}
