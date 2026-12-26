import type { Plugin } from "vite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { verifyFavicons } from "./scripts/verifyFavicons";
import { octoberPaths, yearEndPaths } from "./src/components/prelaunch/publicPaths";
import program from "./src/content/halloween-2026.public.json";
import venues from "./src/content/venues.public.json";
import holidayRoutes from "./src/components/yearEnd/guide/routes.json";
import { planPath } from "./src/components/yearEnd/guide/planLinks";
import { discoveryLinks, publicSeo, siteOrigin, socialImage, venueCategory, venueSchema, type PublicSeo } from "./src/lib/publicSeo";

function escapeHtml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Use only the published indexes for the initial HTML. The React catalog still owns
// filtering, availability and the visible layout after startup.
export function publicNavigation(page: PublicSeo) {
  const path = new URL(page.canonical).pathname;
  const links = new Map<string, string>(discoveryLinks);
  const cityPath = path.replace(/\/categorias$/, "");
  if (cityPath === "/asuncion" || cityPath === "/san-bernardino") {
    links.set(cityPath + "/bares", "Bares en " + links.get(cityPath));
    links.set(cityPath + "/discotecas", "Discotecas en " + links.get(cityPath));
  }
  if (/^\/(?:(?:asuncion|san-bernardino)\/)?(?:bares|discotecas)$/.test(path)) {
    const national = path === "/bares" || path === "/discotecas";
    const prefix = path.endsWith("/bares") ? "/bar/" : "/club/";
    if (national) {
      for (const zone of ["/asuncion", "/san-bernardino"]) {
        links.set(zone + path, publicSeo(zone + path)!.heading);
      }
    }
    for (const [href, name] of Object.entries(venues)) {
      if (national ? href.startsWith(prefix) : venueCategory(href) === path) links.set(href, name);
    }
  }
  const category = venueCategory(path);
  if (category) links.set(category, publicSeo(category)!.heading);
  if (path === "/fin-de-ano/guia") {
    for (const event of holidayRoutes) links.set("/fin-de-ano/fiesta/" + event.slug, event.title);
  }
  return Array.from(links, ([href, label]) =>
    `<li><a href="${escapeHtml(href)}">${escapeHtml(label)}</a></li>`).join("");
}

export function renderPage(template: string, page?: PublicSeo, noindex = page?.archived) {
  let head = "<title>TAIRET</title>";
  let summary = "";
  if (page) {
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
    const schema = venueSchema(page);
    if (schema) {
      head += '\n    <script id="tairet-venue-schema" type="application/ld+json">' +
        JSON.stringify(schema).replace(/</g, "\\u003c") + '</script>';
    }
    const v = page.venue;
    const address = v && (v.address.endsWith(v.city) ? v.address : v.address + ", " + v.city);
    const body = v && address
      ? `<p>${escapeHtml(v.description)}</p><p>Dirección · ${escapeHtml(address)}</p>`
      : `<p>${description}</p>`;
    summary = `<main><h1>${escapeHtml(page.heading)}</h1>${body}<nav aria-label="Explorar TAIRET"><ul>${publicNavigation(page)}</ul></nav></main>`;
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
          if (item.type !== "chunk" || !["render", "Index", "LinkedPage", "AllBars", "AllClubs", "ClubProfile", "BarProfile", "YearEndCampaign","YearEndGuide","HolidayProfile"].includes(item.name)) continue;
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
        const warm = `<script>
          const routes = {"":"Index","/inicio":"Index","/asuncion":"LinkedPage","/asuncion/categorias":"LinkedPage","/mapa":"LinkedPage","/bares":"AllBars","/asuncion/bares":"AllBars","/discotecas":"AllClubs","/asuncion/discotecas":"AllClubs","/fin-de-ano":"YearEndCampaign","/fin-de-ano/guia":"YearEndGuide","/ciudades":"LinkedPage","/san-bernardino":"LinkedPage","/san-bernardino/categorias":"LinkedPage","/mapa/asuncion":"LinkedPage","/mapa/san-bernardino":"LinkedPage","/san-bernardino/bares":"AllBars","/san-bernardino/discotecas":"AllClubs"};
          const entry = routes[bootPath] || (bootPath.startsWith("/fin-de-ano/fiesta/") ? "HolidayProfile" : bootPath.startsWith("/bar/") ? "BarProfile" : bootPath.startsWith("/club/") ? "ClubProfile" : "");
          const entries = ${JSON.stringify(entries)};
          const assets = new Set([...(entries.render || []), ...(entries[entry] || [])]);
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
        const sitemap = readFileSync(resolve(__dirname, "public/sitemap.xml"), "utf8");
        const links = profiles.map(path => "  <url><loc>" + siteOrigin + path + "</loc></url>").join("\n");
        this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemap.replace("</urlset>", links + "\n</urlset>") });
        for (const path of paths) {
          const page = publicSeo(path, archive.get(path));
          if (!page) this.error("Faltan metadatos públicos para " + path);
          this.emitFile({ type: "asset", fileName: path.slice(1) + "/index.html", source: renderPage(template, page) });
        }
      },
    },
  };
}
