import { Clock, MapPin, Navigation, Phone } from "lucide-react";
import {
  buildDetailHoursLines,
  getTodayScheduleLabel,
  type LocalInfo,
} from "@/lib/locals";
import { buildGoogleMapsDirectionsUrl } from "@/lib/geocode";
import { hasCoordinates, venueLocation } from "@/lib/publicDiscovery";
import VenueMap from "./VenueMap";
import { ProfileContactLink } from "./ProfileActions";

export default function ProfileLocation({
  local,
  additional = local.additional_info ?? [],
}: {
  local: LocalInfo;
  additional?: string[];
}) {
  const hours = buildDetailHoursLines(local.opening_hours, local.hours);
  const today = local.is_open_today === false || (local.is_open_today === true && local.today_hours?.trim())
    ? getTodayScheduleLabel(local) : null;
  const coords = hasCoordinates(local)
    ? ([local.longitude!, local.latitude!] as [number, number])
    : null;
  const canNavigate = Boolean(coords || local.address);
  return (
    <section className="dis-location">
      <h2>Ubicación</h2>
      <div className="dis-location-grid">
        {coords ? (
          <VenueMap compact venues={[local]} />
        ) : (
          <p className="grid min-h-60 place-items-center rounded-lg bg-muted text-muted-foreground">
            Punto del mapa pendiente de confirmar.
          </p>
        )}
        <div className="dis-location-details">
          <div className="dis-location-box">
            <div>
              <MapPin />
              <div>
                <strong>Dirección</strong>
                <p>{venueLocation(local)}</p>
                <p>{local.address || "Dirección pendiente de confirmar."}</p>
              </div>
            </div>
            <div>
              <Clock />
              <div>
                <strong>Horarios</strong>
                {today && <p>{today}</p>}
                {!today && hours.length === 0 && (
                  <p>Horarios pendientes de confirmar.</p>
                )}
                {hours.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            </div>
            <div>
              <Phone />
              <div>
                <strong>Contacto</strong>
                {local.phone && local.whatsapp ? (
                  <a className="dis-contact-number" href={"tel:" + local.phone}>
                    {local.phone}
                  </a>
                ) : (
                  <p>
                    {local.phone ||
                      local.whatsapp ||
                      "Contacto pendiente de confirmar."}
                  </p>
                )}
              </div>
            </div>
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
            <ProfileContactLink
              local={local}
              label={local.whatsapp ? "Preparar consulta" : "Llamar al local"}
            />
          </div>
          <aside className="dis-location-box">
            <h3 className="font-medium">Información adicional</h3>
            {additional.length ? (
              <ul>
                {additional.map((info, i) => (
                  <li key={i}>{info}</li>
                ))}
              </ul>
            ) : (
              <p>Información adicional pendiente de confirmar.</p>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}
