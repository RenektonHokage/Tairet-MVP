import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useTheme } from "next-themes";
import type { MapFrame } from "./projection";

export function useVectorBasemap(surface: RefObject<HTMLDivElement>, sanber = false) {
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
    const margin = parseFloat(getComputedStyle(node).getPropertyValue("--map-buffer")) || 0;
    let paint: ((frame: MapFrame, moving?: boolean) => void) | undefined;
    let painted: MapFrame | undefined, paintedAt = 0;
    let settleTimer: number | undefined;

    function render(frame: MapFrame, moving = false) {
      window.clearTimeout(settleTimer);
      settleTimer = undefined;
      if (!paint || disposed || !visible.current || document.hidden) return;
      paint({ ...frame, width: frame.width + 2 * margin, height: frame.height + 2 * margin }, moving);
      node!.style.transform = "";
      painted = frame;
      paintedAt = performance.now();
      if (moving) settleTimer = window.setTimeout(() => render(frame), 90);
    }

    function move(frame: MapFrame) {
      if (painted && frame.width === painted.width && frame.height === painted.height) {
        const zoom = frame.scale / painted.scale;
        const x = (painted.x - frame.x) * frame.scale;
        const y = (painted.y - frame.y) * frame.scale;
        // Reuse the bitmap only while it still covers the whole viewport.
        const covers = Math.abs(x) + frame.width / 2 <= zoom * (frame.width / 2 + margin)
          && Math.abs(y) + frame.height / 2 <= zoom * (frame.height / 2 + margin);
        if (covers && zoom >= 0.88 && zoom <= 1.14 && performance.now() - paintedAt < 110) {
          node!.style.transform = `translate3d(${x}px,${y}px,0) scale(${zoom})`;
          window.clearTimeout(settleTimer);
          settleTimer = window.setTimeout(() => render(frame), 90);
          return;
        }
        render(frame, true);
        return;
      }
      render(frame);
    }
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
        if (!disposed && settleTimer === undefined && lastFrame.current) render(lastFrame.current);
      });
    }
    async function start() {
      started = true;
      timer = window.setTimeout(() => {
        if (!disposed) setStatus("loading");
      }, 180);
      try {
        const [atlas, renderer] = await Promise.all([
          import("./vectorAtlas").then((m) => m.loadAtlas(sanber)),
          import("./vectorRenderer"),
        ]);
        if (disposed) return;
        paint = renderer.createVectorPainter(
          node!,
          atlas,
          dark,
          detailReady,
        );
        painter.current = move;
        if (lastFrame.current) render(lastFrame.current);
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
        if (disposed) return;
        visible.current = entry.isIntersecting;
        if (!visible.current) return;
        if (!started) void start();
        else if (lastFrame.current) render(lastFrame.current);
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
      window.clearTimeout(settleTimer);
      cancelAnimationFrame(repaint);
      window.clearTimeout(timer);
      observer.disconnect();
      painter.current = null;
      visible.current = false;
    };
  }, [surface, dark, attempt, draw, sanber]);
  return { canvas, draw, status, retry: () => setAttempt((n) => n + 1) };
}
