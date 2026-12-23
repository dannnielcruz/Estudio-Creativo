/** Marca con `data-more` un contenedor que sigue fuera de la vista, para que se note que se desliza. Ref de React 19. */
export function scrollCue(el: HTMLElement | null) {
  if (!el) return;
  const update = () => {
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    const more = left && right ? "both" : left ? "left" : right ? "right" : "";
    if (more) el.dataset.more = more;
    else delete el.dataset.more;
  };
  const ro = new ResizeObserver(update);
  ro.observe(el);
  const mo = new MutationObserver(update);
  mo.observe(el, { childList: true, subtree: true });
  el.addEventListener("scroll", update, { passive: true });
  update();
  return () => {
    ro.disconnect();
    mo.disconnect();
    el.removeEventListener("scroll", update);
  };
}
