import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Calendar } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { trackPromoOpen } from '@/lib/api';
import { BaseCarousel } from '@/components/BaseCarousel';

interface Promotion {
  id: string; // UUID string
  title: string;
  image: string;
  validity?: string;
  description?: string;
}

interface BarPromotionsProps {
  promotions: Promotion[];
  localId: string;
}

// Unified Promo Card - same visual size for grid and carousel
const PromoCard: React.FC<{ promo: Promotion; onClick: () => void }> = ({
  promo,
  onClick,
}) => {
  const promoValidity = promo.validity ?? promo.description;

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" aria-label={"Ver promoción: " + promo.title}
          className="w-full overflow-hidden rounded-xl border border-border text-left hover:shadow-lg transition-shadow group"
          onClick={onClick}>
          <span className="block aspect-[4/3] relative overflow-hidden">
            <img src={promo.image} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover object-[center_35%]" />
            <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />
            <span className="absolute bottom-4 left-4 right-4">
              <strong className="block text-white font-semibold text-lg">{promo.title}</strong>
              {promoValidity && <span className="mt-2 flex items-start gap-2 text-sm text-white">
                <Calendar size={16} className="shrink-0" aria-hidden="true" />{promoValidity}
              </span>}
            </span>
          </span>
        </button>
      </DialogTrigger>
      <DialogContent className={promo.image && promo.image !== "/placeholder.svg" ? "dis-club-lightbox dis-promo-detail" : "max-w-sm"} aria-describedby={undefined}>
        <DialogTitle className="text-lg">{promo.title}</DialogTitle>
        {promoValidity && <p className="text-sm text-muted-foreground">{promoValidity}</p>}
        {promo.image && promo.image !== "/placeholder.svg" && <img src={promo.image} alt={promo.title} />}
      </DialogContent>
    </Dialog>
  );
};

const BarPromotions: React.FC<BarPromotionsProps> = ({ promotions, localId }) => {
  // Desktop: use carousel if more than 3 promos to prevent layout wrap
  const shouldCarouselDesktop = promotions.length > 3;

  const handleOpenPromo = (promo: Promotion) => {
    // Guard clause: si no hay promo o localId, no trackear
    if (!promo || !localId) {
      return;
    }
    // The API supplies the persisted id; a title is not a promotion identity.
    void trackPromoOpen(localId, promo.id, "bar_promo_card");
  };

  if (!promotions || promotions.length === 0) {
    return (
      <section className="space-y-4 sm:space-y-6">
        <h2 className="text-xl sm:text-2xl font-bold text-foreground">Promos del bar</h2>
        <Card className="border-dashed border-2 border-muted-foreground/20">
          <CardContent className="flex items-center justify-center py-12 text-center">
            <div className="space-y-2">
              <p className="text-muted-foreground">No hay promociones disponibles en este momento</p>
              <p className="text-sm text-muted-foreground">¡Mantente atento para futuras ofertas!</p>
            </div>
          </CardContent>
        </Card>
      </section>
    );
  }

  return (
    <section className="space-y-4 sm:space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl sm:text-2xl font-bold text-foreground">Promos del bar</h2>
      </div>

      {/* Mobile: Always carousel with fixed-width slides */}
      <div className="md:hidden">
        <BaseCarousel
          className="scrollbar-hide"
          containerClassName="gap-4"
          slideClassName="!basis-[280px] sm:!basis-[300px]"
          options={{ dragFree: true, align: "start" }}
        >
          {promotions.map((promo) => (
            <PromoCard
              key={promo.id}
              promo={promo}
              onClick={() => handleOpenPromo(promo)}
            />
          ))}
        </BaseCarousel>
      </div>

      {/* Desktop: Grid if <=3, Carousel with 3-per-view if >3 */}
      <div className="hidden md:block">
        {shouldCarouselDesktop ? (
          <BaseCarousel
            className="scrollbar-hide"
            containerClassName="gap-6"
            slideClassName="!basis-[calc(33.333%-16px)]"
            options={{ dragFree: true, align: "start" }}
          >
            {promotions.map((promo) => (
              <PromoCard
                key={promo.id}
                promo={promo}
                onClick={() => handleOpenPromo(promo)}
              />
            ))}
          </BaseCarousel>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-6">
            {promotions.map((promo) => (
              <PromoCard
                key={promo.id}
                promo={promo}
                onClick={() => handleOpenPromo(promo)}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

export default BarPromotions;
