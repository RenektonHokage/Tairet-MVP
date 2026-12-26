import { useEffect, useRef, useState } from "react";
import { artworkPoster } from "./artworkPoster";
import { useMediaPreferences } from "../prelaunch/consent";

// The local preview serves the same object path as the campaign media host.
const objectPath = "/fin-de-ano/2026/convocatoria.webm";
const mediaOrigin = (import.meta.env.VITE_CAMPAIGN_MEDIA_ORIGIN || "").replace(/\/$/, "");
const videoUrl = location.protocol === "file:" ? "." + objectPath : mediaOrigin + objectPath;

export function CampaignTagline({ showChristmas = true }: { showChristmas?: boolean }) {
  return (
    <div className="ny-art-location">
      {showChristmas && <><span>Navidad</span><i aria-hidden="true" /></>}
      <span>Año Nuevo</span>
      <i aria-hidden="true" />
      <span>Paraguay</span>
    </div>
  );
}

export function CampaignArtwork({ cover }: { cover?: HTMLImageElement }) {
  const [poster] = useState(() => cover?.src ?? artworkPoster());
  const [posterReady, setPosterReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const frame = useRef<HTMLVideoElement>(null);
  const { external } = useMediaPreferences();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const video = frame.current;
    if (!video || failed) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
    const remote = new URL(videoUrl, location.href).origin !== location.origin;
    let visible = false;
    let active = true;
    let pending = 0;
    let frameId: number | undefined;
    const cancelFrame = () => {
      if (frameId !== undefined) video.cancelVideoFrameCallback(frameId);
      frameId = undefined;
    };
    // Keep the transparent image visible until the browser presents a frame.
    const revealFrame = () => {
      cancelFrame();
      if (typeof video.requestVideoFrameCallback === "function") {
        frameId = video.requestVideoFrameCallback(() => {
          if (active && !video.paused && video.readyState >= 2) setPlaying(true);
        });
      } else if (video.readyState >= 2) setPlaying(true);
    };
    video.addEventListener("playing", revealFrame);
    const update = () => {
      const attempt = ++pending;
      if ((remote && !external) || motion.matches || connection?.saveData) {
        cancelFrame();
        setPlaying(false);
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
      cancelFrame();
      video.removeEventListener("playing", revealFrame);
      observer.disconnect();
      motion.removeEventListener("change", update);
      connection?.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
      video.pause();
    };
  }, [external, failed]);
  const label = "TAIRET, Fin de Año 2026";
  const showVideo = playing && !failed;
  return <>
    {!posterReady && !showVideo && <span className="ny-art-loading">Fin de Año 2026</span>}
    <img className="ny-art-image" width={1448} height={1086} src={poster} alt={label}
      fetchPriority="high" onLoad={() => setPosterReady(true)} style={{ opacity: posterReady && !showVideo ? 1 : 0 }} />
    {!failed && (
      <video ref={frame} className="ny-art-image" width={2896} height={2172} aria-label={label}
        style={{ opacity: showVideo ? 1 : 0 }} muted playsInline loop preload="none" onError={() => setFailed(true)} />
    )}
  </>;
}
