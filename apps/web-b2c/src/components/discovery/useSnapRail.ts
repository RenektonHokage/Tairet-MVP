import { useLayoutEffect, useRef, useState } from "react";

// Native scrolling and snap points drive both swipe and keyboard navigation.
// Measure actual stops, including the final card when part of the next one peeks in.
export function useSnapRail(count: number, autoplay = false) {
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
    const hover = matchMedia("(hover: hover) and (pointer: fine)");
    let stops: number[] = [],
      index = 0,
      pending: number | null = null,
      frame = 0,
      timer: number | undefined;
    let visible = false,
      touching = false,
      nativeTouch = false,
      over = false;
    function schedule() {
      window.clearTimeout(timer);
      if (
        autoplay &&
        visible &&
        !document.hidden &&
        !motion.matches &&
        !touching &&
        !nativeTouch &&
        !over &&
        !el!.contains(document.activeElement) &&
        stops.length > 1
      ) {
        timer = window.setTimeout(() => go(1, true), 7000);
      }
    }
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
      schedule();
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
      schedule();
    }
    navigate.current = go;
    const events = new AbortController(),
      options = { signal: events.signal };
    const observer = new ResizeObserver(measure);
    const visibility = new IntersectionObserver(
      ([entry]) => {
        visible = entry.intersectionRatio >= 0.3;
        schedule();
      },
      { threshold: [0, 0.3] },
    );
    measure();
    observer.observe(el);
    visibility.observe(el);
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
        const focused = links.findIndex(link => link === document.activeElement);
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
        touching = true;
        schedule();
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
    const syncTouch = (e: TouchEvent) => {
      nativeTouch = e.touches.length > 0;
      schedule();
    };
    for (const type of ["touchstart", "touchend", "touchcancel"] as const)
      el.addEventListener(type, syncTouch, { ...options, passive: true });
    const release = () => {
      if (touching) {
        touching = false;
        schedule();
      }
    };
    window.addEventListener("pointerup", release, options);
    window.addEventListener("pointercancel", release, options);
    el.addEventListener(
      "pointerenter",
      (e) => {
        over = hover.matches && e.pointerType === "mouse";
        schedule();
      },
      options,
    );
    el.addEventListener(
      "pointerleave",
      () => {
        over = false;
        schedule();
      },
      options,
    );
    el.addEventListener("focusin", schedule, options);
    el.addEventListener(
      "focusout",
      () =>
        queueMicrotask(() => {
          if (!events.signal.aborted) schedule();
        }),
      options,
    );
    document.addEventListener("visibilitychange", schedule, options);
    motion.addEventListener("change", schedule, options);
    return () => {
      events.abort();
      observer.disconnect();
      visibility.disconnect();
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      navigate.current = () => {};
    };
  }, [count, autoplay]);
  return {
    rail,
    active,
    overflow,
    go: (index: number) => navigate.current(index),
  };
}
