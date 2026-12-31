import { useState } from "react";
import { WIDTH_PRESETS, type PathLayer } from "@estudio/document";
import { useApp } from "../store";
import { applyProfile, applyWidths, flipProfile, patchPoint, removeWidthPoint, useWidth } from "../widthTool";
import { NumberInput } from "./NumberInput";

/** Ancho variable en el panel de apariencia (ADR 0132). */
export function WidthControls({ layer }: { layer: PathLayer }) {
  const w = useWidth(); const tool = useApp((s) => s.wsUi.vector.tool);
  const [name, setName] = useState("");
  const same = (a: unknown) => JSON.stringify(a) === JSON.stringify(layer.widths);
  const current = !layer.widths ? "uniform"
    : WIDTH_PRESETS.find((p) => same(p.points.map(([t, v]) => ({ t, l: v, r: v }))))?.id ?? w.saved.find((p) => same(p.widths))?.id ?? "custom";
  const point = w.point !== null ? layer.widths?.[w.point] : undefined;
  const px = (f: number) => Math.round((layer.strokeWidth / 2) * f * 100) / 100;
  const edit = (patch: { t?: number; l?: number; r?: number }) => {
    const next = patchPoint(layer.widths!, w.point!, patch);
    w.set({ point: next.index }); applyWidths(next.widths, "Punto de ancho");
  };
  const num = (label: string, value: number, id: string, apply: (n: number) => void) => (
    <label className="opt">{label}<NumberInput live={false} min={0} value={value} aria-label={label} data-testid={id} onValue={apply} /></label>
  );
  return (
    <div data-testid="width-controls" style={{ display: "contents" }}>
      <label className="opt">Ancho variable
        <select value={current} data-testid="width-profile" onChange={(e) => e.target.value !== "custom" && applyProfile(e.target.value)}>
          <option value="uniform">Uniforme</option>
          {WIDTH_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          {w.saved.length > 0 && <optgroup label="Mis perfiles">{w.saved.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
          {current === "custom" && <option value="custom">A medida</option>}
        </select>
      </label>
      <div className="btn-row">
        <button className={"btn sm" + (tool === "width" ? " primary" : "")} data-act="width-tool" onClick={() => useApp.getState().setTool("width")} title="Mayús+W">Editar en el lienzo</button>
        {layer.widths && <button className="btn sm" data-act="width-flip" onClick={flipProfile}>Invertir</button>}
        {w.saved.some((p) => p.id === current) && <button className="btn sm" data-act="width-forget" onClick={() => w.remove(current)}>Quitar de mis perfiles</button>}
      </div>
      {current === "custom" && (
        <div className="btn-row">
          <input type="text" value={name} placeholder="Nombre del perfil" aria-label="Nombre del perfil" data-testid="width-name" onChange={(e) => setName(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
          <button className="btn sm" data-act="width-save" onClick={() => { w.save(name, layer.widths!); setName(""); }}>Guardar perfil</button>
        </div>
      )}
      {point && (
        <div data-testid="width-point">
          <div className="grid2">
            {num("Posición %", Math.round(point.t * 1000) / 10, "width-t", (n) => edit({ t: n / 100 }))}
            {num("Lado A px", px(point.l), "width-l", (n) => edit({ l: (2 * n) / layer.strokeWidth }))}
            {num("Lado B px", px(point.r), "width-r", (n) => edit({ r: (2 * n) / layer.strokeWidth }))}
          </div>
          <button className="btn sm" data-act="width-delete" onClick={removeWidthPoint}>Borrar punto</button>
        </div>
      )}
      {layer.brush && <p className="hint">Con un pincel de arte activo, el ancho variable no se ve.</p>}
    </div>
  );
}
