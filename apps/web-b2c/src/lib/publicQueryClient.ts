import { QueryClient } from "@tanstack/react-query";
import { withdrawnAsuncionBars } from "../components/prelaunch/publicPaths";

export const publicQueryClient = new QueryClient();

export function warmDiscovery() {
  // The old header unmounts before the city subscribes. Keep this shared prefetch
  // alive across that handoff instead of aborting it and fetching the same list twice.
  void import("./publicDiscovery").then(({ discoveryQuery, readPublishedVenues }) =>
    publicQueryClient.prefetchQuery({ ...discoveryQuery, queryFn: () => readPublishedVenues() }),
  ).catch(() => {});
}

// Start the confirmed destination's API read alongside its code. Both hooks use the same query keys.
export function warmPublicRoute(hash: string) {
  const path = hash.slice(1).split(/[?#]/, 1)[0].replace(/\/$/, "");
  const profile = /^\/(?:bar|club)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(path);
  if (profile) {
    if (withdrawnAsuncionBars.some(slug => path === "/bar/" + slug)) return warmDiscovery();
    void import("@/hooks/usePublicProfile").then(({ profileQuery }) => publicQueryClient.prefetchQuery(profileQuery(profile[1]))).catch(() => {});
  } else if (["/asuncion", "/asuncion/categorias", "/asuncion/bares", "/asuncion/discotecas", "/bares", "/discotecas", "/mapa/asuncion", "/mapa/san-bernardino", "/san-bernardino", "/san-bernardino/categorias", "/san-bernardino/bares", "/san-bernardino/discotecas"].includes(path)) {
    warmDiscovery();
  }
}
