import { useRef } from "react";
import { ArrowDown } from "lucide-react";
import { Link } from "react-router-dom";
import { categoryCityLink, type Kind } from "@/lib/publicDiscovery";
import bars from "../../assets/prelaunch/bares.webp";
import clubs from "../../assets/prelaunch/discotecas.webp";
// Foto de Aditya Chinchure para la tarjeta de portada · https://unsplash.com/photos/crowd-in-front-of-stage-TE50158gdvs
import events from "../../assets/prelaunch/eventos-concierto.webp";
import { CitySelector } from "../discovery/CitySelector";
import { HomeReel } from "./HomeReel";
import { YearEndCTA } from "../yearEnd/YearEndCTA";
import barsSmall from "../../assets/prelaunch/responsive/bares-720.avif";
import barsLarge from "../../assets/prelaunch/responsive/bares.avif";
import clubsSmall from "../../assets/prelaunch/responsive/discotecas-720.avif";
import clubsLarge from "../../assets/prelaunch/responsive/discotecas.avif";
import eventsSmall from "../../assets/prelaunch/responsive/eventos-720.avif";
import eventsLarge from "../../assets/prelaunch/responsive/eventos.avif";

function doorLink(kind: Kind) {
  const link = categoryCityLink(kind);
  const id = "night-door-" + kind;
  return { ...link, id, state: { ...link.state, returnCardId: id } };
}

const categories = [
  { name: "Bares", link: doorLink("bar"), image: bars, small: barsSmall, large: barsLarge, alt: "Bar con barra iluminada", caption: "Tomar algo, comer, terraza." },
  { name: "Discotecas", link: doorLink("club"), image: clubs, small: clubsSmall, large: clubsLarge, alt: "Pista de discoteca con DJ", caption: "Música, pista y noche." },
  { name: "Eventos", link: { to: "/eventos" }, image: events, small: eventsSmall, large: eventsLarge, alt: "Público frente a un escenario con luces violetas y amarillas", caption: "Fechas y planes especiales." },
];

export function HomeView() {
  const doors = useRef<HTMLElement>(null);
  return (<div data-page="home">
<section className="cinema-hero">
<HomeReel />
<div className="cinema-copy">
<h1>
{"¿Dónde salimos hoy?"}
</h1>
<h1 className="tmh-mobile-only" style={{"display":"none"}}>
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
<YearEndCTA />
<button className="text-link" data-tu-join="" type="button">
{"Sumar mi local"}
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<path d="M6 18 18 6M6 6h12v12">
</path>
</svg>
</button>
<button className="text-link" type="button" onClick={() => {
  const section = document.getElementById("destinos");
  section?.focus({preventScroll:true});
  section?.scrollIntoView({block:"center",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
}}>
{"Explorá ciudades "}
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<path d="M5 12h14m-5-5 5 5-5 5">
</path>
</svg>
</button>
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
<Link {...categoryCityLink("bar")}>Explorá bares</Link>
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
<Link {...categoryCityLink("club")}>Descubrí discotecas</Link>
</span>
</div>
<div className="capability">
<svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
<path d="M7 18.5A4.5 4.5 0 0 1 4 14.2V8.8A4.8 4.8 0 0 1 8.8 4h6.4A4.8 4.8 0 0 1 20 8.8v5.4A4.8 4.8 0 0 1 15.2 19H10l-3 2.5z">
</path>
</svg>
<span>
<Link to="/ciudades">Elegí dónde salir</Link>
</span>
</div>
</div>
</section>
<CitySelector inline />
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
  <Link className="night-door" {...category.link} key={category.name}>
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
