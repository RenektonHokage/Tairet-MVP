import { queryOptions, useQuery } from "@tanstack/react-query";
import { getLocalBySlug } from "@/lib/locals";

export function profileQuery(slug: string | undefined) {
  return queryOptions({
    queryKey: ["public", "profile", slug],
    queryFn: ({ signal }) => slug ? getLocalBySlug(slug, signal) : null,
    staleTime: query => query.state.data?.commercial_mode === "informational" ? 45_000 : 0,
    refetchOnWindowFocus: "always",
    retry: false,
  });
}

export function usePublicProfile(slug?: string) {
  return useQuery(profileQuery(slug));
}
