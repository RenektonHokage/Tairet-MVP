import { useEffect, useRef, useState } from "react";
import { artworkPoster } from "./artworkPoster";
import { useMediaPreferences } from "../prelaunch/consent";

// The local preview serves the same object path as the campaign media host.
const objectPath = "/fin-de-ano/2026/convocatoria.webm";
const mediaOrigin = (import.meta.env.VITE_CAMPAIGN_MEDIA_ORIGIN || "").replace(/\/$/, "");
const videoUrl = location.protocol === "file:" ? "." + objectPath : mediaOrigin + objectPath;

export function CampaignTagline() {
  return (
    <div className="ny-art-location">
      <span>Navidad</span>
      <i aria-hidden="true" />
      <span>Año Nuevo</span>
      <i aria-hidden="true" />
      <span>Paraguay</span>
    </div>
  );
}

export function CampaignArtwork({ cover }: { cover?: HTMLImageElement }) {
  const [poster] = useState(() => cover?.src ?? artworkPoster());
  const [hasArtwork, setHasArtwork] = useState(() => !cover || cover.naturalWidth > 0);
  const frame = useRef<HTMLVideoElement>(null);
  const { external } = useMediaPreferences();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!cover) return;
    const ready = () => setHasArtwork(true);
    if (cover.naturalWidth) ready();
    else cover.addEventListener("load", ready);
    return () => cover.removeEventListener("load", ready);
  }, [cover]);
  useEffect(() => {
    const video = frame.current;
    if (!video || failed) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
    const remote = new URL(videoUrl, location.href).origin !== location.origin;
    let visible = false;
    let active = true;
    let pending = 0;
    const update = () => {
      const attempt = ++pending;
      if ((remote && !external) || motion.matches || connection?.saveData) {
        if (video.hasAttribute("src")) { video.removeAttribute("src"); video.load(); }
        return;
      }
      if (!visible || document.hidden) { video.pause(); return; }
      if (!video.canPlayType('video/webm; codecs="vp9"')) { setFailed(true); return; }
      if (!video.hasAttribute("src")) {
        const pixels = video.getBoundingClientRect().width * (window.devicePixelRatio || 1);
        const width = pixels <= 864 ? 864 : pixels <= 1280 ? 1280 : null;
        video.src = width && !remote ? videoUrl.replace("convocatoria.webm", "convocatoria-" + width + ".webm") : videoUrl;
      }
      video.play().catch((error: DOMException) => {
        if (active && attempt === pending && error.name !== "AbortError") setFailed(true);
      });
    };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); });
    observer.observe(video);
    motion.addEventListener("change", update);
    connection?.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      active = false;
      observer.disconnect();
      motion.removeEventListener("change", update);
      connection?.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      video.pause();
    };
  }, [external, failed]);
  const label = "TAIRET, Fin de Año 2026";
  return <>
    {!hasArtwork && <span className="ny-art-loading">Fin de Año 2026</span>}
    {failed ? (
      <img className="ny-art-image" width={1448} height={1086} src={poster} alt={label} onLoad={() => setHasArtwork(true)} />
    ) : (
      <video ref={frame} className="ny-art-image" width={2896} height={2172} aria-label={label}
        poster={poster} autoPlay muted playsInline loop preload="none" onLoadedData={() => setHasArtwork(true)} onError={() => setFailed(true)} />
    )}
  </>;
}
