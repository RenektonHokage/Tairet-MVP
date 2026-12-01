import type { ApiPromotion } from "@/lib/types";
import { promoTiming } from "@/lib/promoTiming";

export function PromoSummary({ promo }: { promo: ApiPromotion }) {
  const timing = promoTiming(promo);
  return <>
    {promo.image_url && <img className="dis-promo-art" src={promo.image_url} alt="" loading="lazy" decoding="async" />}
    <span className="dis-promo-copy">
      <strong>{promo.title}</strong>
      {timing && <small>{timing}</small>}
    </span>
  </>;
}
