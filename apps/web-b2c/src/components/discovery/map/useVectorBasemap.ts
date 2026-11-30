import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useTheme } from "next-themes";
import type { MapFrame } from "./projection";

export function useVectorBasemap(surface: RefObject<HTMLDivElement>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const lastFrame = useRef<MapFrame>(),
    painter = useRef<((frame: MapFrame) => void) | null>(null);
  const visible = useRef(false);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">(
    "idle",
  );
  const [attempt, setAttempt] = useState(0);
  const dark = useTheme().resolvedTheme !== "light";
  const draw = useCallback((frame: MapFrame) => {
    lastFrame.current = frame;
    if (!visible.current) return;
    painter.current?.(frame);
  }, []);
  useEffect(() => {
    const el = surface.current,
      node = canvas.current;
    if (!el || !node) return;
    let disposed = false,
      started = false,
      timer: number | undefined,
      repaint = 0;
    let nextRetry = Infinity,
      retryTimer: number | undefined;
    function detailReady(retryAt = 0) {
      if (disposed || !visible.current || document.hidden) return;
      if (retryAt) {
        if (retryAt >= nextRetry) return;
        nextRetry = retryAt;
        window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(
          () => {
            nextRetry = Infinity;
            detailReady();
          },
          Math.max(0, retryAt - Date.now()) + 16,
        );
        return;
      }
      if (repaint) return;
      repaint = requestAnimationFrame(() => {
        repaint = 0;
        if (!disposed && lastFrame.current) draw(lastFrame.current);
      });
    }
    async function start() {
      started = true;
      timer = window.setTimeout(() => {
        if (!disposed) setStatus("loading");
      }, 180);
      try {
        const [atlas, renderer] = await Promise.all([
          import("./vectorAtlas").then((m) => m.loadAtlas()),
          import("./vectorRenderer"),
        ]);
        if (disposed) return;
        painter.current = renderer.createVectorPainter(
          node!,
          atlas,
          dark,
          detailReady,
        );
        if (lastFrame.current) draw(lastFrame.current);
        void atlas.labelsReady?.then(() => detailReady());
        setStatus("ready");
      } catch {
        if (!disposed) {
          painter.current = null;
          setStatus("error");
        }
      } finally {
        window.clearTimeout(timer);
      }
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible.current = entry.isIntersecting;
        if (!visible.current) return;
        if (!started) void start();
        else if (lastFrame.current) draw(lastFrame.current);
      },
      { rootMargin: "140px" },
    );
    observer.observe(el);
    const resume = () => detailReady();
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      disposed = true;
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
      window.clearTimeout(retryTimer);
      cancelAnimationFrame(repaint);
      window.clearTimeout(timer);
      observer.disconnect();
      painter.current = null;
      visible.current = false;
    };
  }, [surface, dark, attempt, draw]);
  return { canvas, draw, status, retry: () => setAttempt((n) => n + 1) };
}
