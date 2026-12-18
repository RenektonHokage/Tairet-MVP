import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { LocalInfo } from "@/lib/locals";
import { trackWhatsappClick } from "@/lib/api";
import { buildPublicWhatsAppUrl } from "@/lib/whatsapp";
import { measureWhatsApp } from "../prelaunch/analyticsRuntime";
import { categoryName, categoryUrl, inAsuncion, inSanBernardino } from "@/lib/publicDiscovery";
export function ProfileBack({ local }: { local: LocalInfo }) {
  const { state } = useLocation(),
    navigate = useNavigate();
  const from =
    typeof state?.from === "string" &&
    (state.from === "/" ||
      /^\/(?:inicio|(?:asuncion|san-bernardino)(?:\/(?:bares|discotecas))?|bares|discotecas|explorar|mapa(?:\/(?:asuncion|san-bernardino))?)(?:\?|$)/.test(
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
          : (inSanBernardino(local) ? "/san-bernardino/" : "/") + categoryName[local.type].toLowerCase())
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

export function ReservationLink({
  localId,
  whatsapp,
  fiweex,
  placement,
  message,
  context,
}: {
  localId: string;
  whatsapp?: string | null;
  fiweex?: string;
  placement: "profile_location" | "bar_reservation" | "club_table";
  message: string;
  context: string;
}) {
  const href = buildPublicWhatsAppUrl(whatsapp, message);
  if (!href && fiweex) {
    return (
      <a className="dis-reserve-link" href={fiweex} target="_blank" rel="noopener noreferrer">
        Reservar por Fiweex <ArrowUpRight size={16} aria-hidden="true" />
      </a>
    );
  }
  const content = <>Reservar <ArrowUpRight size={16} aria-hidden="true" /></>;
  return href ? (
    <a className="dis-reserve-link" href={href} target="_blank" rel="noopener noreferrer" aria-label={"Reservar " + context}
      onClick={() => {
        void trackWhatsappClick(localId, undefined, placement);
        measureWhatsApp(placement);
      }}>
      {content}
    </a>
  ) : (
    <button type="button" className="dis-reserve-link" disabled title="Reservas pendientes de habilitar">
      {content}
    </button>
  );
}
