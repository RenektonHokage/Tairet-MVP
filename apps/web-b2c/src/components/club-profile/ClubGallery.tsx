import { retryVenueOriginal, venueSrcSet } from "@/lib/venueImages";
import { Grid3X3 } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import type { LocalGalleryItem } from "@/lib/locals";
import ProfileImage from "@/components/shared/ProfileImage";
import TouchSlideGallery from "@/components/TouchSlideGallery";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export default function ClubGallery({
  name,
  gallery,
}: {
  name: string;
  gallery: LocalGalleryItem[];
}) {
  const isMobile = useIsMobile();
  const ordered = [...gallery].sort((a, b) => a.order - b.order);
  const carousel = ordered.filter((image) => image.kind === "carousel");
  const cardCover = ordered.find((image) => image.kind === "cover");
  const cover =
    ordered.find((image) => image.kind === "hero") ??
    carousel[0] ??
    cardCover;
  // A logo-hd hero and its cover are two sizes of the same artwork.
  const responsiveLogo = cover?.kind === "hero" && cover.id === "logo-hd";
  const heroUrl = (responsiveLogo && isMobile ? cardCover?.url : undefined) ?? cover?.url;
  const photos = cover
    ? [cover, ...carousel.filter((image) => image.url !== cover.url)].map(
        (image, i) => ({
          src: image.url,
          alt: "Foto " + (i + 1) + " de " + name,
        }),
      )
    : [];
  if (cover && heroUrl && (cover.kind === "cover" || (responsiveLogo && !carousel.length))) {
    return <section className="relative overflow-hidden rounded-lg" aria-label="Galería de la discoteca">
      <ProfileImage primary src={heroUrl} alt={"Logo de " + name}
        className="w-full aspect-video md:h-[500px] lg:h-[600px] object-cover" />
      <small className="absolute bottom-4 left-4 rounded-md bg-black/70 px-3 py-1 text-white">Galería pendiente</small>
    </section>;
  }
  return (
    <section className="w-full relative" aria-label="Galería de la discoteca">
      {cover ? (
        <>
          {isMobile ? (
            <TouchSlideGallery
              key={cover.url}
              images={photos.map((photo, index) => index === 0 && responsiveLogo && heroUrl
                ? { ...photo, src: heroUrl, alt: "Logo de " + name }
                : photo)}
              hideSlideButton
            />
          ) : (
            <ProfileImage
              primary
              src={cover.url}
              alt={"Imagen principal de " + name}
              className="w-full h-[400px] sm:h-[500px] lg:h-[600px] object-cover rounded-lg"
            />
          )}
          <Dialog>
            <DialogTrigger asChild>
              <Button
                variant="ghost"
                className="absolute bottom-4 left-4 md:left-auto md:right-8 md:bottom-8 flex items-center gap-2 bg-black/60 hover:bg-black/80 text-white hover:text-white border border-white/20"
              >
                <Grid3X3 size={16} /> Ver galería
              </Button>
            </DialogTrigger>
            <DialogContent
              className="dis-club-gallery-grid max-w-4xl overflow-y-auto"
              aria-describedby={undefined}
            >
              <DialogTitle>Galería de {name}</DialogTitle>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                {photos.map((photo) => (
                  <Dialog key={photo.src}>
                    <DialogTrigger asChild>
                      <button
                        type="button"
                        className="overflow-hidden rounded-lg aspect-square"
                        aria-label={"Ampliar " + photo.alt.toLowerCase()}
                      >
                        <img
                          onError={e => { retryVenueOriginal(e.currentTarget); }} srcSet={venueSrcSet(photo.src)}
                          sizes="(max-width: 600px) 45vw, 275px"
                          src={photo.src}
                          alt=""
                          className="w-full h-full object-cover"
                          loading="lazy"
                          decoding="async"
                        />
                      </button>
                    </DialogTrigger>
                    <DialogContent
                      className="dis-club-lightbox"
                      aria-describedby={undefined}
                    >
                      <DialogTitle className="sr-only">{photo.alt}</DialogTitle>
                      <img src={photo.src} alt={photo.alt} />
                    </DialogContent>
                  </Dialog>
                ))}
              </div>
            </DialogContent>
          </Dialog>
        </>
      ) : (
        <div className="w-full min-h-[400px] sm:min-h-[500px] lg:min-h-[600px] bg-muted rounded-lg flex flex-col items-center justify-center">
          <p className="text-muted-foreground text-sm text-center px-4">
            Fotos no disponibles por el momento
          </p>
        </div>
      )}
    </section>
  );
}
