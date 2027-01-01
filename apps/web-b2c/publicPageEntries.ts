import type { Plugin } from "vite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { verifyFavicons } from "./scripts/verifyFavicons";
import { withSitemapDates } from "./scripts/sitemapDates";
import { octoberPaths, yearEndPaths } from "./src/components/prelaunch/publicPaths";
import program from "./src/content/halloween-2026.public.json";
import venues from "./src/content/venues.public.json";
import { aboutName, aboutPath, aboutSections } from "./src/content/tairet";
import holidayRoutes from "./src/components/yearEnd/guide/routes.json";
import { archivedParty, when } from "./src/components/yearEnd/guide/calendar";
import holidayProgram from "./src/components/yearEnd/guide/program.json";
import { holidayRoutes as projectRoutes } from "./scripts/holiday-routes";
import { holidayDocument } from "./src/lib/holidaySeo";
import { linkedVenues } from "./src/lib/holidayVenues";
import { categoryIntro, categoryLocation, cityPaths, sanberBarPlans, venueCategoryPage, venueDescriptor } from "./src/lib/venueCategories";
import { profileSeasonLines, profileWeekLines } from "./src/lib/venueOpeningHours";
import { planPath } from "./src/components/yearEnd/guide/planLinks";
import { discoveryLinks, guideArchived, publicSchemas, publicSeo, siteOrigin, socialImage, venueCategory, venueHighlights, type PublicSeo, type VenueDetail } from "./src/lib/publicSeo";

const holidayPages = new Map(holidayProgram.map(e => ["/fin-de-ano/fiesta/" + e.slug, e]));

function escapeHtml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function calendarDate(iso: string) {
  const [year, month, day] = iso.split("-");
  return `<time datetime="${escapeHtml(iso)}">${escapeHtml([day, month, year].join("/"))}</time>`;
}

// A static document cannot know which shift is active when it is read.
// The public index already separates regular hours, dated nights and ticket copy.
function catalogSchedule(venue: VenueDetail, path: string) {
  const hours = profileWeekLines(venue).filter(line => !line.endsWith(": Cerrado"));
  const seasonal = profileSeasonLines(venue);
  const dates = venue.dates.map(d => {
    const act = path === "/san-bernardino/discotecas" && (d.announcement || d.artist);
    return [calendarDate(d.iso), escapeHtml(d.hours), act && escapeHtml(act)].filter(Boolean).join(" · ");
  });
  const label = venue.seasonalHours ? "Horario de temporada" : "Horario habitual";
  return (hours.length ? " · " + label + " · " + escapeHtml(hours.join(" · ")) : "") +
    (seasonal.length ? " · Horarios de temporada · " + escapeHtml(seasonal.join(" · ")) : "") +
    (dates.length ? " · Fechas anunciadas · " + dates.join(" · ") : "");
}

// Use only the published indexes for the initial HTML. The React catalog still owns
// filtering, availability and the visible layout after startup.
export function publicNavigation(page: PublicSeo) {
  const path = new URL(page.canonical).pathname;
  // Keep local category links ahead of the global navigation on city and
  // profile documents. Each path gets one anchor, including overlapping links.
  const links = new Map<string, string>();
  const category = venueCategory(path);
  const catalog = venueCategoryPage(path);
  const cityPath = path.replace(/\/categorias$/, "");
  const isCity = cityPath === "/asuncion" || cityPath === "/san-bernardino";
  const localLinks = isCity ? [cityPath + "/bares", cityPath + "/discotecas"]
    : category ? [category] : catalog?.related ?? [];
  for (const url of localLinks) links.set(url, venueCategoryPage(url)!.heading);
  if (page.venue && category) links.set(cityPaths[page.venue.city], page.venue.city);
  for (const [url, label] of discoveryLinks) if (!links.has(url)) links.set(url, label);
  if (path === "/") links.set(aboutPath, aboutName);
  if (path === aboutPath) {
    for (const section of aboutSections) {
      for (const [url] of section.links) links.delete(url); // Already linked in the corresponding section.
    }
  }
  if (guideArchived) links.delete("/fin-de-ano/guia");
  const highlights = new Map<string, { text: string; schedule?: string }>();
  if (path === "/san-bernardino") {
    highlights.set(path + "/bares", { text: "Cartas, horarios y reservas" });
    highlights.set(path + "/discotecas", { text: "Fechas y artistas de verano" });
  }
  if (isCity && path === cityPath) {
    for (const category of localLinks) {
      for (const [href, name] of Object.entries(venues).sort((a, b) => a[1].localeCompare(b[1], "es"))) {
        if (venueCategory(href) === category) links.set(href, name);
      }
    }
  }
  if (catalog) {
    for (const part of categoryIntro(path)) {
      if (typeof part !== "string") links.delete(part.href);
    }
    const national = path === "/bares" || path === "/discotecas";
    const prefix = path.endsWith("/bares") ? "/bar/" : "/club/";
    for (const [href, name] of Object.entries(venues).sort((a, b) => a[1].localeCompare(b[1], "es"))) {
      if (national ? href.startsWith(prefix) : venueCategory(href) === path) {
        links.set(href, name);
        const venue = publicSeo(href)?.venue;
        if (venue) {
          const place = categoryLocation(venue.city, venue.area || venue.discoveryArea);
          const plans = path === "/san-bernardino/bares"
            ? [...sanberBarPlans(venue.description), ...(venue.amenities ?? [])] : [];
          highlights.set(href, {
            text: [place, national && place !== venue.city && venue.city,
              venueDescriptor(venue.description), ...plans, venueHighlights(venue), venue.barService?.label].filter(Boolean).join(" · "),
            schedule: catalogSchedule(venue, path),
          });
        }
      }
    }
  }
  const event = holidayPages.get(path);
  if (event) {
    const { venue, series } = linkedVenues(event);
    for (const local of [venue, series]) if (local) links.set(local.path, "Ver perfil de " + local.name);
  }
  if (path === "/fin-de-ano/guia") {
    for (const [href, party] of holidayPages) {
      if (archivedParty(party)) continue;
      links.set(href, party.title);
      highlights.set(href, { text: [party.start, party.place, party.city].filter(Boolean).join(" · ") });
    }
  }
  let position = 0;
  return Array.from(links, ([href, label]) => {
    const party = holidayPages.get(href);
    const date = party ? ` · <time datetime="${escapeHtml(party.date)}">${escapeHtml(when(party))}</time>` : "";
    const highlight = highlights.get(href);
    const detail = highlight?.text ? " · " + escapeHtml(highlight.text) : "";
    if ((catalog && Object.hasOwn(venues, href)) || (path === "/fin-de-ano/guia" && party)) {
      return `<li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">` +
        `<meta itemprop="position" content="${++position}"><a href="${escapeHtml(href)}" itemprop="url">` +
        `<span itemprop="name">${escapeHtml(label)}</span></a>${date}${detail}${highlight?.schedule ?? ""}</li>`;
    }
    return `<li><a href="${escapeHtml(href)}">${escapeHtml(label)}</a>${date}${detail}</li>`;
  }).join("");
}

function initialContent(page: PublicSeo) {
  const paragraphs = (lines: readonly string[]) => lines.filter(Boolean).map(s => "<p>" + escapeHtml(s) + "</p>").join("");
  if (page.canonical === siteOrigin + aboutPath) {
    return paragraphs([page.description]) + aboutSections.map(section =>
      "<h2>" + escapeHtml(section.title) + "</h2>" +
      paragraphs(section.paragraphs) +
      section.links.map(([url, label]) => `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`).join(" · ")
    ).join("");
  }
  if (page.holiday) return paragraphs([page.archived ? "Evento finalizado" : "", ...page.holiday.summary]);
  const v = page.venue;
  if (!v) {
    const path = new URL(page.canonical).pathname;
    if (!venueCategoryPage(path)) return paragraphs([page.description]);
    return "<p>" + categoryIntro(path).map(part => typeof part === "string" ? escapeHtml(part) :
      `<a href="${escapeHtml(part.href)}" aria-label="${escapeHtml(part.label)}">${escapeHtml(part.text)}</a>`
    ).join("") + "</p>";
  }
  const address = v.address.endsWith(v.city) ? v.address : v.address + ", " + v.city;
  const facts = paragraphs([v.description, venueHighlights(v), v.barService?.label ?? "",
    v.district ? v.district + " · " + v.city : "", "Dirección · " + address, v.area || ""]);
  const seasonal = profileSeasonLines(v);
  const heading = v.seasonalHours ? "Horario de temporada" : "Horario habitual";
  const sections = v.topics?.until ? [] : [
    v.topics?.menu && "Carta", v.topics?.tickets && "Entradas", v.topics?.tables && "Mesas",
  ].filter(Boolean);
  const summary = sections.length ? paragraphs([sections.join(" · ")]) : "";
  const week = v.regularHours.length ? "<h2>" + heading + "</h2>" + paragraphs(profileWeekLines(v)) : "";
  const season = seasonal.length ? "<h2>Horarios de temporada</h2>" + paragraphs(seasonal) : "";
  const extras = v.amenities?.length ? "<h2>Información adicional</h2>" + paragraphs(v.amenities) : "";
  const announcements: string[] = [];
  const posters = v.dates.filter(d => !d.hours && d.artist)
    .map(d => `<p>${calendarDate(d.iso)} · ${escapeHtml(d.artist!)}</p>`);
  const dates = v.dates.filter(d => d.hours).map(date => {
    const { iso, hours } = date;
    const label = calendarDate(iso);
    if ("announcement" in date && date.announcement) {
      announcements.push(`<p>${label} · ${escapeHtml(date.announcement)}</p>`);
    }
    return `<p>${label} · ${escapeHtml(hours)}</p>`;
  });
  return facts + summary + week + season + extras + (dates.length ? "<h2>Horarios</h2>" + dates.join("") : "")
    + (posters.length ? "<h2>Fechas anunciadas</h2>" + posters.join("") : "")
    + (announcements.length ? "<h2>Entradas por fecha</h2>" + announcements.join("") : "");
}

export function renderPage(template: string, page?: PublicSeo, noindex = page?.archived) {
  // Hash links can enter the guide through any document, including the indexable home page.
  if (guideArchived) template = template.replace("<html ", "<html data-guide-archived ");
  let head = "<title>TAIRET</title>";
  let summary = "";
  if (page) {
    const event = holidayPages.get(new URL(page.canonical).pathname);
    if (event) page = holidayDocument(event);
    const title = escapeHtml(page.title);
    const description = escapeHtml(page.description);
    const canonical = escapeHtml(page.canonical);
    head = `<title>${title}</title>
    <meta name="description" content="${description}">
    <link rel="canonical" href="${canonical}">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:url" content="${canonical}">
    <meta name="twitter:title" content="${title}">
    <meta name="twitter:description" content="${description}">`;
    if (noindex) head += '\n    <meta name="robots" content="noindex, follow">';
    if (event && !noindex) {
      // Discover the JPEG early but let the shell load first. The mounted image raises its priority.
      head += `\n    <link rel="preload" as="image" media="not all" fetchpriority="low" data-entry-flyer="${escapeHtml(new URL(page.canonical).pathname)}" href="${escapeHtml(event.art)}">`;
    }
    for (const [id, schema] of noindex ? [] : publicSchemas(page)) {
      head += `\n    <script id="${id}" type="application/ld+json">` +
        JSON.stringify(schema).replace(/</g, "\\u003c") + '</script>';
    }
    const body = initialContent(page);
    const path = new URL(page.canonical).pathname;
    const category = venueCategoryPage(path);
    const heading = category ? ' id="catalog-title" itemprop="name"' : "";
    const list = category || (path === "/fin-de-ano/guia" && !guideArchived)
      ? ' itemscope itemtype="https://schema.org/ItemList"' + (category ? ' itemref="catalog-title"' : "") : "";
    summary = `<main><h1${heading}>${escapeHtml(page.heading)}</h1>${body}<nav aria-label="Explorar TAIRET"><ul${list}>${publicNavigation(page)}</ul></nav></main>`;
  }
  for (const [key, value] of Object.entries(socialImage(page))) {
    if (value) head += `\n    <meta ${key.startsWith("og:") ? "property" : "name"}="${key}" content="${escapeHtml(value)}" />`;
  }
  return template.replace("<!-- public-page-head -->", () => head)
    .replace("<!-- public-page-summary -->", () => summary);
}

// The share link has a short preview. Keep selections out of the sitemap and
// use only the public guide for its canonical URL and fallback navigation.
function renderPlan(template: string) {
  return renderPage(template, {
    title: "Plan compartido | TAIRET",
    heading: "Plan compartido",
    description: "Mirá las fiestas que te compartieron para Navidad y Año Nuevo.",
    canonical: siteOrigin + "/fin-de-ano/guia",
    archived: false,
  }, true);
}

export function publicPageEntries(): Plugin {
  if (JSON.stringify(projectRoutes()) !== JSON.stringify(holidayRoutes)) {
    throw new Error("Actualizá el índice con pnpm exec tsx scripts/holiday-routes.ts");
  }
  const archive = new Map(program.events.map(event => ["/halloween/fiesta/" + event.slug, event.name]));
  // The public index cannot introduce a new venue. Profiles still read the API at runtime.
  for (const path of Object.keys(venues)) {
    if (!venueCategory(path)) throw new Error("Falta el índice para " + path);
  }
  const profiles = [...Object.keys(venues), ...yearEndPaths];
  const paths = new Set<string>([...octoberPaths, ...profiles, ...archive.keys()]);

  return {
    name: "tairet-public-page-entries",
    writeBundle({ dir }) {
      if (!dir) this.error("Falta el directorio de salida del B2C.");
      verifyFavicons(dir);
    },
    transformIndexHtml: {
      order: "pre",
      handler(html, context) {
        if (!context.server) return;
        const path = (context.originalUrl ?? context.path).split(/[?#]/, 1)[0].replace(/\/(?:index\.html)?$/, "") || "/";
        return path === planPath ? renderPlan(html) : renderPage(html, publicSeo(path, archive.get(path)));
      },
    },
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const index = bundle["index.html"];
        if (index?.type !== "asset") this.error("Falta la entrada HTML del B2C.");
        // The hash is available only in the browser. Warm the active route's module and styles
        // while React starts. Vite still applies CSS in its normal dependency order.
        const entries: Record<string, string[]> = {};
        for (const item of Object.values(bundle)) {
          if (item.type !== "chunk" || !["render", "Index", "LinkedPage", "LinkedPages", "Eventos", "AllBars", "AllClubs", "ClubProfile", "BarProfile", "YearEndCampaign","YearEndGuide","HolidayProfile"].includes(item.name)) continue;
          const styles = new Set<string>();
          const seen = new Set<string>();
          function collect(name: string) {
            if (seen.has(name)) return;
            seen.add(name);
            const chunk = bundle[name];
            if (chunk?.type !== "chunk") return;
            chunk.viteMetadata?.importedCss.forEach(file => styles.add(file));
            chunk.imports.forEach(collect);
          }
          collect(item.fileName);
          entries[item.name] = [item.fileName, ...styles];
        }
        // Fetch the shared layout and its static imports in the same round trip as the
        // route. Never follow dynamic imports (maps, dialogs or private destinations).
        const layout = Object.values(bundle).find(item => item.type === "chunk" && item.name === "PublicLayout");
        const shared = layout?.type === "chunk" ? [layout.fileName, ...layout.imports.filter(key => {
          const dep = bundle[key];
          return dep?.type === "chunk" && !dep.isEntry && dep.name !== "render";
        })] : [];
        const warm = `<script>
          const routes = {"":"Index","/inicio":"Index","/asuncion":"LinkedPage","/asuncion/categorias":"LinkedPage","/mapa":"LinkedPage","/bares":"AllBars","/asuncion/bares":"AllBars","/discotecas":"AllClubs","/asuncion/discotecas":"AllClubs","/fin-de-ano":"YearEndCampaign","/fin-de-ano/guia":"YearEndGuide","/ciudades":"LinkedPage","/san-bernardino":"LinkedPage","/san-bernardino/categorias":"LinkedPage","/mapa/asuncion":"LinkedPage","/mapa/san-bernardino":"LinkedPage","/san-bernardino/bares":"AllBars","/san-bernardino/discotecas":"AllClubs"};
          routes["/eventos"] = "Eventos";
          routes["/contacto"] = routes["/para-locales/bares"] = routes["/para-locales/discotecas"] = routes["/para-locales/organizadores"] = "LinkedPages";
          const entry = routes[bootPath] || (bootPath.startsWith("/fin-de-ano/fiesta/") ? "HolidayProfile" : bootPath.startsWith("/bar/") ? "BarProfile" : bootPath.startsWith("/club/") ? "ClubProfile" : "");
          const entries = ${JSON.stringify(entries)};
          const assets = new Set([...(entries.render || []), ...(entries[entry] || []), ...(entries[entry] ? ${JSON.stringify(shared)} : [])]);
          if (location.hostname !== "tairet.com.py") assets.forEach(file => {
            if (document.querySelector('link[href="/' + file + '"]')) return;
            const link = document.createElement("link");
            const script = file.endsWith(".js");
            link.rel = script ? "modulepreload" : "preload";
            link.crossOrigin = "";
            if (!script) link.as = "style";
            link.href = "/" + file;
            document.head.append(link);
          });
        </script>`;
        const template = String(index.source).replace("</head>", warm + "</head>");
        index.source = renderPage(template, publicSeo("/"));
        this.emitFile({ type: "asset", fileName: planPath.slice(1) + "/index.html", source: renderPlan(template) });
        // Newly published venues without a static entry still use the neutral fallback.
        this.emitFile({ type: "asset", fileName: "venue-entry.html", source: renderPage(template) });
        const source = readFileSync(resolve(__dirname, "public/sitemap.xml"), "utf8");
        const sitemap = guideArchived
          ? source.split("\n").filter(line => !line.includes("<loc>" + siteOrigin + "/fin-de-ano/guia</loc>")).join("\n")
          : source;
        const links = profiles.filter(path => !publicSeo(path)?.archived)
          .map(path => "  <url><loc>" + siteOrigin + path + "</loc></url>").join("\n");
        const xml = sitemap.replace("</urlset>", links + "\n</urlset>");
        this.emitFile({ type: "asset", fileName: "sitemap.xml", source: withSitemapDates(xml) });
        for (const path of paths) {
          const page = publicSeo(path, archive.get(path));
          if (!page) this.error("Faltan metadatos públicos para " + path);
          this.emitFile({ type: "asset", fileName: path.slice(1) + "/index.html", source: renderPage(template, page) });
        }
      },
    },
  };
}
