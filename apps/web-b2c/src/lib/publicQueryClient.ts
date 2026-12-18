import { QueryClient } from "@tanstack/react-query";

export const publicQueryClient = new QueryClient();

// Start the confirmed destination's API read alongside its code. Both hooks use the same query keys.
export function warmPublicRoute(hash: string) {
  const path = hash.slice(1).split(/[?#]/, 1)[0].replace(/\/$/, "");
  const profile = /^\/(?:bar|club)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(path);
  if (profile) {
    void import("@/hooks/usePublicProfile").then(({ profileQuery }) => publicQueryClient.prefetchQuery(profileQuery(profile[1]))).catch(() => {});
  } else if (["/asuncion", "/asuncion/categorias", "/asuncion/bares", "/asuncion/discotecas", "/bares", "/discotecas", "/mapa/asuncion", "/mapa/san-bernardino", "/san-bernardino", "/san-bernardino/categorias", "/san-bernardino/bares", "/san-bernardino/discotecas"].includes(path)) {
    void import("./publicDiscovery").then(({ discoveryQuery }) => publicQueryClient.prefetchQuery(discoveryQuery)).catch(() => {});
  }
}
