import { addLayer, chainOf, fitLength, linkFrames, newTextLayer, unlinkFrame, type StudioDocument, type TextLayer } from "@estudio/document";
import { useApp } from "../store";
import { textContentHeight } from "../render";
import { NumberInput } from "./NumberInput";

/** Marco nuevo, vacío, con el mismo aspecto que `from`, para continuar su texto. */
export function frameAfter(from: TextLayer, x: number, y: number): TextLayer {
  const { id: _id, nextFrame: _next, runs: _runs, warp: _warp, groupId: _group, ...style } = from;
  const base = newTextLayer({ x, y });
  return { ...base, ...style, id: base.id, name: `${from.name} (sigue)`, text: "", x, y };
}

/** Fija el alto del marco (si no lo tenía) y lo enlaza con un marco nuevo creado por `place`. */
export function linkToNewFrame(doc: StudioDocument, id: string, place: (head: TextLayer) => { x: number; y: number }): { doc: StudioDocument; id: string | null } {
  const l = doc.layers.find((x): x is TextLayer => x.id === id && x.kind === "text");
  if (!l || !l.boxWidth) return { doc, id: null };
  const height = l.boxHeight ?? Math.max(l.fontSize * 2, Math.round(textContentHeight(l) / 2));
  const framed = { ...l, boxHeight: height };
  const p = place(framed);
  const next = { ...frameAfter(framed, Math.round(p.x), Math.round(p.y)), boxHeight: height };
  const withNew = addLayer({ ...doc, layers: doc.layers.map((x) => (x.id === id ? framed : x)) }, next, id);
  return { doc: linkFrames(withNew, id, next.id), id: next.id };
}

/** Controles de texto enlazado del panel de texto. */
export function FrameControls({ layer }: { layer: TextLayer }) {
  const doc = useApp((s) => s.doc)!;
  const commit = useApp((s) => s.commit);
  if (!layer.boxWidth || layer.pathId || layer.warp) return null;
  const chain = chainOf(doc, layer.id);
  const at = chain ? chain.findIndex((f) => f.id === layer.id) : 0;
  const last = chain ? chain[chain.length - 1] : layer;
  const overflow = !!last.boxHeight && fitLength(last, textContentHeight) < last.text.trimEnd().length;
  const linked = new Set(doc.layers.flatMap((l) => (l.kind === "text" && l.nextFrame ? [l.nextFrame] : [])));
  const others = doc.layers.filter((l): l is TextLayer => l.kind === "text" && !!l.boxWidth && !l.pathId && !l.warp && l.id !== layer.id && !linked.has(l.id) && !chain?.some((f) => f.id === l.id));
  return (
    <div className="text-frames" data-testid="text-frames">
      <label className="opt">Alto del marco
        <NumberInput min={0} max={100000} data-testid="text-box-h" value={Math.round(layer.boxHeight ?? 0)} onValue={(n) => commit("Alto del marco", (d) => ({ ...d, layers: d.layers.map((l) => (l.id === layer.id ? { ...l, boxHeight: n > 0 ? n : undefined } : l)) }))} />
      </label>
      {chain && <p className="hint small" data-testid="text-frame-position">Marco {at + 1} de {chain.length} de la misma historia.</p>}
      <div className="row">
        <button className="chip" data-testid="text-frame-new" title="Crea otro marco al lado y el texto que no quepa sigue ahí" onClick={() => {
          let id: string | null = null;
          commit("Enlazar marco nuevo", (d) => {
            const tail = chain ? chain[chain.length - 1].id : layer.id;
            const r = linkToNewFrame(d, tail, (f) => ({ x: f.x + f.boxWidth! + 24, y: f.y }));
            id = r.id; return r.doc;
          });
          if (id) useApp.getState().setActive(id);
        }}>Seguir en otro marco</button>
        {layer.nextFrame && <button className="chip" data-testid="text-frame-unlink" onClick={() => commit("Desenlazar marco", (d) => unlinkFrame(d, layer.id))}>Desenlazar</button>}
      </div>
      {others.length > 0 && !layer.nextFrame && (
        <label className="opt">Continuar en
          <select data-testid="text-frame-link" value="" onChange={(e) => { const next = e.target.value; if (next) commit("Enlazar marcos", (d) => linkFrames({ ...d, layers: d.layers.map((l) => (l.id === layer.id && l.kind === "text" && !l.boxHeight ? { ...l, boxHeight: Math.round(textContentHeight(l)) } : l)) }, layer.id, next)); }}>
            <option value="">Elegir texto…</option>
            {others.map((l) => <option key={l.id} value={l.id}>{l.name}: {l.text.slice(0, 24) || "vacío"}</option>)}
          </select>
        </label>
      )}
      {overflow && <p className="hint small" data-testid="text-overflow" role="status">El texto no cabe en el último marco: agrándalo o sigue en otro.</p>}
    </div>
  );
}
