import { lazy, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useToast } from "@/hooks/use-toast";
import { LazySection } from "./LazySection";

const Toasts = lazy(() => import("@/components/ui/toaster").then(m => ({ default: m.Toaster })));
const Sonner = lazy(() => import("@/components/ui/sonner").then(m => ({ default: m.Toaster })));
const editorial = new Set(["/", "/inicio", "/asuncion", "/asuncion/categorias", "/asuncion/bares", "/asuncion/discotecas", "/bares", "/discotecas", "/mapa", "/fin-de-ano"]);

export default function Notifications() {
  const { pathname } = useLocation();
  const { toasts } = useToast();
  const transactional = !editorial.has(pathname) && !/^\/(?:bar|club)\/[^/]+$/.test(pathname);
  const [mounted, setMounted] = useState(transactional);
  useEffect(() => { if (transactional) setMounted(true); }, [transactional]);
  return <>
    {toasts.length > 0 && <LazySection><Toasts /></LazySection>}
    {(transactional || mounted) && <LazySection><Sonner /></LazySection>}
  </>;
}
