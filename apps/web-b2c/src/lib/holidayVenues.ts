import names from "../content/venues.public.json";
import details from "../content/venueDetails.public.json";

type Relation = { venueId?: string; seriesVenueId?: string; city: string };
const venues = new Map(Object.entries(details).map(([path, v]) =>
  [v.id, { path, city: v.city, name: names[path as keyof typeof names] }]));

export function linkedVenues(event: Relation) {
  const match = (id?: string) => {
    const entry = id && venues.get(id);
    return entry && entry.name && entry.city === event.city ? entry : undefined;
  };
  return { venue: match(event.venueId), series: match(event.seriesVenueId) };
}
