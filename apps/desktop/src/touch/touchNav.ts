import { useEffect, type RefObject } from "react";
import { PalmGuard, kindOf } from "./penInput";
import { useTouch } from "./touchStore";
import { drawFlag } from "../draw/flag";
import { isSynthetic } from "./gestures";
import { ROTATE_THRESHOLD, rotateAbout, snapAngle, viewDelta } from "../viewRotate";
import { rubberband, VelocityTracker } from "../anim/gesture";
import { fling } from "../anim/fling";
import { springValue } from "../anim/animate";
import { reducedMotion } from "../anim/reduced";

/** `rot` solo llega de los lienzos que admiten girar la vista (Foto y Vector). */
export interface View { zoom: number; panX: number; panY: number; rot?: number }
export const MIN_ZOOM = 0.02, MAX_ZOOM = 32;

/** §4.4: pasado el límite el zoom sigue a los dedos cada vez menos (resistencia en escala logarítmica). */
export function softZoom(z: number, [min, max]: [number, number]) {
  if (z > max) return max * Math.exp(rubberband(Math.log(z / max), 0.4));
  if (z < min) return min * Math.exp(rubberband(Math.log(z / min), 0.4));
  return z;
}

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
  /** Límites de zoom del lienzo. */
  limits: [number, number] = [MIN_ZOOM, MAX_ZOOM];
  /** Resistencia en los límites (§4.4); quien la pide debe devolver el zoom a su sitio al soltar. */
  elastic = false;
  /** §4.5: lo que falta para llegar al ángulo tras entrar o salir del imán; quien lo pide lo lleva a 0. */
  ease = 0;
  onSnap?: (ease: number) => void;
  private snapped: number | undefined;
  /** Último punto entre los dedos, sin girar: el zoom vuelve a su límite alrededor de él. */
  focus: Pt = { x: 0, y: 0 };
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
  private reanchor(view: View) { this.ease = 0; this.snapped = undefined; this.anchor = { c: this.centroid(), dist: this.spread(), angle: this.angle(), view: { ...view } }; }

  down(id: number, x: number, y: number, view: View, now: number) {
    if (this.pts.size === 0) { this.maxN = 0; this.travel = 0; this.t0 = now; this.twisting = false; this.offset = 0; }
    this.pts.set(id, { x, y }); this.maxN = Math.max(this.maxN, this.pts.size);
    this.reanchor(view);
  }

  /** Nueva vista, o null si el dedo no es de este gesto. */
  move(id: number, x: number, y: number): View | null {
    const p = this.pts.get(id); if (!p || !this.anchor) return null;
    this.travel += Math.hypot(x - p.x, y - p.y); p.x = x; p.y = y;
    return this.current();
  }

  /** La vista que corresponde a donde están los dedos ahora. */
  current(): View | null {
    const a = this.anchor; if (!a) return null;
    const c = this.centroid(); const d = this.spread();
    const raw = a.dist > 0 && d > 0 ? a.view.zoom * (d / a.dist) : a.view.zoom;
    // Con un solo dedo el zoom no cambia (aunque venga estirado de un pellizco).
    const zoom = !this.elastic ? Math.min(this.limits[1], Math.max(this.limits[0], raw)) : this.pts.size < 2 ? a.view.zoom : softZoom(raw, this.limits);
    const k = zoom / a.view.zoom;
    const rot0 = a.view.rot;
    let rot = rot0;
    if (rot0 !== undefined && this.pts.size === 2) {
      const turn = ((((this.angle() - a.angle + 180) % 360) + 360) % 360) - 180;
      if (!this.twisting && Math.abs(turn) > ROTATE_THRESHOLD && d >= 80) { this.twisting = true; this.offset = Math.sign(turn) * ROTATE_THRESHOLD; }
      if (this.twisting) {
        const snap = snapAngle(rot0 + turn - this.offset);
        const before = this.snapped ?? snapAngle(rot0);
        this.snapped = snap;
        if (this.onSnap && (before === 0) !== (snap === 0)) { this.ease += ((((before - snap + 180) % 360) + 360) % 360) - 180; this.onSnap(this.ease); }
        rot = snap + this.ease;
      }
    }
    // El punto del documento bajo los dedos se queda bajo los dedos.
    const u0 = rotateAbout(a.c, this.center, -(rot0 ?? 0)), u1 = rotateAbout(c, this.center, -(rot ?? 0));
    this.focus = u1;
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

/** Con `limits` el pellizco ofrece resistencia pasado el límite; `set` debe aceptar ese zoom de más mientras dura. */
export interface NavAdapter { get(): View; set(v: View): void; onTap?(fingers: number): void; limits?: [number, number] }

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
    nav.limits = adapter.limits ?? nav.limits; nav.elastic = !!adapter.limits;
    // §4.5 El imán del giro entra con resorte.
    const turn = springValue({ spring: "snappy", precision: 0.05, onUpdate: (v) => { nav.ease = v; const view = nav.current(); if (view) adapter.set(view); } });
    // §4.4 Al soltar pasado el límite, el zoom vuelve alrededor de donde estaban los dedos.
    let back: ReturnType<typeof springValue> | null = null;
    const settleZoom = () => {
      const v = adapter.get(); const goal = Math.min(nav.limits[1], Math.max(nav.limits[0], v.zoom));
      if (goal === v.zoom) return;
      const u = nav.focus;
      back = springValue({ from: Math.log(v.zoom), spring: "smooth", precision: 0.001, onUpdate: (x) => {
        const zoom = Math.exp(x), k = zoom / v.zoom;
        adapter.set({ ...adapter.get(), zoom, panX: u.x - (u.x - v.panX) * k, panY: u.y - (u.y - v.panY) * k });
      } });
      back.to(Math.log(goal));
    };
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
      // Capas con tiradores propios (máscaras, puntos): el dedo les llega tal cual.
      if ((e.target as Element | null)?.closest?.("[data-direct-touch]")) return;
      const now = performance.now(); guard.note(e, now);
      if (kindOf(e) !== "touch") return;
      if (guard.blocks(e, now)) { stop(e); return; }
      back?.stop(); back = null;
      nav.onSnap = reducedMotion() ? undefined : (ease) => { turn.set(ease); turn.to(0); };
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
      // Si se suelta un dedo a mitad del imán, el giro se queda en su ángulo final.
      if (nav.ease) { turn.stop(); nav.ease = 0; const v = nav.current(); if (v) adapter.set(v); }
      const r = nav.up(e.pointerId, adapter.get(), performance.now());
      if (nav.count === 0) settleZoom();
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
      el.removeEventListener("contextmenu", ctx); nav.reset(); coast(); turn.stop(); back?.stop();
    };
  }, [ref, ref.current, adapter]); // eslint-disable-line react-hooks/exhaustive-deps
}
