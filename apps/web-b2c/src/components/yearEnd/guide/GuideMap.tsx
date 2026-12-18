import { lazy, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, ArrowUpRight, Heart, Maximize, X } from "lucide-react";
import { eventUrl, dateAndTime, priceLabel, type Holiday } from "./program";
import { LazySection } from "../../layout/LazySection";
import type { SavedCamera } from "../../discovery/useMapCamera";

// Keep map code off the guide's initial loading path.
const GuideAtlas = lazy(() => import("./GuideAtlas").then(({ GuideAtlas }) => ({ default: GuideAtlas })));

export function GuideMap({
  parties,
  saved,
  now,
  onFavorite,
  summary,
}: {
  parties: Holiday[];
  saved: string[];
  now: string;
  onFavorite: (id: string) => void;
  summary: string;
}) {
  const [favoritesOnly, setFavoritesOnly] = useState(false),
    [selectedId, setSelectedId] = useState(""),
    [expanded, setExpanded] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null),
    opener = useRef<HTMLButtonElement>(null);
  const cameraMemory = useRef<SavedCamera>(null);
  const visible = useMemo(
    () => (favoritesOnly ? parties.filter((e) => saved.includes(e.id)) : parties),
    [parties, favoritesOnly, saved],
  );
  const selected = visible.find((e) => e.id === selectedId) ?? visible[0];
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
        <div className="hp-map-tabs" role="group" aria-label="Fiestas en el mapa">
          <button aria-pressed={!favoritesOnly} onClick={() => setFavoritesOnly(false)}>
            Todas
          </button>
          <button aria-pressed={favoritesOnly} onClick={() => setFavoritesOnly(true)}>
            Mis fiestas
          </button>
        </div>
        <div className="hp-map-summary">
          <span>{summary}</span>
          <small role="status">
            {visible.length} {visible.length === 1 ? "fiesta en el mapa" : "fiestas en el mapa"}
          </small>
        </div>
      </div>
      {selected ? (
        <div className="hp-map-layout">
          <LazySection
            pending={<div className="guide-map dis-map-empty" role="status">Cargando mapa…</div>}
            unavailable={<div className="guide-map dis-map-empty" role="status">No se pudo cargar el mapa.</div>}
          >
            <GuideAtlas
              key={visible.map((e) => e.id).join()}
              memory={cameraMemory}
              events={visible}
              selected={selected}
              onSelect={setSelectedId}
            />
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
            <img className="hp-map-poster" src={selected.art} alt="" loading="lazy" />
            <h3>{selected.title}</h3>
            <p className="hp-map-date">{dateAndTime(selected)}</p>
            <p>
              {selected.place} · {selected.city}
            </p>
            <strong className="hp-map-price">{priceLabel(selected, now)}</strong>
            <div className="hp-map-actions">
              <Link to={eventUrl(selected)} state={{ fromGuide: true }} onClick={() => setExpanded(false)}>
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
          <h3>
            {favoritesOnly
              ? "No hay favoritas con ubicación para estos filtros."
              : "No hay ubicaciones confirmadas para estos filtros."}
          </h3>
          <p>
            {favoritesOnly
              ? "Guardá una fiesta con el corazón o elegí Todas."
              : "Las fiestas con ubicación confirmada aparecerán acá."}
          </p>
        </div>
      )}
    </div>
  );
  return (
    <section className="hp-map-section hp-shell" aria-labelledby="hp-map-title">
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
