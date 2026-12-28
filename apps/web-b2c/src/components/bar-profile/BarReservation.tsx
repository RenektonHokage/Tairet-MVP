import React from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowUpRight, Calendar, MessageCircle } from "lucide-react";
import { trackWhatsappClick } from "@/lib/api";
import { measureWhatsApp } from "../prelaunch/analyticsRuntime";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ReservationLink } from "@/components/discovery/ProfileActions";
import { type ContactInfo } from "@/lib/contact";
import type { barReservationOptions } from "@/lib/profileContacts";
import {
  buildWhatsAppReservationMessage,
  buildWhatsAppUrl,
  hasWhatsAppNumber,
  resolveWhatsAppNumber,
} from "@/lib/whatsapp";

interface BarReservationProps {
  localId: string;
  venueName: string;
  reservation: ReturnType<typeof barReservationOptions>;
  contactInfo?: ContactInfo | null;
}

const BarReservation: React.FC<BarReservationProps> = ({
  localId,
  venueName,
  contactInfo,
  reservation,
}) => {
  const { online: onlineEnabled, fiweex, disabled, group, inquiries, service } = reservation;
  const navigate = useNavigate();
  const { barId } = useParams();

  const handleReserve = () => {
    navigate(`/reservar/${barId}`);
  };

  return (
    <section className="dis-reservation relative">
      <Card className="border border-border/50 overflow-hidden bg-gradient-to-br from-card to-card/80 backdrop-blur-sm">
        <div className="p-6 md:p-8">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            {/* Left side - Content */}
            <div className="flex-1 space-y-2">
              <div className="flex items-center gap-2 text-primary mb-1">
                <Calendar className="w-5 h-5" />
                <span className="text-sm font-medium uppercase tracking-wide">
                  Reservas
                </span>
              </div>
              <h3 className="text-2xl md:text-3xl font-bold text-foreground">
                {disabled ? "Este bar no admite reservas"
                  : inquiries ? "Disponibilidad de mesas"
                  : service ? "Reservá tu mesa" : "Sin canal de reserva disponible"}
              </h3>
              {group ? (
                <p className="text-muted-foreground text-sm md:text-base">
                  Para grupos de {group.minimum} personas o más, llamá al{" "}
                  <a className="underline whitespace-nowrap" href={"tel:" + group.phone}>
                    {group.phone.replace(/^\+595(9\d{2})(\d{3})(\d{3})$/, "0$1 $2 $3")}
                  </a>.
                </p>
              ) : service && !disabled && !inquiries && (
                <p className="text-muted-foreground text-sm md:text-base">
                  {onlineEnabled
                    ? "Enviá tu solicitud. El bar te confirma la disponibilidad."
                    : "Consultá la disponibilidad directamente con el bar."}
                </p>
              )}
            </div>

            {/* Right side - CTA */}
            <div className="flex flex-col sm:flex-row gap-3">
              {disabled || !service ? (
                <button type="button" className="dis-reserve-link" disabled>Reservar</button>
              ) : inquiries ? (
                <a className="dis-reserve-link" href={inquiries} target="_blank" rel="noopener noreferrer"
                  onClick={() => {
                    void trackWhatsappClick(localId, undefined, "bar_reservation");
                    measureWhatsApp("bar_reservation");
                  }}>
                  Consultar por WhatsApp <ArrowUpRight size={16} aria-hidden="true" />
                </a>
              ) : onlineEnabled ? (
                <>
                  <Button
                    onClick={handleReserve}
                    size="lg"
                    className="group relative overflow-hidden h-12 px-8"
                  >
                    <span className="relative z-10 flex items-center gap-2">
                      <Calendar className="w-4 h-4" />
                      Reservar
                    </span>
                  </Button>

                  <Button
                    variant="outline"
                    size="lg"
                    className="h-12 px-8 border-border/50 hover:border-primary/50"
                    disabled={!hasWhatsAppNumber(contactInfo)}
                    onClick={() => {
                      const destinationPhone =
                        resolveWhatsAppNumber(contactInfo);
                      if (!destinationPhone) return;

                      if (localId && contactInfo) {
                        // Fire-and-forget: no bloquear window.open
                        void trackWhatsappClick(
                          localId,
                          destinationPhone,
                          "bar_reservation",
                        );
                      }
                      const message = buildWhatsAppReservationMessage({
                        venueType: "bar",
                        venueName,
                      });
                      const url = buildWhatsAppUrl(destinationPhone, message);
                      if (!url) return;
                      measureWhatsApp("bar_reservation");
                      window.open(url, "_blank", "noopener,noreferrer");
                    }}
                  >
                    <MessageCircle className="w-4 h-4 mr-2" />
                    WhatsApp
                  </Button>
                </>
              ) : (
                <ReservationLink localId={localId} placement="bar_reservation" whatsapp={contactInfo?.whatsapp} fiweex={fiweex} context={"en " + venueName}
                  message={buildWhatsAppReservationMessage({venueType: "bar", venueName})} />
              )}
            </div>
          </div>
        </div>
      </Card>
    </section>
  );
};

export default BarReservation;
