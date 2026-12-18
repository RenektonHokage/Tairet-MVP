import { Link, useLocation } from "react-router-dom";
import "./public-navigation.css";

export default function PublicDock() {
  const { pathname } = useLocation();
  const section =
    pathname === "/" || pathname === "/inicio"
      ? "home"
      : /^\/(?:eventos?|halloween|fin-de-ano)(?:\/|$)/.test(pathname)
        ? "eventos"
        : pathname === "/mapa" || pathname.startsWith("/mapa/")
          ? "mapa"
          : /^\/(?:ciudades|san-bernardino|asuncion|bar|club|bares|discotecas|explorar|zona|zonas)(?:\/|$)/.test(
                pathname,
              )
            ? "asuncion"
            : /^\/(?:informacion|sobre|legal|contacto|para-locales)(?:\/|$)/.test(
                  pathname,
                )
              ? "informacion"
              : undefined;
  return (
    <nav aria-label="Navegación inferior" className="dock tairet-dock">
      <Link
        data-nav="home"
        aria-current={section === "home" ? "page" : undefined}
        to="/"
      >
        <svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
          <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"></path>
        </svg>
        <span>{"Inicio"}</span>
      </Link>
      <Link
        data-nav="asuncion"
        aria-current={section === "asuncion" ? "page" : undefined}
        to="/ciudades"
      >
        <svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
          <path d="M3 21h18M5 21V8h7v13M12 21V3h7v18M8 11h1M8 15h1M15 7h1M15 11h1M15 15h1"></path>
        </svg>
        <span>{"Ciudades"}</span>
      </Link>
      <Link
        data-nav="mapa"
        aria-current={section === "mapa" ? "page" : undefined}
        to="/mapa"
      >
        <svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
          <path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2Zm6-2v16m6-14v16"></path>
        </svg>
        <span>{"Mapa"}</span>
      </Link>
      <Link
        data-nav="eventos"
        aria-current={section === "eventos" ? "page" : undefined}
        to="/eventos"
      >
        <svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
          <path d="M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4Zm12 3v2m0 4v2"></path>
        </svg>
        <span>{"Eventos"}</span>
      </Link>
      <Link
        data-nav="informacion"
        aria-current={section === "informacion" ? "page" : undefined}
        to="/informacion"
      >
        <svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="9"></circle>
          <path d="M12 11v6m0-10v1"></path>
        </svg>
        <span>{"Información"}</span>
      </Link>
    </nav>
  );
}
