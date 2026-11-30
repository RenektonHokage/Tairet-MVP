import { Clock, MapPin, Navigation, Phone } from "lucide-react";
import {
  buildDetailHoursLines,
  getDetailTodayScheduleLabelApiFirst,
  type LocalInfo,
} from "@/lib/locals";
import { buildGoogleMapsDirectionsUrl } from "@/lib/geocode";
import { hasCoordinates, venueLocation } from "@/lib/publicDiscovery";
import VenueMap from "./VenueMap";

export default function ProfileLocation({ local }: { local: LocalInfo }) {
  const hours = buildDetailHoursLines(local.opening_hours, local.hours);
  const coords = hasCoordinates(local)
    ? ([local.longitude!, local.latitude!] as [number, number])
    : null;
  const canNavigate = Boolean(coords || local.address);
  return (
    <section className="dis-location">
      <h2>Ubicación</h2>
      <div className="dis-location-grid">
        {coords && <VenueMap compact venues={[local]} />}
        <div className="dis-location-details">
          <div className="dis-location-box">
            {(local.address || venueLocation(local)) && (
              <div>
                <MapPin />
                <div>
                  <strong>Dirección</strong>
                  <p>{venueLocation(local)}</p>
                  <p>{local.address}</p>
                </div>
              </div>
            )}
            {hours.length > 0 && (
              <div>
                <Clock />
                <div>
                  <strong>Horarios</strong>
                  <p>{getDetailTodayScheduleLabelApiFirst(local)}</p>
                  {hours.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              </div>
            )}
            {local.phone && (
              <div>
                <Phone />
                <div>
                  <strong>Teléfono</strong>
                  <p>{local.phone}</p>
                </div>
              </div>
            )}
            {canNavigate && (
              <a
                href={buildGoogleMapsDirectionsUrl({
                  coords,
                  venueName: local.name,
                  address: local.address,
                  location: local.location,
                  city: local.city,
                })}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Navigation size={16} /> Cómo llegar
              </a>
            )}
            {local.phone && (
              <a href={"tel:" + local.phone}>
                <Phone size={16} /> Llamar
              </a>
            )}
            {!canNavigate &&
              !venueLocation(local) &&
              !local.phone &&
              !hours.length && <p>Ubicación pendiente de confirmar.</p>}
          </div>
          {!!local.additional_info?.length && (
            <aside className="dis-location-box">
              <strong>Información adicional</strong>
              <ul>
                {local.additional_info.map((info, i) => (
                  <li key={i}>{info}</li>
                ))}
              </ul>
            </aside>
          )}
        </div>
      </div>
    </section>
  );
}
