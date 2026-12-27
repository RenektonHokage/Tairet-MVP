import { lazy, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useToast } from "@/hooks/use-toast";
import { octoberPaths, yearEndPaths } from "../prelaunch/publicPaths";
import { LazySection } from "./LazySection";

const Toasts = lazy(() => import("@/components/ui/toaster").then(m => ({ default: m.Toaster })));
const Sonner = lazy(() => import("@/components/ui/sonner").then(m => ({ default: m.Toaster })));
const editorial = new Set(["/", "/explorar", ...octoberPaths, ...yearEndPaths]);
editorial.delete("/eventos");

export default function Notifications() {
  const { pathname } = useLocation();
  const { toasts } = useToast();
  const transactional = !editorial.has(pathname) && !/^\/(?:bar|club|halloween\/fiesta)\/[^/]+$/.test(pathname);
  const [mounted, setMounted] = useState(transactional);
  useEffect(() => { if (transactional) setMounted(true); }, [transactional]);
  return <>
    {toasts.length > 0 && <LazySection><Toasts /></LazySection>}
    {(transactional || mounted) && <LazySection><Sonner /></LazySection>}
  </>;
}
