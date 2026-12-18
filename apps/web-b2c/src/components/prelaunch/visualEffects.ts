export function setupVisualEffects(root: HTMLElement) {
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
  return () => {
    observer.disconnect();
    motion.removeEventListener("change", reveal);
    root.removeEventListener("focusin", focus);
  };
}
