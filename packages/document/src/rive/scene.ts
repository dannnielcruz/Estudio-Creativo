// Armado de una escena Rive: objetos de la mesa, dibujables en orden, animaciones y máquina de estados.
import { parseHexColor } from "../keyframes";
import { colorAlpha, gradientGeometry, isGradient } from "../vector";
import type { Box } from "../path";
import type { BlendMode, Paint, Subpath } from "../types";
import type { Ease } from "../keyframes";
import { KEY, TYPE, b, c, f, obj, s, u, writeRiv, y, type Obj, type Prop } from "./writer";

export interface RiveImage { bytes: Uint8Array; pxWidth: number; pxHeight: number; x: number; y: number; width: number; height: number }

export const argb = (color: string, alpha = 1): number => {
  const ca = colorAlpha(color);
  const [r, g, bl] = parseHexColor(ca.color) ?? [0, 0, 0];
  return ((Math.round(Math.max(0, Math.min(1, ca.alpha * alpha)) * 255) << 24) | (r << 16) | (g << 8) | bl) >>> 0;
};

const BLEND: Record<string, number> = {
  screen: 14, overlay: 15, darken: 16, lighten: 17, "color-dodge": 18, "color-burn": 19, "hard-light": 20,
  "soft-light": 21, difference: 22, exclusion: 23, multiply: 24, hue: 25, saturation: 26, color: 27, luminosity: 28,
};
export const blendProp = (mode: BlendMode | undefined): Prop | null => (mode && BLEND[mode] ? u(KEY.blendMode, BLEND[mode]) : null);

/** Un fotograma clave: número de fotograma, valor y cómo se llega al siguiente. */
export interface Key { frame: number; v: number; ease: Ease | "linear" }
export interface Track { target: number; prop: number; color?: boolean; keys: Key[] }

export interface Anim { name: string; fps: number; duration: number; loop: boolean; work?: [number, number]; tracks: Track[] }

export interface Transition { to: number; trigger?: number; /** Sin disparador: al cumplirse este tiempo (ms) o, con `atEnd`, al terminar la animación. */ afterMs?: number; atEnd?: boolean }
export interface State { anim: number; on: Transition[] }
export interface Layer { name: string; states: State[] }

export type PointerKind = "enter" | "exit" | "down" | "up" | "click";
const POINTER: Record<PointerKind, number> = { enter: 0, exit: 1, down: 2, up: 3, click: 6 };

export class Scene {
  /** La mesa es el objeto 0; el resto se numera en este orden, que es el que usan los identificadores. */
  private items: Obj[] = [];
  private interpolators = new Map<string, number>();
  private assets: Obj[][] = [];
  anims: Anim[] = [];
  inputs: string[] = [];
  layers: Layer[] = [];
  listeners: { target: number; kind: PointerKind; input: number }[] = [];
  private count = 1;

  constructor(readonly name: string, readonly width: number, readonly height: number) {}

  private reserve() { return this.count++; }
  /** Añade un objeto que no se dibuja (grupos, curvas…). */
  add(o: Obj): number { const i = this.reserve(); this.items[i] = o; return i; }
  node(parent: number, props: (Prop | null | false)[] = []): number { return this.add(obj(TYPE.Node, u(KEY.parentId, parent), ...props)); }
  /** Añade un objeto a un nodo ya creado (se numera al momento; el orden de dibujo lo pone `shape`/`image`). */
  child(type: number, parent: number, ...props: (Prop | null | false)[]): number { return this.add(obj(type, u(KEY.parentId, parent), ...props)); }

  /** Una figura. El motor pinta la lista al revés: lo declarado primero se ve ENCIMA. */
  shape(parent: number, props: (Prop | null | false)[] = []): number {
    return this.child(TYPE.Shape, parent, ...props);
  }

  image(parent: number, img: RiveImage, props: (Prop | null | false)[] = []): number {
    const id = this.assets.length;
    this.assets.push([
      obj(TYPE.ImageAsset, s(KEY.assetName, `imagen-${id + 1}`), u(KEY.assetId, id), f(KEY.assetWidth, img.pxWidth), f(KEY.assetHeight, img.pxHeight)),
      obj(TYPE.FileAssetContents, y(KEY.bytes, img.bytes)),
    ]);
    return this.child(TYPE.Image, parent, u(KEY.imageAssetId, id), f(KEY.x, img.x + img.width / 2), f(KEY.y, img.y + img.height / 2),
      f(KEY.scaleX, img.width / Math.max(1, img.pxWidth)), f(KEY.scaleY, img.height / Math.max(1, img.pxHeight)), ...props);
  }

  rect(shape: number, x: number, yy: number, w: number, h: number, corners: number | [number, number, number, number] = 0): number {
    const [tl, tr, br, bl] = typeof corners === "number" ? [corners, corners, corners, corners] : corners;
    return this.child(TYPE.Rectangle, shape, f(KEY.x, x + w / 2), f(KEY.y, yy + h / 2), f(KEY.sizeWidth, w), f(KEY.sizeHeight, h),
      b(KEY.linkCornerRadius, false), f(KEY.cornerTL, tl), f(KEY.cornerTR, tr), f(KEY.cornerBR, br), f(KEY.cornerBL, bl));
  }
  ellipse(shape: number, x: number, yy: number, w: number, h: number): number {
    return this.child(TYPE.Ellipse, shape, f(KEY.x, x + w / 2), f(KEY.y, yy + h / 2), f(KEY.sizeWidth, w), f(KEY.sizeHeight, h));
  }
  path(shape: number, sub: Subpath, dx = 0, dy = 0): void {
    if (sub.nodes.length < 2) return;
    const path = this.child(TYPE.PointsPath, shape, b(KEY.isClosed, sub.closed));
    for (const n of sub.nodes) {
      const at = [f(KEY.vertexX, n.x + dx), f(KEY.vertexY, n.y + dy)];
      if (!n.inX && !n.inY && !n.outX && !n.outY) this.child(TYPE.StraightVertex, path, ...at);
      else this.child(TYPE.CubicDetachedVertex, path, ...at,
        f(KEY.inRotation, Math.atan2(n.inY, n.inX)), f(KEY.inDistance, Math.hypot(n.inX, n.inY)),
        f(KEY.outRotation, Math.atan2(n.outY, n.outX)), f(KEY.outDistance, Math.hypot(n.outX, n.outY)));
    }
  }

  /** Color o degradado sobre un relleno o un borde. Devuelve el `SolidColor`, para animarlo. */
  private paintChild(holder: number, p: Paint | string, box: Box, dx: number, dy: number): number | null {
    if (typeof p !== "string" && isGradient(p)) {
      const g = gradientGeometry(p, box);
      const radial = "r" in g, conic = "start" in g;
      const [x1, y1, x2, y2] = radial ? [g.cx, g.cy, g.cx + g.r, g.cy] : conic ? [g.cx, g.cy, g.cx + Math.max(box.width, box.height) / 2, g.cy] : [g.x1, g.y1, g.x2, g.y2];
      const grad = this.child(radial || conic ? TYPE.RadialGradient : TYPE.LinearGradient, holder,
        f(KEY.gradStartX, x1 + dx), f(KEY.gradStartY, y1 + dy), f(KEY.gradEndX, x2 + dx), f(KEY.gradEndY, y2 + dy));
      for (const stop of [...p.stops].sort((a, z) => a.offset - z.offset)) this.child(TYPE.GradientStop, grad, c(KEY.stopColor, argb(stop.color)), f(KEY.stopPosition, stop.offset));
      return null;
    }
    return this.child(TYPE.SolidColor, holder, c(KEY.color, argb(p as string)));
  }

  fill(shape: number, p: Paint | string, box: Box, rule: "nonzero" | "evenodd" = "nonzero", dx = 0, dy = 0): number | null {
    const fill = this.child(TYPE.Fill, shape, rule === "evenodd" && u(KEY.fillRule, 1));
    return this.paintChild(fill, p, box, dx, dy);
  }

  stroke(shape: number, p: Paint | string, width: number, box: Box, o: { cap?: string; join?: string; dash?: number[]; dx?: number; dy?: number } = {}): { stroke: number; color: number | null } {
    const stroke = this.child(TYPE.Stroke, shape, f(KEY.thickness, width),
      u(KEY.cap, o.cap === "round" ? 1 : o.cap === "square" ? 2 : 0), u(KEY.join, o.join === "round" ? 1 : o.join === "bevel" ? 2 : 0));
    const color = this.paintChild(stroke, p, box, o.dx ?? 0, o.dy ?? 0);
    if (o.dash?.length) {
      const dash = this.child(TYPE.DashPath, stroke, f(KEY.dashOffset, 0));
      for (const len of o.dash.length % 2 ? [...o.dash, ...o.dash] : o.dash) this.child(TYPE.Dash, dash, f(KEY.dashLength, len));
    }
    return { stroke, color };
  }

  trim(stroke: number, start: number, end: number): number {
    return this.child(TYPE.TrimPath, stroke, f(KEY.trimStart, start), f(KEY.trimEnd, end), u(KEY.trimMode, 1));
  }

  clip(node: number, source: number): void { this.child(TYPE.ClippingShape, node, u(KEY.sourceId, source)); }

  /** Zona transparente que solo sirve para recibir el puntero. */
  hitArea(parent: number, x: number, yy: number, w: number, h: number): number {
    const sh = this.shape(parent);
    this.rect(sh, x, yy, w, h);
    this.child(TYPE.SolidColor, this.child(TYPE.Fill, sh), c(KEY.color, 0));
    return sh;
  }

  input(name: string): number { this.inputs.push(name); return this.inputs.length - 1; }

  private interpolator(e: [number, number, number, number]): number {
    const id = e.join(",");
    let i = this.interpolators.get(id);
    if (i === undefined) {
      i = this.add(obj(TYPE.CubicEaseInterpolator, f(KEY.x1, e[0]), f(KEY.y1, e[1]), f(KEY.x2, e[2]), f(KEY.y2, e[3])));
      this.interpolators.set(id, i);
    }
    return i;
  }

  private animation(a: Anim): Obj[] {
    const out: Obj[] = [obj(TYPE.LinearAnimation, s(KEY.animationName, a.name), u(KEY.fps, a.fps), u(KEY.duration, Math.max(1, a.duration)), u(KEY.loop, a.loop ? 1 : 0),
      ...(a.work ? [u(KEY.workStart, a.work[0]), u(KEY.workEnd, Math.max(a.work[0] + 1, a.work[1])), b(KEY.enableWorkArea, true)] : []))];
    const byTarget = new Map<number, Track[]>();
    for (const t of a.tracks) byTarget.set(t.target, [...(byTarget.get(t.target) ?? []), t]);
    for (const [target, tracks] of byTarget) {
      out.push(obj(TYPE.KeyedObject, u(KEY.objectId, target)));
      for (const t of tracks) {
        out.push(obj(TYPE.KeyedProperty, u(KEY.propertyKey, t.prop)));
        for (const k of t.keys) {
          const linear = k.ease === "linear" || (Array.isArray(k.ease) && k.ease[0] === k.ease[1] && k.ease[2] === k.ease[3]);
          const kind = k.ease === "hold" ? 0 : linear ? 1 : 2;
          out.push(obj(t.color ? TYPE.KeyFrameColor : TYPE.KeyFrameDouble, u(KEY.frame, k.frame), u(KEY.interpolation, kind),
            kind === 2 && u(KEY.interpolatorId, this.interpolator(k.ease as [number, number, number, number])),
            t.color ? c(KEY.colorValue, k.v) : f(KEY.value, k.v)));
        }
      }
    }
    return out;
  }

  build(): Uint8Array {
    // Las curvas son objetos de la mesa: hay que numerarlas antes de escribirla.
    const anims = this.anims.map((a) => this.animation(a));
    const machine: Obj[] = [obj(TYPE.StateMachine, s(KEY.animationName, "Estados"))];
    for (const name of this.inputs) machine.push(obj(TYPE.StateMachineTrigger, s(KEY.componentName, name)));
    for (const layer of this.layers) {
      // El orden fija los números de estado: entrada 0, cualquiera 1, salida 2 y luego los de la capa.
      const OFFSET = 3;
      machine.push(obj(TYPE.StateMachineLayer, s(KEY.componentName, layer.name)));
      machine.push(obj(TYPE.EntryState), obj(TYPE.StateTransition, u(KEY.stateToId, OFFSET)), obj(TYPE.AnyState), obj(TYPE.ExitState));
      for (const state of layer.states) {
        machine.push(obj(TYPE.AnimationState, u(KEY.animationId, state.anim)));
        for (const t of state.on) {
          // 4: con tiempo de salida; 8: ese tiempo es un porcentaje de la animación.
          machine.push(obj(TYPE.StateTransition, u(KEY.stateToId, t.to + OFFSET),
            t.atEnd ? u(KEY.transitionFlags, 12) : t.afterMs !== undefined ? u(KEY.transitionFlags, 4) : null,
            t.atEnd ? u(KEY.exitTime, 100) : t.afterMs !== undefined ? u(KEY.exitTime, t.afterMs) : null));
          if (t.trigger !== undefined) machine.push(obj(TYPE.TransitionTriggerCondition, u(KEY.inputId, t.trigger)));
        }
      }
    }
    for (const l of this.listeners) machine.push(obj(TYPE.StateMachineListenerSingle, u(KEY.targetId, l.target), u(KEY.listenerType, POINTER[l.kind])), obj(TYPE.ListenerTriggerChange, u(KEY.listenerInputId, l.input)));
    const artboard = obj(TYPE.Artboard, s(KEY.name, this.name), f(KEY.width, this.width), f(KEY.height, this.height), b(KEY.clip, true), u(KEY.defaultStateMachineId, 0));
    return writeRiv([obj(TYPE.Backboard), ...this.assets.flat(), artboard, ...this.items.slice(1), ...anims.flat(), ...machine]);
  }
}
