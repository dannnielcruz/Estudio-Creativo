import { conceptsOf } from "./concepts";
import { editDistance, norm, queryTokens, stem, tokens } from "./text";
import type { Command, Hit } from "./types";

interface Doc { fields: { w: number; toks: string[]; stems: string[] }[]; kw: string; title: string }
const cache = new Map<string, { sig: string; doc: Doc }>();

function docOf(c: Command): Doc {
  const sig = [c.title, c.hint, c.keywords, c.group].join("|");
  const hit = cache.get(c.id);
  if (hit && hit.sig === sig) return hit.doc;
  const mk = (w: number, s: string | undefined) => { const toks = tokens(s ?? ""); return { w, toks, stems: toks.map(stem) }; };
  const doc: Doc = {
    fields: [mk(1, c.title), mk(0.85, c.keywords), mk(0.5, c.hint), mk(0.35, c.group + " " + (c.space ?? ""))],
    kw: norm(c.keywords ?? "") + " " + norm(c.hint ?? ""), title: norm(c.title),
  };
  cache.set(c.id, { sig, doc });
  return doc;
}

/** Cuánto encaja una palabra de la consulta con una palabra del documento (0‥1). */
function match(q: string, qs: string, qc: Set<number>, t: string, ts: string, last: boolean): number {
  if (q === t) return 1;
  if (qs === ts && qs.length >= 3) return 0.92;
  if (last && q.length >= 2 && t.startsWith(q)) return 0.85;
  if (q.length >= 3 && t.startsWith(q)) return 0.8;
  if (q.length >= 4 && t.length >= 4) {
    const max = q.length >= 8 ? 2 : 1;
    const d = Math.min(editDistance(q, t, max), editDistance(qs, ts, max));
    if (d <= max) return 0.72 - 0.15 * d;
  }
  if (q.length >= 3 && qc.size) { const tc = conceptsOf(t); for (const c of qc) if (tc.has(c)) return 0.55; }
  if (q.length >= 4 && t.includes(q)) return 0.5;
  return 0;
}

export function score(query: string, c: Command): number {
  const qt = queryTokens(query); if (!qt.length) return 0;
  const doc = docOf(c);
  const qn = qt.join(" ");
  let total = 0, missing = 0;
  qt.forEach((q, i) => {
    const qs = stem(q), qc = conceptsOf(q), last = i === qt.length - 1;
    let best = 0;
    for (const f of doc.fields) {
      for (let j = 0; j < f.toks.length; j++) { const m = match(q, qs, qc, f.toks[j], f.stems[j], last) * f.w; if (m > best) best = m; }
    }
    if (best === 0) missing++;
    total += best;
  });
  let s = total / qt.length;
  if (missing) s *= missing === qt.length ? 0 : 0.6;
  if (!s) return 0;
  if (doc.title === qn) s += 0.6; else if (doc.title.startsWith(qn)) s += 0.35; else if (doc.title.includes(qn)) s += 0.2;
  if (qt.length > 1 && qt.every((q) => doc.fields[0].toks.includes(q))) s += 0.3; // todas las palabras están en el título
  if (c.id.startsWith("espacio.")) s -= 0.08; // a igualdad, la herramienta concreta gana al "Ir a…"
  if (qt.length > 1 && doc.kw.includes(qn)) s += 0.35; // frase completa en las palabras clave (p. ej. "content aware")
  return s;
}

export const MIN_SCORE = 0.3;

/** Busca y ordena. `boost` suma un pequeño empuje por uso reciente/espacio activo. */
export function search(query: string, cmds: Command[], opts: { limit?: number; boost?(c: Command): number; disabled?(c: Command): boolean } = {}): Hit[] {
  const hits: Hit[] = [];
  for (const cmd of cmds) {
    const s = score(query, cmd); if (s < MIN_SCORE) continue;
    hits.push({ cmd, score: s + (opts.boost?.(cmd) ?? 0), disabled: opts.disabled?.(cmd) ?? false });
  }
  hits.sort((a, b) => Number(a.disabled) - Number(b.disabled) || b.score - a.score || a.cmd.title.localeCompare(b.cmd.title));
  return hits.slice(0, opts.limit ?? 30);
}
