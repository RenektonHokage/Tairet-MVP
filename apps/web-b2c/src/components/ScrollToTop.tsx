import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const discovery =
  /^\/(?:$|inicio$|asuncion(?:\/|$)|san-bernardino(?:\/|$)|ciudades$|fin-de-ano\/guia$|bares$|discotecas$|explorar$|mapa(?:\/|$)|bar\/|club\/)/;

export default function ScrollToTop() {
  const { key, pathname, state } = useLocation();
  const navigation = useNavigationType();
  const positions = useRef(new Map<string, number>());
  const previousPath = useRef<string>();
  const previousCard = useRef<string>();

  useLayoutEffect(() => {
    const savedPositions = positions.current;
    const samePage = previousPath.current === pathname;
    previousPath.current = pathname;
    const cardId = navigation === "POP" && (pathname === "/" || pathname === "/inicio")
      ? previousCard.current : undefined;
    previousCard.current = pathname === "/ciudades" ? state?.returnCardId : undefined;
    const saved =
      navigation === "POP" && discovery.test(pathname)
        ? savedPositions.get(key)
        : undefined;
    const top = saved ?? (samePage ? window.scrollY : 0);
    const remember = () => savedPositions.set(key, window.scrollY);
    let observer: ResizeObserver | undefined;
    function restore() {
      // On mobile the card rail also scrolls horizontally. After a reload
      // the selector's history entry still identifies the originating card.
      if (cardId) {
        const card = document.getElementById(cardId);
        if (!card) return;
        card.focus({ preventScroll: true });
        card.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
        if (saved === undefined) {
          observer?.disconnect();
          return;
        }
      }
      window.scrollTo({ top, behavior: "instant" });
      if (Math.abs(window.scrollY - top) < 2) observer?.disconnect();
    }
    // A cached result or a lazy route may not have laid out its cards on the first frame.
    if ((saved || cardId) && document.getElementById("root")) {
      observer = new ResizeObserver(restore);
      observer.observe(document.getElementById("root")!);
    }
    const timer = window.setTimeout(restore, 0);
    const stop = () => observer?.disconnect();
    const limit = window.setTimeout(stop, 1800);
    window.addEventListener("scroll", remember, { passive: true });
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchstart", stop, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(limit);
      stop();
      window.removeEventListener("scroll", remember);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      if (savedPositions.size > 100)
        savedPositions.delete(savedPositions.keys().next().value!);
    };
  }, [key, pathname, navigation, state]);

  return null;
}
