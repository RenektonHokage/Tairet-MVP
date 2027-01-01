import { lazy, useState, useEffect } from "react";
import { LazySection } from "@/components/layout/LazySection";
import { Navigate, useParams } from "react-router-dom";
import { PublicLayout } from "@/components/prelaunch/PublicLayout";
import ProfileIdentity from "@/components/discovery/ProfileIdentity";
import ClubEditorialOffers, { ClubOfferRows } from "@/components/club-profile/ClubEditorialOffers";
import { clubSeason, clubTicketLinks, type ClubSeason } from "@/components/club-profile/clubTicketLinks";
import { useProfileDay } from "@/components/discovery/ProfileHours";
import { clubPosterDates } from "@/lib/clubPosterDates";
import { clubProfileNotes } from "@/lib/clubConditions";
import { clubProfileTopics, managedVenueFacts } from "@/lib/profileTopics";
import { ProfileBack } from "@/components/discovery/ProfileActions";
import ProfileLocation from "@/components/discovery/ProfileLocation";
import ClubGallery from "@/components/club-profile/ClubGallery";
import ProfileSkeleton from "@/components/shared/ProfileSkeleton";
import { useProfileViewOnce } from "@/hooks/useProfileViewOnce";
import { Button } from "@/components/ui/button";
import VenuePromotions from "@/components/shared/VenuePromotions";
import {
  allowsCommercialTools,
  getClubAccessCatalog,
  getClubCatalog,
  profileHours,
  type ClubAccessCatalog,
  type ClubCatalog,
  type LocalInfo,
} from "@/lib/locals";
import { usePublicProfile } from "@/hooks/usePublicProfile";
import { parseBenefits } from "@/lib/parseBenefits";

const PurchaseSelector = lazy(() => import("@/components/shared/PurchaseSelector"));
const ReviewsSection = lazy(() => import("@/components/shared/ReviewsSection"));

interface ClubProfileData {
  local: LocalInfo;
  catalog: ClubCatalog | null;
  accessCatalog: ClubAccessCatalog | null;
  fetchedAt: number;
}

const ClubProfile = () => {
  const clubId = useParams().clubId?.trim();
  const query = usePublicProfile(clubId);
  const local = query.data?.type === "club" ? query.data : null;
  const [products, setProducts] = useState<ClubProfileData | null>(null);
  const verifiedCommercial = local && allowsCommercialTools(local.commercial_mode) && query.fetchStatus === "idle" && !query.isError ? local : null;
  useEffect(() => {
    if (!verifiedCommercial || !clubId) return;
    let active = true;
    void Promise.all([
      getClubCatalog(clubId).catch(() => null),
      getClubAccessCatalog(clubId).catch(() => null),
    ]).then(([catalog, accessCatalog]) => {
      if (active) setProducts({ local: verifiedCommercial, catalog, accessCatalog, fetchedAt: query.dataUpdatedAt });
    });
    return () => { active = false; };
  }, [verifiedCommercial, clubId, query.dataUpdatedAt]);

  useProfileViewOnce(local?.id);
  if (query.isError) return <PublicLayout page="perfil" title="Discoteca"><div className="dis-page dis-status" role="alert"><p>No pudimos cargar la discoteca.</p><Button onClick={() => void query.refetch()}>Reintentar</Button></div></PublicLayout>;
  if (query.isPending || (query.fetchStatus !== "idle" && local?.commercial_mode !== "informational")) return <PublicLayout page="perfil" title="Discoteca"><div className="dis-profile"><ProfileSkeleton venue="club" /></div></PublicLayout>;
  if (!local) return <Navigate to="/404" replace />;
  if (clubTicketLinks(local) || clubPosterDates(local)) return <SeasonalClub key={local.id} local={local} />;
  const current = verifiedCommercial && products?.local === verifiedCommercial && products.fetchedAt === query.dataUpdatedAt ? products : null;
  return <ClubContent local={local} current={current} loadingCatalog={!!verifiedCommercial && !current} />;
};

function SeasonalClub({ local }: { local: LocalInfo }) {
  const { serviceDay, date } = useProfileDay(local);
  return <ClubContent local={local} season={clubSeason(local, serviceDay, date)} />;
}

function ClubContent({ local, season, current, loadingCatalog }: {
  local: LocalInfo;
  season?: ClubSeason;
  current?: ClubProfileData | null;
  loadingCatalog?: boolean;
}) {
  const catalog = current?.catalog?.local_id === local.id ? current.catalog : null;
  const accessCatalog = current?.accessCatalog?.local_id === local.id ? current.accessCatalog : null;
  const informational = local.commercial_mode === "informational";
  const commercial = allowsCommercialTools(local.commercial_mode);
  const localId = local.id;
  const venueDisplayName = local.name;
  const notes = clubProfileNotes(local.additional_info ?? []);
  const contactInfo = { phone: local.phone, whatsapp: local.whatsapp, email: null };
  const apiPromotions = local.promotions ?? [];

  const freePassTickets = (catalog?.tickets ?? []).filter(ticket => ticket.is_free_pass);
  const purchaseTickets = [
    ...(freePassTickets
      .sort((a, b) => a.price - b.price)
      .map((ticket) => ({
        id: ticket.id,
        ticket_type_id: ticket.id,
        name: ticket.name,
        price: ticket.price,
        description: "",
        benefits: parseBenefits(ticket.description),
      }))),
    ...([...(accessCatalog?.tickets ?? [])]
      .sort((a, b) => a.price_gs - b.price_gs)
      .map((ticket) => ({
        id: ticket.access_ticket_type_id,
        access_ticket_type_id: ticket.access_ticket_type_id,
        name: ticket.name,
        price: ticket.price_gs,
        description: "",
        benefits: parseBenefits(ticket.description),
      }))),
  ];
  const purchaseTables = [...(catalog?.tables ?? [])]
    .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity))
    .map((table) => ({
      id: table.id,
      name: table.name,
      capacity: table.capacity ?? undefined,
      price: table.price ?? undefined,
      drinks: parseBenefits(table.includes),
    }));
  const hasLoadedPurchaseCatalogs = catalog !== null || accessCatalog !== null;
  const hasProducts = purchaseTickets.length > 0 || purchaseTables.length > 0;
  const showOffers = commercial && hasLoadedPurchaseCatalogs;
  const incompleteTickets = commercial && (!catalog || !accessCatalog);
  const unavailableTables = commercial && !catalog;
  const ticketNotes = notes.tickets.length || !local.ticket_price ? notes.tickets
    : ["Entrada general · Desde Gs. " + local.ticket_price.toLocaleString("es-PY")];

  return <PublicLayout page="perfil" title={venueDisplayName} venueName={venueDisplayName} venueId={localId}
    venueFacts={managedVenueFacts(local)}
    venueTopics={clubProfileTopics(local, notes, informational ? profileHours(local).dates : [], catalog, accessCatalog) ?? null}><div className="dis-profile min-h-screen bg-background">

      {/* Main Content */}
      <div className="mx-auto max-w-screen-2xl px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-6 sm:space-y-8">
        <ProfileBack local={local}/>
        <ProfileIdentity local={local} />
        
        <ClubGallery key={local.id + (season?.dates[0]?.iso ?? "")} name={venueDisplayName} gallery={season?.gallery ?? local.gallery ?? []} />

        {commercial && loadingCatalog ? (
          <div className="dis-product-loading" role="status" aria-label="Cargando opciones del local"><i/><i/></div>
        ) : (
          <section className="space-y-6" aria-label="Entradas y mesas">
            {catalog && freePassTickets.length === 0 && <p className="text-sm text-muted-foreground">El Free Pass está desactivado.</p>}
            {(!showOffers || !purchaseTickets.length) && <ClubEditorialOffers local={local} season={season} title="Entradas" items={ticketNotes} unavailable={incompleteTickets} />}
            {showOffers && hasProducts && (
              <LazySection pending={<div className="dis-product-loading" role="status" aria-label="Cargando opciones del local"><i/><i/></div>}
                unavailable={<p role="status">No pudimos cargar las opciones de entradas y mesas.</p>}><PurchaseSelector tickets={purchaseTickets} tables={purchaseTables} mode="both"
                ticketInformation={<>
                  {incompleteTickets && <p role="status">No se pudo consultar la disponibilidad completa de entradas.</p>}
                  <ClubOfferRows local={local} title="Entradas" items={notes.tickets} />
                </>}
                tableInformation={<ClubOfferRows local={local} title="Mesas" items={notes.tables} />}
                title="" subtitle="" onCheckout={() => {}} contactInfo={contactInfo} localId={localId} venueName={venueDisplayName} /></LazySection>
            )}
            {(!showOffers || !purchaseTables.length) && <ClubEditorialOffers local={local} season={season} title="Mesas" items={notes.tables} unavailable={unavailableTables} />}
          </section>
        )}

        {/* Promociones vigentes del local */}
        {localId && apiPromotions.length > 0 && (
          <VenuePromotions kind="club"
            promotions={apiPromotions}
            localId={localId} 
          />
        )}

        {/* Ubicación y contacto configurados */}
        <ProfileLocation local={season ? {
          ...local, hours: season.hours, whatsapp: season.tables ? local.whatsapp : null,
        } : local} additional={notes.additional}/>

        {/* Reviews */}
        {!informational && <LazySection key={localId} pending={<div className="dis-product-loading" role="status" aria-label="Cargando reseñas"><i/><i/></div>}
          unavailable={<p role="status">No pudimos cargar las reseñas.</p>}><ReviewsSection venueId={localId} venueType="club" highlights={[]} /></LazySection>}
      </div>
    </div></PublicLayout>;
}
export default ClubProfile;
