// Public dates printed on a season poster. They are neither opening times nor
// ticket offers. Stop using them if the venue, source artwork or mode changes.
const program = [
  ["2027-01-02", "Summer Opening"],
  ["2027-01-09", "Old Reggaetón con Cami Flecha"],
  ["2027-01-16", "Wild Lights con FARO"],
  ["2027-01-23", "Full Moon con Benja Giménez"],
  ["2027-01-30", "Back to Cumbia Cheta con Mano Arriba"],
  ["2027-02-06", "Carnaval"],
].map(([iso, artist]) => ({ iso, artist, hours: "" }));

export const calendarPoster = "locales/sanber-tao/programacion-verano-2027-39c2ccc7436d.jpg";

export function clubPosterDates(local: {
  id: string; slug: string; type: string; commercial_mode?: string | null;
  gallery?: { kind: string; path: string }[] | null;
}) {
  if (local.type !== "club" || local.commercial_mode !== "informational" ||
      local.id !== "8dfb7ba1-ebd6-4f10-bd57-0e9095a3efb3" || local.slug !== "sanber-tao") return;
  return local.gallery?.some(g => g.kind === "carousel" && g.path === calendarPoster) ? program : undefined;
}
