import { MapPin, Navigation, Phone } from "lucide-react";
import { Link } from "react-router-dom";
import { cityPaths } from "@/lib/venueCategories";
import type { LocalInfo } from "@/lib/locals";
import { trackWhatsappClick } from "@/lib/api";
import { profileContacts } from "@/lib/profileContacts";
import { buildPublicWhatsAppUrl, buildWhatsAppReservationMessage } from "@/lib/whatsapp";
import ProfileHours from "./ProfileHours";
import { buildGoogleMapsDirectionsUrl } from "@/lib/geocode";
import { hasCoordinates, profileArea, venueLocation } from "@/lib/publicDiscovery";
import VenueMap from "./VenueMap";
import { ReservationLink } from "./ProfileActions";
import { measure, measureWhatsApp } from "../prelaunch/analyticsRuntime";

export default function ProfileLocation({
  local,
  additional = local.additional_info ?? [],
}: {
  local: LocalInfo;
  additional?: string[];
}) {
  const informational = local.commercial_mode === "informational";
  const contacts = profileContacts(additional, local.phone, local.name);
  const notes = new Map<string, string[]>();
  for (const line of new Set(local.type === "bar" ? contacts.notes : [])) {
    const parts = /^(Vestimenta|Documentación|Horarios de reserva): (.+)$/.exec(
      line,
    );
    const label = parts?.[1] ?? "";
    notes.set(label, [...(notes.get(label) ?? []), parts?.[2] ?? line]);
  }
  const coords = hasCoordinates(local)
    ? ([local.longitude!, local.latitude!] as [number, number])
    : null;
  const canNavigate = Boolean(coords || local.address);
  const city = local.city;
  const district = profileArea(local);
  const area = venueLocation({ location: district ?? null, city });
  const cityPath = city && Object.hasOwn(cityPaths, city) ? cityPaths[city] : undefined;
  const address = local.address?.trim();
  const group = local.type === "bar" && informational ? contacts.group : undefined;
  const phone = (local.phone || local.whatsapp)?.replace(/^\+?595(9\d{2})(\d{6})$/, "+595 $1 $2");
  const canReserve = !informational || (!contacts.noReservations && (contacts.fiweex || buildPublicWhatsAppUrl(local.whatsapp)));
  return (
    <section className="dis-location">
      <h2>Ubicación</h2>
      <div className="dis-location-grid">
        {coords && <VenueMap compact venues={[local]} />}
        <div className="dis-location-details">
          <div className="dis-location-box">
            {(area || address) && <div>
              <MapPin />
              <div>
                <strong>Dirección</strong>
                {area && <p>{city && cityPath ? (
                  <>
                    {district && district + " · "}
                    <Link className="dis-city-link" to={cityPath} aria-label={"Explorar " + city}>{city}</Link>
                  </>
                ) : area}</p>}
                {address && address !== district?.trim() && address !== area && <p>{address}</p>}
              </div>
            </div>}
            <ProfileHours local={local} />
            {(phone || contacts.instagram) && <div>
              <Phone />
              <div>
                <strong>{contacts.inquiries ? "Consultas por WhatsApp" : "Contacto"}</strong>
                {group ? (
                  <p>Grupos de {group.minimum} personas o más{" · "}
                    <a className="dis-contact-number whitespace-nowrap" href={"tel:" + group.phone}>
                      {group.phone.replace(/^\+595(9\d{2})(\d{3})(\d{3})$/, "0$1 $2 $3")}
                    </a>
                  </p>
                ) : contacts.inquiries ? (
                  <a className="dis-contact-number" href={contacts.inquiries} target="_blank" rel="noopener noreferrer"
                    onClick={() => {
                      void trackWhatsappClick(local.id, undefined, "profile_location");
                      measureWhatsApp("profile_location");
                    }}>
                    {phone}
                  </a>
                ) : local.phone && /^\+?[0-9 ()-]{6,}$/.test(local.phone) ? (
                  <a className="dis-contact-number" href={"tel:" + local.phone}>
                    {local.phone}
                  </a>
                ) : phone && <p>{phone}</p>}
                {contacts.instagram && (
                  <a className="dis-contact-number" href={contacts.instagram} target="_blank" rel="noopener noreferrer">
                    Instagram
                  </a>
                )}
              </div>
            </div>}
            {canNavigate && (
              <a
                href={buildGoogleMapsDirectionsUrl({
                  coords,
                  venueName: local.name,
                  address: local.address,
                  location: local.location,
                  city: local.city,
                })}
                onClick={() => measure({ name: "directions_click", placement: "profile_location" })}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Navigation size={16} /> Cómo llegar
              </a>
            )}
            {canReserve && (
              <ReservationLink localId={local.id} placement="profile_location" whatsapp={local.whatsapp} fiweex={informational ? contacts.fiweex : undefined} context={"en " + local.name}
                message={buildWhatsAppReservationMessage({venueType: local.type, venueName: local.name})} />
            )}
          </div>
          {notes.size > 0 && (
            <aside className="dis-location-box">
              <h3 className="font-medium">Información adicional</h3>
              {Array.from(notes, ([label, lines]) =>
                label ? (
                  <details className="dis-regulation" key={label}>
                    <summary>{label}</summary>
                    {lines.map(line => <p key={line}>{line}</p>)}
                  </details>
                ) : (
                  <ul key="other">
                    {lines.map(line => <li key={line}>{line}</li>)}
                  </ul>
                ),
              )}
            </aside>
          )}
        </div>
      </div>
    </section>
  );
}
