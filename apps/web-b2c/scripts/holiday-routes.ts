import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import program from "../src/components/yearEnd/guide/program.json";
import details from "../src/content/venueDetails.public.json";
import names from "../src/content/venues.public.json";

// Only the public route fields and confirmed IDs belong in the startup bundle.
// A same-address match is never enough to infer a host or a venue.
type RouteSource = Pick<(typeof program)[number], "id" | "slug" | "title" | "date" | "place" | "city"> & {
  venueId?: string;
  seriesVenueId?: string;
};

export function holidayRoutes(events: readonly RouteSource[] = program) {
  const known = Object.entries(details).filter(([path]) => Object.hasOwn(names, path));
  const ids = new Set<string>(), slugs = new Set<string>();
  return events.map(({ id, slug, title, date, place, city, venueId, seriesVenueId }) => {
    assert(id && !ids.has(id) && /^[a-z0-9-]+$/.test(slug) && !slugs.has(slug), "Revisar ID o ruta de " + slug);
    ids.add(id);
    slugs.add(slug);
    assert(!seriesVenueId || (venueId && venueId !== seriesVenueId), "Revisar sede y ciclo de " + slug);
    for (const key of [venueId, seriesVenueId]) {
      if (key === undefined) continue;
      const matches = known.filter(([, v]) => v.id === key);
      assert(matches.length === 1 && matches[0][1].city === city, "Revisar identidad y ciudad de " + slug);
    }
    return { slug, title, date, place, city,
      ...(venueId && { venueId }), ...(seriesVenueId && { seriesVenueId }) };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const routes = holidayRoutes();
  writeFileSync("src/components/yearEnd/guide/routes.json", JSON.stringify(routes, null, 2) + "\n");
  console.log(routes.length + " rutas de fiestas, " + routes.filter(e => e.venueId).length + " con sede en TAIRET");
}
