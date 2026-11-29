import { buildTodayScheduleBySlug, type LocalListItem } from "@/lib/locals";
import { getPublicClubSelection } from "@/lib/venueSelectors";
import type { PublicClub } from "@/lib/venueSelectors";

export type CoverBySlugMap = Map<string, string>;
export type TodayScheduleBySlugMap = Map<string, string>;
export type AttributesBySlugMap = Map<string, string[]>;
export type MinAgeBySlugMap = Map<string, number>;

function buildCoverMap(locals: LocalListItem[]): CoverBySlugMap {
  const coverMap = new Map<string, string>();

  locals.forEach((local) => {
    if (local.cover_url) {
      if (local.slug) {
        coverMap.set(local.slug, local.cover_url);
      }
    }
  });

  return coverMap;
}

function buildAttributesMap(locals: LocalListItem[]): AttributesBySlugMap {
  const attributesMap = new Map<string, string[]>();

  locals.forEach((local) => {
    if (Array.isArray(local.attributes) && local.attributes.length > 0) {
      if (local.slug) {
        attributesMap.set(local.slug, local.attributes);
      }
    }
  });

  return attributesMap;
}

function buildMinAgeMap(locals: LocalListItem[]): MinAgeBySlugMap {
  const minAgeMap = new Map<string, number>();

  locals.forEach((local) => {
    if (typeof local.min_age === "number") {
      if (local.slug) {
        minAgeMap.set(local.slug, local.min_age);
      }
    }
  });

  return minAgeMap;
}

export async function getZoneCoverMaps(): Promise<{
  clubs: PublicClub[];
  clubCovers: CoverBySlugMap;
  clubSchedules: TodayScheduleBySlugMap;
  clubAttributes: AttributesBySlugMap;
  clubMinAges: MinAgeBySlugMap;
}> {
  const { clubs, locals: clubLocals } = await getPublicClubSelection({ city: "asuncion", scope: "zone" });

  return {
    clubs,
    clubCovers: buildCoverMap(clubLocals),
    clubSchedules: buildTodayScheduleBySlug(clubLocals),
    clubAttributes: buildAttributesMap(clubLocals),
    clubMinAges: buildMinAgeMap(clubLocals),
  };
}
