import { useEffect, type RefObject } from "react";
import { TouchNav, type NavAdapter, type View } from "../touch/touchNav";
import { isSynthetic } from "../touch/gestures";
import { HandFilter } from "./hands";
import { useDraw } from "./drawStore";

/** En el modo de dibujo, este es el único que atiende los dedos sobre el lienzo. El lápiz llega a la herramienta. */
export function useDrawHands(ref: RefObject<HTMLElement | null>, adapter: NavAdapter) {
  const active = useDraw((s) => s.active);
  const mode = useDraw((s) => s.hands);
  useEffect(() => {
    const el = ref.current; if (!el || !active) return;
    const hands = new HandFilter(mode);
    const nav = new TouchNav();
    let before: View | null = null;
    let fingers = 0;
    const local = (e: PointerEvent) => { const r = el.getBoundingClientRect(); nav.center = { x: r.width / 2, y: r.height / 2 }; return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const stop = (e: Event) => { e.stopPropagation(); e.preventDefault(); };
    const revert = () => { if (before) adapter.set(before); before = null; nav.reset(); };
    // En modo dedo, el trazo del dedo se anula si resulta ser la mano (llega el lápiz u otro dedo).
    let releasing = false;
    const releaseTool = () => {
      const id = hands.releaseTool(); if (id === null) return;
      releasing = true;
      el.dispatchEvent(new PointerEvent("pointercancel", { pointerId: id, pointerType: "touch", bubbles: true }));
      releasing = false;
    };
    const pen = (e: PointerEvent, phase: "down" | "up" | "move") => {
      if (e.pointerType !== "pen") return;
      releaseTool();
      if (hands.pen(phase, performance.now())) revert();
    };

    const down = (e: PointerEvent) => {
      if (isSynthetic()) return;
      if (e.pointerType === "pen") return pen(e, "down");
      if (e.pointerType !== "touch") return;
      const step = hands.down(e.pointerId, e, performance.now());
      if (step.do === "tool") return;
      stop(e);
      if (step.do === "gesture-revert") revert();
      if (step.do === "gesture-start") {
        // En modo dedo, el primero ya había empezado a pintar: se anula ese trazo.
        releaseTool();
        before = { ...adapter.get() }; fingers = 2; nav.reset();
        for (const id of step.ids) { const p = hands.point(id)!; const r = el.getBoundingClientRect(); nav.down(id, p.x - r.left, p.y - r.top, before, performance.now()); }
      }
    };
    const move = (e: PointerEvent) => {
      if (isSynthetic()) return;
      if (e.pointerType === "pen") return pen(e, "move");
      if (e.pointerType !== "touch") return;
      const step = hands.move(e.pointerId, e);
      const l = local(e);
      if (step.do === "tool") return;
      stop(e);
      if (step.do === "gesture-revert") return revert();
      // El desplazamiento se sigue siempre, para que el gesto arranque sin saltos.
      if (nav.has(e.pointerId)) { const v = nav.move(e.pointerId, l.x, l.y); if (v && step.do === "gesture-move") adapter.set(v); }
    };
    const up = (e: PointerEvent) => {
      if (isSynthetic() || releasing) return;
      if (e.pointerType === "pen") return pen(e, "up");
      if (e.pointerType !== "touch") return;
      const step = hands.up(e.pointerId, performance.now());
      if (step.do === "tool") return;
      stop(e);
      if (step.do === "gesture-end") {
        // Toque de dos dedos = deshacer, solo si fue claro (dos dedos quietos, sin lápiz cerca).
        const n = step.fingers ?? fingers;
        // Cuatro dedos: esconder o mostrar la cápsula. Dos o tres: deshacer o rehacer.
        if (step.tap && e.type === "pointerup") { if (n === 4) useDraw.getState().setCollapsed(!useDraw.getState().collapsed); else adapter.onTap?.(n); }
        before = null; nav.reset();
      }
    };
    el.addEventListener("pointerdown", down, true); el.addEventListener("pointermove", move, true);
    el.addEventListener("pointerup", up, true); el.addEventListener("pointercancel", up, true);
    return () => {
      el.removeEventListener("pointerdown", down, true); el.removeEventListener("pointermove", move, true);
      el.removeEventListener("pointerup", up, true); el.removeEventListener("pointercancel", up, true);
    };
  }, [ref, ref.current, adapter, active, mode]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * Los botones siguen respondiendo al dedo, pero no a una palma ni a un roce mientras el lápiz está trabajando:
 * se descarta el toque y el clic que el navegador genera después.
 */
export function usePalmSafeButtons() {
  const active = useDraw((s) => s.active);
  useEffect(() => {
    if (!active) return;
    let penAt = -Infinity;
    const blocked = new Map<number, number>();
    const ui = (e: Event) => !(e.target as Element | null)?.closest?.(".viewport");
    const note = (e: PointerEvent) => { if (e.pointerType === "pen" && (e.buttons & 1 || e.type === "pointerup")) penAt = performance.now(); };
    const down = (e: PointerEvent) => {
      note(e);
      if (e.pointerType !== "touch" || !ui(e)) return;
      const now = performance.now();
      if (Math.max(e.width, e.height) > 48 || now - penAt < 500) { blocked.set(e.pointerId, now); e.stopPropagation(); e.preventDefault(); }
    };
    const click = (e: Event) => {
      const id = (e as PointerEvent).pointerId;
      const at = blocked.get(id);
      if (at !== undefined && performance.now() - at < 2000) { blocked.delete(id); e.stopPropagation(); e.preventDefault(); }
    };
    window.addEventListener("pointerdown", down, true); window.addEventListener("pointermove", note, true);
    window.addEventListener("pointerup", note, true); window.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("pointerdown", down, true); window.removeEventListener("pointermove", note, true);
      window.removeEventListener("pointerup", note, true); window.removeEventListener("click", click, true);
    };
  }, [active]);
}
