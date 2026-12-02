import type { Plugin } from "vite";
import { octoberPaths } from "./src/components/prelaunch/publicPaths";
import program from "./src/content/halloween-2026.public.json";

// The static host has no SPA rewrite. Give the original bookmarks real HTML entry points.
export function publicPageEntries(): Plugin {
  const paths = new Set<string>([...octoberPaths, ...program.events.map(event => "/halloween/fiesta/" + event.slug)]);

  return {
    name: "tairet-public-page-entries",
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const index = bundle["index.html"];
        if (index?.type !== "asset") this.error("Falta la entrada HTML del B2C.");
        // The hash is available only in the browser. Warm the active route's module and styles
        // while React starts. Vite still applies CSS in its normal dependency order.
        const entries: Record<string, string[]> = {};
        for (const item of Object.values(bundle)) {
          if (item.type !== "chunk" || !["render", "Index", "LinkedPage", "AllBars", "AllClubs", "ClubProfile", "BarProfile", "YearEndCampaign"].includes(item.name)) continue;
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
          const routes = {"":"Index","/inicio":"Index","/asuncion":"LinkedPage","/asuncion/categorias":"LinkedPage","/mapa":"LinkedPage","/bares":"AllBars","/asuncion/bares":"AllBars","/discotecas":"AllClubs","/asuncion/discotecas":"AllClubs","/fin-de-ano":"YearEndCampaign"};
          const entry = routes[bootPath] || (bootPath.startsWith("/bar/") ? "BarProfile" : bootPath.startsWith("/club/") ? "ClubProfile" : "");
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
        index.source = String(index.source).replace("</head>", warm + "</head>");
        for (const path of paths) {
          this.emitFile({ type: "asset", fileName: path.slice(1) + "/index.html", source: index.source });
        }
      },
    },
  };
}
