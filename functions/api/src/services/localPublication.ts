// Bar publication also applies to reviews. Club catalog visibility is a separate filter.
// Keep this expression static: PostgREST .or() accepts raw filter syntax.
export const PUBLIC_LOCAL_FILTER = "type.eq.club,and(type.eq.bar,is_published.eq.true)";

// Migration 052 permits true only for clubs, so bars always match this condition.
export const NOT_HIDDEN_FROM_CATALOG = { is_club_catalog_hidden: false } as const;

// NULL retains the contract of venues which TAIRET has never classified.
export function allowsCommercialTools(mode: unknown): boolean {
  return mode === null || mode === "affiliated_active";
}

export const COMMERCIAL_LOCAL_FILTER = "commercial_mode.is.null,commercial_mode.eq.affiliated_active";
export const REVIEWABLE_LOCAL_FILTER = "commercial_mode.is.null,commercial_mode.neq.informational";
