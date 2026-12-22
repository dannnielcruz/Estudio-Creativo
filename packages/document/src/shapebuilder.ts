import polygonClipping from "polygon-clipping";
import { regionOf, regionToSubpaths, regionArea } from "./boolean";
import { boundsOf, transformSubpaths, type Pt } from "./path";
import { uid } from "./ids";
import type { Layer, PathLayer, StudioDocument, Subpath } from "./types";

type Ring = [number, number][];
type Poly = Ring[];
type Multi = Poly[];

/** Región del plano delimitada por las formas elegidas: un recinto conexo y las formas que lo cubren (de abajo arriba). */
export interface BuilderRegion { id: number; poly: Poly; members: string[]; area: number }

export interface BuilderShape { id: string; subpaths: Subpath[]; x: number; y: number }

const nonEmpty = (m: Multi) => m.length > 0 && regionArea(m) > 0.01;

/**
 * Divide el plano en regiones atómicas como el Constructor de formas de Illustrator: cada recinto que forman las
 * formas al cruzarse (intersecciones, partes exclusivas...) es una región. `shapes` va en orden de apilado (la de más abajo primero).
 */
export function builderRegions(shapes: BuilderShape[]): BuilderRegion[] {
  let cells: { members: string[]; region: Multi }[] = [];
  for (const s of shapes) {
    const r = regionOf(s.subpaths, s.x, s.y);
    if (!r.length) continue;
    const next: typeof cells = [];
    let rest: Multi = r;
    for (const c of cells) {
      const inter = polygonClipping.intersection(c.region as never, r as never) as Multi;
      const diff = polygonClipping.difference(c.region as never, r as never) as Multi;
      if (nonEmpty(inter)) next.push({ members: [...c.members, s.id], region: inter });
      if (nonEmpty(diff)) next.push({ members: c.members, region: diff });
      if (rest.length) rest = polygonClipping.difference(rest as never, c.region as never) as Multi;
    }
    if (nonEmpty(rest)) next.push({ members: [s.id], region: rest });
    cells = next;
  }
  const out: BuilderRegion[] = [];
  for (const c of cells) for (const poly of c.region) {
    const area = regionArea([poly]);
    if (area > 0.01) out.push({ id: out.length, poly, members: c.members, area });
  }
  return out;
}

/** Punto dentro de un recinto (con huecos, regla par-impar). */
export function pointInPoly(poly: Poly, p: Pt): boolean {
  let inside = false;
  for (const ring of poly) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if (yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** Región bajo un punto, o null. */
export function regionAtPoint(regions: BuilderRegion[], p: Pt): BuilderRegion | null {
  for (const r of regions) if (pointInPoly(r.poly, p)) return r;
  return null;
}

export interface BuilderResult { doc: StudioDocument; created: string[] }

/**
 * Aplica el Constructor de formas: cada grupo de `merges` se une en una sola forma, las `erased` desaparecen y el resto de
 * regiones queda como piezas sueltas. Las piezas heredan el estilo de la forma de más arriba que las cubre.
 */
export function applyShapeBuilder(doc: StudioDocument, ids: string[], merges: number[][], erased: number[]): BuilderResult {
  const paths = doc.layers.filter((l): l is PathLayer => l.kind === "path" && ids.includes(l.id));
  if (paths.length < 2) return { doc, created: [] };
  const regions = builderRegions(paths.map((p) => ({ id: p.id, subpaths: p.subpaths, x: p.x, y: p.y })));
  const gone = new Set(erased);
  const used = new Set<number>();
  const groups: number[][] = [];
  for (const g of merges) {
    const live = g.filter((i) => !gone.has(i) && !used.has(i) && regions[i]);
    live.forEach((i) => used.add(i));
    if (live.length) groups.push(live);
  }
  for (const r of regions) if (!gone.has(r.id) && !used.has(r.id)) groups.push([r.id]);
  const order = (id: string) => paths.findIndex((p) => p.id === id);
  const created: PathLayer[] = [];
  for (const g of groups) {
    const [g0, ...grest] = g.map((i) => [regions[i].poly] as never);
    const union = polygonClipping.union(g0, ...grest) as Multi;
    const abs: Subpath[] = regionToSubpaths(union);
    if (!abs.length) continue;
    const topId = g.flatMap((i) => regions[i].members).sort((a, b) => order(a) - order(b)).pop()!;
    const top = paths[order(topId)];
    const b = boundsOf(abs);
    created.push({
      ...top, id: uid("layer"), name: top.name.replace(/ \(.*\)$/, "") + " (pieza)",
      x: b.x, y: b.y, subpaths: transformSubpaths(abs, [1, 0, 0, 1, -b.x, -b.y]), fillRule: "evenodd", groupId: null,
    });
  }
  const topOrig = paths[paths.length - 1];
  const layers: Layer[] = [];
  for (const l of doc.layers) {
    if (l.id === topOrig.id) layers.push(...created);
    else if (!ids.includes(l.id) || l.kind !== "path") layers.push(l);
  }
  return { doc: { ...doc, layers, updatedAt: Date.now() }, created: created.map((c) => c.id) };
}
