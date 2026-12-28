/**
 * Arrastrar el nombre o icono de un valor hacia los lados para cambiarlo (como en Adobe).
 * Trabaja por delegación, igual que ChromeLayer: vale para cualquier campo numérico o deslizador que
 * tenga su nombre en un `<label>`, en `.rs-head`, en `.np-label` o en un elemento con `data-scrub`.
 * Cada arrastre es un solo paso de deshacer. Mayús: 10 veces más rápido; Alt: 10 veces más fino.
 */
const HANDLE = "label,.rs-head,.np-label,[data-scrub]";
const GROUP = "label,.rs,.np-field,[data-scrub-group]";
const FIELD = 'input[type="number"],input[type="range"]';
const OWN = "input,button,select,textarea,a,[role=button],[contenteditable=true]";
const SLOP = 4;
const HOLD_MS = 220;

let scrubbing = false;
export const isScrubbing = () => scrubbing;

/** El campo que maneja este nombre, si hay exactamente uno. */
export function scrubField(target: Element | null): { handle: HTMLElement; input: HTMLInputElement } | null {
  if (!target || target.closest(OWN)) return null;
  const handle = target.closest<HTMLElement>(HANDLE);
  const group = handle?.closest(GROUP);
  if (!handle || !group) return null;
  const fields = group.querySelectorAll<HTMLInputElement>(FIELD);
  const input = fields[0];
  if (fields.length !== 1 || !input || input.disabled || input.readOnly) return null;
  return { handle, input };
}

/** Valor tras arrastrar `dx` px desde `start`, ajustado al paso y a los límites del campo. */
export function scrubValue(start: number, dx: number, o: { step: number; min: number; max: number; factor?: number }): number {
  const { step, min, max, factor = 1 } = o;
  const range = max - min;
  // Rangos cortos (p. ej. 2 a 24 colores) necesitan más recorrido por paso.
  const pxPerStep = Number.isFinite(range) && range / step <= 40 ? 8 : 2;
  const unit = factor < 1 ? step * factor : step;
  const moved = Math.trunc(Math.round(dx) / pxPerStep) * step * factor;
  const next = Math.min(max, Math.max(min, start + moved));
  const digits = Math.min(6, (String(unit).split(".")[1] ?? "").length);
  return +next.toFixed(Math.max(digits, (String(start).split(".")[1] ?? "").length));
}

const scrollsSideways = (el: HTMLElement | null) => {
  for (; el; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
};

export function installScrub(beginGesture: () => () => void): () => void {
  const setNative = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  let drag: { id: number; x: number; y: number; t: number; handle: HTMLElement; input: HTMLInputElement; hold: boolean;
    active: boolean; from: number; close?: () => void } | null = null;
  let swallowClick = false;

  const fire = (el: Element, type: string) => el.dispatchEvent(
    type.startsWith("focus") ? new FocusEvent(type, { bubbles: true }) : type === "pointerup" ? new PointerEvent(type, { bubbles: true }) : new Event(type, { bubbles: true }));

  const finish = () => {
    const d = drag; drag = null;
    if (!d?.active) return;
    swallowClick = true; window.setTimeout(() => { swallowClick = false; }, 60);
    // Los deslizadores cierran con «pointerup» y los campos al «salir»: se les avisa sin dar el foco (sin teclado en la tablet).
    if (d.input.type === "range") fire(d.input, "pointerup");
    else fire(d.input, "focusout");
    scrubbing = false;
    d.close?.();
    d.handle.removeAttribute("data-scrubbing");
    document.documentElement.removeAttribute("data-scrubbing");
  };

  const down = (e: PointerEvent) => {
    if (drag || e.button !== 0) return;
    const hit = scrubField(e.target as Element);
    if (!hit) return;
    // En una barra que se desplaza de lado, con dedo o lápiz hay que sostener un momento; deslizar sigue desplazando.
    const hold = e.pointerType !== "mouse" && scrollsSideways(hit.handle);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, ...hit, hold, active: false, from: 0 };
    if (e.pointerType === "mouse") e.preventDefault();
  };

  const move = (e: PointerEvent) => {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    const { input } = d;
    if (!d.active) {
      const dx = Math.abs(e.clientX - d.x), dy = Math.abs(e.clientY - d.y);
      if (dx <= SLOP && dy <= SLOP) return;
      if (dy >= dx || (d.hold && e.timeStamp - d.t < HOLD_MS)) { drag = null; return; }
      d.active = true; scrubbing = true;
      d.close = beginGesture();
      // Si se estaba escribiendo en ese campo, se confirma antes de arrastrar.
      if (document.activeElement === input) input.blur();
      if (input.type === "number") fire(input, "focusin");
      const now = parseFloat(input.value);
      d.from = Number.isFinite(now) ? now : parseFloat(input.min) || 0;
      d.handle.setAttribute("data-scrubbing", "");
      document.documentElement.setAttribute("data-scrubbing", "");
      try { d.handle.setPointerCapture(d.id); } catch { /* puntero sintético */ }
      return;
    }
    e.preventDefault();
    const next = String(scrubValue(d.from, e.clientX - d.x, {
      step: parseFloat(input.step) || 1,
      min: input.min === "" ? (input.type === "range" ? 0 : -Infinity) : +input.min,
      max: input.max === "" ? (input.type === "range" ? 100 : Infinity) : +input.max,
      factor: e.shiftKey ? 10 : e.altKey ? 0.1 : 1,
    }));
    if (next === input.value) return;
    setNative.call(input, next);
    fire(input, "input");
  };

  const up = (e: PointerEvent) => { if (drag && e.pointerId === drag.id) finish(); };
  const touchmove = (e: TouchEvent) => { if (drag && (drag.active || (drag.hold && e.timeStamp - drag.t >= HOLD_MS)) && e.cancelable) e.preventDefault(); };
  const click = (e: Event) => { if (swallowClick) { swallowClick = false; e.preventDefault(); e.stopPropagation(); } };
  const blur = () => finish();

  document.addEventListener("pointerdown", down, true);
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", up, true);
  window.addEventListener("touchmove", touchmove, { capture: true, passive: false });
  window.addEventListener("click", click, true);
  window.addEventListener("blur", blur);
  return () => {
    finish();
    document.removeEventListener("pointerdown", down, true);
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", up, true);
    window.removeEventListener("touchmove", touchmove, true);
    window.removeEventListener("click", click, true);
    window.removeEventListener("blur", blur);
  };
}
