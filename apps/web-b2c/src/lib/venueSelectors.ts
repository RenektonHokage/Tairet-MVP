import { allClubs } from "@/lib/data/venues";
import { normalizeForSearch } from "@/lib/search";
import { slugify } from "@/lib/slug";
import { MVP_CLUB_SLUGS } from "@/lib/mvpSlugs";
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

  // Keep the original MVP selection for unclassified venues. Explicitly managed
  // profiles come from the public API, including after a change of commercial mode.
  const mvpSlugs: ReadonlySet<string> = new Set(MVP_CLUB_SLUGS);
  const orderedSlugs = [
    ...MVP_CLUB_SLUGS,
    ...Array.from(bySlug.values()).filter(local => local.commercial_mode && !mvpSlugs.has(local.slug)).map(local => local.slug),
  ];
  const clubs: PublicClub[] = [];
  const locals: LocalListItem[] = [];
  for (const slug of orderedSlugs) {
    const local = bySlug.get(slug);
    if (!local) continue;
    const editorial = local.commercial_mode == null ? allClubs.find(club => slugify(club.name) === slug) : undefined;
    if (!editorial && !local.commercial_mode) continue;
    if (local.commercial_mode && options.scope === "zone" && slugify(normalizeForSearch(local.city ?? "")) !== city) continue;
    clubs.push({
      id: editorial?.id ?? local.id, slug, name: editorial?.name ?? local.name,
      genres: editorial?.genres ?? local.attributes, rating: editorial?.rating,
      customImage: local.cover_url ?? editorial?.customImage ?? "/placeholder.svg",
      minAge: local.min_age, commercialMode: local.commercial_mode,
    });
    locals.push(local);
  }
  return { clubs, locals };
}
