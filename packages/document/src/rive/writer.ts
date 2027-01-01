// Escritor del formato .riv (versión 7). Los números de tipo y de propiedad salen de las cabeceras generadas del
// motor oficial (github.com/rive-app/rive-runtime, include/rive/generated); el orden de lectura, de src/file.cpp.

/** Cómo se codifica un valor: entero, decimal, texto, color ARGB, sí/no o bytes. */
export type Kind = "u" | "f" | "s" | "c" | "b" | "y";
export type Prop = [key: number, kind: Kind, value: number | string | boolean | Uint8Array];
export interface Obj { type: number; props: Prop[] }

export const obj = (type: number, ...props: (Prop | false | null | undefined)[]): Obj => ({ type, props: props.filter(Boolean) as Prop[] });
export const u = (key: number, v: number): Prop => [key, "u", v];
export const f = (key: number, v: number): Prop => [key, "f", v];
export const s = (key: number, v: string): Prop => [key, "s", v];
export const c = (key: number, v: number): Prop => [key, "c", v];
export const b = (key: number, v: boolean): Prop => [key, "b", v];
export const y = (key: number, v: Uint8Array): Prop => [key, "y", v];

export const TYPE = {
  Artboard: 1, Node: 2, Shape: 3, Ellipse: 4, StraightVertex: 5, CubicDetachedVertex: 6, Rectangle: 7, PointsPath: 16,
  RadialGradient: 17, SolidColor: 18, GradientStop: 19, Fill: 20, LinearGradient: 22, Backboard: 23, Stroke: 24,
  KeyedObject: 25, KeyedProperty: 26, CubicEaseInterpolator: 28, KeyFrameDouble: 30, LinearAnimation: 31,
  KeyFrameColor: 37, ClippingShape: 42, TrimPath: 47, StateMachine: 53, StateMachineLayer: 57, StateMachineTrigger: 58,
  AnimationState: 61, AnyState: 62, EntryState: 63, ExitState: 64, StateTransition: 65, TransitionTriggerCondition: 68,
  Image: 100, ImageAsset: 105, FileAssetContents: 106, StateMachineListenerSingle: 114, ListenerTriggerChange: 115,
  DashPath: 506, Dash: 507,
} as const;

export const KEY = {
  name: 4, parentId: 5, width: 7, height: 8, x: 13, y: 14, rotation: 15, scaleX: 16, scaleY: 17, opacity: 18,
  sizeWidth: 20, sizeHeight: 21, blendMode: 23, vertexX: 24, vertexY: 25, cornerTL: 31, gradStartY: 33, gradEndX: 34,
  gradEndY: 35, color: 37, stopColor: 38, stopPosition: 39, fillRule: 40, gradStartX: 42, thickness: 47, cap: 48,
  join: 49, objectId: 51, propertyKey: 53, animationName: 55, fps: 56, duration: 57, loop: 59, workStart: 60,
  workEnd: 61, enableWorkArea: 62, x1: 63, y1: 64, x2: 65, y2: 66, frame: 67, interpolation: 68, interpolatorId: 69,
  value: 70, inRotation: 84, inDistance: 85, outRotation: 86, outDistance: 87, colorValue: 88, sourceId: 92,
  trimStart: 114, trimEnd: 115, trimMode: 117, originX: 123, originY: 124, isClosed: 32, componentName: 138,
  animationId: 149, stateToId: 151, transitionFlags: 152, inputId: 155, exitTime: 160, linkCornerRadius: 164,
  cornerTR: 161, cornerBL: 162, cornerBR: 163, clip: 196, assetName: 203, assetId: 204, imageAssetId: 206,
  assetHeight: 207, assetWidth: 208, bytes: 212, targetId: 224, listenerType: 225, listenerInputId: 227,
  defaultStateMachineId: 236, dashOffset: 690, dashLength: 692,
} as const;

class Sink {
  private buf = new Uint8Array(1 << 16);
  private len = 0;
  private room(n: number) {
    if (this.len + n <= this.buf.length) return;
    const next = new Uint8Array(Math.max(this.buf.length * 2, this.len + n));
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
  }
  byte(v: number) { this.room(1); this.buf[this.len++] = v & 255; }
  bytes(v: Uint8Array) { this.room(v.length); this.buf.set(v, this.len); this.len += v.length; }
  varuint(v: number) {
    let n = Math.max(0, Math.round(v));
    do {
      const low = n % 128;
      n = Math.floor(n / 128);
      this.byte(n ? low | 128 : low);
    } while (n);
  }
  float(v: number) { this.room(4); new DataView(this.buf.buffer).setFloat32(this.len, v, true); this.len += 4; }
  uint32(v: number) { this.room(4); new DataView(this.buf.buffer).setUint32(this.len, v >>> 0, true); this.len += 4; }
  text(v: string) { const data = new TextEncoder().encode(v); this.varuint(data.length); this.bytes(data); }
  out() { return this.buf.slice(0, this.len); }
}

export function writeRiv(objects: Obj[]): Uint8Array {
  const out = new Sink();
  out.bytes(new TextEncoder().encode("RIVE"));
  out.varuint(7); // versión mayor: la que exige el motor
  out.varuint(0); // menor
  out.varuint(0); // id de archivo
  out.varuint(0); // sin tabla de propiedades: solo usamos las que el motor conoce
  for (const o of objects) {
    out.varuint(o.type);
    for (const [key, kind, value] of o.props) {
      out.varuint(key);
      if (kind === "u") out.varuint(value as number);
      else if (kind === "f") out.float(value as number);
      else if (kind === "s") out.text(value as string);
      else if (kind === "c") out.uint32(value as number);
      else if (kind === "b") out.byte(value ? 1 : 0);
      else { out.varuint((value as Uint8Array).length); out.bytes(value as Uint8Array); }
    }
    out.varuint(0);
  }
  return out.out();
}
