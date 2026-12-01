import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { PublicLayout } from "@/components/prelaunch/PublicLayout";
import ProfileIdentity from "@/components/discovery/ProfileIdentity";
import ClubEditorialOffers, { ClubOfferRows, clubProfileNotes } from "@/components/club-profile/ClubEditorialOffers";
import { ProfileBack } from "@/components/discovery/ProfileActions";
import ProfileLocation from "@/components/discovery/ProfileLocation";
import ProfileImage from "@/components/shared/ProfileImage";
import ProfileSkeleton from "@/components/shared/ProfileSkeleton";
import { useProfileViewOnce } from "@/hooks/useProfileViewOnce";
import { useIsMobile } from "@/hooks/use-mobile";
import { Grid3X3, Clock, Music } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import PurchaseSelector from "@/components/shared/PurchaseSelector";
import ClubPromotions from "@/components/club-profile/ClubPromotions";
import ReviewsSection from "@/components/shared/ReviewsSection";
import TouchSlideGallery from "@/components/TouchSlideGallery";
import {
  allowsCommercialTools,
  getDetailTodayScheduleLabelApiFirst,
  getClubAccessCatalog,
  getLocalBySlug,
  getClubCatalog,
  type ClubAccessCatalog,
  type ClubCatalog,
  type LocalInfo,
} from "@/lib/locals";
import { parseBenefits } from "@/lib/parseBenefits";

interface ClubProfileData {
  local: LocalInfo;
  catalog: ClubCatalog | null;
  accessCatalog: ClubAccessCatalog | null;
  loadingCatalog: boolean;
}

const ClubProfile = () => {
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const clubId = useParams().clubId?.trim();
  const [failed,setFailed] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const [profile, setProfile] = useState<ClubProfileData | null>(null);
  const [selectedImage, setSelectedImage] = useState<{ src: string; alt: string } | null>(null);

  useEffect(() => { setSelectedImage(null); setFailed(false); }, [clubId]);
  useEffect(() => {
    const refresh = () => setAttempt(value => value + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  useEffect(() => {
    let active = true;
    async function loadProfile() {
      const local = clubId ? await getLocalBySlug(clubId) : null;
      if (!active) return;
      if (!clubId || local?.type !== "club") {
        setProfile(null);
        navigate("/404", { replace: true });
        return;
      }

      setFailed(false);
      if (!allowsCommercialTools(local.commercial_mode)) {
        setProfile({ local, catalog: null, accessCatalog: null, loadingCatalog: false });
        return;
      }
      // Keep the editorial profile usable while the admitted product reads complete.
      setProfile(previous => previous?.local.id === local.id && previous.local.commercial_mode === local.commercial_mode
        ? { ...previous, local }
        : { local, catalog: null, accessCatalog: null, loadingCatalog: true });
      const [catalog, accessCatalog] = await Promise.all([
        getClubCatalog(clubId).catch(() => null),
        getClubAccessCatalog(clubId).catch(() => null),
      ]);
      if (active) setProfile({ local, catalog, accessCatalog, loadingCatalog: false });
    }
    void loadProfile().catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [clubId, navigate, attempt]);

  const current = profile && profile.local.slug === clubId ? profile : null;
  useProfileViewOnce(current?.local.id);
  if (failed) return <PublicLayout page="perfil" title="Discoteca"><div className="dis-page dis-status" role="alert"><p>No pudimos cargar la discoteca.</p><Button onClick={()=>setAttempt(n=>n+1)}>Reintentar</Button></div></PublicLayout>;
  if (!current) return <PublicLayout page="perfil" title="Discoteca"><div className="dis-profile"><ProfileSkeleton venue="club" /></div></PublicLayout>;

  const { local, catalog, accessCatalog, loadingCatalog } = current;
  const informational = local.commercial_mode === "informational";
  const commercial = allowsCommercialTools(local.commercial_mode);
  const localId = local.id;
  const venueDisplayName = local.name;
  const localTodayScheduleLabel = getDetailTodayScheduleLabelApiFirst(local);
  const notes = clubProfileNotes(local.additional_info ?? []);
  const localAdditionalInfo = notes.additional;
  const contactInfo = { phone: local.phone, whatsapp: local.whatsapp, email: null };
  const apiPromotions = (local.promotions ?? []).map(p => ({
    id: p.id, title: p.title, image: p.image_url ?? "/placeholder.svg", validity: p.description?.trim() || undefined,
  }));

  const liveMusicLabel = localAdditionalInfo.find((item) => {
    const normalized = item
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    return normalized.includes("dj") || normalized.includes("musica") || normalized.includes("live");
  });

  const sortedGallery = [...(local.gallery ?? [])].sort((a, b) => a.order - b.order);
  const carousel = sortedGallery.filter(image => image.kind === "carousel");
  const heroImage = sortedGallery.find(image => image.kind === "hero")?.url ?? carousel[0]?.url ?? sortedGallery.find(image => image.kind === "cover")?.url;
  const carouselImages = carousel.map(image => ({ src: image.url, alt: `Galería de ${venueDisplayName}` }));
  const heroSlide = heroImage ? [{ src: heroImage, alt: "Imagen principal" }] : [];
  const galleryImages = carouselImages.length ? carouselImages : heroSlide;
  const mobileGalleryImages = [...heroSlide, ...carouselImages.filter(image => image.src !== heroImage)];
  const purchaseTickets = [
    ...((catalog?.tickets ?? [])
      .filter((ticket) => ticket.price <= 0)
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
  const identity = <ProfileIdentity local={local} overlay={galleryImages.length > 0} />;

  return <PublicLayout page="perfil" title={venueDisplayName}><div className="dis-profile min-h-screen bg-background">

      {/* Main Content */}
      <div className="mx-auto max-w-screen-2xl px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-6 sm:space-y-8">
        <ProfileBack local={local}/>
        
        {/* Galería del local */}
        <section className={"w-full relative" + (!isMobile && galleryImages.length ? " grid items-end min-h-[400px] sm:min-h-[500px] lg:min-h-[600px]" : "")}>
          {galleryImages.length === 0 ? (
            /* Placeholder when no images */
            <div className="w-full min-h-[400px] sm:min-h-[500px] lg:min-h-[600px] bg-muted rounded-lg flex flex-col items-center justify-center">
              {identity}
              <p className="text-muted-foreground text-sm text-center px-4">
                Fotos no disponibles por el momento
              </p>
            </div>
          ) : isMobile ? (
            <TouchSlideGallery key={local.id + (heroImage ?? "")}
              images={mobileGalleryImages}
              hideSlideButton={true}
              overlayContent={
                <div className="relative col-start-1 row-start-1 min-w-0 bg-gradient-to-t from-black/80 to-transparent w-full p-4 rounded-b-lg">
                  {identity}
                  <p className="text-white/90 text-sm mb-1 flex items-center gap-2">
                    <Clock size={16} />
                    {localTodayScheduleLabel}
                  </p>
                  {liveMusicLabel ? (
                    <p className="text-white/90 text-sm flex items-center gap-2">
                      <Music size={16} />
                      {liveMusicLabel}
                    </p>
                  ) : null}
                </div>
              }
            />
          ) : (
            <>
              <ProfileImage primary src={heroImage} alt={`Galería de ${venueDisplayName}`} className="absolute inset-0 w-full h-full object-cover rounded-lg" />
              <div className="relative min-w-0 bg-gradient-to-t from-black/80 to-transparent w-full p-6 sm:p-8 sm:pr-48 rounded-b-lg">
                {identity}
                <p className="text-white/90 text-sm sm:text-base mb-1 pr-12 flex items-center gap-2">
                  <Clock size={16} />
                  {localTodayScheduleLabel}
                </p>
                {liveMusicLabel ? (
                  <p className="text-white/90 text-sm sm:text-base flex items-center gap-2">
                    <Music size={16} />
                    {liveMusicLabel}
                  </p>
                ) : null}
              </div>
              <Dialog>
                <DialogTrigger asChild>
                  <Button 
                    variant="ghost" 
                    className="absolute bottom-6 right-6 sm:bottom-8 sm:right-8 flex items-center gap-2 bg-black/40 hover:bg-black/60 text-white border border-white/20"
                  >
                    <Grid3X3 size={16} />
                    Ver galería
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>Galería de {venueDisplayName}</DialogTitle>
                  </DialogHeader>
                  {galleryImages.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 mt-4">
                      {galleryImages.map((image, index) => (
                        <Card 
                          key={index} 
                          className="overflow-hidden aspect-square cursor-pointer hover:opacity-90 transition-opacity"
                          onClick={() => setSelectedImage(image)}
                        >
                          <img 
                            src={image.src} 
                            alt={image.alt} 
                            className="w-full h-full object-cover"
                          />
                        </Card>
                      ))}
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-sm text-center py-8">
                      No hay imágenes disponibles
                    </p>
                  )}
                </DialogContent>
              </Dialog>

              {/* Full Size Image Dialog */}
              <Dialog open={selectedImage !== null} onOpenChange={() => setSelectedImage(null)}>
                <DialogContent className="max-w-7xl max-h-[95vh] p-0" aria-describedby={undefined}>
                  <DialogTitle className="sr-only">Foto de {venueDisplayName}</DialogTitle>
                  {selectedImage && (
                    <img 
                      src={selectedImage.src} 
                      alt={selectedImage.alt} 
                      className="w-full h-full object-contain"
                    />
                  )}
                </DialogContent>
              </Dialog>
            </>
          )}
        </section>

        {commercial && loadingCatalog ? (
          <div className="dis-product-loading" role="status" aria-label="Cargando opciones del local"><i/><i/></div>
        ) : (
          <section className="space-y-6" aria-label="Entradas y mesas">
            {(!showOffers || !purchaseTickets.length) && <ClubEditorialOffers title="Entradas" items={ticketNotes} unavailable={incompleteTickets} />}
            {showOffers && hasProducts && (
              <PurchaseSelector tickets={purchaseTickets} tables={purchaseTables} mode="both"
                ticketInformation={<>
                  {incompleteTickets && <p role="status">No se pudo consultar la disponibilidad completa de entradas.</p>}
                  <ClubOfferRows items={notes.tickets} />
                </>}
                tableInformation={<ClubOfferRows items={notes.tables} />}
                title="" subtitle="" onCheckout={() => {}} contactInfo={contactInfo} localId={localId} venueName={venueDisplayName} />
            )}
            {(!showOffers || !purchaseTables.length) && <ClubEditorialOffers title="Mesas" items={notes.tables} unavailable={unavailableTables} />}
          </section>
        )}

        {/* Promociones vigentes del local */}
        {localId && apiPromotions.length > 0 && (
          <ClubPromotions 
            promotions={apiPromotions}
            localId={localId} 
          />
        )}

        {/* Ubicación y contacto configurados */}
        <ProfileLocation local={local} additional={notes.additional}/>

        {/* Reviews */}
        {!informational && <ReviewsSection venueId={localId} venueType="club" highlights={[]} />}
      </div>
    </div></PublicLayout>;
};
export default ClubProfile;
