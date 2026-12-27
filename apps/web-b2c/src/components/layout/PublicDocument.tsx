import { useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { UNSAFE_NavigationContext, useLocation, type To } from "react-router-dom";
import { publicSeo, siteOrigin } from "@/lib/publicSeo";
import { updatePageHead } from "@/lib/publicPageHead";
import { resolvePublicEntry, venuePath } from "../prelaunch/publicPaths";

function PageHead() {
  const { pathname } = useLocation();
  const [entryPath] = useState(() => window.location.pathname === pathname && resolvePublicEntry(window.location) ? pathname : undefined);
  useLayoutEffect(() => {
    // Leave the previous history entry intact so Back and refresh reopen the original document.
    const url = window.location;
    if (entryPath && url.pathname === entryPath && pathname !== entryPath && url.hash.startsWith("#/")) {
      window.history.replaceState(window.history.state, "", "/" + url.search + url.hash);
    }
    const page = publicSeo(pathname);
    // Direct holiday documents already have the complete flyer and Event.
    // Keep them while the lazy route loads. Never carry them to another URL.
    if (page && pathname.startsWith("/fin-de-ano/fiesta/") &&
        document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href === page.canonical &&
        (document.getElementById("tairet-event-schema") || page.archived)) return;
    updatePageHead(page);
  }, [pathname, entryPath]);
  return null;
}

export default function PublicDocument({ children }: { children: ReactNode }) {
  const navigation = useContext(UNSAFE_NavigationContext);
  // Only change the href rendered by Link. HashRouter still owns push, replace, state and Back.
  const documentLinks = useMemo(() => ({
    ...navigation,
    navigator: {
      ...navigation.navigator,
      createHref(to: To) {
        const href = navigation.navigator.createHref(to);
        if (!href.startsWith("#/")) return href;
        if (window.location.pathname === "/" && window.location.search) return href;
        const path = href.slice(1);
        if (!/[?#]/.test(path)) {
          const page = publicSeo(path);
          if (page) return page.canonical.slice(siteOrigin.length);
          if (venuePath.test(path)) return path;
        }
        // Hash-only workflows must open from the root even when copied from an archive or profile.
        return window.location.pathname === "/" ? href : "/" + href;
      },
    },
  }), [navigation]);
  return <UNSAFE_NavigationContext.Provider value={documentLinks}>
    <PageHead />
    {children}
  </UNSAFE_NavigationContext.Provider>;
}
