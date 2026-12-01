import { Info } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

export function CreditLinks() {
  return (
    <>
      <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">
        OpenFreeMap
      </a>
      {" · © "}
      <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">
        OpenMapTiles
      </a>
      {" · Datos de "}
      <a
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
      >
        OpenStreetMap
      </a>
    </>
  );
}

export function MapCredits({ ready }: { ready: boolean }) {
  const [mode, setMode] = useState<"initial" | "open" | "closed">("initial");
  const element = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    const host = element.current;
    if (!host || !ready || mode !== "initial") return;
    let visible = false;
    let timer: number | undefined;
    function schedule() {
      window.clearTimeout(timer);
      if (visible && !document.hidden)
        timer = window.setTimeout(() => setMode("closed"), 5500);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      schedule();
    });
    observer.observe(host);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [ready, mode]);

  useEffect(() => {
    const host = element.current;
    const map = host?.closest(".dis-map-surface");
    if (!host || !map || mode === "closed") return;
    function dismiss(event: Event) {
      if (event.target instanceof Node && !host!.contains(event.target))
        setMode("closed");
    }
    map.addEventListener("pointerdown", dismiss);
    return () => map.removeEventListener("pointerdown", dismiss);
  }, [mode]);

  return (
    <div
      className="dis-map-credits"
      ref={element}
      onKeyDown={(event) => {
        if (event.key === "Escape" && mode !== "closed") {
          event.preventDefault();
          event.stopPropagation();
          setMode("closed");
          trigger.current?.focus();
        }
      }}
    >
      <button
        type="button"
        ref={trigger}
        aria-label="Créditos del mapa"
        aria-controls={id}
        aria-expanded={mode !== "closed"}
        onClick={() => setMode(mode === "closed" ? "open" : "closed")}
      >
        <Info size={16} aria-hidden="true" />
      </button>
      <small
        id={id}
        className="dis-attribution"
        hidden={mode === "closed"}
        onFocus={() => setMode("open")}
      >
        <CreditLinks />
      </small>
    </div>
  );
}
