import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { watchFloating } from "./contain";

/** Separa "Nombre (Ctrl/⌘+Z)" en etiqueta y teclas. */
export function splitTip(text: string): { label: string; keys: string[] } {
  const m = text.match(/^(.*?)\s*\(([^()]{1,24})\)\s*$/);
  if (!m || !/^[A-Za-z0-9⌘⇧⌥⌃\[\]\\/+.\- ]+$/.test(m[2]) || m[2].includes(" ")) return { label: text, keys: [] };
  return { label: m[1] || text, keys: m[2].split("+").flatMap((k) => (k === "" ? ["+"] : k.split("/").map((s) => s.trim()))).filter(Boolean) };
}

/**
 * Capa global del chrome:
 *  · tooltips propios (con el atajo en pastilla) que reemplazan el `title` nativo;
 *  · burbuja flotante con el valor al arrastrar un slider.
 * Trabaja por delegación: no hay que tocar cada control.
 */
export function ChromeLayer() {
  const [tip, setTip] = useState<{ label: string; keys: string[]; x: number; y: number; above: boolean } | null>(null);
  const [bubble, setBubble] = useState<{ text: string; x: number; y: number } | null>(null);
  const [vis, setVis] = useState(false);
  const timer = useRef<number>(0);
  const tipEl = useRef<HTMLDivElement>(null);
  useEffect(() => watchFloating(), []);
  // La barra de desplazamiento aparece al desplazar y se oculta poco después.
  useEffect(() => {
    const timers = new Map<Element, number>();
    const onScroll = (e: Event) => {
      const el = e.target instanceof Element ? e.target : document.documentElement;
      el.setAttribute("data-scrolling", "");
      clearTimeout(timers.get(el));
      timers.set(el, window.setTimeout(() => { el.removeAttribute("data-scrolling"); timers.delete(el); }, 900));
    };
    document.addEventListener("scroll", onScroll, true);
    return () => { document.removeEventListener("scroll", onScroll, true); timers.forEach(clearTimeout); };
  }, []);
  // Punto del toque, para el brillo bajo el dedo (anim/anim.css).
  useEffect(() => {
    const at = (e: PointerEvent) => {
      const b = (e.target as HTMLElement | null)?.closest?.<HTMLElement>(".topbar button, .optionsbar button"); if (!b) return;
      const r = b.getBoundingClientRect();
      b.style.setProperty("--px", `${e.clientX - r.left}px`); b.style.setProperty("--py", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointerdown", at, true);
    return () => document.removeEventListener("pointerdown", at, true);
  }, []);
  // El globo nunca se sale de la ventana: se mide su ancho real y se desplaza (el texto largo pasa a otra línea).
  useLayoutEffect(() => {
    const el = tipEl.current; if (!el || !tip) return;
    el.style.marginLeft = "0px";
    const w = el.offsetWidth, left = tip.x - w / 2, M = 8;
    const dx = left < M ? M - left : left + w > innerWidth - M ? innerWidth - M - (left + w) : 0;
    el.style.marginLeft = `${Math.round(dx)}px`;
  }, [tip]);
  const lastShown = useRef(0);

  useEffect(() => {
    const hide = () => { clearTimeout(timer.current); setVis(false); };
    const arm = (el: HTMLElement) => {
      let text = el.getAttribute("title");
      if (text !== null) {
        el.removeAttribute("title"); el.dataset.tip = text;
        if (!el.hasAttribute("aria-label") && !el.textContent?.trim()) el.setAttribute("aria-label", text);
      }
      text = el.dataset.tip ?? null; if (!text) return;
      const show = () => {
        // Nunca encima del panel que ese mismo botón tiene abierto.
        if (el.closest("[aria-expanded=true]") || el.querySelector("[aria-expanded=true]")) return;
        const r = el.getBoundingClientRect(); const { label, keys } = splitTip(text!);
        const above = r.bottom + 48 > innerHeight;
        setTip({ label, keys, x: r.left + r.width / 2, y: above ? r.top - 8 : r.bottom + 8, above });
        setVis(true); lastShown.current = Date.now();
      };
      clearTimeout(timer.current);
      if (Date.now() - lastShown.current < 600) show(); else timer.current = window.setTimeout(show, 420);
    };
    // El globo por foco es para quien navega con Tab o flechas, no para el foco que vuelve solo al cerrar un panel.
    let tabbing = false;
    const nav = (e: KeyboardEvent) => { tabbing = e.key === "Tab" || e.key.startsWith("Arrow"); };
    const over = (e: Event) => {
      // Un toque (dedo o lápiz apoyado) no es pasar por encima, y el foco que deja un clic tampoco.
      const p = e as PointerEvent;
      if (e.type === "pointerover" && p.pointerType !== "mouse" && !(p.pointerType === "pen" && p.buttons === 0)) return;
      if (e.type === "focusin" && (!tabbing || !(e.target as Element).matches(":focus-visible"))) return;
      const el = (e.target as HTMLElement | null)?.closest?.("[title],[data-tip]") as HTMLElement | null; if (el) arm(el); else hide();
    };
    // Sin hover: con dedo o lápiz, mantener presionado muestra el nombre; al soltar no ejecuta la acción.
    let hold = 0, held = false, from = { x: 0, y: 0 };
    const holdStart = (e: PointerEvent) => {
      clearTimeout(hold); held = false;
      if (e.pointerType === "mouse") return;
      const el = (e.target as HTMLElement | null)?.closest?.("button[title],button[data-tip]") as HTMLElement | null;
      // Las familias de herramientas y los botones de menú ya usan la pulsación larga para desplegarse.
      if (!el || el.hasAttribute("aria-haspopup")) return;
      from = { x: e.clientX, y: e.clientY };
      hold = window.setTimeout(() => { held = true; lastShown.current = Date.now(); arm(el); }, 500);
    };
    const holdMove = (e: PointerEvent) => { if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 10) clearTimeout(hold); };
    const holdEnd = () => { clearTimeout(hold); if (held) window.setTimeout(() => { held = false; }, 50); };
    const swallow = (e: Event) => { if (held) { held = false; e.preventDefault(); e.stopPropagation(); } };
    const out = (e: Event) => { if ((e.target as HTMLElement | null)?.closest?.("[data-tip],[title]")) hide(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };
    document.addEventListener("pointerover", over); document.addEventListener("focusin", over);
    document.addEventListener("pointerout", out); document.addEventListener("focusout", out);
    document.addEventListener("pointerdown", hide, true); document.addEventListener("pointerdown", holdStart, true); document.addEventListener("pointermove", holdMove, true); document.addEventListener("pointerup", holdEnd, true); document.addEventListener("pointercancel", holdEnd, true); document.addEventListener("click", swallow, true); document.addEventListener("keydown", key); window.addEventListener("scroll", hide, true); document.addEventListener("click", hide, true); document.addEventListener("keydown", nav, true);
    return () => {
      document.removeEventListener("pointerover", over); document.removeEventListener("focusin", over);
      document.removeEventListener("pointerout", out); document.removeEventListener("focusout", out);
      document.removeEventListener("pointerdown", hide, true); document.removeEventListener("pointerdown", holdStart, true); document.removeEventListener("pointermove", holdMove, true); document.removeEventListener("pointerup", holdEnd, true); document.removeEventListener("pointercancel", holdEnd, true); document.removeEventListener("click", swallow, true); clearTimeout(hold); document.removeEventListener("keydown", key); window.removeEventListener("scroll", hide, true); document.removeEventListener("click", hide, true); document.removeEventListener("keydown", nav, true);
    };
  }, []);

  useEffect(() => {
    let active: HTMLInputElement | null = null;
    const place = (el: HTMLInputElement) => {
      const r = el.getBoundingClientRect(); const min = +(el.min || 0), max = +(el.max || 100); const p = max === min ? 0 : (+el.value - min) / (max - min);
      const sib = el.parentElement?.querySelector("b")?.textContent?.trim();
      setBubble({ text: sib || el.value, x: r.left + 8 + p * Math.max(0, r.width - 16), y: r.top - 6 });
    };
    const down = (e: PointerEvent) => { const t = e.target as HTMLElement; if (t instanceof HTMLInputElement && t.type === "range") { active = t; requestAnimationFrame(() => place(t)); } };
    // Al soltar antes del siguiente cuadro, `active` ya es null.
    const move = () => { if (active) requestAnimationFrame(() => { if (active) place(active); }); };
    const up = () => { active = null; setBubble(null); };
    document.addEventListener("pointerdown", down, true); document.addEventListener("input", move, true); window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true);
    return () => { document.removeEventListener("pointerdown", down, true); document.removeEventListener("input", move, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true); };
  }, []);

  return (
    <>
      <div ref={tipEl} className={"tip" + (vis ? " show" : "") + (tip?.above ? " above" : "")} role="tooltip" style={tip ? { left: tip.x, top: tip.y } : undefined} aria-hidden>
        {tip && <><span>{tip.label}</span>{tip.keys.map((k, i) => <kbd key={i}>{k}</kbd>)}</>}
      </div>
      <div className={"range-bubble" + (bubble ? " show" : "")} style={bubble ? { left: bubble.x, top: bubble.y } : undefined} aria-hidden>{bubble?.text}</div>
    </>
  );
}
