import { lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, ArrowUpRight, Heart, Maximize, X } from "lucide-react";
import { dateAndTime, eventUrl, finished, mapFilterForDate, mapFilters, mapParties, priceLabel } from "./program";
import { LazySection } from "../../layout/LazySection";
import { flyerPreviews, retryFlyer } from "./flyerPreviews";
import { measureParty } from "../../prelaunch/analyticsRuntime";
import type { SavedCamera } from "../../discovery/useMapCamera";
import { readGuideReturn, saveGuideReturn } from "./guideReturn";

// Keep map code off the guide's initial loading path.
const GuideAtlas = lazy(() => import("./GuideAtlas").then(({ GuideAtlas }) => ({ default: GuideAtlas })));

export function GuideMap({
  date,
  query,
  saved,
  now,
  temporary,
  onFavorite,
}: {
  date: string;
  query: string;
  saved: string[];
  now: string;
  temporary: boolean;
  onFavorite: (id: string) => void;
}) {
  // Start with the catalog's date. Changing tabs here must not resize the list above the map.
  const [resume] = useState(() => readGuideReturn(window.history.state, query, date));
  useLayoutEffect(() => {
    // Returning from a later catalog card must not reopen an old map dialog.
    if (window.history.state?.tairetGuideMap) saveGuideReturn(null);
  }, []);
  const [filter, setFilter] = useState(resume?.filter ?? mapFilterForDate(date)),
    [selectedId, setSelectedId] = useState(resume?.selectedId ?? ""),
    [expanded, setExpanded] = useState(resume?.expanded ?? false);
  const dialog = useRef<HTMLDialogElement>(null),
    opener = useRef<HTMLButtonElement>(null);
  const cameraMemory = useRef<SavedCamera>(resume?.camera ?? null);
  const section = useRef<HTMLElement>(null);
  const [nearMap, setNearMap] = useState(!!resume);
  useEffect(() => {
    if (nearMap) return;
    const trigger = section.current;
    if (!trigger || !window.IntersectionObserver) {
      setNearMap(true);
      return;
    }
    // The catalog can span several screens. Load the camera before the
    // canvas comes into view, then keep it mounted when scrolling back.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setNearMap(true);
    }, { rootMargin: "640px" });
    observer.observe(trigger);
    return () => observer.disconnect();
  }, [nearMap]);
  const visible = useMemo(() => mapParties(query, filter, date), [query, filter, date]);
  const selected = visible.find((e) => e.id === selectedId) ?? visible.find(e => !finished(e, now)) ?? visible[0];
  const index = selected ? visible.indexOf(selected) : -1;
  useEffect(() => {
    if (!expanded) return;
    const node = dialog.current,
      trigger = opener.current,
      overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    node?.showModal();
    return () => {
      node?.close();
      document.documentElement.style.overflow = overflow;
      trigger?.focus({ preventScroll: true });
    };
  }, [expanded]);
  const panel = (
    <div className="hp-map-panel">
      <div className="hp-map-toolbar">
        {mapFilters.length > 2 ? <div className="hp-map-tabs" role="group" aria-label="Fiestas en el mapa">
          {mapFilters.map(option => (
            <button key={option} type="button" aria-pressed={filter === option}
              onClick={() => {
                if (option === filter) return;
                cameraMemory.current = null;
                setFilter(option);
              }}>
              {option}
            </button>
          ))}
        </div> : <span>{mapFilters[1]}</span>}
        <div className="hp-map-summary">
          {query.trim() && <span title={query.trim()}>{query.trim()}</span>}
          {expanded && temporary && <small role="alert">Favoritos solo durante esta visita.</small>}
          <small role="status">
            {visible.length} {visible.length === 1 ? "fiesta" : "fiestas"}<span> en el mapa</span>
          </small>
        </div>
      </div>
      {selected ? (
        <div className="hp-map-layout">
          <LazySection
            pending={<div className="guide-map dis-map-empty" role="status">Cargando mapa…</div>}
            unavailable={<div className="guide-map dis-map-empty" role="status">No se pudo cargar el mapa.</div>}
          >
            {nearMap || expanded ? <GuideAtlas
              memory={cameraMemory}
              events={visible}
              selected={selected}
              onSelect={setSelectedId}
            /> : <div className="guide-map dis-map-empty" aria-hidden="true" />}
          </LazySection>
          <aside className="hp-map-detail" aria-label="Fiesta seleccionada">
            <div className="hp-map-detail-head">
              <span>FIESTA SELECCIONADA</span>
              <span>
                {index + 1} / {visible.length}
              </span>
              <button
                aria-label="Fiesta anterior"
                disabled={visible.length < 2}
                onClick={() => setSelectedId(visible[(index + visible.length - 1) % visible.length].id)}
              >
                <ArrowLeft size={15} />
              </button>
              <button
                aria-label="Fiesta siguiente"
                disabled={visible.length < 2}
                onClick={() => setSelectedId(visible[(index + 1) % visible.length].id)}
              >
                <ArrowRight size={15} />
              </button>
            </div>
            <div className="hp-map-info" aria-live="polite" aria-atomic="true">
              <img className="hp-map-poster" loading="lazy" decoding="async" sizes="280px" onError={retryFlyer}
                srcSet={flyerPreviews[selected.art]} src={selected.art} alt="" />
              <h3>{selected.title}</h3>
              <p className="hp-map-date">{dateAndTime(selected)}</p>
              <p>{selected.place} · {selected.city}</p>
              <strong className="hp-map-price">{priceLabel(selected, now)}</strong>
            </div>
            <div className="hp-map-actions">
              <Link
                to={eventUrl(selected)}
                state={{ fromGuide: true }}
                onClick={event => {
                  measureParty("party_guide_click", selected.slug);
                  if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  saveGuideReturn({ filter, selectedId: selected.id, expanded, camera: cameraMemory.current });
                }}
              >
                Abrir ficha <ArrowUpRight size={16} />
              </Link>
              <button
                aria-label={`${saved.includes(selected.id) ? "Quitar de" : "Guardar en"} Mis fiestas desde el mapa`}
                aria-pressed={saved.includes(selected.id)}
                onClick={() => onFavorite(selected.id)}
              >
                <Heart size={20} fill={saved.includes(selected.id) ? "currentColor" : "none"} />
              </button>
            </div>
          </aside>
        </div>
      ) : (
        <div className="hp-map-empty" role="status">
          <h3>No hay fiestas para estos filtros.</h3>
            <p>{filter === "Todas" || mapFilters.length <= 2 ? "Probá otra búsqueda." : "Elegí Todas o probá otra búsqueda."}</p>
        </div>
      )}
    </div>
  );
  return (
    <section ref={section} className="hp-map-section hp-shell" aria-labelledby="hp-map-title">
      <header className="hp-map-heading">
        <div>
          <h2 id="hp-map-title">¿Dónde pasa la noche?</h2>
          <p>Las mismas fiestas. Otra forma de elegir.</p>
        </div>
        <button ref={opener} onClick={() => setExpanded(true)} aria-haspopup="dialog">
          <Maximize size={16} />
          Ampliar mapa
        </button>
      </header>
      {!expanded && panel}
      <dialog
        ref={dialog}
        className="hp-map-dialog"
        aria-labelledby="hp-expanded-map-title"
        onCancel={() => setExpanded(false)}
        onClose={() => setExpanded(false)}
      >
        <header>
          <h2 id="hp-expanded-map-title">Mapa de las fiestas</h2>
          <button aria-label="Cerrar mapa ampliado" onClick={() => setExpanded(false)}>
            <X size={21} />
          </button>
        </header>
        {expanded && panel}
      </dialog>
    </section>
  );
}
