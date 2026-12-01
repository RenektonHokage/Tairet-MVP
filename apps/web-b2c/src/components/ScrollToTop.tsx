import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const discovery =
  /^\/(?:$|inicio$|asuncion(?:\/|$)|bares$|discotecas$|explorar$|mapa$|bar\/|club\/)/;

export default function ScrollToTop() {
  const { key, pathname } = useLocation();
  const navigation = useNavigationType();
  const positions = useRef(new Map<string, number>());
  const previousPath = useRef<string>();

  useLayoutEffect(() => {
    const samePage = previousPath.current === pathname;
    previousPath.current = pathname;
    const saved =
      navigation === "POP" && discovery.test(pathname)
        ? positions.current.get(key)
        : undefined;
    const top = saved ?? (samePage ? window.scrollY : 0);
    const remember = () => positions.current.set(key, window.scrollY);
    let observer: ResizeObserver | undefined;
    function restore() {
      window.scrollTo({ top, behavior: "instant" });
      if (Math.abs(window.scrollY - top) < 2) observer?.disconnect();
    }
    // A cached result or a lazy route may not have laid out its cards on the first frame.
    if (saved && document.getElementById("root")) {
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
      if (positions.current.size > 100)
        positions.current.delete(positions.current.keys().next().value!);
    };
  }, [key, pathname, navigation]);

  return null;
}
