import {
  lazy,
  useLayoutEffect,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode,
} from "react";
import { parsePath, useLocation } from "react-router-dom";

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
  // A shared lazy module can serve several destinations while the previous page stays visible.
  useLayoutEffect(() => {
    document.getElementById("app-startup")?.remove();
    displayedPath = pathname;
    notify();
  }, [pathname, key]);
  return (
    <div data-app-page={pathname} style={{ display: "contents" }}>
      {children}
    </div>
  );
}

export function RouteProgress() {
  const pending = useSyncExternalStore(
    subscribe,
    waitingForDestination,
    () => false,
  );
  return pending ? (
    <div
      className="tairet-route-progress"
      role="status"
      aria-label="Abriendo página"
    >
      <span />
    </div>
  ) : null;
}
