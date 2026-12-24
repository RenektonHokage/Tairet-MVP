import { useEffect, useRef } from "react";
import { canMeasurePartyActions, measureParty } from "../../prelaunch/analyticsRuntime";
import { useConsentState } from "../../prelaunch/consent";

// One qualified impression per card per visit. Searching, filtering or scrolling
// back through the grid must not inflate the count.
export function usePartyImpressions(query: string, date: string) {
  const grid = useRef<HTMLDivElement>(null);
  const seen = useRef(new Set<string>());
  const { consent } = useConsentState();

  useEffect(() => {
    const root = grid.current;
    if (!root || !canMeasurePartyActions() || typeof IntersectionObserver !== "function") return;
    const timers = new Map<Element, number>();
    const visible = () => document.visibilityState === "visible" && !document.querySelector("dialog[open]");
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const card = entry.target;
        const slug = card.getAttribute("data-event-id");
        window.clearTimeout(timers.get(card));
        timers.delete(card);
        if (!slug || seen.current.has(slug) || entry.intersectionRatio < 0.5 || !visible()) continue;
        timers.set(card, window.setTimeout(() => {
          timers.delete(card);
          if (!root.contains(card) || !visible() || !canMeasurePartyActions()) return;
          if (measureParty("party_card_view", slug)) {
            seen.current.add(slug);
            observer.unobserve(card);
          }
        }, 1000));
      }
    }, { threshold: 0.5 });

    function pause() {
      observer.disconnect();
      timers.forEach(timer => window.clearTimeout(timer));
      timers.clear();
    }
    function refresh() {
      pause();
      if (visible()) root?.querySelectorAll("[data-event-id]").forEach(card => observer.observe(card));
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    document.addEventListener("toggle", refresh, true);
    document.addEventListener("close", refresh, true);
    return () => {
      pause();
      document.removeEventListener("visibilitychange", refresh);
      document.removeEventListener("toggle", refresh, true);
      document.removeEventListener("close", refresh, true);
    };
  }, [query, date, consent]);
  return grid;
}
