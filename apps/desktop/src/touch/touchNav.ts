import { useEffect, type RefObject } from "react";
import { PalmGuard, kindOf } from "./penInput";
import { useTouch } from "./touchStore";
import { drawFlag } from "../draw/flag";
import { isSynthetic } from "./gestures";
import { ROTATE_THRESHOLD, rotateAbout, snapAngle, viewDelta } from "../viewRotate";
import { VelocityTracker } from "../anim/gesture";
import { fling } from "../anim/fling";

/** `rot` solo llega de los lienzos que admiten girar la vista (Foto y Vector). */
export interface View { zoom: number; panX: number; panY: number; rot?: number }
export const MIN_ZOOM = 0.02, MAX_ZOOM = 32;

interface Pt { x: number; y: number }
export interface TapResult { tap: number }

/**
 * Gestos de dedos sobre el lienzo: 1 dedo desplaza, 2 dedos desplazan y pellizcan (zoom), y un toque breve
 * con 2 o 3 dedos se avisa (deshacer / rehacer). Las coordenadas son relativas al lienzo.
 */
export class TouchNav {
  private pts = new Map<number, Pt>();
  private anchor: { c: Pt; dist: number; angle: number; view: View } | null = null;
  private twisting = false; private offset = 0;
  /** Centro del visor, alrededor del cual gira la vista. */
  center: Pt = { x: 0, y: 0 };
  private maxN = 0; private t0 = 0; private travel = 0;
  get count() { return this.pts.size; }
  /** ¿Este gesto fue un solo dedo que de verdad se movió? (solo ese sigue con inercia al soltar). */
  get flingable() { return this.maxN === 1 && this.travel > 10; }
  has(id: number) { return this.pts.has(id); }

  private centroid(): Pt { let x = 0, y = 0; for (const p of this.pts.values()) { x += p.x; y += p.y; } return { x: x / this.pts.size, y: y / this.pts.size }; }
  private spread(): number {
    const a = [...this.pts.values()]; if (a.length < 2) return 0;
    return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
  }
  private angle(): number {
    const a = [...this.pts.values()]; if (a.length < 2) return 0;
    return (Math.atan2(a[1].y - a[0].y, a[1].x - a[0].x) * 180) / Math.PI;
  }
  private reanchor(view: View) { this.anchor = { c: this.centroid(), dist: this.spread(), angle: this.angle(), view: { ...view } }; }

  down(id: number, x: number, y: number, view: View, now: number) {
    if (this.pts.size === 0) { this.maxN = 0; this.travel = 0; this.t0 = now; this.twisting = false; this.offset = 0; }
    this.pts.set(id, { x, y }); this.maxN = Math.max(this.maxN, this.pts.size);
    this.reanchor(view);
  }

  /** Nueva vista, o null si el dedo no es de este gesto. */
  move(id: number, x: number, y: number): View | null {
    const p = this.pts.get(id); if (!p || !this.anchor) return null;
    this.travel += Math.hypot(x - p.x, y - p.y); p.x = x; p.y = y;
    const a = this.anchor; const c = this.centroid(); const d = this.spread();
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, a.dist > 0 && d > 0 ? a.view.zoom * (d / a.dist) : a.view.zoom));
    const k = zoom / a.view.zoom;
    const rot0 = a.view.rot;
    let rot = rot0;
    if (rot0 !== undefined && this.pts.size === 2) {
      const turn = ((((this.angle() - a.angle + 180) % 360) + 360) % 360) - 180;
      if (!this.twisting && Math.abs(turn) > ROTATE_THRESHOLD && d >= 80) { this.twisting = true; this.offset = Math.sign(turn) * ROTATE_THRESHOLD; }
      if (this.twisting) rot = snapAngle(rot0 + turn - this.offset);
    }
    // El punto del documento bajo los dedos se queda bajo los dedos.
    const u0 = rotateAbout(a.c, this.center, -(rot0 ?? 0)), u1 = rotateAbout(c, this.center, -(rot ?? 0));
    const pan = { zoom, panX: u1.x - (u0.x - a.view.panX) * k, panY: u1.y - (u0.y - a.view.panY) * k };
    return rot === undefined ? pan : { ...pan, rot };
  }

  /** Quita un dedo; si era el último y fue un toque breve de 2 o 3 dedos, devuelve cuántos. */
  up(id: number, view: View, now: number): TapResult | null {
    if (!this.pts.delete(id)) return null;
    if (this.pts.size > 0) { this.reanchor(view); return null; }
    this.anchor = null;
    const tap = this.maxN >= 2 && this.travel < 12 * this.maxN && now - this.t0 < 350;
    return tap ? { tap: this.maxN } : null;
  }
  reset() { this.pts.clear(); this.anchor = null; }
}

/** El modo de dibujo atiende los dedos con sus propias reglas (draw/useDrawHands). */
const drawing = () => drawFlag.active;

export interface NavAdapter { get(): View; set(v: View): void; onTap?(fingers: number): void }

/**
 * Conecta los gestos táctiles a un lienzo (`ref`). Con "dedo = mover vista" un dedo solo desplaza; con "dedo = herramienta"
 * pasa al lienzo como un ratón y los gestos empiezan al apoyar un segundo dedo. El lápiz nunca se toca: llega a la herramienta.
 */
export function useTouchNav(ref: RefObject<HTMLElement | null>, adapter: NavAdapter) {
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const nav = new TouchNav(); const guard = new PalmGuard();
    const speed = new VelocityTracker(); let coast = () => {};
    const glide = (dx: number, dy: number) => {
      const v = adapter.get(); const q = viewDelta(dx, dy, v.rot ?? 0);
      adapter.set({ ...v, panX: v.panX + q.x, panY: v.panY + q.y });
    };
    let toolPtr: number | null = null; let lastTool = { x: 0, y: 0 };
    const local = (e: PointerEvent) => { const r = el.getBoundingClientRect(); nav.center = { x: r.width / 2, y: r.height / 2 }; return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const stop = (e: Event) => { e.stopPropagation(); e.preventDefault(); };
    // El primer dedo ya había empezado a usar la herramienta: se suelta como un ratón antes de empezar el gesto.
    const release = () => {
      if (toolPtr === null) return;
      el.dispatchEvent(new PointerEvent("pointerup", { pointerId: toolPtr, pointerType: "touch", bubbles: true, clientX: lastTool.x, clientY: lastTool.y, button: 0 }));
      toolPtr = null;
    };

    const down = (e: PointerEvent) => {
      if (isSynthetic() || drawing()) return;
      const now = performance.now(); guard.note(e, now);
      if (kindOf(e) !== "touch") return;
      if (guard.blocks(e, now)) { stop(e); return; }
      const l = local(e);
      if (useTouch.getState().fingerMode === "tool" && nav.count === 0) {
        toolPtr = e.pointerId; lastTool = { x: e.clientX, y: e.clientY };
        nav.down(e.pointerId, l.x, l.y, adapter.get(), now); return; // pasa a la herramienta
      }
      release(); stop(e); speed.reset();
      nav.down(e.pointerId, l.x, l.y, adapter.get(), now);
    };
    const move = (e: PointerEvent) => {
      if (isSynthetic()) return;
      guard.note(e, performance.now());
      if (kindOf(e) !== "touch" || !nav.has(e.pointerId)) return;
      const l = local(e);
      if (e.pointerId === toolPtr) { lastTool = { x: e.clientX, y: e.clientY }; nav.move(e.pointerId, l.x, l.y); return; }
      stop(e); const v = nav.move(e.pointerId, l.x, l.y); if (v) adapter.set(v);
      if (nav.count === 1) speed.add(l.x, l.y, e.timeStamp);
    };
    const up = (e: PointerEvent) => {
      if (isSynthetic()) return;
      if (kindOf(e) !== "touch" || !nav.has(e.pointerId)) return;
      const tool = e.pointerId === toolPtr;
      if (tool) toolPtr = null; else stop(e);
      const r = nav.up(e.pointerId, adapter.get(), performance.now());
      if (r) adapter.onTap?.(r.tap);
      else if (!tool && e.type === "pointerup" && nav.count === 0 && nav.flingable) coast = fling(speed.get(e.timeStamp), glide);
    };
    // Pulsación larga con el dedo: sin menú contextual del sistema sobre el lienzo.
    const ctx = (e: Event) => e.preventDefault();
    el.addEventListener("pointerdown", down, true); el.addEventListener("pointermove", move, true);
    el.addEventListener("pointerup", up, true); el.addEventListener("pointercancel", up, true);
    el.addEventListener("contextmenu", ctx);
    return () => {
      el.removeEventListener("pointerdown", down, true); el.removeEventListener("pointermove", move, true);
      el.removeEventListener("pointerup", up, true); el.removeEventListener("pointercancel", up, true);
      el.removeEventListener("contextmenu", ctx); nav.reset(); coast();
    };
  }, [ref, ref.current, adapter]); // eslint-disable-line react-hooks/exhaustive-deps
}
