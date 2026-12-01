import { BaseCarousel } from "@/components/BaseCarousel";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { trackPromoOpen } from "@/lib/api";
import { measure } from "../prelaunch/analyticsRuntime";
import { promoTiming } from "@/lib/promoTiming";
import type { ApiPromotion } from "@/lib/types";
import { PromoSummary } from "../discovery/PromoSummary";

export default function VenuePromotions({ promotions, localId, kind }: {
  promotions: ApiPromotion[]; localId: string; kind: "bar" | "club";
}) {
  const cards = promotions.map(promo => {
    const timing = promoTiming(promo);
    return <Dialog key={promo.id} onOpenChange={open => { if (open) measure({ name: "promo_open", placement: "venue_promo" }); }}>
      <DialogTrigger asChild>
        <button type="button" className="dis-profile-promo" aria-label={"Ver promoción: " + promo.title}
          onClick={() => { if (localId && promo.id) void trackPromoOpen(localId, promo.id, kind + "_promo_card"); }}>
          <PromoSummary promo={promo} />
        </button>
      </DialogTrigger>
      <DialogContent className={promo.image_url ? "dis-club-lightbox dis-promo-detail" : "max-w-sm"} aria-describedby={undefined}>
        <DialogTitle className="text-lg">{promo.title}</DialogTitle>
        {timing && <p className="text-sm text-muted-foreground">{timing}</p>}
        {promo.image_url && <img src={promo.image_url} alt={promo.title} />}
      </DialogContent>
    </Dialog>;
  });
  return <section className="space-y-4 sm:space-y-6">
    <h2 className="text-xl sm:text-2xl font-bold text-foreground">{kind === "bar" ? "Promos del bar" : "Promos del local"}</h2>
    <div className="md:hidden">
      <BaseCarousel className="scrollbar-hide" containerClassName="gap-4" slideClassName="!basis-[280px] sm:!basis-[300px]"
        options={{ dragFree: true, align: "start" }}>{cards}</BaseCarousel>
    </div>
    <div className="hidden md:block">
      {cards.length > 3 ? (
        <BaseCarousel className="scrollbar-hide" containerClassName="gap-6" slideClassName="!basis-[calc(33.333%-16px)]"
          options={{ dragFree: true, align: "start" }}>{cards}</BaseCarousel>
      ) : <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-6">{cards}</div>}
    </div>
  </section>;
}
