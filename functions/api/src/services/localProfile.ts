const BAR_SPECIALTIES = [
  "Cervezas artesanales",
  "Cocteles",
  "Vinos",
  "Terraza",
  "After Office",
  "Música en vivo",
  "Después de las 12 am",
  "Temáticas",
] as const;

const CLUB_GENRES = [
  "Reggaeton",
  "Electronica",
  "Pop",
  "Latino",
  "Mix",
] as const;

export function getAttributesAllowlist(localType: "bar" | "club"): readonly string[] {
  return localType === "bar" ? BAR_SPECIALTIES : CLUB_GENRES;
}

export const ZONES = [
  "Carmelitas",
  "Centro",
  "Villa Morra",
  "Las Mercedes",
  "Recoleta",
  "Costanera",
  "Mburucuyá",
] as const;

export const MIN_AGES = [18, 21, 22, 25] as const;
export const CITIES = ["Asunción", "San Bernardino", "Ciudad del Este"] as const;

export const GALLERY_KINDS = ["cover", "hero", "carousel", "menu", "drinks", "food", "interior"] as const;
export type GalleryKind = (typeof GALLERY_KINDS)[number];

export const BAR_GALLERY_KINDS: GalleryKind[] = ["cover", "hero", "food", "menu", "drinks", "interior"];
export const CLUB_GALLERY_KINDS: GalleryKind[] = ["cover", "hero", "carousel"];

export interface LocalGalleryItem {
  id: string;
  url: string;
  path: string;
  kind: GalleryKind;
  order: number;
}

export const MAX_GALLERY_ITEMS = 24;

export function validateGalleryItems(gallery: unknown, localType?: "bar" | "club"): LocalGalleryItem[] {
  if (!Array.isArray(gallery)) {
    throw new Error("gallery debe ser un array");
  }

  const allowedKinds = localType === "club" ? CLUB_GALLERY_KINDS : BAR_GALLERY_KINDS;
  const validated: LocalGalleryItem[] = [];
  let coverCount = 0;
  let heroCount = 0;

  for (let i = 0; i < Math.min(gallery.length, MAX_GALLERY_ITEMS); i++) {
    const item = gallery[i];
    if (!item || typeof item !== "object") continue;

    const { id, url, path, kind, order } = item as Record<string, unknown>;

    if (typeof id !== "string" || id.trim().length === 0) continue;
    if (typeof url !== "string" || url.trim().length === 0) continue;
    if (typeof path !== "string" || path.trim().length === 0) continue;
    if (!allowedKinds.includes(kind as GalleryKind)) continue;
    if (typeof order !== "number" || order < 0 || !Number.isFinite(order)) continue;

    if (kind === "cover") {
      coverCount++;
      if (coverCount > 1) continue;
    }

    if (kind === "hero") {
      heroCount++;
      if (heroCount > 1) continue;
    }

    validated.push({
      id: id.trim(),
      url: url.trim(),
      path: path.trim(),
      kind: kind as GalleryKind,
      order,
    });
  }

  validated.sort((a, b) => a.order - b.order);
  validated.forEach((item, index) => {
    item.order = index;
  });

  return validated;
}
