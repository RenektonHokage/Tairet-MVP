import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { measureParty } from "../../prelaunch/analyticsRuntime";
import { ArrowUpRight, Check, Copy, Heart, MessageCircle, Trash2, X } from "lucide-react";
import { dateAndTime, eventUrl, finished, type Holiday } from "./program";
import { archivedParty } from "./calendar";
import { flyerPreviews, retryFlyer } from "./flyerPreviews";
import { guideArchived } from "../../../lib/publicSeo";
import { MAX_FAVORITES, planMessage, whatsappPlan } from "./partyPlan";
import "./party-plan.css";

type Props = {
  entries: Holiday[];
  now: string;
  excluded: string[];
  onSelection: (ids: string[]) => void;
  mode: "saved" | "limit" | "shared";
  temporary: boolean;
  onRemove: (id: string) => void;
  onClose: () => void;
};

export default function PartyPlanDialog({ entries, now, excluded, onSelection, mode, temporary, onRemove, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [copy, setCopy] = useState<{ message: string; manual: boolean }>();
  const shared = mode === "shared";
  const ended = (p: Holiday) => archivedParty(p) || finished(p, now);
  const available = entries.filter(p => !ended(p));
  const plan = available.filter(p => !excluded.includes(p.id)).slice(0, MAX_FAVORITES);
  const message = planMessage(plan);
  const href = whatsappPlan(plan);
  const limit = entries.length >= MAX_FAVORITES;
  const count = plan.length === 1 ? "1 fiesta" : plan.length + " fiestas";

  useEffect(() => {
    const node = dialog.current!;
    if (!node.open) node.showModal();
    heading.current?.focus({ preventScroll: true });
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = overflow; };
  }, []);

  async function copyPlan() {
    try {
      await navigator.clipboard.writeText(message);
      setCopy({ message, manual: false });
    } catch {
      setCopy({ message, manual: true });
    }
  }

  function explore() {
    dialog.current?.close();
    document.getElementById("hw-catalog")?.scrollIntoView({ block: "start" });
  }

  const title = shared ? "Plan compartido" : "Mis fiestas";
  return (
    <dialog
      ref={dialog}
      className="party-plan"
      aria-labelledby="party-plan-title"
      onClose={onClose}
      onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}
    >
      <div className="pp-frame">
        <header className="pp-head">
          <div className="pp-heading">
            <h2 ref={heading} tabIndex={-1} id="party-plan-title">{title}</h2>
            {!shared && entries.length <= MAX_FAVORITES && (
              <span className="pp-count" aria-label={entries.length + " de " + MAX_FAVORITES + " guardadas"}>
                {entries.length}/{MAX_FAVORITES}
              </span>
            )}
          </div>
          <button className="pp-icon" type="button" aria-label={"Cerrar " + title} onClick={() => dialog.current?.close()}>
            <X size={20} />
          </button>
          {entries.length > 0 && (
            <p className="pp-intro" role="status">
              {!available.length ? "Todas las fiestas de este plan finalizaron."
                : shared ? "Elegí una fiesta para ver los detalles."
                : entries.length > MAX_FAVORITES ? `Conservamos tus favoritas. Elegí hasta ${MAX_FAVORITES} para compartir.`
                : mode === "limit" && limit ? `Ya guardaste ${MAX_FAVORITES} fiestas. Quitá una para sumar otra.`
                : "Marcá las que querés compartir."}
            </p>
          )}
        </header>
        {entries.length ? (
          <>
            <ul className="pp-list">
              {entries.map(p => {
                const selected = plan.some(item => item.id === p.id);
                return (
                  <li key={p.id} className="pp-item">
                    {!shared && (
                      <label className="pp-pick">
                        <input
                          type="checkbox"
                          aria-label={"Incluir " + p.title + " en el plan"}
                          checked={selected}
                          disabled={ended(p) || (!selected && plan.length === MAX_FAVORITES)}
                          onChange={() => {
                            onSelection(selected ? [...excluded, p.id] : excluded.filter(id => id !== p.id));
                            setCopy(undefined);
                          }}
                        />
                        <span><Check size={14} strokeWidth={3} aria-hidden="true" /></span>
                      </label>
                    )}
                    <Link className="pp-profile" to={eventUrl(p)} state={{ fromGuide: true }}
                      onClick={() => measureParty("party_guide_click", p.slug)}>
                      <img onError={retryFlyer} sizes="44px" srcSet={flyerPreviews[p.art]} src={p.art} width="44" height="55" alt="" />
                      <span>
                        <strong>{p.title}</strong>
                        <small>{dateAndTime(p)} · {p.city}{ended(p) && " · Finalizada"}</small>
                      </span>
                      {shared && <ArrowUpRight size={19} aria-hidden="true" />}
                    </Link>
                    {!shared && (
                      <button className="pp-icon" type="button" aria-label={"Quitar " + p.title + " de Mis fiestas"}
                        onClick={() => { setCopy(undefined); onRemove(p.id); }}>
                        <Trash2 size={17} />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            <footer className="pp-footer">
              {shared ? <button className="pp-primary" type="button" onClick={explore}>{guideArchived ? "Cerrar" : "Ver todas las fiestas"}</button> : (
                <>
                  <div className="pp-actions">
                    {href ? (
                      <a className="pp-primary" href={href} target="_blank" rel="noopener noreferrer"
                        aria-label={"Compartir " + count + " por WhatsApp"}>
                        <MessageCircle size={19} /> WhatsApp
                      </a>
                    ) : (
                      <button className="pp-primary" disabled type="button"><MessageCircle size={19} /> WhatsApp</button>
                    )}
                    <button type="button" className="pp-copy" onClick={copyPlan} disabled={!message}>
                      {copy?.message === message && !copy.manual ? <><Check size={17} /> Copiado</> : <><Copy size={17} /> Copiar plan</>}
                    </button>
                  </div>
                  <p role="status">{!available.length ? "No quedan fiestas para compartir."
                    : !message ? "Elegí al menos una fiesta." : copy?.message === message
                    ? copy.manual ? "Seleccioná el texto para copiarlo." : "Plan copiado."
                    : count + (plan.length === 1 ? " seleccionada" : " seleccionadas")}</p>
                  {copy?.manual && copy.message === message && (
                    <textarea readOnly rows={4} aria-label="Texto del plan" value={message}
                      onFocus={event => event.currentTarget.select()} />
                  )}
                  {temporary && <p role="alert">Tus favoritos se guardarán solo durante esta visita.</p>}
                </>
              )}
            </footer>
          </>
        ) : (
          <div className="pp-empty">
            <Heart size={30} aria-hidden="true" />
            <h3>{shared ? "Este plan ya no está disponible" : "Guardá tus favoritas"}</h3>
            <p>{guideArchived ? "Esta edición finalizó." : shared ? "Consultá las fiestas disponibles en la guía." : `Tocá el corazón para guardar hasta ${MAX_FAVORITES} fiestas.`}</p>
            <button className="pp-primary" type="button" onClick={explore}>{guideArchived ? "Cerrar" : "Explorar fiestas"}</button>
          </div>
        )}
      </div>
    </dialog>
  );
}
