import { useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowDown, ArrowUp, ArrowUpRight, Heart, Copy, Check, X } from "lucide-react";
import { PublicLayout } from "../../prelaunch/PublicLayout";
import { measure } from "../../prelaunch/analyticsRuntime";
import { CampaignArtwork } from "../CampaignArtwork";
import { PartyForm } from "../PartyForm";
import {
  parties,
  filterParties,
  eventUrl,
  dates,
  useLocalTime,
  when,
  dateAndTime,
  priceLabel,
} from "./program";
import { GuideMap } from "./GuideMap";
import groupPhoto from "./navidad-grupo.jpg";
import orgPhoto from "./fuegos.jpg";
import "../campaign.css";
import "../../halloweenPost/halloween-post.css";
import "../../halloweenPost/halloween-ui.css";
import "./guide.css";
import "./cover.css";
const KEY = "tairet:fin-2026:guardadas";
function readSaved() {
  try {
    const values = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(values)
      ? [...new Set<string>(values.filter((v) => typeof v === "string"))].slice(0, 30)
      : [];
  } catch {
    return [];
  }
}

export default function YearEndGuide() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const query = params.get("q") || "";
  const date = dates.find((d) => d.id === params.get("fecha"))?.id || "";
  const change = (q: string, day: string) => {
    const next = new URLSearchParams(params);
    if (q) next.set("q", q);
    else next.delete("q");
    if (day) next.set("fecha", day);
    else next.delete("fecha");
    setParams(next, { replace: true, preventScrollReset: true });
  };
  const now = useLocalTime();
  const proposal = useRef<HTMLDialogElement>(null);
  function form(placement: "header" | "intro") {
    const modal = proposal.current;
    if (!modal || modal.open) return;
    modal.showModal();
    measure({ name: "convocation_open", flow: "fin_de_ano_2026", placement });
    modal.scrollTop = 0;
    modal.querySelector<HTMLElement>(".party-step:not([hidden]) h3")?.focus();
  }
  function scrollCatalog() {
    document
      .getElementById("hw-catalog")
      ?.scrollIntoView({
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
  }
  const [favorites, setFavorites] = useState(readSaved);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [share, setShare] = useState(""),
    [notice, setNotice] = useState("");
  const field = useRef<HTMLInputElement>(null),
    savedDialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const saved = useMemo(() => favorites.filter((id) => parties.some((p) => p.id === id)), [favorites]);
  const collection = saved.flatMap((id) => parties.filter((p) => p.id === id));
  const plan = collection.filter((p) => !excluded.includes(p.id));
  const filtered = useMemo(() => filterParties(query, date), [query, date]);
  const summary = [dates.find((t) => t.id === date)?.label || "Todas las fechas", query.trim()]
    .filter(Boolean)
    .join(" · ");
  const clearPlan = () => {
    setNotice("");
    setShare("");
  };
  function openSaved() {
    clearPlan();
    opener.current = document.activeElement as HTMLElement;
    savedDialog.current?.showModal();
  }
  function toggleFavorite(id: string) {
    const next = saved.includes(id) ? saved.filter((x) => x !== id) : [...saved, id];
    clearPlan();
    setFavorites(next);
    setExcluded((old) => old.filter((x) => x !== id));
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      setNotice("Favoritos guardados solo para esta visita.");
    }
  }
  async function copySelection() {
    const text = [
      "TAIRET · Fin de Año 2026",
      ...plan.map((p) => [dateAndTime(p), p.title, p.city, location.origin + eventUrl(p)].join(" · ")),
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setNotice("Plan copiado.");
      setShare("");
    } catch {
      setShare(text);
      setNotice("Seleccioná el texto para copiar tu plan.");
    }
  }
  const n = saved.length;

  function reset() {
    change("", "");
    field.current?.focus({ preventScroll: true });
  }
  const fan = n
    ? collection.slice(-3)
    : parties.filter((p) => ["liv-xmas", "la-dulceria-xmas", "wynwood-starlight"].includes(p.slug));
  return (
    <PublicLayout page="fin-de-ano" title="Guía de Fin de Año 2026" onOpenParty={() => form("header")}>
      <div className="year-guide" data-art="party" data-finish="luz" data-hero-brief="portada">
        <div className="ny-campaign">
          <section
            className="ny-hero ny-hero-artwork"
            data-ny-layout="01"
            aria-label="Guía de fiestas de Fin de Año 2026"
          >
            <div className="ny-lights" aria-hidden="true" />
            <div className="ny-hero-inner ny-art-inner">
              <h1 className="ny-art-sr">TAIRET · Fin de Año 2026</h1>
              <figure className="ny-art-frame" aria-hidden="true">
                <CampaignArtwork />
              </figure>
              <div className="ny-art-copy">
                <div className="ny-art-location">
                  <span>Navidad</span>
                  <span aria-hidden="true">✦</span>
                  <span>Año Nuevo</span>
                  <span aria-hidden="true">✦</span>
                  <span>Paraguay</span>
                </div>
                <div className="guide-actions">
                  <button className="gold" onClick={() => scrollCatalog()}>
                    Encontrá tu fiesta
                    <ArrowDown size={17} />
                  </button>
                  <button onClick={openSaved}>
                    <Heart size={17} />
                    Mis fiestas
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>

        <div className="hw-page">
          <section className="hw-catalog" id="hw-catalog">
            <div className="hw-shell">
              <header className="hw-section-head">
                <h2>Todas las fiestas</h2>
                <span aria-live="polite" className="hw-catalog-count" id="hw-result-count">
                  {filtered.length} {filtered.length === 1 ? "fiesta" : "fiestas"}
                </span>
              </header>
              <div className="hw-tools">
                <label className="hw-search">
                  <svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
                    <circle cx="10.5" cy="10.5" r="7"></circle>
                    <path d="m16 16 5 5"></path>
                  </svg>
                  <input
                    aria-label="Buscar fiestas"
                    id="hw-query"
                    placeholder="Fiesta, ciudad o música"
                    type="search"
                    ref={field}
                    autoComplete="off"
                    value={query}
                    onChange={(e) => change(e.target.value, date)}
                  />
                </label>
              </div>
              <div aria-label="Fechas disponibles" role="group" className="hw-dates" id="hw-dates">
                {dates.map((o) => (
                  <button
                    key={o.id}
                    data-hw-date={o.id || "all"}
                    type="button"
                    aria-pressed={date === o.id}
                    onClick={() => change(query, o.id)}
                  >
                    {o.id ? (
                      o.label
                    ) : (
                      <>
                        <span>Todas</span>
                        <span className="date-long"> las fechas</span>
                      </>
                    )}
                  </button>
                ))}
              </div>
              <div className="hw-grid" id="hw-grid">
                {filtered.map((p) => {
                  const id = p.id,
                    liked = saved.includes(id);
                  return (
                    <article className="hw-event" key={id} data-event-id={p.slug}>
                      <Link className="hw-card-link" to={eventUrl(p)} state={{ fromGuide: true }}>
                        <div className="hw-event-art">
                          <img src={p.art} alt="" loading="lazy" decoding="async" />
                          <h3 className="hw-flyer-title" data-long={p.title.length > 18 || undefined}>
                            {p.title}
                            <small>
                              <time dateTime={p.date}>{when(p)}</time>
                              <span className="flyer54-sep" aria-hidden="true">
                                ·
                              </span>
                              <span className="flyer54-genre">{p.place}</span>
                            </small>
                          </h3>
                          <span className="card-direction" aria-hidden="true">
                            <ArrowUpRight className="icon" />
                          </span>
                        </div>
                        <div className="hw-event-body">
                          <div className="hw-event-meta">
                            <span>{[p.start, p.age && "+" + p.age].filter(Boolean).join(" · ")}</span>
                            <span className="hw-price">{priceLabel(p, now)}</span>
                          </div>
                        </div>
                      </Link>
                      <button
                        className="hw-save"
                        type="button"
                        aria-label={(liked ? "Quitar " : "Guardar ") + p.title}
                        data-hw-save={p.slug}
                        aria-pressed={liked}
                        onClick={() => toggleFavorite(id)}
                      >
                        <Heart className="icon" />
                      </button>
                    </article>
                  );
                })}
              </div>
              <div className="hw-empty" hidden={filtered.length !== 0} id="hw-empty">
                <svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
                  <circle cx="10.5" cy="10.5" r="7"></circle>
                  <path d="m16 16 5 5"></path>
                </svg>
                <h3>No encontramos ese plan.</h3>
                <p>Probá otra fecha o buscá por ciudad.</p>
                <button className="hw-btn" onClick={reset} type="button">
                  Ver todas las fiestas
                </button>
              </div>
            </div>
          </section>
          <section aria-labelledby="group-title" className="hw-group">
            <img
              className="section-scene-photo"
              src={groupPhoto}
              alt=""
              aria-hidden="true"
              loading="lazy"
              decoding="async"
            />
            <div className="hw-shell group-inner">
              <div className="group-copy">
                <h2 id="group-title">
                  <span>Tu grupo.</span>
                  <span>Tus finalistas.</span>
                </h2>
                <p>Guardá las fiestas que te interesan y compartí la selección con tu gente.</p>
              </div>
              <div
                aria-hidden="true"
                aria-label="Vista de los carteles de tu selección"
                className="group-fan"
                id="group-fan"
                role="img"
              >
                {fan.map((p) => (
                  <div key={p.slug} className="fan-poster">
                    <img src={p.art} alt="" loading="lazy" decoding="async" />
                    <strong>{p.title}</strong>
                    <small>
                      {when(p)} · {p.city}
                    </small>
                  </div>
                ))}
              </div>
              <button
                className="collection54 group-action54"
                id="hp-saved"
                onClick={openSaved}
                type="button"
              >
                <svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
                  <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"></path>
                </svg>
                <span>Mis fiestas</span>
                <span className="saved-count54" data-hw-saved-count="">
                  {n || ""}
                </span>
              </button>
            </div>
          </section>
          <section className="hp bridge">
            <GuideMap
              parties={filtered}
              saved={saved}
              now={now}
              onFavorite={toggleFavorite}
              summary={summary}
            />
            <dialog
              ref={savedDialog}
              className="hp-dialog hp-saved-dialog"
              aria-labelledby="hp-saved-title"
              onClose={() => opener.current?.focus({ preventScroll: true })}
              onClick={(e) => {
                if (e.target === e.currentTarget) e.currentTarget.close();
              }}
            >
              <div className="hp-dialog-header">
                <h2 id="hp-saved-title">Mis fiestas{n ? " · " + n : ""}</h2>
                <p>Elegí tus favoritas y pasá el plan al grupo.</p>
                <button
                  className="hp-close"
                  aria-label="Cerrar Mis fiestas"
                  onClick={() => savedDialog.current?.close()}
                >
                  <X size={20} />
                </button>
              </div>
              <div className="hp-dialog-body">
                {n ? (
                  <>
                    <p className="hp-kicker">Tu selección</p>
                    <p role="status">
                      {plan.length === 1 ? "1 fiesta seleccionada" : plan.length + " fiestas seleccionadas"}
                    </p>
                    <div className="hp-saved-list">
                      {collection.map((p) => {
                        const id = p.id;
                        return (
                          <article className="hp-saved-item" key={id}>
                            <img src={p.art} alt="" />
                            <div>
                              <button
                                className="hp-saved-title"
                                onClick={() => {
                                  savedDialog.current?.close();
                                  navigate(eventUrl(p), { state: { fromGuide: true } });
                                }}
                              >
                                {p.title}
                              </button>
                              <p>
                                {when(p)} · {p.place}
                              </p>
                              <label className="hp-checkbox">
                                <input
                                  type="checkbox"
                                  checked={!excluded.includes(id)}
                                  onChange={() => {
                                    clearPlan();
                                    setExcluded((prev) =>
                                      prev.includes(id) ? prev.filter((k) => k !== id) : [...prev, id],
                                    );
                                  }}
                                />
                                Incluir en el plan
                              </label>
                            </div>
                            <button
                              type="button"
                              aria-label={"Quitar " + p.title + " de Mis fiestas"}
                              onClick={() => toggleFavorite(id)}
                            >
                              <X size={18} />
                            </button>
                          </article>
                        );
                      })}
                    </div>
                    <button
                      className="hp-button hp-share-selection"
                      disabled={!plan.length}
                      onClick={copySelection}
                    >
                      {notice === "Plan copiado." ? <Check size={16} /> : <Copy size={16} />}Copiar plan
                    </button>
                    {share && (
                      <label>
                        Tu plan
                        <textarea
                          rows={5}
                          aria-label="Texto del plan"
                          readOnly
                          value={share}
                          onFocus={(e) => e.target.select()}
                        />
                      </label>
                    )}
                    {notice && <p role="status">{notice}</p>}
                  </>
                ) : (
                  <div className="hp-empty">
                    <h3>Guardá tus favoritas</h3>
                    <p>Tocá el corazón de una fiesta para encontrarla acá.</p>
                    <button
                      className="hp-button"
                      onClick={() => {
                        savedDialog.current?.close();
                        document.getElementById("hw-catalog")?.scrollIntoView();
                      }}
                    >
                      Explorar fiestas
                    </button>
                  </div>
                )}
              </div>
            </dialog>
          </section>
          <section className="brief-organizer" id="organizer54" aria-labelledby="org54-title">
            <img className="brief-org-photo" src={orgPhoto} alt="" loading="lazy" decoding="async" />
            <div className="hw-shell brief-org-layout">
              <div className="brief-org-copy">
                <h2 id="org54-title">Tu fiesta tiene que estar acá.</h2>
                <p>
                  Compartí los datos de tu fiesta de Navidad o Año Nuevo para que podamos sumarla a la guía.
                </p>
              </div>
              <div className="brief-org-action">
                <button type="button" className="brief-primary" onClick={() => form("intro")}>
                  <span>Sumar mi fiesta</span>
                  <span className="brief-circle" aria-hidden="true">
                    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M6 18 18 6M6 6h12v12" />
                    </svg>
                  </span>
                </button>
                <span className="brief-org-note">
                  Podés enviarla aunque todavía no hayas publicado el anuncio.
                </span>
              </div>
            </div>
          </section>
          <section aria-label="Sobre esta guía" className="hw-faq hw-shell">
            <details>
              <summary>¿Dónde compro las entradas?</summary>
              <p>
                Consultá con el organizador de cada fiesta dónde comprar las entradas y si hay venta en
                puerta.
              </p>
            </details>
            <details>
              <summary>¿Cómo uso «Mis fiestas»?</summary>
              <p>
                Guardá tus favoritas con el corazón y compartí la selección con tu grupo. Los guardados se
                conservan en este navegador. Guardar una fiesta no reserva entradas.
              </p>
            </details>
            <details>
              <summary>¿Cómo sumo mi fiesta?</summary>
              <p>
                Completá «Sumar mi fiesta» con la información del evento. Podés revisar tu propuesta antes
                de compartirla con TAIRET. La publicación queda sujeta a revisión.
              </p>
            </details>
          </section>
        </div>
        <footer className="guide-end">
          <div>
            <b>TAIRET</b>
            <span>Fin de Año 2026</span>
          </div>
          <button
            type="button"
            onClick={() =>
              window.scrollTo({
                top: 0,
                behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "instant" : "smooth",
              })
            }
          >
            Volver arriba <ArrowUp size={15} />
          </button>
        </footer>
        <div className="ny-campaign">
          <PartyForm dialog={proposal} />
        </div>
      </div>
    </PublicLayout>
  );
}
