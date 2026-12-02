import { retryVenueOriginal, venueSrcSet } from "@/lib/venueImages";
import { useLayoutEffect, useRef, useState } from "react";
import { ImageOff } from "lucide-react";

type Props = {
  src: string;
  alt: string;
  className: string;
  primary?: boolean;
  sizes?: string;
  draggable?: boolean;
  onSettled?: () => void;
};

export default function ProfileImage({
  src,
  alt,
  className,
  primary = false,
  sizes = "100vw",
  draggable,
  onSettled,
}: Props) {
  const node = useRef<HTMLImageElement>(null);
  const [result, setResult] = useState<{
    src: string;
    state: "ready" | "error";
  }>();
  const state = result?.src === src ? result.state : "loading";
  useLayoutEffect(() => {
    const img = node.current;
    if (!img) return;
    let finished = false;
    function finish(ok: boolean) {
      if (finished) return;
      finished = true;
      setResult({ src, state: ok ? "ready" : "error" });
      onSettled?.();
    }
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
      <img
        ref={node}
        {...priority}
        sizes={sizes}
        srcSet={venueSrcSet(src)}
        src={src}
        alt={alt}
        className={className + " profile-image"}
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
