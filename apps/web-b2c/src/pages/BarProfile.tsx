import { retryVenueOriginal, venueFraming, venueSrcSet } from "@/lib/venueImages";
import { lazy, useState, useRef } from "react";
import { LazySection } from "@/components/layout/LazySection";
import { useParams, Navigate } from "react-router-dom";
import { PublicLayout } from "@/components/prelaunch/PublicLayout";
import ProfileIdentity from "@/components/discovery/ProfileIdentity";
import { ProfileBack } from "@/components/discovery/ProfileActions";
import ProfileLocation from "@/components/discovery/ProfileLocation";
import ProfileImage from "@/components/shared/ProfileImage";
import ProfileSkeleton from "@/components/shared/ProfileSkeleton";
import { useProfileViewOnce } from "@/hooks/useProfileViewOnce";
import { useIsMobile } from "@/hooks/use-mobile";
import { ArrowUpRight, FileText, Grid3X3, ZoomIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import VenuePromotions from "@/components/shared/VenuePromotions";
import BarReservation from "@/components/bar-profile/BarReservation";
import { allowsCommercialTools } from "@/lib/locals";
import { profileContacts } from "@/lib/profileContacts";
import { buildPublicWhatsAppUrl } from "@/lib/whatsapp";
import { usePublicProfile } from "@/hooks/usePublicProfile";
import { hasReservationSchedule } from "@/lib/barReservationTime";
import { getHero, getBarGalleryImages, getBarCategory, isMenuDocument } from "@/lib/gallery";

const BarReviews = lazy(() => import("@/components/bar-profile/BarReviews"));

const categoryToKind = { Comida: "food", Interior: "interior", Carta: "menu", Tragos: "drinks" } as const;
type Category = keyof typeof categoryToKind;
const categoryTitles = Object.keys(categoryToKind) as Category[];

const menuDocumentLabels = new Map([
  ["carta-digital", "Ver carta digital"],
  ["carta-comidas", "Ver carta de comidas (PDF)"],
  ["carta-tragos", "Ver carta de tragos (PDF)"],
]);

function BarProfileContent({ slug }: { slug?: string }) {
  const isMobile = useIsMobile();
  const query = usePublicProfile(slug);
  const local = query.data?.type === "bar" && query.data.is_published ? query.data : null;
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);
  const menuTrigger = useRef<HTMLButtonElement | null>(null);
  const [showGalleryMenu, setShowGalleryMenu] = useState(false);
  const [selectedImage, setSelectedImage] = useState<{ src: string; alt: string } | null>(null);

  useProfileViewOnce(local?.id);

  if (query.isPending || (query.fetchStatus !== "idle" && local?.commercial_mode !== "informational")) return <PublicLayout page="perfil" title="Bar"><div className="dis-profile"><ProfileSkeleton venue="bar" /></div></PublicLayout>;
  if (query.isError) return <PublicLayout page="perfil" title="Bar"><div className="dis-profile"><div className="mx-auto max-w-screen-2xl p-6 space-y-4"><p>No se pudo cargar el perfil del bar.</p><Button onClick={() => void query.refetch()}>Reintentar</Button></div></div></PublicLayout>;
  if (!local) return <Navigate to="/404" replace />;

  const informational = local.commercial_mode === "informational";
  const commercial = allowsCommercialTools(local.commercial_mode);
  const reservable = commercial && hasReservationSchedule(local.opening_hours) && Object.values(local.opening_hours.days).some(day => !day.closed && day.ranges.length > 0);
  const localId = local.id;
  const venueDisplayName = local.name;
  const contactInfo = { phone: local.phone, whatsapp: local.whatsapp, email: null };
  const { fiweex, noReservations } = profileContacts(local.additional_info ?? [], local.phone);
  const canReserve = !informational || (!noReservations && (fiweex || buildPublicWhatsAppUrl(local.whatsapp)));
  const galleryImages = getBarGalleryImages(local.gallery);
  const menus = local.gallery.filter(isMenuDocument);
  const hero = getHero(local.gallery) ?? galleryImages[0] ?? local.gallery.find(i => i.kind === "cover");
  const heroImage = hero ? { src: hero.url, alt: venueDisplayName } : null;
  const getCategoryImages = (category: Category) => getBarCategory(local.gallery, categoryToKind[category])
    .map(image => ({ src: image.url, alt: `${venueDisplayName} - ${category}` }));
  const isMenu = selectedCategory === "Carta";
  const activeImages = selectedCategory ? getCategoryImages(selectedCategory) : [];
  function categoryButton(category: Category) {
    const images = getCategoryImages(category);
    const photo = images.find(image => venueFraming(image.src)?.preview) ?? images[0];
    const hasDocument = category === "Carta" && menus.length > 0;
    return (
      <button key={category} type="button"
        onClick={() => { setShowGalleryMenu(false); setSelectedCategory(category); }}
        className="relative min-h-24 overflow-hidden rounded-xl bg-muted">
        {photo && <ProfileImage sizes="(max-width: 767px) 155px, (min-width: 1536px) 360px, 24vw" src={photo.src} alt=""
          showWhole={category === "Carta"}
          className={"absolute inset-0 w-full h-full " + (category === "Carta" ? "drop-shadow-md" : "object-cover")} />}
        <span className={category === "Carta" && photo
          ? "absolute inset-0 bg-gradient-to-tr from-black/80 via-transparent to-transparent"
          : "absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent"} />
        <span className="absolute bottom-3 left-3 text-left text-white">
          <strong className="block">{category}</strong>
          {!photo && <small>{hasDocument ? "Ver documento" : "Fotos pendientes"}</small>}
        </span>
      </button>
    );
  }
  const apiPromotions = local.promotions ?? [];
  return <PublicLayout page="perfil" title={venueDisplayName} venueName={venueDisplayName} venueId={localId}><div className="dis-profile min-h-screen bg-background">

      {/* Main Content */}
      <div className="mx-auto max-w-screen-2xl px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-6 sm:space-y-8">
        <ProfileBack local={local}/>

        <ProfileIdentity local={local} />
        <section className="w-full relative" aria-label="Galería del bar">
          {isMobile ? (
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-muted">
              {heroImage ? (
                <button type="button" aria-label="Ampliar foto principal" className="absolute inset-0"
                  onClick={() => setSelectedImage(heroImage)}>
                  <ProfileImage primary src={heroImage.src} alt={heroImage.alt} className="h-full w-full object-cover object-[center_60%]" />
                </button>
              ) : <p className="grid h-full place-items-center text-muted-foreground">Foto principal pendiente.</p>}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
              <Button variant="outline" onClick={() => setShowGalleryMenu(true)} className="absolute bottom-6 right-6 flex items-center gap-2 bg-black/40 text-white border-white/20">
                <Grid3X3 size={16} /> Ver galería
              </Button>
            </div>
          ) : (
            <div className="dis-bar-gallery" data-categories={4}>
              <button type="button" disabled={!heroImage} aria-label={heroImage ? "Ampliar foto principal" : "Foto principal pendiente"}
                onClick={() => setSelectedImage(heroImage)} className="col-span-2 row-span-2 relative overflow-hidden rounded-xl bg-muted">
                {heroImage ? <ProfileImage primary sizes="(min-width: 1536px) 730px, 48vw" src={heroImage.src} alt={heroImage.alt} className="absolute inset-0 h-full w-full object-cover object-[center_60%]" />
                  : <span>Foto principal pendiente.</span>}
              </button>
              {categoryTitles.map(categoryButton)}
            </div>
          )}
        </section>

        {/* Reservation Section */}
        {canReserve && (
          <BarReservation localId={localId} venueName={venueDisplayName} contactInfo={contactInfo} onlineEnabled={reservable} fiweex={informational ? fiweex : undefined} />
        )}

        {/* Promociones vigentes de la API */}
        {localId && apiPromotions.length > 0 && (
          <VenuePromotions kind="bar"
            promotions={apiPromotions}
            localId={localId}
          />
        )}

        {/* Ubicación y contacto configurados */}
        <ProfileLocation local={local}/>

        {/* Reviews */}
        {!informational && <LazySection pending={<div className="dis-product-loading" role="status" aria-label="Cargando reseñas"><i/><i/></div>}
          unavailable={<p role="status">No pudimos cargar las reseñas.</p>}><BarReviews venueId={localId} /></LazySection>}
      </div>

      {/* Mobile Gallery Menu Dialog */}
      <Dialog open={showGalleryMenu} onOpenChange={setShowGalleryMenu}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Galería de {venueDisplayName}</DialogTitle>
            <DialogDescription className="sr-only">Elegí una categoría para ver las fotos o consultar la carta.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 auto-rows-[120px] gap-3 mt-4">
            {categoryTitles.map(categoryButton)}
          </div>
        </DialogContent>
      </Dialog>

      {/* Category Gallery Dialog */}
      <Dialog open={selectedCategory !== null} onOpenChange={() => setSelectedCategory(null)}>
        <DialogContent className={isMenu ? "dis-menu-gallery" : "max-w-4xl max-h-[90vh] overflow-y-auto"} aria-describedby={undefined}>
          <DialogHeader className={isMenu ? "dis-menu-gallery-head" : undefined}>
            <DialogTitle>{isMenu ? "Carta de " + venueDisplayName : "Galería de " + selectedCategory + " - " + venueDisplayName}</DialogTitle>
          </DialogHeader>
          {isMenu ? (
            <div className="dis-menu-gallery-scroll">
              {menus.length > 0 && (
                <div className="dis-menu-documents">
                  {menus.map((menu, i) => (
                    <a key={menu.id} href={menu.url} target="_blank" rel="noopener noreferrer">
                      <FileText size={16} aria-hidden="true" />
                      {menuDocumentLabels.get(menu.id) ?? (menus.length === 1 ? "Ver carta completa (PDF)" : "Ver carta " + (i + 1) + " (PDF)")}
                      <ArrowUpRight size={14} aria-hidden="true" />
                    </a>
                  ))}
                </div>
              )}
              {activeImages.length > 0 ? (
                <div className="dis-menu-sheets">
                  {activeImages.map((image, index) => (
                    <button type="button" key={image.src} aria-label={"Ampliar sección " + (index + 1) + " de la carta"}
                      onClick={event => {
                        menuTrigger.current = event.currentTarget;
                        setSelectedImage(image);
                      }}>
                      <img onError={e => { retryVenueOriginal(e.currentTarget); }} srcSet={venueSrcSet(image.src)} sizes="(max-width: 600px) 45vw, 275px" src={image.src} alt="" decoding="async" loading="lazy" />
                      <span>Sección {index + 1}<ZoomIn size={16} aria-hidden="true" /></span>
                    </button>
                  ))}
                </div>
              ) : !menus.length && <p className="text-muted-foreground">Fotos pendientes para esta categoría.</p>}
            </div>
          ) : activeImages.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 mt-4">
              {activeImages.map((image, index) => (
                <button type="button" aria-label={"Ampliar " + selectedCategory + ", foto " + (index + 1)} key={image.src}
                  className="overflow-hidden aspect-square cursor-pointer hover:opacity-90 transition-opacity"
                  onClick={() => setSelectedImage(image)}>
                  <img onError={e => { retryVenueOriginal(e.currentTarget); }} srcSet={venueSrcSet(image.src)} sizes="(max-width: 600px) 45vw, 275px" src={image.src} alt={image.alt} className="w-full h-full object-cover" decoding="async" loading="lazy" />
                </button>
              ))}
            </div>
          ) : <p className="text-muted-foreground">Fotos pendientes para esta categoría.</p>}
        </DialogContent>
      </Dialog>

      {/* Full Size Image Dialog */}
      <Dialog open={selectedImage !== null} onOpenChange={() => setSelectedImage(null)}>
        <DialogContent className={isMenu ? "dis-menu-preview" : "dis-club-lightbox"} aria-describedby={undefined}
          onCloseAutoFocus={event => {
            if (isMenu && menuTrigger.current?.isConnected) {
              event.preventDefault();
              menuTrigger.current.focus({ preventScroll: true });
            }
          }}>
          <DialogTitle className="sr-only">Foto de {venueDisplayName}</DialogTitle>
          {selectedImage && (
            <img
              src={selectedImage.src}
              alt={selectedImage.alt}
              className="block w-full h-auto object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </div></PublicLayout>;
};
export default function BarProfile() {
  const { barId } = useParams();
  return <BarProfileContent key={barId} slug={barId} />;
}
