/** Puntos arrastrables de las rejillas de Vector (envoltura de malla y malla de degradado), en coordenadas de documento. */
import { boundsOf, envelopeOf, isMesh, setEnvelope, updateLayer, type PathLayer, type StudioDocument } from "@estudio/document";

type Pt = { x: number; y: number };
export interface GridTarget { kind: "envelope" | "mesh"; ids: string[]; cols: number; points: Pt[]; colors?: string[] }

const paths = (doc: StudioDocument, sel: string[]) => doc.layers.filter((l): l is PathLayer => l.kind === "path" && sel.includes(l.id) && !l.locked && l.visible);

export function gridTargets(doc: StudioDocument, sel: string[]): GridTarget[] {
  const list = paths(doc, sel), out: GridTarget[] = [], seen = new Set<string>();
  for (const l of list) {
    const e = envelopeOf(l);
    if (!e || e.warp.type !== "mesh" || seen.has(e.id)) continue;
    seen.add(e.id);
    const [a, b, c, d, tx, ty] = e.m;
    const points = e.warp.points.map((p) => { const x = e.box.x + p.x * e.box.width, y = e.box.y + p.y * e.box.height; return { x: l.x + a * x + c * y + tx, y: l.y + b * x + d * y + ty }; });
    out.push({ kind: "envelope", ids: list.filter((o) => o.envelope?.id === e.id).map((o) => o.id), cols: e.warp.cols, points });
  }
  const one = list.length === 1 ? list[0] : null;
  if (one && isMesh(one.fill)) {
    const box = boundsOf(one.subpaths);
    out.push({ kind: "mesh", ids: [one.id], cols: one.fill.cols, colors: one.fill.colors, points: one.fill.points.map((p) => ({ x: one.x + box.x + p.x * box.width, y: one.y + box.y + p.y * box.height })) });
  }
  return out;
}

export function moveGridPoint(doc: StudioDocument, t: GridTarget, index: number, p: Pt): StudioDocument {
  const l = doc.layers.find((x): x is PathLayer => x.kind === "path" && x.id === t.ids[0]);
  if (!l) return doc;
  if (t.kind === "envelope") {
    const e = envelopeOf(l);
    if (!e || e.warp.type !== "mesh") return doc;
    const [a, b, c, d, tx, ty] = e.m, det = a * d - b * c || 1;
    const qx = p.x - l.x - tx, qy = p.y - l.y - ty;
    const local = { x: (d * qx - c * qy) / det, y: (a * qy - b * qx) / det };
    const point = { x: (local.x - e.box.x) / (e.box.width || 1), y: (local.y - e.box.y) / (e.box.height || 1) };
    return setEnvelope(doc, t.ids, { ...e.warp, points: e.warp.points.map((q, i) => (i === index ? point : q)) });
  }
  if (!isMesh(l.fill)) return doc;
  const m = l.fill, box = boundsOf(l.subpaths), col = index % (m.cols + 1), row = Math.floor(index / (m.cols + 1));
  // Los puntos del borde solo se deslizan por su lado, para que la malla siga cubriendo la forma.
  const x = col === 0 || col === m.cols ? m.points[index].x : Math.min(1, Math.max(0, (p.x - l.x - box.x) / (box.width || 1)));
  const y = row === 0 || row === m.rows ? m.points[index].y : Math.min(1, Math.max(0, (p.y - l.y - box.y) / (box.height || 1)));
  return updateLayer<PathLayer>(doc, l.id, { fill: { ...m, points: m.points.map((q, i) => (i === index ? { x, y } : q)) } });
}
