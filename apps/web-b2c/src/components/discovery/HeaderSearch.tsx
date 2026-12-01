import { useLayoutEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  matchesQuery,
  singular,
  usePublishedVenues,
  venueLocation,
  venueUrl,
} from "@/lib/publicDiscovery";

export function HeaderSearch() {
  const location = useLocation(),
    navigate = useNavigate();
  const [input, setInput] = useState(""),
    [focused, setFocused] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const typed = input.trim(),
    open = focused && typed.length > 0;
  const catalog = usePublishedVenues(open);
  const matches = (catalog.data ?? [])
    .filter((v) => matchesQuery(v, typed))
    .slice(0, 6);
  useLayoutEffect(() => {
    setFocused(false);
    setInput("");
  }, [location.pathname, location.search]);
  function go() {
    if (!typed) return;
    setFocused(false);
    navigate("/explorar?q=" + encodeURIComponent(typed));
  }
  return (
    <form
      className="catalog-search discovery-search"
      role="search"
      ref={form}
      aria-label="Buscar locales"
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        go();
      }}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!form.current?.contains(e.relatedTarget)) setFocused(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setFocused(false);
        if (
          e.key === "ArrowDown" &&
          open &&
          e.target instanceof HTMLInputElement
        ) {
          e.preventDefault();
          form.current
            ?.querySelector<HTMLAnchorElement>(".search-options a")
            ?.focus();
        }
      }}
    >
      <Search className="icon" aria-hidden="true" />
      <input
        type="search"
        name="q"
        aria-label="Buscar por zona, local o música"
        autoComplete="off"
        data-search-input=""
        placeholder="Buscar por zona, local o música…"
        value={input}
        onChange={(e) => {
          setInput(e.target.value);
          setFocused(true);
        }}
      />
      {open && (
        <div className="search-options">
          {catalog.isError ? (
            <p role="status">No pudimos cargar las sugerencias.</p>
          ) : catalog.isPending ? (
            <p role="status">Buscando…</p>
          ) : matches.length ? (
            matches.map((v) => (
              <Link
                key={v.id}
                to={venueUrl(v)}
                state={{ from: location.pathname + location.search }}
              >
                <strong>{v.name}</strong>
                <small>
                  {[singular[v.type], venueLocation(v)]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </Link>
            ))
          ) : (
            <p role="status">Sin coincidencias.</p>
          )}
          <Link to={"/explorar?q=" + encodeURIComponent(typed)}>
            Ver todos los resultados
          </Link>
        </div>
      )}
    </form>
  );
}
