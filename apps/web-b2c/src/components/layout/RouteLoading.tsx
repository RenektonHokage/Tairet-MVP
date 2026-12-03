import {
  Component,
  lazy,
  useLayoutEffect,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode,
} from "react";
import { parsePath, useLocation } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { recoverAssetsIfSafe } from "@/lib/assetRecovery";

const listeners = new Set<() => void>();
let slowModules = 0;
let displayedPath: string | null = null;
function notify() {
  for (const listener of listeners) listener();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  window.addEventListener("hashchange", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
    window.removeEventListener("hashchange", listener);
  };
}
function waitingForDestination() {
  const destination = parsePath(window.location.hash.slice(1)).pathname || "/";
  return (
    slowModules > 0 && displayedPath !== null && destination !== displayedPath
  );
}

export function lazyPage<Props extends object>(
  load: () => Promise<{ default: ComponentType<Props> }>,
) {
  return lazy(() => {
    let slow = false;
    const timer = window.setTimeout(() => {
      slow = true;
      slowModules++;
      notify();
    }, 220);
    return load().finally(() => {
      window.clearTimeout(timer);
      if (slow) {
        slowModules--;
        notify();
      }
    });
  });
}

export function RouteSurface({ children }: { children: ReactNode }) {
  const { pathname, key } = useLocation();
  const { isAuthenticated } = useAuth();
  // A shared lazy module can serve several destinations while the previous page stays visible.
  useLayoutEffect(() => {
    document.getElementById("app-startup")?.remove();
    displayedPath = pathname;
    notify();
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
  const pending = useSyncExternalStore(
    subscribe,
    waitingForDestination,
    () => false,
  );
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
