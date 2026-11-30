import { useRef } from "react";
import { ArrowDown } from "lucide-react";
import { Link } from "react-router-dom";
import barScene from "../../assets/prelaunch/scene-bar.webp";
import eventScene from "../../assets/prelaunch/scene-evento.webp";
import cityPhoto from "../../assets/prelaunch/asuncion-portada.webp";
import bars from "../../assets/prelaunch/bares.webp";
import clubs from "../../assets/prelaunch/discotecas.webp";
import events from "../../assets/prelaunch/eventos.webp";
import { homeCover } from "./coverPhotos";
import barWide from "../../assets/prelaunch/responsive/scene-bar.avif";
import barPortrait from "../../assets/prelaunch/responsive/scene-bar-movil.avif";
import eventWide from "../../assets/prelaunch/responsive/scene-evento.avif";
import eventPortrait from "../../assets/prelaunch/responsive/scene-evento-movil.avif";
import gatewayWide from "../../assets/prelaunch/responsive/asuncion-portada.avif";
import gatewayCompact from "../../assets/prelaunch/responsive/asuncion-portada-movil.avif";
import barsSmall from "../../assets/prelaunch/responsive/bares-720.avif";
import barsLarge from "../../assets/prelaunch/responsive/bares.avif";
import clubsSmall from "../../assets/prelaunch/responsive/discotecas-720.avif";
import clubsLarge from "../../assets/prelaunch/responsive/discotecas.avif";
import eventsSmall from "../../assets/prelaunch/responsive/eventos-720.avif";
import eventsLarge from "../../assets/prelaunch/responsive/eventos.avif";

const scenes = [
  { src: homeCover.original, wide: homeCover.wide, compact: homeCover.compact, alt: "Discoteca con DJ y público" },
  { src: barScene, wide: barWide, compact: barPortrait, alt: "Bar elegante" },
  { src: eventScene, wide: eventWide, compact: eventPortrait, alt: "Evento con música en vivo" },
];

const categories = [
  { name: "Bares", to: "/asuncion/bares", image: bars, small: barsSmall, large: barsLarge, alt: "Bar con barra iluminada", caption: "Tomar algo, comer, terraza." },
  { name: "Discotecas", to: "/asuncion/discotecas", image: clubs, small: clubsSmall, large: clubsLarge, alt: "Pista de discoteca con DJ", caption: "Música, pista y noche." },
  { name: "Eventos", to: "/eventos", image: events, small: eventsSmall, large: eventsLarge, alt: "Escenario iluminado al aire libre", caption: "Fechas y planes especiales." },
];

export function HomeView() {
  const doors = useRef<HTMLElement>(null);
  return (<div data-page="home">
<section className="cinema-hero">
<div className="cinema-scenes" aria-hidden="true">
{scenes.map((scene, index) => {
  const first = index === 0;
  return (
    <picture key={scene.src}>
      <source type="image/avif" media={homeCover.media} srcSet={first ? scene.compact : undefined} data-srcset={first ? undefined : scene.compact} />
      <source type="image/avif" srcSet={first ? scene.wide : undefined} data-srcset={first ? undefined : scene.wide} />
      <img alt={scene.alt} className={first ? "active" : undefined} data-photo={first ? "a05" : undefined}
        data-scene-img={index} decoding="async" {...{ fetchpriority: first ? "high" : "auto" }}
        src={first ? scene.src : undefined} data-src={first ? undefined : scene.src} />
    </picture>
  );
})}
</div>
<div className="cinema-copy">
<h1>
{"¿Dónde salimos hoy?"}
</h1>
<h1 className="tmh-mobile-only" style={{"display":"none"}}>
<span aria-hidden="true" className="tmh-kicker" style={{"display":"none"}}>
{"TU NOCHE EMPIEZA ACA"}
</span>
<span className="tmh-top">
{"¿Dónde"}
</span>
<span className="tmh-bottom">
{"salimos hoy?"}
</span>
</h1>
<p className="intro-line">
{"Bares · Discotecas · Eventos"}
</p>
<div className="actions">
<Link className="button hw-campaign-cta" to="/halloween">
<span>
<strong>
{"HALLOWEEN 2026"}
</strong>
<small>
{"Descubrí las fiestas"}
</small>
</span>
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<path d="M5 12h14m-5-5 5 5-5 5">
</path>
</svg>
</Link>
<button className="text-link" data-tu-join="" type="button">
{"Sumar mi local"}
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<path d="M6 18 18 6M6 6h12v12">
</path>
</svg>
</button>
<Link className="text-link" to="/asuncion">
{"Explorá Asunción "}
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<path d="M5 12h14m-5-5 5 5-5 5">
</path>
</svg>
</Link>
</div>
</div>
</section>
<section aria-label="Qué podés hacer" className="capabilities">
<div className="shell">
<div className="capability">
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<path d="M8 3v4M16 3v4M4 9h16">
</path>
<rect height={15} rx="2" width={16} x="4" y="5">
</rect>
</svg>
<span>
<Link to="/asuncion/bares">Explorá bares</Link>
</span>
</div>
<div className="capability">
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<path d="M4 10V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2">
</path>
<path d="M4 14v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2">
</path>
<path d="M4 10h16v4H4z">
</path>
<path d="M8 10v4">
</path>
</svg>
<span>
<Link to="/asuncion/discotecas">Descubrí discotecas</Link>
</span>
</div>
<div className="capability">
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<path d="M7 18.5A4.5 4.5 0 0 1 4 14.2V8.8A4.8 4.8 0 0 1 8.8 4h6.4A4.8 4.8 0 0 1 20 8.8v5.4A4.8 4.8 0 0 1 15.2 19H10l-3 2.5z">
</path>
</svg>
<span>
<Link to="/asuncion">Elegí dónde salir</Link>
</span>
</div>
</div>
</section>
<section className="gateway cinema-gateway">
<Link to="/asuncion" className="shell gateway-in" aria-label="Explorá Asunción">
<figure className="photo">
<picture>
  <source type="image/avif" media="(max-width: 560px)" srcSet={gatewayCompact} />
  <source type="image/avif" srcSet={gatewayWide} />
  <img alt="Asunción de noche" data-photo="a01" loading="lazy" decoding="async" src={cityPhoto} />
</picture>
</figure>
<div className="gateway-copy">
<span className="small-label">
{"La ciudad, en un lugar"}
</span>
<h2>
{"Asunción no duerme"}
</h2>
<p className="gateway-description-full">
{"Bares, discotecas y eventos por descubrir. Entrá a Asunción y elegí dónde empieza tu noche."}
</p>
<p className="gateway-description-compact">Conocé lo que se viene para tu próxima noche.</p>
<div className="actions">
<span className="button gateway-link" aria-hidden="true">
{"Explorá Asunción"}
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<path d="M5 12h14m-5-5 5 5-5 5">
</path>
</svg>
</span>
</div>
</div>
</Link>
</section>
<section className="cinema-flow">
<div className="shell">
<div className="flow-mobile-editorial">
  <div className="flow-mobile-topline"><span>De la duda al plan</span></div>
  <h2>Menos vueltas.<br /><span>Más noche.</span></h2>
  <p>Conocé las propuestas de TAIRET y preparate para encontrar tu próximo plan.</p>
  <button className="flow-mobile-link" type="button" onClick={() => {
    doors.current?.focus({ preventScroll: true });
    doors.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
  }}>Encontrá tu próximo plan <ArrowDown className="icon" aria-hidden="true" /></button>
</div>
<h2 className="flow-title">
{"De la idea a la salida."}
</h2>
<div className="flow">
<div>
<h3>
{"Descubrí."}
</h3>
<p>
{"Conocé lugares para tomar algo, encontrarte o seguir la noche."}
</p>
</div>
<div>
<h3>
{"Elegí."}
</h3>
<p>
{"Revisá la información y encontrá lo que va con tu plan."}
</p>
</div>
<div>
<h3>
{"Salí."}
</h3>
<p>
{"Pasá de dar vueltas con la idea a elegir dónde ir."}
</p>
</div>
</div>
</div>
</section>
<section ref={doors} id="que-te-pinta-esta-noche" aria-label="¿Qué te pinta esta noche?" tabIndex={-1} className="extra-section night-doors-section">
<div className="shell">
<div className="extra-head">
<div>
<span className="small-label">
</span>
<h2>
{"¿Qué te pinta esta noche?"}
</h2>
</div>
</div>
<div className="night-doors">
{categories.map(category => (
  <Link className="night-door" to={category.to} key={category.to}>
    <picture>
      <source type="image/avif" srcSet={category.small + " 720w, " + category.large + " 1080w"}
        sizes="(max-width: 760px) min(78vw, 320px), min(33vw, 510px)" />
      <img src={category.image} alt={category.alt} loading="lazy" decoding="async" />
    </picture>
    <div><strong>{category.name}</strong><span>{category.caption}</span></div>
  </Link>
))}
</div>

</div>
</section>
<section className="join-band">
<div className="shell join-inner">
<div>
<h2>
{"Tu lugar también puede ser el plan."}
</h2>
<p>
{"¿Tenés un bar, una discoteca o producís eventos? Conocé cómo formar parte de TAIRET."}
</p>
</div>
<button className="button" data-tu-join="" type="button">
{"Sumar mi local"}
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<path d="M6 18 18 6M6 6h12v12">
</path>
</svg>
</button>
</div>
</section>
</div>);}
