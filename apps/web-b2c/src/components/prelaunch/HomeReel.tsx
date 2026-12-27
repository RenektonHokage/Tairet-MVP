import { useLayoutEffect, useRef } from "react";
import "./home-reel.css";

const scenes = [
  { id: "A16", shade: .32, framing: [[.709,.49,.785,.515,1.14],[.706,.486,.237,.43,1.01]] },
  { id: "B48", shade: .27, framing: null },
  { id: "C29", shade: .28, framing: [[.568,.234,.75,.32,1.32],[.57,.325,.505,.17,1]] },
] as const;
const fade = 405;
const preloadLead = 3.6;
const clamp = (n: number, min: number) => Math.max(min, Math.min(0, n));

/** Keep the source focal point at its intended position, without exposing an edge. */
function frame(el: HTMLElement, index: number, scene: HTMLElement) {
  const {clientWidth: w, clientHeight: h} = scene;
  if (!w || !h) return;
  const mobile = w <= 740;
  const focus = scenes[index].framing?.[mobile ? 1 : 0];
  if (!focus) {
    el.style.objectPosition = mobile ? "50% 50%" : "50% 43%";
    return;
  }
  const [fx, fy, tx, ty, zoom] = focus;
  const ratio = mobile && index === 2 ? 9 / 16 : 16 / 9;
  let target = ty * h;
  if (mobile && index === 2) {
    const headline = scene.parentElement?.querySelector(".tmh-top");
    // Use the first line only when the responsive title actually stacks it.
    // On tablets the inline words wrap naturally and C29 keeps its scene anchor.
    const y = headline && getComputedStyle(headline).display !== "inline"
      ? headline.getBoundingClientRect().top - scene.getBoundingClientRect().top
      : 0;
    target = (y > 75 ? Math.min(y - 21, Math.max(86, y * .73)) : Math.max(84, target)) + 2;
  }
  const height = Math.ceil(Math.max(Math.max(h, w / ratio) * zoom, (h - target) / (1 - fy)));
  const width = Math.ceil(height * ratio);
  Object.assign(el.style, {
    width: width + "px", height: height + "px",
    left: Math.round(clamp(tx * w - fx * width, w - width)) + "px",
    top: Math.round(clamp(target - fy * height, h - height)) + "px",
  });
}

export function HomeReel() {
  const container = useRef<HTMLDivElement>(null);
  const poster = useRef<HTMLImageElement>(null);
  useLayoutEffect(() => {
    const scene = container.current!;
    const still = poster.current!;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
    const controller = new AbortController();
    const {signal} = controller;
    let visible = false, blocked = false, mobile = scene.clientWidth <= 740;
    let active: HTMLVideoElement | undefined, next: HTMLVideoElement | undefined;
    let index = 0, timer = 0, switching = false;
    const allowed = () => !motion.matches && !connection?.saveData && !blocked && !signal.aborted;
    const playing = () => visible && !document.hidden && allowed();
    const shade = () => scene.style.setProperty("--shade", String(scenes[index].shade + (mobile ? .055 : 0)));

    function detachHandlers(video: HTMLVideoElement) {
      video.onended = video.onerror = video.onplaying = video.onpause = null;
    }
    function remove(video: HTMLVideoElement) {
      detachHandlers(video);
      video.pause();
      video.remove();
      video.removeAttribute("src");
      video.load();
    }
    function reset() {
      window.clearTimeout(timer);
      active = next = undefined;
      switching = false;
      scene.querySelectorAll("video").forEach(remove);
      index = 0;
      shade();
    }
    function fallback() {
      blocked = true;
      reset();
    }
    function load(i: number) {
      const video = document.createElement("video");
      const key = scenes[i].id + (mobile && i !== 0 ? "m" : "");
      video.muted = video.defaultMuted = video.playsInline = true;
      video.disablePictureInPicture = true;
      video.dataset.clip = key;
      video.poster = "/portada/" + key + ".webp";
      video.preload = "auto";
      video.onerror = fallback;
      video.src = "/portada/" + key + ".mp4";
      frame(video, i, scene);
      scene.append(video);
      return video;
    }
    function plan() {
      window.clearTimeout(timer);
      if (!active || !playing() || switching || active.paused || !Number.isFinite(active.duration)) return;
      const remaining = active.duration - active.currentTime;
      if (remaining <= .42) { advance(); return; }
      // Give the current scene priority. Leaving the page or pausing the
      // reel cancels this timer before the next clip starts downloading.
      if (!next && remaining > preloadLead + .05) {
        timer = window.setTimeout(plan, (remaining - preloadLead) * 1000);
        return;
      }
      next ??= load((index + 1) % scenes.length);
      timer = window.setTimeout(plan, remaining * 1000 - fade);
    }
    function play(video: HTMLVideoElement) {
      video.play().catch(() => {
        if (playing() && (active === video || next === video) && video.paused) fallback();
      });
    }
    function advance() {
      if (!playing() || switching) return;
      const i = active ? (index + 1) % scenes.length : 0;
      const video = next ??= load(i);
      switching = true;
      video.onplaying = () => {
        if (video !== next || !playing()) return;
        const previous = active;
        index = i;
        active = video;
        next = undefined;
        switching = false;
        shade();
        video.onplaying = plan;
        video.onended = advance;
        video.style.opacity = "1";
        if (previous) {
          // The outgoing clip can end before the crossfade finishes. Only the new clip drives the loop.
          detachHandlers(previous);
          const drop = () => { if (previous.isConnected) remove(previous); };
          video.addEventListener("transitionend", drop, { once: true, signal });
          window.setTimeout(drop, fade + 120);
        }
        plan();
      };
      play(video);
    }
    function sync() {
      if (!allowed()) { reset(); return; }
      if (!playing()) {
        window.clearTimeout(timer);
        scene.querySelectorAll("video").forEach(video => video.pause());
      } else if (switching && next) play(next);
      else if (!active || active.ended) advance();
      else { play(active); plan(); }
    }
    const resize = new ResizeObserver(() => {
      if (mobile !== (scene.clientWidth <= 740)) {
        mobile = !mobile;
        reset();
        sync();
      }
      frame(still, 0, scene);
      if (active) frame(active, index, scene);
      if (next) frame(next, active ? (index + 1) % scenes.length : 0, scene);
    });
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    shade();
    frame(still, 0, scene);
    resize.observe(scene);
    document.addEventListener("visibilitychange", sync, {signal});
    motion.addEventListener("change", sync, {signal});
    connection?.addEventListener("change", sync, {signal});
    // Never make the poster wait for a video request.
    still.decode().catch(() => {}).then(() => {
      if (!signal.aborted) observer.observe(scene);
    });
    return () => {
      controller.abort();
      observer.disconnect();
      resize.disconnect();
      reset();
    };
  }, []);
  return <div ref={container} className="home-reel" aria-hidden="true">
    <img ref={poster} src="/portada/A16.webp" alt="" {...{fetchpriority:"high"}} />
  </div>;
}
