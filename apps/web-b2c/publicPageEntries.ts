import type { Plugin } from "vite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { verifyFavicons } from "./scripts/verifyFavicons";
import { octoberPaths, yearEndPaths } from "./src/components/prelaunch/publicPaths";
import program from "./src/content/halloween-2026.public.json";
import venues from "./src/content/venues.public.json";
import { discoveryLinks, publicSeo, siteOrigin, type PublicSeo } from "./src/lib/publicSeo";

function escapeHtml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const navigation = discoveryLinks.map(([path, label]) => `<li><a href="${path}">${label}</a></li>`).join("");

function renderPage(template: string, page?: PublicSeo) {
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
    if (page.archived) head += '\n    <meta name="robots" content="noindex, follow">';
    summary = `<main><h1>${escapeHtml(page.heading)}</h1><p>${description}</p><nav aria-label="Explorar TAIRET"><ul>${navigation}</ul></nav></main>`;
  }
  return template.replace("<!-- public-page-head -->", () => head)
    .replace("<!-- public-page-summary -->", () => summary);
}

export function publicPageEntries(): Plugin {
  const archive = new Map(program.events.map(event => ["/halloween/fiesta/" + event.slug, event.name]));
  // Only approved public names are prerendered. Profiles still read their live data from the API.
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
        return renderPage(html, publicSeo(path, archive.get(path)));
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
