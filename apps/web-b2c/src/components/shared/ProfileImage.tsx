import { useLayoutEffect, useRef, useState } from "react";
import { ImageOff } from "lucide-react";
import wordmark from "@/assets/postlaunch/tairet-wordmark.png";

type Props = {
  src: string;
  alt: string;
  className: string;
  primary?: boolean;
  draggable?: boolean;
  onSettled?: () => void;
};

export default function ProfileImage({
  src,
  alt,
  className,
  primary = false,
  draggable,
  onSettled,
}: Props) {
  const node = useRef<HTMLImageElement>(null);
  const [result, setResult] = useState<{
    src: string;
    state: "ready" | "error";
    portrait: boolean;
  }>();
  const [slow, setSlow] = useState(false);
  const state = result?.src === src ? result.state : "loading";
  useLayoutEffect(() => {
    const img = node.current;
    if (!img) return;
    let active = true,
      done = false;
    setSlow(false);
    const timer = primary
      ? window.setTimeout(() => {
          if (active && !done) setSlow(true);
        }, 180)
      : undefined;
    function finish(ok: boolean) {
      if (!active || done) return;
      done = true;
      window.clearTimeout(timer);
      setResult({ src, state: ok ? "ready" : "error", portrait: ok && img!.naturalHeight > img!.naturalWidth });
      onSettled?.();
    }
    const failed = () => finish(false);
    const loaded = async () => {
      try {
        await img!.decode();
      } catch {
        /* A renderable cached image can outlive its decode request. */
      }
      finish(Boolean(img!.naturalWidth));
    };
    if (img.complete) {
      if (img.naturalWidth) void loaded();
      else failed();
    } else {
      img.addEventListener("load", loaded);
      img.addEventListener("error", failed);
    }
    return () => {
      active = false;
      window.clearTimeout(timer);
      img.removeEventListener("load", loaded);
      img.removeEventListener("error", failed);
    };
  }, [src, primary, onSettled]);

  // React 18 passes the native lowercase fetchpriority attribute through to the browser.
  const priority = { fetchpriority: primary ? "high" : "low" };
  return (
    <>
      <img
        ref={node}
        {...priority}
        src={src}
        alt={alt}
        className={className + " profile-image"}
        data-photo-state={state}
        data-portrait={state === "ready" && result?.portrait ? "" : undefined}
        loading={primary ? "eager" : "lazy"}
        decoding="async"
        draggable={draggable}
        aria-hidden={state === "error" || undefined}
      />
      {state === "loading" && (
        <span
          className={
            "profile-photo-wait" + (primary ? " profile-photo-primary" : "")
          }
          aria-hidden={!primary || !slow || undefined}
          role={primary && slow ? "status" : undefined}
          aria-label={primary && slow ? "Cargando foto principal" : undefined}
        >
          {primary && slow && (
            <img
              className="profile-loading-mark"
              src={wordmark}
              width="139"
              height="57"
              alt=""
            />
          )}
        </span>
      )}
      {state === "error" && (
        <span className="profile-photo-error">
          <ImageOff size={20} aria-hidden="true" />
          Foto no disponible
        </span>
      )}
    </>
  );
}
