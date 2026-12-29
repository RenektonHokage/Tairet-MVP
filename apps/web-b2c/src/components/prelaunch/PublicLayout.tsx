import { useEffect, useRef, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTheme } from "next-themes";
import { chooseConsent, MediaPreferences, useConsentState } from "./consent";
import { ConsentBanner, ConsentDialog, PublicFooter, PublicHeader } from "./PublicChrome";
import { warmPublicRoute } from "@/lib/publicQueryClient";
import { publicSeo, type ManagedVenueFacts, type VenueDetail } from "@/lib/publicSeo";
import type { BarService } from "@/lib/profileContacts";
import { updatePageHead } from "@/lib/publicPageHead";
import { providerEnabled } from "./analyticsCatalog";
import { setupVisualEffects } from "./visualEffects";
import "./approved-shell.css";
import "./prelaunch.css";
import "./global-typography.css";
import "../discovery/discovery.css";
import "../discovery/public-interactions.css";

export function PublicLayout({ page, title, children, onOpenParty, venueName, venueId, barService, venueTopics, venueFacts, headerCenter }: { venueFacts?: ManagedVenueFacts; venueTopics?: VenueDetail["topics"] | null; headerCenter?: ReactNode; page: string; title: string; children: ReactNode; onOpenParty?: () => void; venueName?: string; venueId?: string; barService?: BarService | null }) {
  const root = useRef<HTMLDivElement>(null);
  const priorOverflow = useRef<string | null>(null);
  const { resolvedTheme, setTheme } = useTheme();
  const { consent, persisted } = useConsentState();
  const location = useLocation();
  const navigate = useNavigate();
  const theme = resolvedTheme === "light" ? "light" : "dark";
  const footerOnly = page === "footer";
  const yearEnd = page === "fin-de-ano";
  const holiday = location.pathname.startsWith("/fin-de-ano/fiesta/");
  const isGuide = page === "halloween";
  const discovery = ["home","asuncion","mapa","catalogo","perfil","eventos","fin-de-ano"].includes(page);

  // Allow the last item and focused controls to clear a visible notice above the dock.
  useEffect(() => {
    const notice = root.current?.querySelector<HTMLElement>("#r4-cookie-banner");
    const dock = document.querySelector<HTMLElement>(".tairet-dock");
    if (!notice || !dock) return;
    const style = document.documentElement.style;
    const sync = () => {
      if (!dock.offsetHeight || !notice.offsetHeight) {
        style.removeProperty("--tairet-notice-height");
        return;
      }
      const extra = dock.getBoundingClientRect().top - notice.getBoundingClientRect().top;
      style.setProperty("--tairet-notice-height", `${Math.max(0, extra)}px`);
    };
    const observer = new ResizeObserver(sync);
    observer.observe(notice);
    observer.observe(dock);
    return () => {
      observer.disconnect();
      style.removeProperty("--tairet-notice-height");
    };
  }, [consent, footerOnly]);

  useEffect(() => {
    if (footerOnly) return;
    const detailName = isGuide ? title : venueName;
    const seo = publicSeo(location.pathname, detailName, venueId, barService, venueTopics, venueFacts);
    if (detailName && seo) updatePageHead(seo);
    if (!seo) {
      updatePageHead();
      document.title = title + " — TAIRET";
    }
  }, [location.pathname, title, venueName, venueId, barService, venueTopics, venueFacts, isGuide, footerOnly]);

  useEffect(() => {
    const shell = root.current;
    const header = shell?.querySelector<HTMLElement>("header.header");
    if (!shell || !header || theme !== "light" || !["home", "asuncion", "fin-de-ano"].includes(page)) return;

    const compact = matchMedia("(max-width: 860px)");
    let observer: IntersectionObserver | undefined;
    const watchHero = () => {
      observer?.disconnect();
      const hero = shell.querySelector(compact.matches
        ? ".cinema-hero, .ny-hero-artwork, .dis-city-hero"
        : ".cinema-hero, .ny-hero-artwork");
      const midpoint = header.offsetHeight / 2;
      const rect = hero?.getBoundingClientRect();
      header.toggleAttribute("data-on-photo", !!rect && rect.top <= midpoint && rect.bottom > midpoint);
      if (!hero) return;
      observer = new IntersectionObserver(([entry]) => {
        header.toggleAttribute("data-on-photo", entry.isIntersecting && entry.boundingClientRect.top <= midpoint);
      }, {
        rootMargin: `-${midpoint}px 0px 0px`,
      });
      observer.observe(hero);
    };
    watchHero();
    compact.addEventListener("change", watchHero);
    return () => {
      observer?.disconnect();
      compact.removeEventListener("change", watchHero);
      header.removeAttribute("data-on-photo");
    };
  }, [page, location.pathname, theme]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const dialog = el.querySelector<HTMLDialogElement>("#r4-cookie-dialog");
    const responsive = matchMedia("(max-width: 760px)");
    const compactSearch = matchMedia("(max-width: 560px)");
    const header = el.querySelector("header.header");
    const applyScroll = () => header?.classList.toggle("is-scroll-locked", window.scrollY > 48);
    const applyWidth = () => {
      for (const group of el.querySelectorAll<HTMLDetailsElement>(".tf-footer-group")) {
        group.open = !responsive.matches;
        const summary = group.querySelector("summary");
        if (summary) {
          summary.tabIndex = responsive.matches ? 0 : -1;
          if (responsive.matches) summary.removeAttribute("aria-disabled");
          else summary.setAttribute("aria-disabled", "true");
        }
      }
      const input = el.querySelector<HTMLInputElement>("[data-search-input]");
      if (input) input.placeholder = isGuide
        ? (compactSearch.matches ? "Buscar fiesta…" : "Buscar fiesta, música o zona…")
        : (compactSearch.matches ? "Buscar…" : "Buscar por zona, local o música…");
    };
    const stopEffects = setupVisualEffects(el);
    applyWidth();
    applyScroll();
    responsive.addEventListener("change", applyWidth);
    compactSearch.addEventListener("change", applyWidth);
    window.addEventListener("scroll", applyScroll, { passive: true });
    const unlock = () => {
      if (priorOverflow.current !== null) document.documentElement.style.overflow = priorOverflow.current;
      priorOverflow.current = null;
    };
    dialog?.addEventListener("close", unlock);
    return () => {
      dialog?.close();
      unlock();
      dialog?.removeEventListener("close", unlock);
      stopEffects();
      responsive.removeEventListener("change", applyWidth);
      compactSearch.removeEventListener("change", applyWidth);
      window.removeEventListener("scroll", applyScroll);
    };
  }, [page, isGuide]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    el.querySelectorAll<HTMLElement>(".tu-document").forEach(node => { node.dataset.theme = theme; });
    const toggle = el.querySelector("[data-theme-toggle]");
    toggle?.setAttribute("aria-label", theme === "dark" ? "Activar modo claro" : "Activar modo oscuro");
    toggle?.setAttribute("aria-pressed", String(theme === "light"));
    const sun = el.querySelector<SVGElement>("[data-sun]");
    const moon = el.querySelector<SVGElement>("[data-moon]");
    if (sun) sun.style.display = theme === "dark" ? "" : "none";
    if (moon) moon.style.display = theme === "light" ? "" : "none";
  }, [theme, page]);

  const preferences = () => root.current?.querySelector<HTMLDialogElement>("#r4-cookie-dialog");
  const openPreferences = () => {
    const dialog = preferences();
    if (!dialog || dialog.open) return;
    const external = dialog.querySelector<HTMLInputElement>("#r4-external-toggle");
    const analytics = dialog.querySelector<HTMLInputElement>("#r4-analytics-toggle");
    if (external) external.checked = consent?.external === true;
    if (analytics) analytics.checked = consent?.version === 3 && consent.analytics;
    const advertising = dialog.querySelector<HTMLInputElement>("#r4-advertising-toggle");
    if (advertising) advertising.checked = consent?.advertising === true;
    priorOverflow.current = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    dialog.showModal();
  };

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    if (!(event.target instanceof Element)) return;
    const target = event.target;
    if (target.closest('.tf-footer-group summary[aria-disabled="true"]')) {
      event.preventDefault();
      return;
    }
    const dialog = preferences();
    if (dialog && target === dialog) {
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    }
    const control = target.closest("button, a");
    if (!control) return;
    if (control instanceof HTMLAnchorElement && control.origin === window.location.origin && (!control.hash || control.hash.startsWith("#/")) &&
        !control.target && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      warmPublicRoute(control.hash || "#" + control.pathname + control.search);
    }
    if (control.matches("[data-tu-join], [data-open-owner]")) navigate("/para-locales/solicitud");
    else if (control.hasAttribute("data-tf-return")) {
      if (location.key === "default") navigate("/");
      else navigate(-1);
    } else if (control.hasAttribute("data-theme-toggle")) setTheme(theme === "dark" ? "light" : "dark");
    else if (control.hasAttribute("data-r4-preferences")) openPreferences();
    else if (control.hasAttribute("data-r4-cookie-close")) dialog?.close();
    else if (control.matches("[data-r4-cookie-accept], [data-r4-cookie-reject]")) {
      const allow = control.hasAttribute("data-r4-cookie-accept");
      chooseConsent(allow, allow, allow);
      dialog?.close();
    } else if (control.hasAttribute("data-r4-cookie-save") && dialog) {
      chooseConsent(Boolean(dialog.querySelector<HTMLInputElement>("#r4-external-toggle")?.checked),
        Boolean(dialog.querySelector<HTMLInputElement>("#r4-analytics-toggle")?.checked),
        Boolean(dialog.querySelector<HTMLInputElement>("#r4-advertising-toggle")?.checked));
      dialog.close();
    }
  }

  function handleSearch(event: FormEvent<HTMLDivElement>) {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.matches(".catalog-search")) return;
    event.preventDefault();
    const q = String(new FormData(form).get("q") ?? "").trim();
    if (isGuide) {
      const params = new URLSearchParams(location.search);
      if (q) params.set("q", q);
      else params.delete("q");
      navigate({ pathname: "/halloween", search: params.toString() });
    }
  }

  return <MediaPreferences.Provider value={{ external: consent?.external === true, openPreferences }}>
    <div ref={root} lang="es" data-mobile-navigation={footerOnly ? undefined : ""} data-footer-only={footerOnly || undefined} className={holiday ? "prelaunch holiday-shell" : "prelaunch"} data-concept="cinema" data-route={page} data-theme={theme} data-reference="rojo"
      data-postlaunch={!isGuide || undefined} data-tf-page={!discovery && !["home", "asuncion", "halloween"].includes(page)} onClick={handleClick} onSubmit={handleSearch}>
      {!footerOnly && <><a className="skip" href="#main" onClick={e => { e.preventDefault(); root.current?.querySelector<HTMLElement>("main")?.focus(); }}>Saltar al contenido</a>
      <PublicHeader center={headerCenter} guide={isGuide} onOpenParty={onOpenParty} />
      <main id="main" tabIndex={-1}><div className={"pl-" + page}>{children}</div></main></>}
      {!yearEnd && <PublicFooter guide={isGuide} />}
      {!footerOnly && (!consent || (consent.version < 3 && consent.analytics && providerEnabled("ga4"))) && <ConsentBanner reviewStatistics={!!consent} />}
      <ConsentDialog />
      {!persisted && <p className="pl-storage-notice" role="status">La preferencia se aplica en esta visita. El navegador no permitió guardarla.</p>}
    </div>
  </MediaPreferences.Provider>;
}
