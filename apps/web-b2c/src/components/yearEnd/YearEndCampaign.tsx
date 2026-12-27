import { useRef } from "react";
import { Link } from "react-router-dom";
import { guideArchived, publicSeo } from "../../lib/publicSeo";
import { PublicLayout } from "../prelaunch/PublicLayout";
import mark from "../../assets/postlaunch/tairet-mark.png";
import { CampaignArtwork, CampaignTagline } from "./CampaignArtwork";
import { PartyForm } from "./PartyForm";
import { measure } from "../prelaunch/analyticsRuntime";
import "./campaign.css";

export default function YearEndCampaign() {
  const dialog = useRef<HTMLDialogElement>(null);
  function openForm(placement: "hero" | "intro" | "header" | "footer") {
    const modal = dialog.current;
    if (!modal || modal.open) return;
    modal.showModal();
    measure({ name: "convocation_open", flow: "fin_de_ano_2026", placement });
    modal.scrollTop = 0;
    modal.querySelector<HTMLElement>(".party-step:not([hidden]) h3")?.focus();
  }
  return (
    <PublicLayout page="fin-de-ano" title="Fin de Año 2026" onOpenParty={() => openForm("header")}>
      <div className="ny-campaign">
        <section className="ny-hero ny-hero-artwork" data-ny-layout="01" aria-labelledby="ny-campaign-title">
          <div className="ny-lights" aria-hidden="true"></div>
          <div className="ny-hero-inner ny-art-inner">
            <h1 id="ny-campaign-title" className="ny-art-sr">{publicSeo("/fin-de-ano")?.heading}</h1>
            <figure className="ny-art-frame">
              <CampaignArtwork />
            </figure>
            <div className="ny-art-copy">
              <CampaignTagline showChristmas={false} />
              <p className="ny-desc">¿Organizás una fiesta? Sumala a nuestra guía.</p>
              <div className="ny-actions">
                <button className="ny-btn ny-primary" type="button" onClick={() => openForm("hero")}>
                  Sumar mi fiesta
                  <span aria-hidden="true">↗</span>
                </button>
                <a className="ny-btn ny-secondary" href="https://www.instagram.com/tairetpy/" rel="noopener noreferrer" target="_blank">
                  Seguinos en Instagram
                  <span aria-hidden="true">↗</span>
                </a>
              </div>
              <p className="ny-find-party">
                ¿Buscás dónde salir? {guideArchived
                  ? <Link to="/eventos">Ver eventos</Link>
                  : <Link to="/fin-de-ano/guia">Ver fiestas de Año Nuevo</Link>}
              </p>
            </div>
          </div>
        </section>
        <section className="launch-intro" id="ny-intro" aria-label="Convocatoria para organizadores">
          <article className="iv-variant iv-03">
            <div className="iv-invite">
              <div className="iv-invite-mark">
                <img className="iv-tairet-logo" alt="" aria-hidden="true" width="36" height="36" src={mark} />
                <span>
                  TAIRET
                  <br />
                  FIN DE AÑO
                </span>
              </div>
              <div>
                <h2>
                  Las mejores noches
                  <br />
                  se viven juntos.
                </h2>
                <p>Sumá tu fiesta de Año Nuevo a la guía. Enviá la información para que podamos revisarla.</p>
              </div>
              <div className="iv-invite-cta">
                <button className="iv-action iv-primary" type="button" onClick={() => openForm("intro")}>
                  <span>Sumá tu fiesta</span>
                  <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M4 12h15m-6-6 6 6-6 6" />
                  </svg>
                </button>
                <span>Asunción · San Bernardino · Alrededores</span>
              </div>
            </div>
          </article>
        </section>
        <footer className="launch-footer">
          <div>
            <strong>Tairet · Fin de Año 2026</strong>
            <span>Asunción, Paraguay</span>
          </div>
          <nav aria-label="Enlaces del pie">
            <Link to="/sobre/que-es-tairet">Sobre Tairet</Link>
            <a href="https://www.instagram.com/tairetpy/" rel="noopener noreferrer" target="_blank">Instagram ↗</a>
            <button type="button" onClick={() => openForm("footer")}>Sumar mi fiesta</button>
          </nav>
        </footer>
        <PartyForm dialog={dialog} />
      </div>
    </PublicLayout>
  );
}
