import { Component, useLayoutEffect, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { recoverAssetsIfSafe } from "@/lib/assetRecovery";
import { markRouteDisplayed, useSlowDestination } from "./routeProgress";

export function RouteSurface({ children }: { children: ReactNode }) {
  const { pathname, key } = useLocation();
  const { isAuthenticated } = useAuth();
  // A shared lazy module can serve several destinations while the previous page stays visible.
  useLayoutEffect(() => {
    document.getElementById("app-startup")?.remove();
    markRouteDisplayed(pathname);
    void recoverAssetsIfSafe();
  }, [pathname, key]);
  return (
    <div data-app-page={pathname} data-preserve-session={isAuthenticated || undefined} style={{ display: "contents" }}>
      <RouteErrorBoundary pathname={pathname}>{children}</RouteErrorBoundary>
    </div>
  );
}

type RouteBoundaryProps = { pathname: string; children: ReactNode };
type RouteBoundaryState = { pathname: string; failed: boolean };

class RouteErrorBoundary extends Component<RouteBoundaryProps, RouteBoundaryState> {
  state: RouteBoundaryState = { pathname: this.props.pathname, failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  static getDerivedStateFromProps({ pathname }: RouteBoundaryProps, state: RouteBoundaryState) {
    return pathname === state.pathname ? null : { pathname, failed: false };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    // React.lazy caches a rejected import. Manual retry also works when automatic recovery is unsafe.
    return (
      <main data-route-load-error="" className="grid min-h-[70svh] place-content-center gap-4 px-6 text-center">
        <h1 role="alert" className="text-xl font-semibold">No pudimos abrir esta página.</h1>
        <button type="button" className="mx-auto rounded-full border px-5 py-2 font-medium"
          onClick={() => window.location.reload()}>Reintentar</button>
      </main>
    );
  }
}

export function RouteProgress() {
  const { destination: pending, displayedPath } = useSlowDestination();
  // Both Home and Eventos show progress inside the guide ticket.
  if (pending === "/fin-de-ano/guia" &&
      (displayedPath === "/" || displayedPath === "/inicio" || displayedPath === "/eventos")) return null;
  return pending ? (
    <div
      className="pointer-events-none fixed right-4 top-3 z-50 rounded-full border bg-background px-3 py-1 text-sm font-medium text-foreground shadow-sm"
      role="status"
      aria-label="Abriendo página"
    >
      <div className="tairet-route-progress" aria-hidden="true"><span /></div>
      Abriendo página…
    </div>
  ) : null;
}
