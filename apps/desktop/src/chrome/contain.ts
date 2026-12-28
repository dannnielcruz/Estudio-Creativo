/**
 * Contención de superficies flotantes (menús, popovers, selector de modos): una sola primitiva.
 * Detecta el borde de la ventana y, sin tocar la lógica de cada menú:
 *  · desplaza en horizontal para que quepa (propiedad `translate`, independiente de la animación de entrada);
 *  · voltea hacia arriba si abajo no cabe y arriba hay más espacio (`data-flip="up"`, solo posición absoluta);
 *  · si aun así no cabe, limita la altura y deja scroll interno (`max-height` + `overflow-y: auto`);
 *  · el ancho máximo sigue a la ventana y el texto largo pasa a otra línea (ver chrome.css).
 */
export const FLOATING = ".menu-pop,.appearance-pop,[data-floating]";
const M = 8;

/** El rectángulo como quedará al terminar de entrar: mientras crece (`scale`), getBoundingClientRect mide de menos. */
function restingRect(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const width = el.offsetWidth, height = el.offsetHeight;
  const s = width ? r.width / width : 1;
  if (!width || Math.abs(s - 1) < 0.001) return r;
  const [ox, oy] = getComputedStyle(el).transformOrigin.split(" ").map(parseFloat);
  return new DOMRect(r.left - ox * (1 - s), r.top - oy * (1 - s), width, height);
}

export function containFloating(el: HTMLElement) {
  if (el.hidden || !el.isConnected) return;
  // Quitar el límite de alto para medir devuelve el scroll al inicio: se guarda y se repone.
  const top = el.scrollTop, left = el.scrollLeft;
  place(el);
  if (el.scrollTop !== top) el.scrollTop = top;
  if (el.scrollLeft !== left) el.scrollLeft = left;
}

function place(el: HTMLElement) {
  el.style.translate = ""; el.style.maxHeight = ""; el.removeAttribute("data-flip");
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const fixed = getComputedStyle(el).position === "fixed";
  let r = restingRect(el);
  if (r.width === 0 && r.height === 0) return;
  let dx = 0;
  if (r.width > vw - 2 * M) dx = M - r.left; else if (r.left < M) dx = M - r.left; else if (r.right > vw - M) dx = vw - M - r.right;
  let dy = 0;
  if (r.bottom > vh - M) {
    const below = vh - M - r.top;
    if (!fixed) {
      const anchor = el.parentElement?.getBoundingClientRect();
      const above = anchor ? anchor.top - M - 8 : r.top - M;
      if (above > below && above >= Math.min(r.height, 220)) {
        el.setAttribute("data-flip", "up");
        r = restingRect(el);
        if (r.top < M) el.style.maxHeight = `${Math.max(120, above)}px`;
      } else el.style.maxHeight = `${Math.max(120, below)}px`;
    } else {
      dy = -(r.bottom - (vh - M));
      if (r.top + dy < M) { dy = M - r.top; el.style.maxHeight = `${vh - 2 * M}px`; }
    }
  } else if (r.top < M && fixed) dy = M - r.top;
  if (dx || dy) el.style.translate = `${Math.round(dx)}px ${Math.round(dy)}px`;
}

/** Superficies flotantes que estos cambios acaban de insertar o de mostrar. */
function opened(records: MutationRecord[]) {
  const found = new Set<HTMLElement>();
  for (const r of records) {
    if (r.type === "attributes") {
      if (r.attributeName !== "style" && r.target instanceof HTMLElement && r.target.matches(FLOATING)) found.add(r.target);
    } else
      for (const n of r.addedNodes) {
        if (!(n instanceof HTMLElement)) continue;
        if (n.matches(FLOATING)) found.add(n);
        n.querySelectorAll<HTMLElement>(FLOATING).forEach((e) => found.add(e));
      }
  }
  return found;
}

/** Observa el documento y contiene cada superficie flotante cuando se abre, cambia de tamaño o la ventana se redimensiona. */
export function watchFloating(): () => void {
  let raf = 0;
  const run = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { document.querySelectorAll<HTMLElement>(FLOATING).forEach(containFloating); mo.takeRecords(); }); }; // sus propios cambios de estilo no lo vuelven a disparar
  // Lo que acaba de abrirse se contiene ya, antes de pintarse: esperar al siguiente cuadro lo dejaba un instante fuera de la ventana y sin scroll.
  const mo = new MutationObserver((records) => {
    opened(records).forEach(containFloating);
    run();
  });
  mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "data-open", "style"] });
  window.addEventListener("resize", run);
  document.addEventListener("animationend", run, true);
  run();
  return () => { mo.disconnect(); window.removeEventListener("resize", run); document.removeEventListener("animationend", run, true); cancelAnimationFrame(raf); };
}
