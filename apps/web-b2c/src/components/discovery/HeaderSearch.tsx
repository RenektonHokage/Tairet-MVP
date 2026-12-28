import { useLayoutEffect, useRef, useState } from "react";
import { Search, Store } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { venueLogoUrl } from "@/lib/venueImages";
import {
  venueReference,
  usePublishedVenues,
  venueUrl,
} from "@/lib/publicDiscovery";
import { requestedOpenings } from "@/lib/catalogDates";
import { catalogDestination, catalogQuery, matchesCatalogQuery } from "@/lib/catalogQuery";
import { useEditorialOpenings } from "./useVenueHours";

const suggestionType = { bar: "Bar", club: "Discoteca" } as const;

function SuggestionLogo({ cover }: { cover: string | null }) {
  const logo = venueLogoUrl(cover);
  const [failed, setFailed] = useState<string>();
  return (
    <span className="search-logo" aria-hidden="true">
      {logo && failed !== logo ? (
        <img src={logo} width={36} height={36} alt="" onError={() => setFailed(logo)} />
      ) : (
        <Store size={18} />
      )}
    </span>
  );
}

export function HeaderSearch() {
  const location = useLocation(),
    navigate = useNavigate();
  const [input, setInput] = useState(""),
    [focused, setFocused] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const options = useRef<HTMLDivElement>(null);
  const typed = input.trim(),
    open = focused && typed.length > 0;
  const catalog = usePublishedVenues(open);
  const search = catalogQuery(typed);
  const destination = catalogDestination(typed, search);
  const shifts = requestedOpenings(catalog.data ?? [], search.when);
  const editorial = useEditorialOpenings(catalog.data ?? [], open && search.hours === "today", search);
  const matches = (open ? catalog.data ?? [] : [])
    .filter((v) => (!shifts || shifts.has(v.id)) && matchesCatalogQuery(v, search, venueReference(v), editorial.open.has(v.id)))
    .slice(0, 6);
  useLayoutEffect(() => {
    setFocused(false);
    setInput("");
  }, [location.pathname, location.search]);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const panel = options.current;
    if (!open || !viewport || !panel) return;

    // The on-screen keyboard can shrink the visual viewport without changing dvh.
    const update = () => {
      panel.style.setProperty(
        "--search-visible-bottom",
        `${viewport.offsetTop + viewport.height}px`,
      );
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, [open]);
  function go() {
    if (!typed) return;
    setFocused(false);
    navigate(destination);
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
      <label className="discovery-search-field">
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
      </label>
      {open && (
        <div
          className="search-options"
          ref={options}
          onMouseDown={(event) => {
            // WebKit can blur the input without focusing the link, removing it before click.
            // Keep focus until activation without intercepting touch scroll or keyboard navigation.
            if (event.button === 0 && event.target instanceof Element && event.target.closest("a")) {
              event.preventDefault();
            }
          }}
        >
          {catalog.isError ? (
            <p role="status">No pudimos cargar las sugerencias.</p>
          ) : catalog.isPending || editorial.pending ? (
            <p role="status">Buscando…</p>
          ) : matches.length ? (
            matches.map((v) => (
              <Link
                key={v.id}
                className="search-venue"
                to={venueUrl(v)}
                state={{ from: location.pathname + location.search }}
              >
                <SuggestionLogo cover={v.cover_url} />
                <span className="search-venue-text">
                  <strong>{v.name}</strong>
                  <small>{[suggestionType[v.type], v.city?.trim(), shifts?.get(v.id)?.split(" · ")[0]].filter(Boolean).join(" · ")}</small>
                </span>
              </Link>
            ))
          ) : (
            <p role="status">Sin coincidencias.</p>
          )}
          <Link to={destination}>
            Ver todos los resultados
          </Link>
        </div>
      )}
    </form>
  );
}
