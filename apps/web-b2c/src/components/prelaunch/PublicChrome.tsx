import type { ReactNode } from "react";
import { tairetProfiles } from "../../content/tairet";
import { HeaderSearch } from "../discovery/HeaderSearch";
import approvedMark from "../../assets/postlaunch/tairet-mark.png";
import { Link } from "react-router-dom";
import tairetMark from "../../assets/tairet/tairet-mark.png";

export function PublicHeader({guide=false, onOpenParty, center}:{center?: ReactNode;guide?:boolean; onOpenParty?:() => void}){return (<header className="header">
<div className="header-in">
<Link aria-label="TAIRET, inicio" className="brand" to="/">
<img alt="" src={guide?tairetMark:approvedMark} />
<span>
{"TAIRET"}
</span>
</Link>
<Link className="catalog-back" to="/">
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<path d="M19 12H5m5-5-5 5 5 5">
</path>
</svg>
{" Inicio"}
</Link>
{center ?? (onOpenParty ? null : guide ? <form aria-label="Buscar en Asunción" className="catalog-search" role="search">
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<circle cx="10.5" cy="10.5" r="7">
</circle>
<path d="m16 16 5 5">
</path>
</svg>
<input aria-label="Buscar por zona, local o música" data-search-input="" name="q" placeholder="Buscar fiesta, música o zona…" type="search" />
</form> : <HeaderSearch />)}
<div className="header-actions">

<button aria-label="Activar modo claro" className="icon-btn" data-theme-toggle="" type="button" aria-pressed="false">
<svg aria-hidden="true" className="icon" data-sun="" viewBox="0 0 24 24">
<circle cx="12" cy="12" r="4">
</circle>
<path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5">
</path>
</svg>
<svg aria-hidden="true" className="icon" data-moon="" style={{display:"none"}} viewBox="0 0 24 24">
<path d="M20.7 13A8.6 8.6 0 0 1 11 3.3 9 9 0 1 0 20.7 13Z">
</path>
</svg>
</button>
<button className="header-join" data-tu-join={onOpenParty ? undefined : ""} onClick={onOpenParty} type="button">
{onOpenParty ? "Sumar mi fiesta" : "Sumar mi local"}
</button>
</div>
</div>
</header>);}

export function PublicFooter({guide=false}:{guide?:boolean}){return (<footer aria-label="Pie de página de TAIRET" className="tf-footer" id="tairet-footer">
<div className="tf-wrap">
<div className="tf-footer-grid">
<div className="tf-footer-about tf-reveal">
<Link aria-label="TAIRET, inicio" className="tf-brand" to="/">
<img alt="" height={35} src={guide?tairetMark:approvedMark} width={35} />
<span>
{"TAIRET"}
</span>
</Link>
<p className="tf-footer-pitch">
<Link to="/bares" aria-label="Bares en Paraguay">Bares</Link>, <Link to="/discotecas" aria-label="Discotecas en Paraguay">discotecas</Link> y eventos de Paraguay. Información para salir y herramientas para los locales.
</p>
<div aria-label="Redes sociales" className="tf-socials">
<a data-social-placement="footer" aria-label="Instagram de TAIRET, abre en una pestaña nueva" href={tairetProfiles.instagram} rel="noopener noreferrer" target="_blank">
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<rect height={17} rx="5.5" width={17} x="3.5" y="3.5">
</rect>
<circle cx="12" cy="12" r="4.15">
</circle>
<circle cx="17.4" cy="6.6" fill="currentColor" r=".9" stroke="none">
</circle>
</svg>
</a>
<a aria-label="TikTok de TAIRET, abre en una pestaña nueva" href={tairetProfiles.tiktok} rel="noopener noreferrer" target="_blank">
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<path d="M14.25 3a1 1 0 0 1 1 1c0 1.74 1.42 3.15 3.17 3.15a1 1 0 1 1 0 2A5.1 5.1 0 0 1 15.4 8v7.29a5.4 5.4 0 1 1-4.35-5.28 1 1 0 1 1-.38 1.96 3.4 3.4 0 1 0 2.73 3.33V4a1 1 0 0 1 1-1Z" fill="currentColor" stroke="none">
</path>
</svg>
</a>
<a aria-label="YouTube de TAIRET, abre en una pestaña nueva" href={tairetProfiles.youtube} rel="noopener noreferrer" target="_blank">
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<rect height="11.6" rx="3.6" width="18.4" x="2.8" y="6.2">
</rect>
<path d="m10 9.4 5.2 2.6L10 14.6z" fill="currentColor" stroke="none">
</path>
</svg>
</a>
</div>
</div>
<details className="tf-footer-group tf-reveal" open={true}>
<summary tabIndex={-1} aria-disabled="true">
{"Explorar"}
</summary>
<nav aria-label="Explorar">
<Link to="/ciudades">
{"Ciudades"}
</Link>
<Link to="/eventos">
{"Eventos"}
</Link>
<Link to="/mapa">
{"Mapa"}
</Link>
</nav>
</details>
<details className="tf-footer-group tf-reveal" open={true}>
<summary tabIndex={-1} aria-disabled="true">
{"Para locales"}
</summary>
<nav aria-label="Para locales">
<Link to="/para-locales/bares">
{"Bares"}
</Link>
<Link to="/para-locales/discotecas">
{"Discotecas"}
</Link>
<Link to="/para-locales/organizadores">
{"Organizadores"}
</Link>
<Link to="/para-locales/solicitud">
{"Sumar mi local"}
</Link>
</nav>
</details>
<details className="tf-footer-group tf-reveal" open={true}>
<summary tabIndex={-1} aria-disabled="true">
{"Información"}
</summary>
<nav aria-label="Información">
<Link to="/sobre/que-es-tairet">
{"Qué es TAIRET"}
</Link>
<Link to="/sobre/como-funciona">
{"Cómo funciona"}
</Link>
<Link to="/sobre/preguntas-frecuentes">
{"Ayuda"}
</Link>
<Link to="/contacto">
{"Contacto"}
</Link>
</nav>
</details>
</div>
<div className="tf-footer-floor tf-reveal">
<span>
{"© "}
<span data-tf-year="">
{new Date().getFullYear()}
</span>
{" TAIRET · Hecho en Paraguay"}
</span>
<nav aria-label="Información legal" className="tf-footer-legal">
<Link to="/legal/terminos-condiciones">
{"Términos y condiciones"}
</Link>
<Link to="/legal/politica-privacidad">
{"Política de privacidad"}
</Link>
<Link to="/legal/cookies">
{"Cookies"}
</Link>
<button data-r4-preferences="" type="button">
{"Configurar cookies"}
</button>
</nav>
</div>
</div>
</footer>);}

export function ConsentBanner({ reviewStatistics = false }: { reviewStatistics?: boolean }) {
  return <section id="r4-cookie-banner" className="r4-cookie-banner" aria-labelledby="cookie-banner-title">
    <h2 id="cookie-banner-title">Cookies</h2>
    <button className="cookie-customize" data-r4-preferences aria-haspopup="dialog" type="button">Personalizar</button>
    <p>{reviewStatistics
      ? "Tu elección anterior cubre las estadísticas propias de TAIRET. Podés revisar los proveedores de estadísticas y el permiso de publicidad."
      : "Vos elegís qué cookies opcionales activar."}{" "}
      <Link to="/legal/cookies">Conocé más en nuestra política de cookies</Link>.
    </p>
    <div className="r4-cookie-actions">
      <button className="tf-btn secondary" data-r4-cookie-reject type="button">Solo necesarias</button>
      <button className="tf-btn secondary" data-r4-cookie-accept type="button">Aceptar todas</button>
    </div>
  </section>;
}

export function ConsentDialog() {
  return <dialog id="r4-cookie-dialog" className="r4-cookie-dialog" aria-labelledby="r4-cookie-title">
    <div className="r4-cookie-inner">
      <div className="r4-cookie-head">
        <h2 id="r4-cookie-title">Preferencias de cookies</h2>
        <button type="button" className="r4-cookie-close" data-r4-cookie-close aria-label="Cerrar preferencias">
          <svg aria-hidden="true" className="icon" viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6" /></svg>
        </button>
      </div>
      <div className="r4-cookie-category">
        <strong>Necesarias</strong>
        <span className="r4-fixed">Siempre activas</span>
      </div>
      <label className="r4-cookie-category">
        <span><strong id="r4-external-label">Contenido externo</strong>
          <span className="cookie-help" id="r4-external-description">Videos y mapas.</span></span>
        <span className="r4-cookie-switch">
          <input type="checkbox" id="r4-external-toggle" aria-labelledby="r4-external-label" aria-describedby="r4-external-description" />
          <span aria-hidden="true" />
        </span>
      </label>
      <label className="r4-cookie-category">
        <span><strong id="r4-analytics-label">Estadísticas</strong>
          <span className="cookie-help" id="r4-analytics-description">TAIRET, Google Analytics 4 y Vercel Web Analytics miden visitas y acciones, como ver tarjetas, guardar fiestas y abrir enlaces.</span></span>
        <span className="r4-cookie-switch">
          <input type="checkbox" id="r4-analytics-toggle" aria-labelledby="r4-analytics-label" aria-describedby="r4-analytics-description" />
          <span aria-hidden="true" />
        </span>
      </label>
      <label className="r4-cookie-category">
        <span><strong id="r4-advertising-label">Publicidad</strong>
          <span className="cookie-help" id="r4-advertising-description">Meta Pixel.</span></span>
        <span className="r4-cookie-switch">
          <input type="checkbox" id="r4-advertising-toggle" aria-labelledby="r4-advertising-label" aria-describedby="r4-advertising-description" />
          <span aria-hidden="true" />
        </span>
      </label>
      <div className="r4-cookie-actions">
        <Link to="/legal/cookies" data-r4-cookie-close>Política de cookies</Link>
        <button type="button" className="tf-btn" data-r4-cookie-save>Guardar mi elección</button>
      </div>
    </div>
  </dialog>;
}
