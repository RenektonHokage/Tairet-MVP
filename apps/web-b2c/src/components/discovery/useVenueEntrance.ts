import { useLayoutEffect, useRef, type RefObject } from "react";

// A rail enters as one row. A long grid reveals the newly visible cards a row at a time.
export function useVenueEntrance(
  ref: RefObject<HTMLDivElement>,
  revision: string,
  rail: boolean,
  viewport?: RefObject<HTMLDivElement>,
) {
  const played = useRef(new WeakSet<Element>());
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !revision || !("IntersectionObserver" in window)) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const all = Array.from(root.children).filter(
      (el): el is HTMLElement =>
        el instanceof HTMLElement && el.getAttribute("aria-hidden") !== "true",
    );
    const fresh = all.filter((card) => !played.current.has(card));
    if (!fresh.length) return;
    function show(card: HTMLElement, position: number, animate: boolean) {
      played.current.add(card);
      if (animate) {
        card.style.setProperty(
          "--venue-delay",
          Math.min(position, 3) * 68 + "ms",
        );
        card.dataset.entrance = "entering";
      } else {
        delete card.dataset.entrance;
      }
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entering = entries.filter((entry) => entry.isIntersecting);
        if (!entering.length) return;
        if (rail) {
          fresh.forEach((card, i) => show(card, i, !motion.matches));
          observer.disconnect();
        } else {
          entering.forEach(({ target }, i) => {
            show(target as HTMLElement, i, !motion.matches);
            observer.unobserve(target);
          });
        }
      },
      { threshold: 0.04 },
    );
    const sync = () => {
      if (motion.matches) {
        observer.disconnect();
        fresh.forEach((card) => show(card, 0, false));
        return;
      }
      const waiting = fresh.filter((card) => !played.current.has(card));
      waiting.forEach((card) => {
        card.dataset.entrance = "waiting";
      });
      if (rail && waiting.length) observer.observe(viewport?.current ?? root);
      else waiting.forEach((card) => observer.observe(card));
    };
    const focus = (event: FocusEvent) => {
      const card = (event.target as Element).closest<HTMLElement>(
        "[data-entrance]",
      );
      if (card) {
        show(card, 0, false);
        observer.unobserve(card);
      }
    };
    sync();
    root.addEventListener("focusin", focus);
    motion.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      root.removeEventListener("focusin", focus);
      motion.removeEventListener("change", sync);
      for (const card of fresh) {
        delete card.dataset.entrance;
        card.style.removeProperty("--venue-delay");
      }
    };
  }, [ref, revision, rail, viewport]);
}
