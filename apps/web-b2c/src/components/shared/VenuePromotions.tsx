import { useIsMobile } from "@/hooks/use-mobile";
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
  const isMobile = useIsMobile();
  const cards = promotions.map(promo => {
    const timing = promoTiming(promo);
    return <Dialog key={promo.id} onOpenChange={open => { if (open) measure({ name: "promo_open", placement: "venue_promo" }); }}>
      <DialogTrigger asChild>
        <button type="button" className="dis-profile-promo" aria-label={"Ver promoción: " + promo.title}
          onClick={() => { if (localId && promo.id) void trackPromoOpen(localId, promo.id, kind + "_promo_card"); }}>
          <PromoSummary promo={promo} sizes="(min-width: 1477px) 96px, (min-width: 1231px) 6.5vw, 80px" />
        </button>
      </DialogTrigger>
      <DialogContent className={promo.image_url ? "dis-club-lightbox dis-promo-detail" : "max-w-sm"} aria-describedby={undefined}>
        <DialogTitle className="text-lg">{promo.title}</DialogTitle>
        {timing && <p className="text-sm text-muted-foreground">{timing}</p>}
        {promo.image_url ? <img src={promo.image_url} alt={promo.title} /> :
          promo.description?.split("\n").map(line => line.trim()).filter(line => line && !timing.includes(line)).map(line =>
            /^https:\/\/\S+$/.test(line)
              ? <a key={line} href={line} target="_blank" rel="noopener noreferrer" className="underline">Ver bases y condiciones</a>
              : <p key={line} className="text-sm">{line}</p>
          )}
      </DialogContent>
    </Dialog>;
  });
  return <section className="space-y-4 sm:space-y-6">
    <h2 className="text-xl sm:text-2xl font-bold text-foreground">{kind === "bar" ? "Promos del bar" : "Promos del local"}</h2>
    {isMobile || cards.length > 3 ? (
      <BaseCarousel className="scrollbar-hide" containerClassName="gap-4 md:gap-5"
        slideClassName="!basis-[min(86%,288px)] sm:!basis-[clamp(272px,25vw,336px)]"
        options={{ dragFree: true, align: "start" }}>{cards}</BaseCarousel>
    ) : <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-6">{cards}</div>}
  </section>;
}
