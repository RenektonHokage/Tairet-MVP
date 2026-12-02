import { retryVenueOriginal, venueSrcSet } from "@/lib/venueImages";
import type { ApiPromotion } from "@/lib/types";
import { promoTiming } from "@/lib/promoTiming";

export function PromoSummary({ promo }: { promo: ApiPromotion }) {
  const timing = promoTiming(promo);
  return <>
    {promo.image_url && <img className="dis-promo-art" onError={e => { retryVenueOriginal(e.currentTarget); }} srcSet={venueSrcSet(promo.image_url)} sizes="(max-width: 760px) 115px, 150px" src={promo.image_url} alt="" loading="lazy" decoding="async" />}
    <span className="dis-promo-copy">
      <strong>{promo.title}</strong>
      {timing && <small>{timing}</small>}
    </span>
  </>;
}
