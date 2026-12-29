import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, parsePath, useLocation, useSearchParams } from "react-router-dom";
import { guideArchived, publicSeo, siteOrigin } from "../../../lib/publicSeo";
import { ArrowDown, ArrowUp, ArrowUpRight, Heart } from "lucide-react";
import { PublicLayout } from "../../prelaunch/PublicLayout";
import { measure, measureParty } from "../../prelaunch/analyticsRuntime";
import { usePartyImpressions } from "./usePartyImpressions";
import { cardSizes, flyerPreviews, retryFlyer } from "./flyerPreviews";
import { CampaignArtwork, CampaignTagline } from "../CampaignArtwork";
import { prepareGuidePoster } from "../artworkPoster";
import { PartyForm } from "../PartyForm";
import { hasMultipleNights } from "./calendar";
import {
  listedParties,
  mapFilters,
  editorialOrder,
  filterParties,
  eventUrl,
  dates,
  useLocalTime,
  when,
  priceLabel,
} from "./program";
import { GuideMap } from "./GuideMap";
import PartyPlanDialog from "./PartyPlanDialog";
import { FAVORITES_KEY, MAX_FAVORITES, readSharedPlan, validFavorites } from "./partyPlan";
import groupPhoto from "./navidad-grupo.jpg";
import orgPhoto from "./fuegos.jpg";
import "../campaign.css";
import "../../halloweenPost/halloween-post.css";
import "./guide.css";
import "./cover.css";

const multipleNights = hasMultipleNights(listedParties);

function readSaved() {
  try {
    return validFavorites(localStorage.getItem(FAVORITES_KEY));
  } catch {
    return [];
  }
}

export default function YearEndGuide() {
  const [cover] = useState(prepareGuidePoster);
  const [params, setParams] = useSearchParams();
  const { pathname, key } = useLocation();
  const field = useRef<HTMLInputElement>(null);
  const query = params.get("q") || "";
  // A bookmarked date must not silently narrow the list when the selector is hidden.
  const date = multipleNights ? dates.find((d) => d.id === params.get("fecha"))?.id || "" : "";
  // Like the venue catalog, keep typing independent of pending router transitions.
  useLayoutEffect(() => {
    const current = parsePath(window.location.hash.slice(1));
    if (current.pathname === pathname && (new URLSearchParams(current.search).get("q") ?? "") === query
        && field.current && field.current.value !== query) field.current.value = query;
  }, [key, pathname, query]);
  const change = (patch: { q?: string; fecha?: string }) => {
    const current = parsePath(window.location.hash.slice(1));
    if (current.pathname !== pathname) return;
    const next = new URLSearchParams(current.search);
    if (!multipleNights) next.delete("fecha");
    for (const [name, value] of Object.entries(patch)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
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
  const [savedIds, setSaved] = useState(readSaved);
  const saved = savedIds.filter(id => listedParties.some(p => p.id === id));
  const [excluded, setExcluded] = useState(() => saved.slice(MAX_FAVORITES));
  const [dialog, setDialog] = useState<"saved" | "limit" | null>(null);
  const [temporary, setTemporary] = useState(false);
  const sharedPlan = params.get("plan");
  const mode = sharedPlan !== null ? "shared" : dialog;
  const collection = saved.flatMap(id => listedParties.filter(p => p.id === id));
  const filtered = useMemo(() => filterParties(query, date, editorialOrder(now, listedParties)), [query, date, now]);
  const n = saved.length;
  const grid = usePartyImpressions(query, date);

  function openSaved() {
    setDialog("saved");
  }
  function closeSaved() {
    setDialog(null);
    if (sharedPlan !== null) {
      const next = new URLSearchParams(params);
      next.delete("plan");
      setParams(next, { replace: true, preventScrollReset: true });
    }
  }
  function toggleFavorite(id: string) {
    const removing = saved.includes(id);
    if (!removing && n >= MAX_FAVORITES) {
      setDialog("limit");
      return;
    }
    const next = removing ? savedIds.filter(x => x !== id) : [...savedIds, id];
    setSaved(next);
    if (removing) setExcluded(ids => ids.filter(x => x !== id));
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      setTemporary(false);
    } catch {
      setTemporary(true);
      return;
    }
    const party = !removing && listedParties.find(p => p.id === id);
    if (party) measureParty("party_save", party.slug);
  }

  function reset() {
    change({ q: "", fecha: "" });
    field.current?.focus({ preventScroll: true });
  }
  if (guideArchived) {
    const page = publicSeo("/fin-de-ano/guia")!;
    return (
      <PublicLayout page="perfil" title={page.heading}>
        <section className="discovery dis-events">
          <div className="dis-inner">
            <h1>{page.heading}</h1>
            <p>{page.description}</p>
            <Link className="dis-event-back" to="/eventos">Ver eventos <ArrowUpRight size={16} /></Link>
          </div>
        </section>
        {sharedPlan !== null && (
          <PartyPlanDialog entries={readSharedPlan(sharedPlan)} mode="shared" onClose={closeSaved}
            excluded={excluded} onSelection={setExcluded} temporary={false} onRemove={toggleFavorite} />
        )}
      </PublicLayout>
    );
  }
  const fan = n
    ? collection.slice(-3)
    : listedParties.slice(0, 3);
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
              <h1 className="ny-art-sr">{publicSeo("/fin-de-ano/guia")?.heading}</h1>
              <figure className="ny-art-frame" aria-hidden="true">
                <CampaignArtwork cover={cover} />
              </figure>
              <div className="ny-art-copy">
                <CampaignTagline showChristmas={mapFilters.includes("Navidad")} />
                <div className="guide-actions">
                  <button className="gold" type="button" onClick={scrollCatalog}>
                    Encontrá tu fiesta
                    <span className="guide-ticket-stub" aria-hidden="true">
                      <ArrowDown size={18} strokeWidth={2.25} />
                    </span>
                  </button>
                  <button type="button" onClick={openSaved} aria-haspopup="dialog">
                    <Heart size={17} aria-hidden="true" />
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
              <p className="hw-catalog-intro">Dónde salir en Asunción y Luque la noche de Año Nuevo.</p>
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
                    defaultValue={query}
                    onInput={(e) => change({ q: e.currentTarget.value })}
                  />
                </label>
              </div>
              {multipleNights && (
                <div aria-label="Fechas disponibles" role="group" className="hw-dates" id="hw-dates">
                  {dates.map((o) => (
                    <button
                      key={o.id}
                      data-hw-date={o.id || "all"}
                      type="button"
                      aria-pressed={date === o.id}
                      onClick={() => change({ fecha: o.id })}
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
              )}
              <div className="hw-grid" id="hw-grid" ref={grid} itemScope={filtered.length > 0}
                itemType={filtered.length ? "https://schema.org/ItemList" : undefined}>
                {filtered.map((p, index) => {
                  const id = p.id,
                    liked = saved.includes(id);
                  return (
                    <article className="hw-event" key={id} data-event-id={p.slug}
                      itemProp="itemListElement" itemScope itemType="https://schema.org/ListItem">
                      <meta itemProp="position" content={String(index + 1)} />
                      <meta itemProp="url" content={siteOrigin + eventUrl(p)} />
                      <Link className="hw-card-link" to={eventUrl(p)} state={{ fromGuide: true }}
                        onClick={() => measureParty("party_guide_click", p.slug)}>
                        <div className="hw-event-art">
                          {/* Set loading before src so the browser can defer offscreen flyers at mount. */}
                          <img className="hw-poster" loading="lazy" decoding="async" onError={retryFlyer}
                            width={p.width} height={p.height} sizes={cardSizes} srcSet={flyerPreviews[p.art]} src={p.art} alt="" />
                        </div>
                        <div className="hw-event-body">
                          <div className="hw-event-title">
                            <h3 itemProp="name">{p.title}</h3>
                            <ArrowUpRight size={20} aria-hidden="true" />
                          </div>
                          <p className="hw-event-date">
                            <time dateTime={p.date}>{when(p)}</time>
                            <span aria-hidden="true"> · </span>
                            {p.place} · {p.city}
                          </p>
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
                <p>{multipleNights ? "Probá otra fecha o buscá por ciudad." : "Probá con el nombre de la fiesta o la ciudad."}</p>
                <button className="hw-btn" onClick={reset} type="button">
                  Ver todas las fiestas
                </button>
              </div>
            </div>
          </section>
          <section aria-labelledby="group-title" className="hw-group">
            <img
              className="section-scene-photo"
              loading="lazy"
              decoding="async"
              src={groupPhoto}
              alt=""
              aria-hidden="true"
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
                    <img loading="lazy" decoding="async" onError={retryFlyer} sizes="180px" srcSet={flyerPreviews[p.art]} src={p.art} alt="" />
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
              key={date}
              date={date}
              query={query}
              saved={saved}
              now={now}
              onFavorite={toggleFavorite}
            />
            {mode && (
              <PartyPlanDialog
                key={sharedPlan ?? "mine"}
                entries={sharedPlan === null ? collection : readSharedPlan(sharedPlan)}
                mode={mode}
                excluded={excluded}
                onSelection={setExcluded}
                temporary={temporary}
                onRemove={toggleFavorite}
                onClose={closeSaved}
              />
            )}
          </section>
          <section className="brief-organizer" id="organizer54" aria-labelledby="org54-title">
            <img className="brief-org-photo" loading="lazy" decoding="async" src={orgPhoto} alt="" />
            <div className="hw-shell brief-org-layout">
              <div className="brief-org-copy">
                <h2 id="org54-title">Tu fiesta tiene que estar acá.</h2>
                <p>
                  Compartí los datos de tu fiesta de Año Nuevo para que podamos sumarla a la guía.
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
                Guardá hasta 5 fiestas con el corazón. En «Mis fiestas», elegí cuáles compartir por WhatsApp o
                copiá el plan. Tus favoritas quedan en este navegador. Guardar una fiesta no reserva entradas.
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
