/**
 * Texto enlazado entre marcos (ADR 0093). Cada marco es una capa de texto normal con `nextFrame` apuntando al siguiente.
 * La historia es la suma de los textos de la cadena y se reparte de nuevo tras cada cambio: así el lienzo y todas las
 * exportaciones siguen viendo capas de texto corrientes.
 */
import { joinRuns, sliceRuns, type StyledText } from "./textruns";
import type { Layer, StudioDocument, TextLayer, TextRun } from "./types";

/** Alto que ocuparía el texto de la capa (con su ancho de cuadro). */
export type HeightOf = (l: TextLayer) => number;

/** Lo que comparten todos los marcos de una misma historia. */
const STORY_KEYS = [
  "fontFamily", "fontSize", "bold", "italic", "underline", "color", "align", "lineHeight", "letterSpacing", "styleId",
  "weight", "caps", "script", "scaleX", "scaleY", "baseline", "strike", "kerning", "features", "lang",
  "justify", "indentLeft", "indentRight", "indentFirst", "spaceBefore", "spaceAfter", "hyphenate", "antialias",
] as const;

const isText = (l: Layer | undefined): l is TextLayer => !!l && l.kind === "text";

/** Todas las cadenas del documento, cada una desde su primer marco. Ignora enlaces rotos y ciclos. */
export function frameChains(doc: Pick<StudioDocument, "layers">): TextLayer[][] {
  const texts = new Map(doc.layers.filter(isText).map((l) => [l.id, l]));
  const pointed = new Set<string>();
  for (const l of texts.values()) if (l.nextFrame && texts.has(l.nextFrame)) pointed.add(l.nextFrame);
  const seen = new Set<string>(), out: TextLayer[][] = [];
  for (const head of texts.values()) {
    if (pointed.has(head.id) || !head.nextFrame || !texts.has(head.nextFrame)) continue;
    const chain: TextLayer[] = [];
    for (let l: TextLayer | undefined = head; l && !seen.has(l.id); l = l.nextFrame ? texts.get(l.nextFrame) : undefined) {
      seen.add(l.id); chain.push(l);
    }
    if (chain.length > 1) out.push(chain);
  }
  return out;
}

export const chainOf = (doc: Pick<StudioDocument, "layers">, id: string): TextLayer[] | null => frameChains(doc).find((c) => c.some((l) => l.id === id)) ?? null;

/** La historia completa de una cadena, con sus tramos. */
export function storyOf(chain: TextLayer[]): { text: string; runs: TextRun[] | undefined } {
  let story: StyledText = { ...chain[0] };
  for (const f of chain.slice(1)) story = { ...story, runs: joinRuns(story, f, story.text.length), text: story.text + f.text };
  return { text: story.text, runs: story.runs };
}

/** Cuántos caracteres de `l.text` caben en el alto del marco; corta entre palabras. */
export function fitLength(l: TextLayer, heightOf: HeightOf): number {
  const max = l.boxHeight;
  if (!max || !l.boxWidth) return l.text.length;
  const cuts = [0];
  for (const m of l.text.matchAll(/\s+/g)) cuts.push(m.index + m[0].length);
  if (cuts[cuts.length - 1] !== l.text.length) cuts.push(l.text.length);
  const fits = (k: number) => k === 0 || heightOf({ ...l, text: l.text.slice(0, k).trimEnd(), runs: sliceRuns(l.runs, 0, k) }) <= max + 0.5;
  let lo = 0, hi = cuts.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(cuts[mid])) lo = mid; else hi = mid - 1;
  }
  return cuts[lo];
}

/** Reparte la historia entre los marcos; el último se queda con lo que sobre. */
export function flow(chain: TextLayer[], story: { text: string; runs: TextRun[] | undefined }, heightOf: HeightOf): TextLayer[] {
  let from = 0;
  return chain.map((f, i) => {
    const rest = { ...f, text: story.text.slice(from), runs: sliceRuns(story.runs, from, story.text.length) };
    const n = i === chain.length - 1 ? rest.text.length : fitLength(rest, heightOf);
    const next: TextLayer = { ...rest, text: rest.text.slice(0, n), runs: sliceRuns(rest.runs, 0, n) };
    if (!next.runs) delete next.runs;
    from += n;
    return next;
  });
}

const storyStyle = (l: TextLayer): Partial<TextLayer> => Object.fromEntries(STORY_KEYS.map((k) => [k, (l as unknown as Record<string, unknown>)[k]])) as Partial<TextLayer>;
const styleKey = (l: TextLayer) => JSON.stringify(storyStyle(l));

function withStyle(l: TextLayer, style: Partial<TextLayer>): TextLayer {
  const next = { ...l } as unknown as Record<string, unknown>;
  for (const k of STORY_KEYS) {
    const v = (style as Record<string, unknown>)[k];
    if (v === undefined) delete next[k]; else next[k] = v;
  }
  return next as unknown as TextLayer;
}

/**
 * Deja cada historia bien repartida. `prev` es el documento antes del cambio: sirve para no perder el texto de un marco
 * borrado y para saber en qué marco se cambió el estilo.
 */
export function reflowStories(doc: StudioDocument, prev: StudioDocument | null, heightOf: HeightOf): StudioDocument {
  const before = prev ? frameChains(prev) : [];
  if (!before.length && !doc.layers.some((l) => l.kind === "text" && l.nextFrame)) return doc;
  const byId = new Map(doc.layers.map((l) => [l.id, l]));
  const changed = new Map<string, TextLayer>();

  // Marcos borrados: se vuelve a enlazar el resto y se conserva su texto.
  const rescued = new Map<string, { text: string; runs: TextRun[] | undefined }>();
  for (const chain of before) {
    const alive = chain.map((f) => byId.get(f.id)).filter(isText);
    if (alive.length === chain.length || !alive.length) continue;
    const texts = chain.map((f) => { const now = byId.get(f.id); return isText(now) ? now : f; });
    rescued.set(alive[0].id, storyOf(texts));
    alive.forEach((f, i) => {
      const next = alive[i + 1]?.id;
      byId.set(f.id, next ? { ...f, nextFrame: next } : (({ nextFrame: _drop, ...rest }) => rest)(f) as TextLayer);
    });
    changed.set(alive[0].id, byId.get(alive[0].id) as TextLayer);
    for (const f of alive.slice(1)) changed.set(f.id, byId.get(f.id) as TextLayer);
  }

  const layers = doc.layers.map((l) => byId.get(l.id)!);
  const chains = frameChains({ layers });
  // Una historia rescatada que se quedó en un solo marco.
  for (const [id, story] of rescued) {
    if (chains.some((c) => c[0].id === id)) continue;
    const only = byId.get(id) as TextLayer;
    changed.set(id, { ...only, text: story.text, runs: story.runs });
  }
  const prevStyle = new Map((prev?.layers ?? []).filter(isText).map((l) => [l.id, styleKey(l)]));
  for (const chain of chains) {
    const edited = chain.find((f) => prevStyle.has(f.id) && prevStyle.get(f.id) !== styleKey(f));
    const source = edited ?? chain[0];
    const styled = chain.map((f) => withStyle(f, storyStyle(source)));
    const story = rescued.get(chain[0].id) ?? storyOf(chain);
    for (const f of flow(styled, story, heightOf)) {
      const old = byId.get(f.id) as TextLayer;
      if (f.text !== old.text || JSON.stringify(f.runs) !== JSON.stringify(old.runs) || styleKey(f) !== styleKey(old)) changed.set(f.id, f);
    }
  }
  if (!changed.size) return doc;
  return { ...doc, layers: doc.layers.map((l) => changed.get(l.id) ?? byId.get(l.id)!) };
}

/** Enlaza `id` con `nextId` (que debe ser un texto fuera de la cadena). El texto del nuevo marco se suma al final. */
export function linkFrames(doc: StudioDocument, id: string, nextId: string): StudioDocument {
  const a = doc.layers.find((l) => l.id === id), b = doc.layers.find((l) => l.id === nextId);
  if (!isText(a) || !isText(b) || id === nextId) return doc;
  if (doc.layers.some((l) => l.kind === "text" && l.nextFrame === nextId)) return doc;
  if (chainOf(doc, id)?.some((l) => l.id === nextId)) return doc;
  // Si `b` encabeza su propia cadena y `a` está en ella, habría un ciclo.
  for (let l: TextLayer | undefined = b; l; ) {
    if (l.id === id) return doc;
    const n: string | undefined = l.nextFrame;
    l = doc.layers.find((x): x is TextLayer => x.id === n && x.kind === "text");
  }
  const old = a.nextFrame;
  return {
    ...doc,
    layers: doc.layers.map((l) => {
      if (l.id === id) return { ...l, nextFrame: nextId } as TextLayer;
      if (l.id === nextId && old && !(l as TextLayer).nextFrame) return { ...l, nextFrame: old } as TextLayer;
      return l;
    }),
  };
}

/** Corta el enlace después de `id`: los marcos siguientes quedan como una historia aparte con lo que ya muestran. */
export const unlinkFrame = (doc: StudioDocument, id: string): StudioDocument => ({
  ...doc,
  layers: doc.layers.map((l) => (l.id === id && l.kind === "text" ? (({ nextFrame: _drop, ...rest }) => rest)(l) as TextLayer : l)),
});

