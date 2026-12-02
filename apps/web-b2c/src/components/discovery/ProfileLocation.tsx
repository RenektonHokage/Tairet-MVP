import { Clock, MapPin, Navigation, Phone } from "lucide-react";
import type { LocalInfo } from "@/lib/locals";
import { buildWhatsAppInquiryMessage } from "@/lib/whatsapp";
import ProfileHours from "./ProfileHours";
import { buildGoogleMapsDirectionsUrl } from "@/lib/geocode";
import { hasCoordinates, venueLocation } from "@/lib/publicDiscovery";
import VenueMap from "./VenueMap";
import { ReservationLink } from "./ProfileActions";
import { measure } from "../prelaunch/analyticsRuntime";

export default function ProfileLocation({
  local,
  additional = local.additional_info ?? [],
}: {
  local: LocalInfo;
  additional?: string[];
}) {
  const notes = new Map<string, string[]>();
  if (local.type === "club") {
    for (const label of ["Vestimenta", "Documentación", "Horarios de reserva"]) notes.set(label, []);
  }
  for (const line of additional) {
    const parts = /^(Vestimenta|Documentación|Horarios de reserva): (.+)$/.exec(
      line,
    );
    const label = parts?.[1] ?? "";
    notes.set(label, [...(notes.get(label) ?? []), parts?.[2] ?? line]);
  }
  if (local.type === "club") {
    if (!notes.get("Vestimenta")?.length) notes.set("Vestimenta", [
      "Elegante o smart casual. Evitá la ropa muy casual y el calzado deportivo.",
      "El local se reserva el derecho de admisión y permanencia.",
    ]);
    if (!notes.get("Documentación")?.length) notes.set("Documentación", [
      "Presentá cédula o pasaporte físico, o el Portal del Paraguay. No se aceptan fotos." +
        (local.min_age != null ? " Ingreso desde los " + local.min_age + "." : ""),
    ]);
  }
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
                <ProfileHours local={local} />
              </div>
            </div>
            <div>
              <Phone />
              <div>
                <strong>Contacto</strong>
                {local.phone && /^\+?[0-9 ()-]{6,}$/.test(local.phone) ? (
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
                onClick={() => measure({ name: "directions_click", placement: "profile_location" })}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Navigation size={16} /> Cómo llegar
              </a>
            )}
            <ReservationLink localId={local.id} placement="profile_location" whatsapp={local.whatsapp} context={"en " + local.name}
              message={buildWhatsAppInquiryMessage({venueType: local.type, venueName: local.name})} />
          </div>
          <aside className="dis-location-box">
            <h3 className="font-medium">Información adicional</h3>
            {notes.size ? (
              <>
                {Array.from(notes, ([label, lines]) =>
                  label ? (
                    <details className="dis-regulation" key={label}>
                      <summary>{label}</summary>
                      {lines.length ? lines.map((line, i) => (
                        <p key={i}>{line}</p>
                      )) : <p>Información pendiente de confirmar.</p>}
                    </details>
                  ) : (
                    <ul key="other">
                      {lines.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  ),
                )}
              </>
            ) : (
              <p>Información adicional pendiente de confirmar.</p>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}
