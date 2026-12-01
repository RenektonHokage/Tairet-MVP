import { ArrowLeft, MessageCircle, Phone } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { LocalInfo } from "@/lib/locals";
import { buildWhatsAppUrl } from "@/lib/whatsapp";
import { categoryName, categoryUrl, inAsuncion } from "@/lib/publicDiscovery";
import { getCover } from "@/lib/gallery";

export function ProfilePortrait({ local, hero }: { local: LocalInfo; hero?: string | null }) {
  const cover = getCover(local.gallery);
  if (local.commercial_mode !== "informational" || !cover || cover.url === hero) return null;
  return <img src={cover.url} alt="" width={52} height={52} className="mr-3 inline-block h-12 w-12 rounded-lg object-cover align-middle" />;
}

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

export function DirectContact({ local }: { local: LocalInfo }) {
  const wa =
    local.whatsapp && /^\+?[1-9]\d{7,14}$/.test(local.whatsapp)
      ? buildWhatsAppUrl(local.whatsapp, "")
      : null;
  const phone =
    local.phone &&
    /^\+?[\d ()-]+$/.test(local.phone) &&
    local.phone.replace(/\D/g, "").length >= 6
      ? local.phone
      : null;
  if (!wa && !phone) return null;
  return (
    <section className="dis-contact">
      <div>
        <small>Contacto directo</small>
        <h2>Consultá con el local</h2>
      </div>
      {wa ? (
        <a href={wa} target="_blank" rel="noopener noreferrer">
          <MessageCircle size={17} />
          Contactar por WhatsApp
        </a>
      ) : (
        <a href={"tel:" + phone}>
          <Phone size={17} />
          Llamar al local
        </a>
      )}
    </section>
  );
}
