import { lazy, useSyncExternalStore, type ComponentType } from "react";
import { parsePath } from "react-router-dom";

const listeners = new Set<() => void>();
let slowModules = 0;
let displayedPath: string | null = null;
function notify() {
  for (const listener of listeners) listener();
}
export function markRouteDisplayed(path: string) {
  displayedPath = path;
  notify();
}

function subscribe(listener: () => void) {
  // Link pushes a history entry without a hashchange. A second tap after Back
  // can reuse an already pending import, so its delay timer won't run again.
  const onLink = (event: MouseEvent) => {
    if (slowModules && event.target instanceof Element && event.target.closest("a[href]")) listener();
  };
  window.addEventListener("click", onLink);
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  window.addEventListener("hashchange", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("click", onLink);
    window.removeEventListener("popstate", listener);
    window.removeEventListener("hashchange", listener);
  };
}
function waitingForDestination() {
  const destination = parsePath(window.location.hash.slice(1)).pathname || "/";
  return slowModules > 0 && displayedPath !== null && destination !== displayedPath
    ? destination
    : null;
}

export function useSlowDestination() {
  const destination = useSyncExternalStore(subscribe, waitingForDestination, () => null);
  return { destination, displayedPath };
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
