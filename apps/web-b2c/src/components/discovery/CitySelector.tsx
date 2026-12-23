import { useEffect, useLayoutEffect, useRef } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { categoryName, categoryUrl, type Kind } from "@/lib/publicDiscovery";
import { warmDiscovery } from "@/lib/publicQueryClient";
import "./city-selector.css";

const places = [
  { key: "sanber", path: "/san-bernardino", title: "San Bernardino", text: "SAN BER" },
  { key: "asuncion", path: "/asuncion", title: "Asunción", text: "ASUNCIÓN" },
] as const;

// Clip copies of the full word at glyph boundaries. Each letter keeps the same photo crop.
function Destination({
  place,
  map,
  kind,
  delay,
}: {
  place: (typeof places)[number];
  map: boolean;
  kind: Kind | null;
  delay: number;
}) {
  const ref = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    const link = ref.current!;
    const ink = link.querySelector("strong")!;
    const layer = link.querySelector<HTMLElement>(".split")!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const hover = matchMedia("(min-width:841px) and (any-hover:hover) and (any-pointer:fine)");
    const abort = new AbortController();
    const { signal } = abort;
    let animations: Animation[] = [];
    const clear = () => {
      animations.forEach((a) => a.cancel());
      animations = [];
      ink.style.visibility = "";
      link.style.opacity = "";
      layer.replaceChildren();
    };
    const animate = (entrance: boolean) => {
      if (signal.aborted || animations.length || motion.matches || !link.animate) return;
      const bounds = ink.getBoundingClientRect();
      if (!bounds.width || !ink.firstChild) return;
      const range = new Range();
      const segments: [number, number][] = [];
      for (let i = 0; i < place.text.length; i++) {
        if (place.text[i] === " ") continue;
        range.setStart(ink.firstChild, i);
        range.setEnd(ink.firstChild, i + 1);
        const rect = range.getBoundingClientRect();
        segments.push([
          i ? ((rect.left - bounds.left) / bounds.width) * 100 : 0,
          i + 1 < place.text.length ? ((bounds.right - rect.right) / bounds.width) * 100 : 0,
        ]);
      }
      segments.forEach(([left, right], i) => {
        const letter = document.createElement("span");
        letter.style.clipPath = "inset(0 " + right + "% 0 " + left + "%)";
        letter.append(ink.cloneNode(true));
        layer.append(letter);
        animations.push(
          letter.animate(
            entrance
              ? [
                  { opacity: 0, translate: "0 14%" },
                  { opacity: 1, translate: "0 0" },
                ]
              : [{ translate: "0 0" }, { translate: "0 -5.4%", offset: 0.42 }, { translate: "0 0" }],
            {
              duration: entrance ? 390 : 395,
              delay: entrance ? delay + i * 52 : i * 34,
              fill: "both",
              easing: entrance ? "cubic-bezier(.2,.79,.22,1)" : "ease-in-out",
            },
          ),
        );
      });
      if (entrance)
        animations.push(
          link
            .querySelector(".arrow")!
            .animate({ opacity: [0, 1] }, { delay: delay + 440, duration: 185, fill: "both" }),
        );
      ink.style.visibility = "hidden";
      const current = animations;
      Promise.allSettled(current.map((a) => a.finished)).then(() => {
        if (current === animations) clear();
      });
    };
    link.addEventListener(
      "pointerenter",
      (e) => {
        if (hover.matches && e.pointerType === "mouse") animate(false);
      },
      { signal },
    );
    link.addEventListener(
      "focus",
      () => {
        if (link.matches(":focus-visible")) {
          clear();
          animate(false);
        }
      },
      { signal },
    );
    motion.addEventListener("change", clear, { signal });
    window.addEventListener("resize", clear, { signal });
    let eye: IntersectionObserver | undefined;
    if (!motion.matches && document.fonts && window.IntersectionObserver) {
      link.style.opacity = "0";
      eye = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          eye?.disconnect();
          Promise.race([document.fonts.load("400 72px Anton"), new Promise((r) => setTimeout(r, 400))])
            .catch(() => {})
            .then(() => {
              if (signal.aborted || !link.style.opacity) return;
              link.style.opacity = "";
              animate(true);
            });
        },
        { threshold: 0.15 },
      );
      eye.observe(link);
    }
    return () => {
      abort.abort();
      eye?.disconnect();
      clear();
    };
  }, [place, delay]);
  return (
    <Link
      className="destination"
      ref={ref}
      data-city={place.key}
      aria-label={kind ? "Ver " + categoryName[kind].toLowerCase() + " en " + place.title
        : (map ? "Ver mapa de " : "Ver locales de ") + place.title}
      to={kind ? categoryUrl(kind, place.path) : (map ? "/mapa" : "") + place.path}
    >
      <span className="word">
        <strong>{place.text}</strong>
        <span className="split" aria-hidden="true" />
      </span>
      <ArrowRight className="arrow" aria-hidden="true" />
    </Link>
  );
}

export function CitySelector({ inline = false, map = false }: { inline?: boolean; map?: boolean }) {
  const { search, state } = useLocation();
  const navigate = useNavigate();
  const type = inline || map ? null : new URLSearchParams(search).get("type");
  const kind = type === "bar" || type === "club" ? type : null;
  const canReturn = kind && state?.fromCategory === true && window.history.state?.idx > 0;
  const selector = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = selector.current;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (!node || connection?.saveData || connection?.effectiveType?.includes("2g") || !window.IntersectionObserver) return;
    // Both choices use the same public catalog. Don't compete with the initial home reel.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      warmDiscovery();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    if (kind) selector.current?.focus({ preventScroll: true });
  }, [kind]);
  const choices = (
    <div className={inline ? "choice shell" : "choice"}>
      <div className="names">
        {!inline && <h1 id="question">{kind ? "¿Dónde buscás " + categoryName[kind].toLowerCase() + "?" : "¿Dónde salimos?"}</h1>}
        <Destination place={places[0]} map={map} kind={kind} delay={30} />
        {!inline && (
          <span className="or" aria-hidden="true">
            o
          </span>
        )}
        <Destination place={places[1]} map={map} kind={kind} delay={165} />
      </div>
    </div>
  );
  return inline ? (
    <section ref={selector} id="destinos" tabIndex={-1} className="gateway cinema-gateway" aria-label="Explorá por ciudad">
      {choices}
    </section>
  ) : (
    <main id="selector" ref={selector} tabIndex={-1} data-mobile-navigation="" aria-labelledby="question"
      onKeyDown={event => {
        if (canReturn && event.key === "Escape") {
          event.preventDefault();
          navigate(-1);
        }
      }}>
      {canReturn ? (
        <button type="button" className="pick-home" onClick={() => navigate(-1)}>
          <ArrowLeft className="back-arrow" aria-hidden="true" /> Volver
        </button>
      ) : (
        <Link to="/" className="pick-home" aria-label="Volver al inicio">
          <ArrowLeft className="back-arrow" aria-hidden="true" /> Inicio
        </Link>
      )}
      {choices}
    </main>
  );
}
