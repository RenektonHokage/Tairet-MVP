import { useLayoutEffect, useRef, useState } from "react";

const PIXELS_PER_SECOND = 28;
const RELEASE_DELAY_MS = 450;

export function usePromoMarquee(revision: string) {
  const rail = useRef<HTMLDivElement>(null);
  const [copies, setCopies] = useState(0);
  const refresh = useRef<() => void>();
  const hasPromos = Boolean(revision);

  useLayoutEffect(() => {
    const el = rail.current;
    if (!el || !hasPromos) {
      setCopies(0);
      return;
    }
    const track = el;
    let cards: HTMLAnchorElement[] = [];
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const mouse = matchMedia("(hover: hover) and (pointer: fine)");
    let cycle = 0,
      position = 0,
      speed = 0,
      frame = 0,
      last = 0;
    let visible = false,
      hover = mouse.matches && track.matches(":hover"),
      pointerDown = false,
      touching = false,
      settling = false;
    let idleTimer: number | undefined;
    let drag: { id: number; x: number; y: number; left: number } | undefined;
    let suppressClick = false;
    const events = new AbortController();
    const options = { signal: events.signal };
    const passive = { ...options, passive: true };

    function stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
      speed = 0;
    }
    function advance(time: number) {
      if (last) {
        const elapsed = Math.min(time - last, 50);
        const targetSpeed = hover ? PIXELS_PER_SECOND * 0.5 : PIXELS_PER_SECOND;
        speed += (targetSpeed - speed) * (1 - Math.exp(-elapsed / 170));
        position = (position + (elapsed * speed) / 1000) % cycle;
        track.scrollLeft = position;
      }
      last = time;
      frame = requestAnimationFrame(advance);
    }
    function sync() {
      if (
        events.signal.aborted ||
        !visible ||
        !cycle ||
        motion.matches ||
        document.hidden ||
        pointerDown ||
        touching ||
        settling ||
        track.contains(document.activeElement)
      ) {
        stop();
      } else if (!frame) {
        position = Math.max(0, track.scrollLeft) % cycle;
        frame = requestAnimationFrame(advance);
      }
    }
    function measure() {
      if (events.signal.aborted) return;
      stop();
      cards = Array.from(track.querySelectorAll<HTMLAnchorElement>(":scope > a:not([data-promo-copy])"));
      if (cards.length < 2) {
        cycle = 0;
        track.removeAttribute("data-marquee");
        setCopies(0);
        return;
      }
      const first = cards[0].getBoundingClientRect();
      const lastCard = cards[cards.length - 1].getBoundingClientRect();
      const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      cycle = lastCard.right - first.left + gap;
      const step = first.width + gap;
      const repeat =
        !motion.matches && cycle > 0 && step > 0
          ? Math.ceil((track.clientWidth + gap) / step)
          : 0;
      // Only repeat enough of the sequence to fill the viewport at the wrap.
      track.toggleAttribute("data-marquee", repeat > 0);
      if (cycle > 0) track.scrollLeft = Math.max(0, track.scrollLeft) % cycle;
      setCopies(repeat);
      sync();
    }
    function waitForInput() {
      settling = true;
      stop();
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        settling = false;
        sync();
      }, RELEASE_DELAY_MS);
    }

    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    const size = new ResizeObserver(measure);
    refresh.current = measure;
    size.observe(track);
    visibility.observe(track);
    motion.addEventListener("change", measure, options);
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) {
          clearDrag();
          pointerDown = touching = settling = false;
          window.clearTimeout(idleTimer);
        }
        hover = mouse.matches && track.matches(":hover");
        sync();
      },
      options,
    );
    track.addEventListener(
      "pointerenter",
      (event) => {
        hover = mouse.matches && event.pointerType === "mouse";
        sync();
      },
      options,
    );
    track.addEventListener(
      "pointerleave",
      () => {
        hover = false;
        sync();
      },
      options,
    );
    function clearDrag() {
      if (drag && track.hasPointerCapture(drag.id))
        track.releasePointerCapture(drag.id);
      drag = undefined;
      track.removeAttribute("data-dragging");
    }
    function release(event?: PointerEvent) {
      if (event && drag && event.pointerId !== drag.id) return;
      clearDrag();
      if (pointerDown) {
        pointerDown = false;
        waitForInput();
      }
    }
    track.addEventListener(
      "pointerdown",
      (event) => {
        if (!event.isPrimary || event.button !== 0) return;
        suppressClick = false;
        if (cards.length < 2) return;
        pointerDown = true;
        stop();
        if (
          event.pointerType === "mouse" &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey &&
          !event.altKey
        ) {
          drag = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            left: track.scrollLeft,
          };
        }
      },
      passive,
    );
    window.addEventListener(
      "pointermove",
      (event) => {
        if (!drag || event.pointerId !== drag.id) return;
        if (!(event.buttons & 1)) {
          release(event);
          return;
        }
        const dx = event.clientX - drag.x;
        if (!suppressClick) {
          if (
            Math.abs(dx) < 5 ||
            Math.abs(dx) < Math.abs(event.clientY - drag.y)
          )
            return;
          suppressClick = true;
          track.setPointerCapture(event.pointerId);
          track.setAttribute("data-dragging", "");
          const focused = document.activeElement;
          if (focused instanceof HTMLElement && track.contains(focused))
            focused.blur();
        }
        const left = drag.left - dx;
        track.scrollLeft =
          !motion.matches && cycle ? ((left % cycle) + cycle) % cycle : left;
      },
      passive,
    );
    track.addEventListener(
      "dragstart",
      (event) => {
        if (drag) event.preventDefault();
      },
      options,
    );
    track.addEventListener(
      "click",
      (event) => {
        if (suppressClick && event.detail > 0) {
          event.preventDefault();
          event.stopImmediatePropagation();
          suppressClick = false;
        }
      },
      { ...options, capture: true },
    );
    window.addEventListener("pointerup", release, passive);
    window.addEventListener("pointercancel", release, passive);
    window.addEventListener("blur", () => release(), options);
    const touch = (event: TouchEvent) => {
      touching = event.touches.length > 0;
      if (touching) stop();
      else waitForInput();
    };
    track.addEventListener("touchstart", touch, passive);
    track.addEventListener("touchend", touch, passive);
    track.addEventListener("touchcancel", touch, passive);
    track.addEventListener("wheel", waitForInput, passive);
    track.addEventListener(
      "scroll",
      () => {
        if (settling) waitForInput();
      },
      passive,
    );
    track.addEventListener(
      "focusin",
      (event) => {
        // A pointer or assistive API can focus a non-tabbable visual repeat.
        // Keep focus on its one accessible link without moving the card under the pointer.
        const copy =
          event.target instanceof Element
            ? event.target.closest<HTMLElement>("[data-promo-copy]")
            : null;
        if (copy)
          cards[Number(copy.dataset.promoCopy)]?.focus({ preventScroll: true });
        sync();
      },
      options,
    );
    track.addEventListener(
      "focusout",
      () =>
        queueMicrotask(() => {
          if (!events.signal.aborted) sync();
        }),
      options,
    );
    track.addEventListener(
      "keydown",
      (event) => {
        const current = cards.indexOf(
          document.activeElement as HTMLAnchorElement,
        );
        if (current < 0 || cards.length < 2) return;
        let next: number;
        switch (event.key) {
          case "ArrowLeft":
            next = (current - 1 + cards.length) % cards.length;
            break;
          case "ArrowRight":
            next = (current + 1) % cards.length;
            break;
          case "Home":
            next = 0;
            break;
          case "End":
            next = cards.length - 1;
            break;
          default:
            return;
        }
        event.preventDefault();
        cards[next].focus({ preventScroll: true });
        track.scrollTo({
          left:
            cards[next].getBoundingClientRect().left -
            cards[0].getBoundingClientRect().left,
          behavior: motion.matches ? "instant" : "smooth",
        });
      },
      options,
    );
    return () => {
      refresh.current = undefined;
      stop();
      window.clearTimeout(idleTimer);
      events.abort();
      size.disconnect();
      visibility.disconnect();
      track.removeAttribute("data-marquee");
      clearDrag();
    };
  }, [hasPromos]);
  // Remeasure new promotions without interrupting a drag on the existing rail.
  useLayoutEffect(() => refresh.current?.(), [revision]);
  return { rail, copies };
}
