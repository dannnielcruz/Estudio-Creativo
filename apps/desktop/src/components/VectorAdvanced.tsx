/** Paneles de Vector avanzado: envolturas, malla de degradado y pintura interactiva. */
import { useState } from "react";
import {
  ENVELOPE_PRESETS, GRID_MAX, defaultWarp, envelopeOf, expandLivePaint, meshWarp, removeEnvelope, resizeMesh, setEnvelope,
  type EnvelopePreset, type EnvelopeWarp, type MeshPaint, type Paint, type PathLayer,
} from "@estudio/document";
import { useApp } from "../store";
import { useVector } from "../vectorStore";
import { ColorControl } from "../color";
import { Section } from "./Panels";

const SIZES = Array.from({ length: GRID_MAX }, (_, i) => i + 1);

function GridSize({ cols, rows, onChange }: { cols: number; rows: number; onChange(cols: number, rows: number): void }) {
  return (
    <div className="opt-line">
      <span>Columnas × filas</span>
      <div className="row">
        <select aria-label="Columnas de la rejilla" value={cols} onChange={(e) => onChange(+e.target.value, rows)}>{SIZES.map((n) => <option key={n}>{n}</option>)}</select>
        <select aria-label="Filas de la rejilla" value={rows} onChange={(e) => onChange(cols, +e.target.value)}>{SIZES.map((n) => <option key={n}>{n}</option>)}</select>
      </div>
    </div>
  );
}

export function MeshEditor({ mesh, onChange, onDone }: { mesh: MeshPaint; onChange(p: Paint, live: boolean): void; onDone(): void }) {
  const picked = useVector((s) => s.meshPoint);
  const i = picked !== null && picked < mesh.colors.length ? picked : null;
  const setTool = useApp((s) => s.setTool);
  return (
    <div className="grad" data-testid="mesh-editor">
      <GridSize cols={mesh.cols} rows={mesh.rows} onChange={(c, r) => { useVector.getState().setMeshPoint(null); onChange(resizeMesh(mesh, c, r), false); }} />
      {i !== null ? (
        <div className="opt">Color del punto {i + 1}
          <ColorControl label="Color del punto de malla" value={mesh.colors[i].slice(0, 7)} onChange={(c) => onChange({ ...mesh, colors: mesh.colors.map((v, k) => (k === i ? c : v)) }, true)} onCommit={onDone} />
        </div>
      ) : (
        <>
          <p className="hint">Con Selección directa (A) toca un punto para darle color o arrástralo.</p>
          <button className="btn sm" onClick={() => setTool("direct")}>Editar puntos</button>
        </>
      )}
    </div>
  );
}

export function VectorEnvelope() {
  const doc = useApp((s) => s.doc); const sel = useVector((s) => s.sel);
  const [bend, setBend] = useState<number | null>(null);
  const targets = doc?.layers.filter((l): l is PathLayer => l.kind === "path" && sel.includes(l.id)) ?? [];
  if (!doc || !targets.length) return null;
  const ids = targets.map((l) => l.id);
  const env = targets.map(envelopeOf).find(Boolean) ?? null;
  const warp = env?.warp;
  const { commit, preview, endPreview } = useApp.getState();
  const set = (w: EnvelopeWarp, label = "Envoltura") => commit(label, (d) => setEnvelope(d, ids, w));
  const choose = (v: string) => {
    if (!v) commit("Quitar envoltura", (d) => removeEnvelope(d, ids, true));
    else if (v === "mesh") { set(meshWarp()); useApp.getState().setTool("direct"); }
    else {
      const base = warp?.type === "preset" ? warp : defaultWarp();
      if (base.type === "preset") set({ ...base, preset: v as EnvelopePreset });
    }
  };
  return (
    <Section title="Envoltura" defaultOpen={!!env}>
      <select aria-label="Tipo de envoltura" data-testid="envelope-type" value={!warp ? "" : warp.type === "mesh" ? "mesh" : warp.preset} onChange={(e) => choose(e.target.value)}>
        <option value="">Ninguna</option>
        {ENVELOPE_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        <option value="mesh">Malla libre</option>
      </select>
      {warp?.type === "preset" && (
        <>
          <label className="opt">Curvatura
            <input type="range" min={-100} max={100} aria-label="Curvatura de la envoltura" value={Math.round((bend ?? warp.bend) * 100)}
              onChange={(e) => { const b = +e.target.value / 100; setBend(b); preview((d) => setEnvelope(d, ids, { ...warp, bend: b })); }}
              onPointerUp={() => { setBend(null); endPreview("Envoltura"); }} onKeyUp={() => { setBend(null); endPreview("Envoltura"); }} />
            <b>{Math.round((bend ?? warp.bend) * 100)}%</b></label>
          <div className="seg sm">
            <button className={warp.vertical ? "" : "on"} onClick={() => set({ ...warp, vertical: false })}>Horizontal</button>
            <button className={warp.vertical ? "on" : ""} onClick={() => set({ ...warp, vertical: true })}>Vertical</button>
          </div>
        </>
      )}
      {warp?.type === "mesh" && (
        <>
          <GridSize cols={warp.cols} rows={warp.rows} onChange={(c, r) => set(meshWarp(c, r), "Rejilla de envoltura")} />
          <p className="hint">Arrastra los puntos con Selección directa (A).</p>
        </>
      )}
      {env ? (
        <div className="btn-row">
          <button className="btn sm" data-testid="envelope-release" onClick={() => commit("Quitar envoltura", (d) => removeEnvelope(d, ids, true))}>Soltar</button>
          <button className="btn sm" data-testid="envelope-expand" onClick={() => commit("Expandir envoltura", (d) => removeEnvelope(d, ids, false))}>Expandir</button>
        </div>
      ) : <p className="hint">Deforma la forma sin perder el original. El texto se envuelve después de convertirlo a trazados.</p>}
    </Section>
  );
}

export function VectorLivePaint() {
  const doc = useApp((s) => s.doc); const sel = useVector((s) => s.sel); const tool = useApp((s) => s.wsUi.vector.tool);
  const live = doc?.layers.filter((l) => l.kind === "path" && l.live && sel.includes(l.id)) ?? [];
  if (tool !== "livepaint" && !live.length) return null;
  return (
    <Section title="Pintura interactiva">
      <p className="hint">Toca un recinto entre trazos para rellenarlo. Si mueves o editas los trazos, el relleno se rehace solo.</p>
      {live.length > 0 && <button className="btn sm" data-testid="live-expand" onClick={() => useApp.getState().commit("Expandir pintura interactiva", (d) => expandLivePaint(d, sel))}>Expandir (dejar de actualizar)</button>}
    </Section>
  );
}
