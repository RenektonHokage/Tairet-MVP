import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import { observeAnalyticsRoute } from "./analyticsRuntime";

export default function AnalyticsRouteCoordinator() {
  const { pathname, search, hash } = useLocation();
  useLayoutEffect(() => {
    observeAnalyticsRoute(pathname);
  }, [pathname, search, hash]);
  return null;
}
