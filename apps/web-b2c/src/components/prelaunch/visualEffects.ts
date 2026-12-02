const HERO_INTERVAL_MS = 3_000;

function rotateHomeScenes(root: HTMLElement, motion: MediaQueryList) {
  const hero = root.querySelector<HTMLElement>(".cinema-scenes");
  if (!hero) return () => {};
  const images = [...hero.querySelectorAll<HTMLImageElement>("[data-scene-img]")];
  if (images.length < 2) return () => {};

  let visible = false;
  let active = 0;
  let candidate = 1;
  let generation = 0;
  let timer: number | undefined;

  function stop() {
    generation++;
    window.clearTimeout(timer);
  }
  function schedule() {
    stop();
    if (!visible || document.hidden || motion.matches || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const run = generation;
    const transitionAt = performance.now() + HERO_INTERVAL_MS;
    timer = window.setTimeout(async () => {
      try { await images[active].decode(); } catch { /* Rotate past an unavailable scene. */ }
      if (run !== generation) return;
      const index = candidate;
      candidate = (candidate + 1) % images.length;
      const next = images[index];
      if (!next.hasAttribute("src") && next.dataset.src) {
        next.closest("picture")?.querySelectorAll<HTMLSourceElement>("source[data-srcset]").forEach(source => {
          source.srcset = source.dataset.srcset!;
        });
        next.src = next.dataset.src;
      }
      try {
        await next.decode();
      } catch {
        if (run === generation) schedule();
        return;
      }
      if (run !== generation) return;
      timer = window.setTimeout(() => {
        images[active].classList.remove("active");
        next.classList.add("active");
        active = index;
        schedule();
      }, Math.max(0, transitionAt - performance.now()));
    }, HERO_INTERVAL_MS / 2);
  }
  function sync() {
    candidate = (active + 1) % images.length;
    schedule();
  }
  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  observer.observe(hero);
  motion.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  return () => {
    stop();
    observer.disconnect();
    motion.removeEventListener("change", sync);
    document.removeEventListener("visibilitychange", sync);
  };
}

export function setupVisualEffects(root: HTMLElement, page: string) {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const nodes = [...root.querySelectorAll<HTMLElement>(".tf-reveal")];
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add("is-visible");
      observer.unobserve(entry.target);
    }
  }), { threshold: .14 });
  const reveal = () => {
    for (const node of nodes) {
      if (motion.matches) node.classList.add("is-visible");
      else if (!node.classList.contains("is-visible")) observer.observe(node);
    }
  };
  const focus = (e: FocusEvent) => (e.target as Element).closest(".tf-reveal")?.classList.add("is-visible");
  reveal();
  motion.addEventListener("change", reveal);
  root.addEventListener("focusin", focus);
  const stopScenes = page === "home" ? rotateHomeScenes(root, motion) : undefined;
  return () => {
    stopScenes?.();
    observer.disconnect();
    motion.removeEventListener("change", reveal);
    root.removeEventListener("focusin", focus);
  };
}
