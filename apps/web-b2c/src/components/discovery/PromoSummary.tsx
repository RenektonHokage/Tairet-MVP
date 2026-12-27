import { retryVenueOriginal, venuePosterSize, venueSrcSet } from "@/lib/venueImages";
import type { ApiPromotion } from "@/lib/types";
import { promoTiming } from "@/lib/promoTiming";

export function PromoSummary({
  promo,
  sizes = "(max-width: 760px) 115px, 150px",
}: {
  promo: ApiPromotion;
  sizes?: string;
}) {
  const timing = promoTiming(promo);
  const dimensions = venuePosterSize(promo.image_url);
  return (
    <>
      {promo.image_url && (
        <img
          className="dis-promo-art"
          width={dimensions?.[0]}
          height={dimensions?.[1]}
          alt=""
          loading="lazy"
          decoding="async"
          onError={({ currentTarget }) => { retryVenueOriginal(currentTarget); }}
          sizes={dimensions ? "auto, " + sizes : sizes}
          srcSet={venueSrcSet(promo.image_url)}
          src={promo.image_url}
        />
      )}
      <span className="dis-promo-copy">
        <strong>{promo.title}</strong>
        {timing && <small>{timing}</small>}
      </span>
    </>
  );
}
