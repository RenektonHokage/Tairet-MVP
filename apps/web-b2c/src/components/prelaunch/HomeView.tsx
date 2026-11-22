import { useRef, useState } from "react";
import { ArrowDown, ArrowRight, X } from "lucide-react";
import { Link } from "react-router-dom";
import clubScene from "../../assets/prelaunch/scene-discoteca.webp";
import barScene from "../../assets/prelaunch/scene-bar.webp";
import eventScene from "../../assets/prelaunch/scene-evento.webp";
import cityPhoto from "../../assets/prelaunch/asuncion-portada.webp";
import bars from "../../assets/prelaunch/bares.webp";
import clubs from "../../assets/prelaunch/discotecas.webp";
import events from "../../assets/prelaunch/eventos.webp";

const categories = [
  { name: "Bares", image: bars, alt: "Bar con barra iluminada", caption: "Tomar algo, comer, terraza.", title: "Tu próximo bar está por aparecer.", description: "Estamos preparando esta sección para que pronto encuentres dónde tomar algo en Asunción." },
  { name: "Discotecas", image: clubs, alt: "Pista de discoteca con DJ", caption: "Música, entradas, mesas.", title: "El próximo boliche está en camino.", description: "Pronto vas a poder descubrir opciones para salir y elegir tu próximo plan." },
  { name: "Eventos", image: events, alt: "Escenario iluminado al aire libre", caption: "Fechas, tickets y planes especiales.", title: "Los próximos planes se vienen.", description: "Estamos preparando un lugar para que encuentres las próximas fechas en Asunción." },
];

export function HomeView() {
  const [selected, setSelected] = useState(categories[0]);
  const notice = useRef<HTMLDialogElement>(null);
  const doors = useRef<HTMLElement>(null);
  return (<div data-page="home">
<section className="cinema-hero">
<div className="cinema-scenes" aria-hidden="true">
<img alt="Discoteca con DJ y público" className="active" data-photo="a05" data-scene-img="0" src={clubScene} />
<img alt="Bar elegante" data-scene-img="1" data-src={barScene} />
<img alt="Evento con música en vivo" data-scene-img="2" data-src={eventScene} />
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
{"Mesas"}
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
{"Entradas"}
</span>
</div>
<div className="capability">
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<path d="M7 18.5A4.5 4.5 0 0 1 4 14.2V8.8A4.8 4.8 0 0 1 8.8 4h6.4A4.8 4.8 0 0 1 20 8.8v5.4A4.8 4.8 0 0 1 15.2 19H10l-3 2.5z">
</path>
</svg>
<span>
{"Elegí dónde salir"}
</span>
</div>
</div>
</section>
<section className="gateway cinema-gateway">
<div className="shell gateway-in">
<figure className="photo">
<img alt="Asunción de noche" className="" data-photo="a01" loading="lazy" src={cityPhoto} />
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
<Link className="button" to="/asuncion">
{"Explorá Asunción"}
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<path d="M5 12h14m-5-5 5 5-5 5">
</path>
</svg>
</Link>
</div>
</div>
</div>
</section>
<section className="cinema-flow">
<div className="shell">
<div className="flow-mobile-editorial">
  <div className="flow-mobile-topline"><span>De la duda al plan</span></div>
  <h2>Menos vueltas.<br /><span>Más noche.</span></h2>
  <p>Conocé las propuestas de TAIRET y preparate para encontrar tu próximo plan.</p>
  <button className="flow-mobile-link" type="button" onClick={() => {
    doors.current?.focus({ preventScroll: true });
    doors.current?.scrollIntoView({ behavior: "instant" });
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
  <button className="night-door" type="button" data-coming-soon={category.name.toLowerCase()} key={category.name}
    onClick={() => { setSelected(category); notice.current?.showModal(); }}>
    <img src={category.image} alt={category.alt} loading="lazy" />
    <div><strong>{category.name}</strong><span>{category.caption}</span></div>
  </button>
))}
</div>
<dialog ref={notice} className="night-soon-dialog" aria-labelledby="night-soon-title" onClick={e => {
  if (e.target === e.currentTarget) notice.current?.close();
}}>
  <div className="night-soon-photo">
    <img src={selected.image} loading="lazy" alt="" />
    <span className="night-soon-caption">TAIRET / ASUNCIÓN</span>
    <strong className="night-soon-category">{selected.name.toUpperCase()}</strong>
    <button className="night-soon-close" aria-label="Cerrar aviso" onClick={() => notice.current?.close()}><X /></button>
  </div>
  <div className="night-soon-copy">
    <span className="night-soon-kicker">Próximamente en TAIRET</span>
    <h2 id="night-soon-title">{selected.title}</h2><p>{selected.description}</p>
    <div className="night-soon-bottom"><button className="button" onClick={() => notice.current?.close()}>Volver a TAIRET <ArrowRight size={16} /></button></div>
  </div>
</dialog>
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
