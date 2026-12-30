/**
 * Formas generativas (ADR 0083): un trazado hecho por fórmula, con tres parámetros y una velocidad. En Motion
 * evoluciona solo con el tiempo; en el resto es un trazado normal. Todo local y determinista, sin IA.
 */
import { newPathLayer } from "./vector";
import type { Anchor, PathLayer, Subpath } from "./types";

export type GeneratorKind = "rosa" | "espirografo" | "espiral" | "rayos" | "ondas" | "anillos" | "girasol";
export interface Generator { kind: GeneratorKind; a: number; b: number; c: number; /** vueltas por segundo en Motion (0 = quieta) */ speed: number }

interface Param { label: string; min: number; max: number; step: number }
export const GENERATORS: Record<GeneratorKind, { label: string; params: [Param, Param, Param]; value: [number, number, number]; closed: boolean; filled: boolean }> = {
  rosa: { label: "Rosa", params: [{ label: "Pétalos", min: 1, max: 24, step: 1 }, { label: "Hueco central", min: 0, max: 90, step: 5 }, { label: "Vueltas", min: 1, max: 8, step: 1 }], value: [5, 0, 1], closed: true, filled: true },
  espirografo: { label: "Espirógrafo", params: [{ label: "Dientes del aro", min: 3, max: 60, step: 1 }, { label: "Dientes de la rueda", min: 1, max: 40, step: 1 }, { label: "Brazo del lápiz", min: 5, max: 150, step: 5 }], value: [30, 13, 80], closed: true, filled: false },
  espiral: { label: "Espiral", params: [{ label: "Vueltas", min: 1, max: 30, step: 1 }, { label: "Centro libre", min: 0, max: 90, step: 5 }, { label: "Curva", min: 25, max: 300, step: 5 }], value: [6, 0, 100], closed: false, filled: false },
  rayos: { label: "Rayos", params: [{ label: "Cantidad", min: 3, max: 90, step: 1 }, { label: "Centro", min: 0, max: 90, step: 5 }, { label: "Grosor", min: 5, max: 95, step: 5 }], value: [16, 20, 50], closed: true, filled: true },
  ondas: { label: "Ondas", params: [{ label: "Líneas", min: 1, max: 40, step: 1 }, { label: "Altura", min: 0, max: 100, step: 5 }, { label: "Crestas", min: 1, max: 12, step: 1 }], value: [8, 40, 3], closed: false, filled: false },
  anillos: { label: "Anillos", params: [{ label: "Anillos", min: 1, max: 30, step: 1 }, { label: "Ondulación", min: 0, max: 100, step: 5 }, { label: "Lóbulos", min: 2, max: 20, step: 1 }], value: [7, 30, 6], closed: true, filled: false },
  girasol: { label: "Girasol", params: [{ label: "Puntos", min: 10, max: 400, step: 10 }, { label: "Tamaño del punto", min: 10, max: 200, step: 10 }, { label: "Crecimiento", min: 0, max: 100, step: 5 }], value: [160, 90, 50], closed: true, filled: true },
};
export const GENERATOR_KINDS = Object.keys(GENERATORS) as GeneratorKind[];

const TAU = Math.PI * 2;
const node = (x: number, y: number): Anchor => ({ x, y, inX: 0, inY: 0, outX: 0, outY: 0 });
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const line = (closed: boolean, n: number, f: (i: number) => [number, number]): Subpath => ({ closed, nodes: Array.from({ length: n }, (_, i) => node(...f(i))) });
/** Curva suave: tangentes por los vecinos (Catmull-Rom). */
function smooth(s: Subpath): Subpath {
  const n = s.nodes.length;
  return { closed: s.closed, nodes: s.nodes.map((p, i) => {
    const a = s.nodes[s.closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = s.nodes[s.closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const tx = (b.x - a.x) / 6, ty = (b.y - a.y) / 6;
    return { ...p, inX: -tx, inY: -ty, outX: tx, outY: ty };
  }) };
}
const disc = (cx: number, cy: number, r: number): Subpath => smooth(line(true, 8, (i) => [cx + Math.cos((i / 8) * TAU) * r, cy + Math.sin((i / 8) * TAU) * r]));

/** La forma en un cuadro de radio 1 centrado en (0, 0), con la fase `p` (vueltas). */
export function unitShape(g: Generator, p = 0): Subpath[] {
  const { a, b, c } = g, ph = p * TAU;
  switch (g.kind) {
    case "rosa": {
      const n = Math.min(720, Math.max(96, a * c * 24)), inner = b / 100;
      return [smooth(line(true, n, (i) => {
        const th = (i / n) * TAU * c, r = inner + (1 - inner) * Math.abs(Math.cos((a * th) / (2 * c) + ph / 2));
        return [Math.cos(th / c * c + ph / 4) * r, Math.sin(th / c * c + ph / 4) * r];
      }))];
    }
    case "espirografo": {
      const R = Math.round(a), r = Math.max(1, Math.round(b)), turns = r / gcd(R, r), d = (c / 100) * r;
      const n = Math.min(1500, Math.max(120, Math.round(turns * Math.max(24, (R / r) * 24))));
      const max = Math.abs(R - r) + d || 1;
      return [smooth(line(true, n, (i) => {
        const th = (i / n) * TAU * turns, k = ((R - r) / r) * th + ph;
        return [((R - r) * Math.cos(th) + d * Math.cos(k)) / max, ((R - r) * Math.sin(th) - d * Math.sin(k)) / max];
      }))];
    }
    case "espiral": {
      const n = Math.min(1500, a * 24 + 1), r0 = b / 100;
      return [smooth(line(false, n, (i) => {
        const u = i / (n - 1), r = r0 + (1 - r0) * u ** (c / 100), th = u * a * TAU + ph;
        return [Math.cos(th) * r, Math.sin(th) * r];
      }))];
    }
    case "rayos": {
      const r0 = b / 100, half = (c / 100) * (Math.PI / a);
      return Array.from({ length: a }, (_, i) => {
        const th = (i / a) * TAU + ph / 4;
        const q = (r: number, t: number): [number, number] => [Math.cos(t) * r, Math.sin(t) * r];
        const pts = [q(r0, th - half), q(1, th - half), q(1, th + half), q(r0, th + half)];
        return line(true, 4, (k) => pts[k]);
      });
    }
    case "ondas": {
      const n = Math.max(24, c * 16 + 1);
      return Array.from({ length: a }, (_, k) => {
        const y0 = a === 1 ? 0 : -1 + (2 * k) / (a - 1), amp = (b / 100) * Math.min(0.5, 2 / Math.max(1, a));
        return smooth(line(false, n, (i) => { const u = i / (n - 1); return [-1 + 2 * u, y0 + Math.sin(u * c * TAU + ph + k * 0.6) * amp]; }));
      });
    }
    case "anillos": {
      const n = Math.max(48, c * 12);
      return Array.from({ length: a }, (_, k) => {
        const base = (k + 1) / a, wob = (b / 100) * (0.5 / a);
        return smooth(line(true, n, (i) => { const th = (i / n) * TAU, r = base + Math.sin(th * c + ph * (k % 2 ? -1 : 1) + k) * wob; return [Math.cos(th) * r, Math.sin(th) * r]; }));
      });
    }
    case "girasol": {
      const golden = Math.PI * (3 - Math.sqrt(5)), dot = (b / 100) * (0.8 / Math.sqrt(a));
      return Array.from({ length: a }, (_, i) => {
        const u = Math.sqrt((i + 0.5) / a), th = i * golden + ph / 4, grow = 1 - c / 100 + (c / 100) * u;
        const pulse = 1 + (p ? Math.sin(ph * 2 - u * 8) * 0.25 : 0);
        return disc(Math.cos(th) * u, Math.sin(th) * u, dot * grow * pulse);
      });
    }
  }
}

export function sanitizeGenerator(v: unknown): Generator | undefined {
  const o = v as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || !GENERATOR_KINDS.includes(o.kind as GeneratorKind)) return undefined;
  const def = GENERATORS[o.kind as GeneratorKind];
  const num = (q: unknown, p: Param, d: number) => (typeof q === "number" && Number.isFinite(q) ? Math.min(p.max, Math.max(p.min, Math.round(q))) : d);
  return {
    kind: o.kind as GeneratorKind,
    a: num(o.a, def.params[0], def.value[0]), b: num(o.b, def.params[1], def.value[1]), c: num(o.c, def.params[2], def.value[2]),
    speed: typeof o.speed === "number" && Number.isFinite(o.speed) ? Math.min(5, Math.max(-5, o.speed)) : 0,
  };
}

interface Box { x: number; y: number; w: number; h: number }
function box(s: Subpath[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const sp of s) for (const n of sp.nodes) { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x); y1 = Math.max(y1, n.y); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
const map = (s: Subpath[], sx: number, sy: number, tx: number, ty: number): Subpath[] =>
  s.map((sp) => ({ closed: sp.closed, nodes: sp.nodes.map((n) => ({ x: n.x * sx + tx, y: n.y * sy + ty, inX: n.inX * sx, inY: n.inY * sy, outX: n.outX * sx, outY: n.outY * sy })) }));

const fits = new WeakMap<Subpath[], Map<string, [number, number, number, number] | null>>();
/**
 * Cómo está colocada la forma generada en el lienzo (escala y posición), deducido de sus nodos. `null` si los
 * nodos se editaron o se giró: entonces deja de ser generativa y se queda como está.
 */
export function generatorPlacement(layer: PathLayer): [number, number, number, number] | null {
  const g = layer.generator; if (!g) return null;
  let m = fits.get(layer.subpaths); if (!m) { m = new Map(); fits.set(layer.subpaths, m); }
  const key = `${g.kind}:${g.a}:${g.b}:${g.c}`;
  let r = m.get(key);
  if (r === undefined) {
    const unit = unitShape(g), u = box(unit), s = box(layer.subpaths);
    const sx = u.w > 1e-9 ? s.w / u.w : 1, sy = u.h > 1e-9 ? s.h / u.h : 1, tx = s.x - u.x * sx, ty = s.y - u.y * sy;
    const tol = Math.max(0.5, Math.max(s.w, s.h) * 0.002);
    const same = unit.length === layer.subpaths.length && unit.every((sp, i) => {
      const t = layer.subpaths[i];
      return t.nodes.length === sp.nodes.length && sp.nodes.every((n, j) => Math.abs(n.x * sx + tx - t.nodes[j].x) <= tol && Math.abs(n.y * sy + ty - t.nodes[j].y) <= tol);
    });
    r = same ? [sx, sy, tx, ty] : null;
    m.set(key, r);
  }
  return r;
}

/** Los trazados en el instante `t` (s). Sin animación devuelve los de la capa. */
export function generatorFrame(layer: PathLayer, t: number): Subpath[] {
  const g = layer.generator;
  if (!g || !g.speed || !t) return layer.subpaths;
  const p = generatorPlacement(layer);
  return p ? map(unitShape(g, g.speed * t), ...p) : layer.subpaths;
}

/** Cambia los parámetros conservando dónde está y cuánto mide. */
export function setGenerator(layer: PathLayer, patch: Partial<Generator>): PathLayer {
  if (!layer.generator) return layer;
  const g = sanitizeGenerator({ ...layer.generator, ...patch })!;
  if (patch.kind && patch.kind !== layer.generator.kind) [g.a, g.b, g.c] = GENERATORS[g.kind].value;
  const s = box(layer.subpaths), r = Math.max(s.w, s.h) / 2 || 100;
  const p = generatorPlacement(layer);
  const subpaths = map(unitShape(g), p ? p[0] : r, p ? p[1] : r, p ? p[2] : s.x + s.w / 2, p ? p[3] : s.y + s.h / 2);
  return { ...layer, generator: g, subpaths };
}

/** Capa nueva centrada en (cx, cy) con radio `r`. */
export function newGeneratorLayer(kind: GeneratorKind, cx: number, cy: number, r: number, color = "#6d5efc"): PathLayer {
  const def = GENERATORS[kind], [a, b, c] = def.value;
  const generator: Generator = { kind, a, b, c, speed: 0.1 };
  return newPathLayer({
    name: def.label, generator, subpaths: map(unitShape(generator), r, r, cx, cy),
    fill: def.filled ? color : null, stroke: def.filled ? null : color, strokeWidth: def.filled ? 0 : Math.max(1, Math.round(r / 100)),
    cap: "round", join: "round",
  });
}
