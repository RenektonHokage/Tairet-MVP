import { retryVenueOriginal, venueFraming, venueSrcSet } from "@/lib/venueImages";
import { useLayoutEffect, useRef, useState } from "react";
import { ImageOff } from "lucide-react";

type Props = {
  src: string;
  alt: string;
  className: string;
  primary?: boolean;
  showWhole?: boolean;
  sizes?: string;
  draggable?: boolean;
  onSettled?: () => void;
};

export default function ProfileImage({
  src,
  alt,
  className,
  primary = false,
  showWhole = false,
  sizes = "100vw",
  draggable,
  onSettled,
}: Props) {
  const node = useRef<HTMLImageElement>(null);
  const [result, setResult] = useState<{
    src: string;
    state: "ready" | "error";
    currentSrc?: string;
  }>();
  const state = result?.src === src ? result.state : "loading";
  useLayoutEffect(() => {
    const img = node.current;
    if (!img) return;
    let finished = false;
    const finish = (ok: boolean) => {
      if (finished) return;
      finished = true;
      setResult({ src, state: ok ? "ready" : "error", currentSrc: ok ? img.currentSrc : undefined });
      onSettled?.();
    };
    const loaded = () => finish(true);
    const failed = () => { if (!retryVenueOriginal(img)) finish(false); };
    img.addEventListener("load", loaded);
    img.addEventListener("error", failed);
    if (img.complete) {
      if (img.naturalWidth) loaded();
      else failed();
    }
    return () => {
      img.removeEventListener("load", loaded);
      img.removeEventListener("error", failed);
    };
  }, [src, onSettled]);

  // React 18 passes the native lowercase fetchpriority attribute through to the browser.
  const priority = { fetchpriority: primary ? "high" : "low" };
  return (
    <>
      {showWhole && state === "ready" && result?.currentSrc && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 scale-110 bg-cover bg-center blur-lg brightness-90"
          style={{ backgroundImage: `url(${JSON.stringify(result.currentSrc)})` }}
        />
      )}
      <img
        ref={node}
        {...priority}
        sizes={sizes}
        srcSet={venueSrcSet(src)}
        src={src}
        alt={alt}
        className={className + " profile-image"}
        style={showWhole ? { objectFit: "contain" } : { objectPosition: venueFraming(src)?.position }}
        data-photo-state={state}
        loading={primary ? "eager" : "lazy"}
        decoding="async"
        draggable={draggable}
        aria-hidden={state === "error" || undefined}
      />
      {state === "loading" && <span className="profile-photo-wait" aria-hidden="true" />}
      {state === "error" && (
        <span className="profile-photo-error">
          <ImageOff size={20} aria-hidden="true" />
          Foto no disponible
        </span>
      )}
    </>
  );
}
