import { retryVenueOriginal, venueSrcSet } from "@/lib/venueImages";
import ProfileImage from "@/components/shared/ProfileImage";
import { ArrowRight, Clock, MapPin, Star, Image as ImageIcon } from "lucide-react";
import { siteOrigin } from "@/lib/publicSeo";
import { Link, useLocation } from "react-router-dom";
import { useVenueHours } from "./useVenueHours";
import {
  affiliated,
  venueUrl,
  type Venue,
} from "@/lib/publicDiscovery";

export function VenuePhoto({
  src,
  alt,
  priority = false,
  crop,
  sizes = "(max-width: 700px) 90vw, (max-width: 1000px) 44vw, 25vw",
}: {
  src?: string | null;
  alt: string;
  priority?: boolean;
  sizes?: string;
  crop?: "square";
}) {
  return src ? (
    <img
      onError={e => { retryVenueOriginal(e.currentTarget); }}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      {...{ fetchpriority: priority ? "high" : "auto" }}
      sizes={sizes}
      srcSet={venueSrcSet(src, crop)}
      src={src}
      alt={alt}
    />
  ) : (
    <span
      className="dis-photo-empty"
      role="img"
      aria-label="Fotografía pendiente"
    >
      <ImageIcon aria-hidden="true" />
    </span>
  );
}

export function VenueCard({
  venue,
  place,
  position,
  city = false,
  requestedHours,
  featured = false,
  priority = false,
}: {
  venue: Venue;
  requestedHours?: string;
  featured?: boolean;
  place?: string;
  position?: number;
  city?: boolean;
  priority?: boolean;
}) {
  const location = useLocation();
  const currentSchedule = useVenueHours(venue, position !== undefined);
  const schedule = requestedHours ?? currentSchedule;
  return (
    <Link
      className={"dis-card" + (city ? " city-card" : "")}
      to={venueUrl(venue)}
      state={{ from: location.pathname + location.search }}
      itemProp={position ? "itemListElement" : undefined}
      itemScope={!!position}
      itemType={position ? "https://schema.org/ListItem" : undefined}
    >
      {position && (
        <>
          <meta itemProp="position" content={String(position)} />
          <meta itemProp="url" content={siteOrigin + venueUrl(venue)} />
        </>
      )}
      <div className="dis-card-img">
        {!venue.cover_url ? (
          <span className="dis-card-initials" aria-hidden="true">{venue.name.split(" ").slice(0,2).map(w=>w[0]).join("")}</span>
        ) : city ? (
          <ProfileImage
            src={venue.cover_url}
            alt={venue.name}
            className="dis-city-cover"
            primary={priority}
            sizes="(max-width: 700px) calc(100vw - 24px), (max-width: 860px) calc(50vw - 18px), (min-width: 1584px) 372px, calc(25vw - 24px)"
          />
        ) : (
          <VenuePhoto
            priority={priority}
            sizes={featured ? "(max-width: 700px) 90vw, (max-width: 860px) 44vw, 58vw" : undefined}
            src={venue.cover_url}
            alt={venue.name}
          />
        )}
      </div>
      <div className="dis-card-copy">
        <div className="dis-card-name">
          <h3 itemProp={position ? "name" : undefined}>{venue.name}</h3>
          {venue.commercial_mode !== "informational" &&
            venue.average_rating != null && (
              <small
                className="dis-rating"
                aria-label={"Valoración " + venue.average_rating}
              >
                <Star size={14} />
                {venue.average_rating.toFixed(1)}
              </small>
            )}
        </div>
        {place && <p className="dis-place"><MapPin size={14} aria-hidden="true" />{place}</p>}
        {schedule && (
          <p className="dis-time">
            <Clock size={14} />
            {schedule}
          </p>
        )}
        <div className="dis-card-foot">
          <div>
            {venue.attributes.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
            {venue.min_age != null && <span>+{venue.min_age}</span>}
            {affiliated(venue) && <span>Local adherido</span>}
          </div>
          <ArrowRight size={16} />
        </div>
      </div>
    </Link>
  );
}

export function CatalogStatus({
  loading,
  city = false,
  error,
  retry,
  empty,
}: {
  loading?: boolean;
  city?: boolean;
  error?: boolean;
  retry?: () => void;
  empty?: string;
}) {
  if (loading)
    return (
      <div
        className={"dis-venue-skeletons" + (city ? " dis-city-skeletons" : "")}
        role="status"
      >
        <span className="sr-only">Cargando locales…</span>
        {Array.from({ length: city ? 4 : 3 }, (_, i) => (
          <div className="dis-card-skeleton" key={i} aria-hidden="true">
            <i />
            <b />
            <em />
          </div>
        ))}
      </div>
    );
  return (
    <div className="dis-status" role={error ? "alert" : "status"}>
      <p>{error ? "No pudimos cargar los locales." : empty}</p>
      {error && (
        <button type="button" onClick={retry}>
          Reintentar
        </button>
      )}
    </div>
  );
}
