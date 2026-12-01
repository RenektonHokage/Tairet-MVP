import { ArrowLeft, MessageCircle, Phone } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { LocalInfo } from "@/lib/locals";
import { buildPublicWhatsAppUrl } from "@/lib/whatsapp";
import { categoryName, categoryUrl, inAsuncion } from "@/lib/publicDiscovery";
export function ProfileBack({ local }: { local: LocalInfo }) {
  const { state } = useLocation(),
    navigate = useNavigate();
  const from =
    typeof state?.from === "string" &&
    (state.from === "/" ||
      /^\/(?:inicio|asuncion(?:\/(?:bares|discotecas))?|bares|discotecas|explorar|mapa)(?:\?|$)/.test(
        state.from,
      ))
      ? state.from
      : undefined;
  return (
    <Link
      className="dis-profile-back"
      to={
        from ??
        (inAsuncion(local)
          ? categoryUrl(local.type)
          : "/" + categoryName[local.type].toLowerCase())
      }
      onClick={(e) => {
        if (
          from &&
          window.history.state?.idx > 0 &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.shiftKey &&
          !e.altKey
        ) {
          e.preventDefault();
          navigate(-1);
        }
      }}
    >
      <ArrowLeft size={16} /> Volver a explorar
    </Link>
  );
}

export function ProfileContactLink({
  local,
  whatsappLabel,
  message = "",
}: {
  local: Pick<LocalInfo, "phone" | "whatsapp">;
  whatsappLabel: string;
  message?: string;
}) {
  const wa = buildPublicWhatsAppUrl(local.whatsapp, message);
  const phone =
    local.phone &&
    /^\+?[\d ()-]+$/.test(local.phone) &&
    local.phone.replace(/\D/g, "").length >= 6
      ? local.phone
      : null;
  if (!wa && !phone) return null;
  return wa ? (
    <a
      className="dis-profile-action"
      href={wa}
      target="_blank"
      rel="noopener noreferrer"
    >
      <MessageCircle size={17} /> {whatsappLabel}
    </a>
  ) : (
    <a className="dis-profile-action" href={"tel:" + phone}>
      <Phone size={17} /> Llamar al local
    </a>
  );
}
