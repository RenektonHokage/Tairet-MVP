import { useLayoutEffect, useRef, useState } from "react";

// Native scrolling and snap points drive both swipe and keyboard navigation.
// Measure actual stops, including the final card when part of the next one peeks in.
export function useSnapRail(count: number) {
  const rail = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0),
    [overflow, setOverflow] = useState(false);
  const navigate = useRef<(index: number, relative?: boolean) => void>(
    () => {},
  );
  useLayoutEffect(() => {
    const el = rail.current;
    if (!el || !count) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let stops: number[] = [],
      index = 0,
      pending: number | null = null,
      frame = 0;
    function sync() {
      frame = 0;
      const left = el!.scrollLeft;
      index = stops.reduce(
        (best, pos, i) =>
          Math.abs(pos - left) < Math.abs(stops[best] - left) ? i : best,
        0,
      );
      if (pending !== null && Math.abs(stops[pending] - left) <= 1)
        pending = null;
      setActive(index);
    }
    function measure() {
      const max = el!.scrollWidth - el!.clientWidth;
      const first = el!.firstElementChild?.getBoundingClientRect().left ?? 0;
      const positions = Array.from(el!.children, (child) =>
        Math.min(max, Math.round(child.getBoundingClientRect().left - first)),
      );
      stops = positions.filter((pos, i) => !i || pos - positions[i - 1] > 1);
      pending = null;
      setOverflow(max > 1);
      sync();
    }
    function go(value: number, relative = false) {
      if (stops.length < 2) return;
      const requested = relative ? (pending ?? index) + value : value;
      const next = ((requested % stops.length) + stops.length) % stops.length;
      pending = next;
      el!.scrollTo({
        left: stops[next],
        behavior: motion.matches ? "instant" : "smooth",
      });
    }
    navigate.current = go;
    const events = new AbortController(),
      options = { signal: events.signal };
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(el);
    el.addEventListener(
      "scroll",
      () => {
        if (!frame) frame = requestAnimationFrame(sync);
      },
      { ...options, passive: true },
    );
    el.addEventListener(
      "keydown",
      (e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        const direction = e.key === "ArrowRight" ? 1 : -1;
        const links = Array.from(el!.children);
        const focused = links.findIndex(
          (link) => link === document.activeElement,
        );
        if (focused >= 0 && links.length > 1) {
          const next = (focused + direction + links.length) % links.length;
          const link = links[next];
          if (link instanceof HTMLAnchorElement) {
            e.preventDefault();
            link.focus({ preventScroll: true });
            go(Math.min(next, stops.length - 1));
          }
        } else if (stops.length > 1) {
          e.preventDefault();
          go(direction, true);
        }
      },
      options,
    );
    el.addEventListener(
      "pointerdown",
      () => {
        pending = null;
      },
      options,
    );
    el.addEventListener(
      "wheel",
      () => {
        pending = null;
      },
      { ...options, passive: true },
    );
    return () => {
      events.abort();
      observer.disconnect();
      cancelAnimationFrame(frame);
      navigate.current = () => {};
    };
  }, [count]);
  return {
    rail,
    active,
    overflow,
    go: (index: number) => navigate.current(index),
  };
}
