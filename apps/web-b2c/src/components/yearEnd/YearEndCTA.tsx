import { Link } from "react-router-dom";
import "./cta.css";

export function YearEndCTA() {
  return (
    <Link aria-label="Fin de Año 2026 — Navidad y Año Nuevo" className="nycta-design" data-v="4" to="/fin-de-ano/guia">
      <svg aria-hidden="true" className="nycta-art" fill="none" preserveAspectRatio="none" stroke="currentColor" strokeWidth=".65" viewBox="0 0 302 78">
        <g>
          <path d="M-30 78L26 0" />
          <path d="M-6 78L50 0" />
          <path d="M18 78L74 0" />
          <path d="M42 78L98 0" />
          <path d="M66 78L122 0" />
          <path d="M90 78L146 0" />
          <path d="M114 78L170 0" />
          <path d="M138 78L194 0" />
          <path d="M162 78L218 0" />
          <path d="M186 78L242 0" />
          <path d="M210 78L266 0" />
          <path d="M234 78L290 0" />
          <path d="M258 78L314 0" />
          <path d="M282 78L338 0" />
        </g>
        <path d="M230 6 Q231 9 234 10 Q231 11 230 14 Q229 11 226 10 Q229 9 230 6Z" fill="currentColor" stroke="none" />
        <path d="M285 56 Q286 60 290 61 Q286 62 285 66 Q284 62 280 61 Q284 60 285 56Z" fill="currentColor" stroke="none" />
        <path d="M8 7h286M8 71h286" />
      </svg>
      <div className="nycta-text">
        <strong className="nycta-title">FIN DE AÑO 2026</strong>
        <small className="nycta-sub">Navidad y Año Nuevo</small>
      </div>
      <div className="nycta-side">
        <span className="nycta-round">
          <svg aria-hidden="true" className="nycta-arrow" viewBox="0 0 24 24">
            <path d="M4 12h15m-6-6 6 6-6 6" />
          </svg>
        </span>
      </div>
    </Link>
  );
}
