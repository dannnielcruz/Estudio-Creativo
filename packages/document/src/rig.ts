// Esqueletos de Motion (ADR 0136): huesos con cinemática directa e inversa, unidos a capas (rígidos) o deformándolas
// como la marioneta. Todo es función pura de la composición y del instante: la vista previa, el video y Lottie coinciden.
import { uid } from "./ids";
import { numAt, type Composition } from "./motion";
import type { Matrix } from "./path";
import type { PuppetPin } from "./puppet";

export interface Bone {
  id: string;
  name: string;
  parentId: string | null;
  /** Articulación (cabeza) y punta, en coordenadas del documento, en la postura de reposo. */
  x: number; y: number; x2: number; y2: number;
}
/** Cinemática inversa: la punta de `boneId` persigue un objetivo, moviendo `length` huesos hacia arriba. */
export interface IkHandle { id: string; name: string; boneId: string; length: number; flip?: boolean }
export type RigBind =
  /** La capa entera acompaña a un hueso. */
  | { mode: "rigid"; boneId: string }
  /** La capa se dobla siguiendo los huesos (todos, o los de `boneIds`). */
  | { mode: "mesh"; boneIds?: string[] };
export interface Rig { bones: Bone[]; iks: IkHandle[]; binds: Record<string, RigBind> }

export const MAX_BONES = 64;
export const MAX_IK_CHAIN = 8;

export const emptyRig = (): Rig => ({ bones: [], iks: [], binds: {} });
export const rigOf = (comp: Composition | null | undefined): Rig => comp?.rig ?? emptyRig();

const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.max(-1e6, Math.min(1e6, v)) : d);
const text = (v: unknown, d: string) => (typeof v === "string" && v ? v.slice(0, 120) : d);

/** Valida un esqueleto leído de un archivo: sin ciclos, sin referencias rotas y con límites. */
export function sanitizeRig(raw: unknown): Rig | undefined {
  const r = raw as Partial<Record<keyof Rig, unknown>> | null | undefined;
  if (!r || !Array.isArray(r.bones) || !r.bones.length) return undefined;
  const bones: Bone[] = [];
  const ids = new Set<string>();
  for (const b of r.bones.slice(0, MAX_BONES) as Partial<Bone>[]) {
    if (!b || typeof b.id !== "string" || !b.id || ids.has(b.id)) continue;
    ids.add(b.id);
    bones.push({ id: b.id, name: text(b.name, "Hueso"), parentId: typeof b.parentId === "string" ? b.parentId : null, x: num(b.x), y: num(b.y), x2: num(b.x2), y2: num(b.y2) });
  }
  if (!bones.length) return undefined;
  const byId = new Map(bones.map((b) => [b.id, b]));
  for (const b of bones) {
    // Un principal que no existe o que cierra un ciclo se suelta.
    const seen = new Set([b.id]);
    let p = b.parentId;
    while (p) {
      if (!byId.has(p) || seen.has(p)) { b.parentId = null; break; }
      seen.add(p); p = byId.get(p)!.parentId;
    }
  }
  const iks: IkHandle[] = [];
  for (const k of (Array.isArray(r.iks) ? r.iks : []).slice(0, MAX_BONES) as Partial<IkHandle>[]) {
    if (!k || typeof k.id !== "string" || !k.id || ids.has(k.id) || typeof k.boneId !== "string" || !byId.has(k.boneId)) continue;
    ids.add(k.id);
    iks.push({ id: k.id, name: text(k.name, "Objetivo"), boneId: k.boneId, length: Math.max(1, Math.min(MAX_IK_CHAIN, Math.round(num(k.length, 2)))), ...(k.flip ? { flip: true } : {}) });
  }
  const binds: Record<string, RigBind> = {};
  if (r.binds && typeof r.binds === "object") {
    for (const [layerId, v] of Object.entries(r.binds as Record<string, Partial<{ mode: string; boneId: string; boneIds: unknown }>>).slice(0, 2000)) {
      if (v?.mode === "rigid" && typeof v.boneId === "string" && byId.has(v.boneId)) binds[layerId] = { mode: "rigid", boneId: v.boneId };
      else if (v?.mode === "mesh") {
        const only = Array.isArray(v.boneIds) ? v.boneIds.filter((x): x is string => typeof x === "string" && byId.has(x)) : [];
        binds[layerId] = only.length ? { mode: "mesh", boneIds: only } : { mode: "mesh" };
      }
    }
  }
  return { bones, iks, binds };
}

// ---------- Postura ----------

export interface Point { x: number; y: number }
export interface BonePose {
  /** Transformación (giro y desplazamiento, sin escala) que lleva del reposo al instante. */
  matrix: Matrix;
  head: Point; tail: Point;
  /** Giro total respecto al reposo, en grados. */
  angle: number;
}
export interface RigPose { bones: Map<string, BonePose>; targets: Map<string, Point> }

const IDENT: Matrix = [1, 0, 0, 1, 0, 0];
const mul = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];
const apply = (m: Matrix, x: number, y: number): Point => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
const about = (x: number, y: number, deg: number): Matrix => {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [c, s, -s, c, x - c * x + s * y, y - s * x - c * y];
};
const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;
const deg = (from: Point, to: Point) => (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;

/** Huesos ordenados de modo que cada principal va antes que sus hijos. */
export function boneOrder(rig: Rig): Bone[] {
  const byId = new Map(rig.bones.map((b) => [b.id, b]));
  const out: Bone[] = []; const done = new Set<string>();
  const go = (b: Bone, depth: number) => {
    if (done.has(b.id) || depth > MAX_BONES) return;
    const p = b.parentId ? byId.get(b.parentId) : undefined;
    if (p) go(p, depth + 1);
    done.add(b.id); out.push(b);
  };
  for (const b of rig.bones) go(b, 0);
  return out;
}

/** La cadena que mueve un objetivo, del hueso más alto al de la punta. */
export function ikChain(rig: Rig, ik: IkHandle): Bone[] {
  const byId = new Map(rig.bones.map((b) => [b.id, b]));
  const out: Bone[] = [];
  let b = byId.get(ik.boneId);
  while (b && out.length < ik.length) { out.unshift(b); b = b.parentId ? byId.get(b.parentId) : undefined; }
  return out;
}

export function solveRig(comp: Composition, t: number): RigPose {
  const rig = rigOf(comp);
  const order = boneOrder(rig);
  const rot = new Map(order.map((b) => [b.id, numAt(comp.anims[b.id], "rotation", t)]));
  const shift = new Map(order.map((b) => [b.id, { x: numAt(comp.anims[b.id], "x", t), y: numAt(comp.anims[b.id], "y", t) }]));
  const bones = new Map<string, BonePose>();
  const forward = () => {
    for (const b of order) {
      const parent = b.parentId ? bones.get(b.parentId) : undefined;
      const s = shift.get(b.id)!;
      const local = mul([1, 0, 0, 1, s.x, s.y], about(b.x, b.y, rot.get(b.id)!));
      const matrix = mul(parent?.matrix ?? IDENT, local);
      bones.set(b.id, { matrix, head: apply(matrix, b.x, b.y), tail: apply(matrix, b.x2, b.y2), angle: (parent?.angle ?? 0) + rot.get(b.id)! });
    }
  };
  forward();
  const targets = new Map<string, Point>();
  for (const ik of rig.iks) {
    const chain = ikChain(rig, ik);
    if (!chain.length) continue;
    const end = chain[chain.length - 1];
    // El objetivo está en el lienzo: no lo arrastran los huesos.
    const target = { x: end.x2 + numAt(comp.anims[ik.id], "x", t), y: end.y2 + numAt(comp.anims[ik.id], "y", t) };
    targets.set(ik.id, target);
    const turn = (bone: Bone, by: number) => { rot.set(bone.id, rot.get(bone.id)! + by); forward(); };
    const tip = () => bones.get(end.id)!.tail;
    if (chain.length === 2) {
      // Dos huesos (brazo, pierna): solución exacta, con el codo del lado que dicta la postura de reposo.
      const [a, b] = chain;
      const root = bones.get(a.id)!.head;
      const joint = bones.get(b.id)!.head;
      const l1 = Math.hypot(joint.x - root.x, joint.y - root.y), l2 = Math.hypot(tip().x - joint.x, tip().y - joint.y);
      if (l1 > 1e-6 && l2 > 1e-6) {
        const d = Math.max(Math.abs(l1 - l2) + 1e-6, Math.min(l1 + l2 - 1e-6, Math.hypot(target.x - root.x, target.y - root.y)));
        const rest = (b.x - a.x) * (b.y2 - a.y) - (b.y - a.y) * (b.x2 - a.x);
        const side = (rest < 0 ? 1 : -1) * (ik.flip ? -1 : 1);
        const bend = (Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)))) * 180) / Math.PI;
        turn(a, wrap(deg(root, target) + side * bend - deg(root, joint)));
        turn(b, wrap(deg(bones.get(b.id)!.head, target) - deg(bones.get(b.id)!.head, tip())));
      }
    } else {
      for (let pass = 0; pass < 40; pass++) {
        for (let i = chain.length - 1; i >= 0; i--) {
          const head = bones.get(chain[i].id)!.head;
          turn(chain[i], wrap(deg(head, target) - deg(head, tip())));
        }
        if (Math.hypot(tip().x - target.x, tip().y - target.y) < 0.25) break;
      }
    }
  }
  return { bones, targets };
}

export const isRestPose = (m: Matrix) => Math.abs(m[0] - 1) < 1e-9 && Math.abs(m[1]) < 1e-9 && Math.abs(m[4]) < 1e-6 && Math.abs(m[5]) < 1e-6;

/** Chinchetas de marioneta que salen de los huesos: cabeza, medio y punta de cada uno. */
export function skinPins(rig: Rig, pose: RigPose, boneIds?: string[]): PuppetPin[] {
  const only = boneIds?.length ? new Set(boneIds) : null;
  const pins = new Map<string, { pin: PuppetPin; n: number }>();
  let moved = false;
  for (const b of rig.bones) {
    if (only && !only.has(b.id)) continue;
    const p = pose.bones.get(b.id);
    if (!p) continue;
    if (!isRestPose(p.matrix)) moved = true;
    for (const u of [0, 0.5, 1]) {
      const x = b.x + (b.x2 - b.x) * u, y = b.y + (b.y2 - b.y) * u;
      const to = apply(p.matrix, x, y);
      // Las articulaciones compartidas cuentan una sola vez, en el punto medio de lo que pide cada hueso.
      const key = `${Math.round(x * 10)},${Math.round(y * 10)}`;
      const hit = pins.get(key);
      if (!hit) pins.set(key, { pin: { x, y, tx: to.x, ty: to.y }, n: 1 });
      else { hit.n++; hit.pin.tx += (to.x - hit.pin.tx) / hit.n; hit.pin.ty += (to.y - hit.pin.ty) / hit.n; }
    }
  }
  return moved ? [...pins.values()].map((v) => v.pin) : [];
}

// ---------- Exportación ----------

/**
 * Para Lottie y Rive: cómo lleva un hueso a una capa pegada a él, fotograma a fotograma (los giros sin saltos de
 * 360°). `null` si la capa no está pegada a un hueso o tiene además una capa principal.
 */
export function rigidFollow(comp: Composition, layerId: string): ((t: number, x: number, y: number, rot: number) => { x: number; y: number; rot: number }) | null {
  const bind = comp.rig?.binds[layerId];
  if (bind?.mode !== "rigid" || comp.anims[layerId]?.parentId) return null;
  const poses = new Map<number, BonePose>();
  let last = 0;
  const frames = Math.max(1, Math.ceil(comp.duration * comp.fps));
  for (let i = 0; i <= frames; i++) {
    const p = solveRig(comp, i / comp.fps).bones.get(bind.boneId);
    if (!p) return null;
    last = i ? last + wrap(p.angle - last) : p.angle;
    poses.set(i, { ...p, angle: last });
  }
  return (t, x, y, rot) => {
    const p = poses.get(Math.max(0, Math.min(frames, Math.round(t * comp.fps))))!;
    return { ...apply(p.matrix, x, y), rot: rot + p.angle };
  };
}

/** Si el esqueleto cambia con el tiempo. */
export const rigMoves = (comp: Composition) => [...(comp.rig?.bones ?? []), ...(comp.rig?.iks ?? [])].some((p) => Object.values(comp.anims[p.id]?.tracks ?? {}).some((tr) => tr?.length));

/** Lo que Lottie y Rive no pueden llevar de un esqueleto. */
export function rigExportWarnings(comp: Composition, layers: { id: string; name: string }[], format: "Lottie" | "Rive"): string[] {
  const out: string[] = [];
  for (const l of layers) {
    const bind = comp.rig?.binds[l.id];
    if (bind?.mode === "mesh") out.push(`“${l.name}”: se dobla con los huesos y ${format} no lo admite; sale quieta (usa video, GIF o APNG).`);
    else if (bind && comp.anims[l.id]?.parentId) out.push(`“${l.name}”: tiene capa principal y además un hueso; en ${format} no sigue al hueso.`);
  }
  return out;
}

// ---------- Edición ----------

export function newBone(rig: Rig, from: Point, to: Point, parentId: string | null): Bone {
  let n = rig.bones.length + 1;
  while (rig.bones.some((b) => b.name === `Hueso ${n}`)) n++;
  return { id: uid("bone"), name: `Hueso ${n}`, parentId, x: from.x, y: from.y, x2: to.x, y2: to.y };
}

const withRig = (comp: Composition, rig: Rig): Composition => {
  if (!rig.bones.length) { const { rig: _r, ...rest } = comp; void _r; return rest; }
  return { ...comp, rig };
};

export function addBone(comp: Composition, bone: Bone): Composition {
  const rig = rigOf(comp);
  if (rig.bones.length >= MAX_BONES) return comp;
  return withRig(comp, { ...rig, bones: [...rig.bones, bone] });
}

export function renameBone(comp: Composition, id: string, name: string): Composition {
  const rig = rigOf(comp), n = name.trim().slice(0, 120);
  return n ? withRig(comp, { ...rig, bones: rig.bones.map((b) => (b.id === id ? { ...b, name: n } : b)) }) : comp;
}

/** Quita un hueso: sus hijos pasan a su principal y desaparecen sus uniones, objetivos y animación. */
export function removeBone(comp: Composition, id: string): Composition {
  const rig = rigOf(comp);
  const gone = rig.bones.find((b) => b.id === id);
  if (!gone) return comp;
  const bones = rig.bones.filter((b) => b.id !== id).map((b) => (b.parentId === id ? { ...b, parentId: gone.parentId } : b));
  const iks = rig.iks.filter((k) => k.boneId !== id);
  const binds: Rig["binds"] = {};
  for (const [layer, b] of Object.entries(rig.binds)) {
    if (b.mode === "rigid") { if (b.boneId !== id) binds[layer] = b; }
    else if (!b.boneIds) binds[layer] = b;
    else { const left = b.boneIds.filter((x) => x !== id); if (left.length) binds[layer] = { mode: "mesh", boneIds: left }; }
  }
  const anims = { ...comp.anims };
  delete anims[id];
  for (const k of rig.iks) if (k.boneId === id) delete anims[k.id];
  return withRig({ ...comp, anims }, { bones, iks, binds });
}

export function addIk(comp: Composition, boneId: string, length = 2): { comp: Composition; id: string | null } {
  const rig = rigOf(comp);
  const bone = rig.bones.find((b) => b.id === boneId);
  if (!bone || rig.iks.some((k) => k.boneId === boneId)) return { comp, id: null };
  const ik: IkHandle = { id: uid("ik"), name: `Objetivo de ${bone.name}`, boneId, length: Math.max(1, Math.min(MAX_IK_CHAIN, Math.round(length))) };
  return { comp: withRig(comp, { ...rig, iks: [...rig.iks, ik] }), id: ik.id };
}

export function updateIk(comp: Composition, id: string, patch: Partial<Pick<IkHandle, "length" | "flip">>): Composition {
  const rig = rigOf(comp);
  return withRig(comp, { ...rig, iks: rig.iks.map((k) => (k.id === id ? { ...k, ...patch, length: Math.max(1, Math.min(MAX_IK_CHAIN, Math.round(patch.length ?? k.length))) } : k)) });
}

export function removeIk(comp: Composition, id: string): Composition {
  const rig = rigOf(comp);
  const anims = { ...comp.anims };
  delete anims[id];
  return withRig({ ...comp, anims }, { ...rig, iks: rig.iks.filter((k) => k.id !== id) });
}

export function setBind(comp: Composition, layerId: string, bind: RigBind | null): Composition {
  const rig = rigOf(comp);
  const binds = { ...rig.binds };
  if (bind) binds[layerId] = bind; else delete binds[layerId];
  return withRig(comp, { ...rig, binds });
}
