import { GENERATORS, GENERATOR_KINDS, addLayer, newGeneratorLayer, setGenerator, updateLayer, type GeneratorKind, type PathLayer } from "@estudio/document";
import { useApp } from "../store";
import { useVector } from "../vectorStore";
import { Section } from "./Panels";
import { NumField } from "./MotionPanels";

/** Añade una forma generativa en el centro del lienzo y la deja elegida. */
export function addGenerator(kind: GeneratorKind) {
  const st = useApp.getState(); const doc = st.doc; if (!doc) return;
  const layer = newGeneratorLayer(kind, doc.width / 2, doc.height / 2, Math.round(Math.min(doc.width, doc.height) * 0.3));
  st.commit("Forma generativa", (d) => addLayer(d, layer));
  useApp.setState({ activeLayerId: layer.id });
  useVector.getState().setSel([layer.id]);
}

/** Crear y ajustar formas generativas (en Motion y Vector). */
export function GeneratorSection({ animated = false }: { animated?: boolean }) {
  const doc = useApp((s) => s.doc)!; const activeId = useApp((s) => s.activeLayerId); const commit = useApp((s) => s.commit);
  const layer = doc.layers.find((l): l is PathLayer => l.id === activeId && l.kind === "path" && !!l.generator);
  const g = layer?.generator;
  const set = (patch: Parameters<typeof setGenerator>[1]) => commit("Forma generativa", (d) => updateLayer<PathLayer>(d, layer!.id, setGenerator(layer!, patch)));
  return (
    <Section title="Formas generativas" defaultOpen={!!g}>
      <div className="mo-form">
        <label className="opt-line"><span>Nueva</span>
          <select data-testid="generator-add" value="" onChange={(e) => addGenerator(e.target.value as GeneratorKind)}>
            <option value="" disabled>Elegir…</option>
            {GENERATOR_KINDS.map((k) => <option key={k} value={k}>{GENERATORS[k].label}</option>)}
          </select>
        </label>
        {g && <>
          <label className="opt-line"><span>Forma</span>
            <select data-testid="generator-kind" value={g.kind} onChange={(e) => set({ kind: e.target.value as GeneratorKind })}>
              {GENERATOR_KINDS.map((k) => <option key={k} value={k}>{GENERATORS[k].label}</option>)}
            </select>
          </label>
          {(["a", "b", "c"] as const).map((key, i) => {
            const p = GENERATORS[g.kind].params[i];
            return (
              <label className="opt-line" key={g.kind + key}><span>{p.label}</span>
                <span data-testid={"generator-" + key}><NumField value={g[key]} step={p.step} min={p.min} max={p.max} onCommit={(v) => set({ [key]: v })} /></span>
              </label>
            );
          })}
          {animated && <label className="opt-line"><span>Movimiento (vueltas/s)</span>
            <span data-testid="generator-speed"><NumField value={g.speed} step={0.05} min={-5} max={5} decimals={2} onCommit={(v) => set({ speed: v })} /></span>
          </label>}
        </>}
      </div>
    </Section>
  );
}
