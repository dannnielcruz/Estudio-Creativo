import { useEffect, useRef, useState } from "react";
import { defaultParams, filterInfo } from "@estudio/document";
import { useApp } from "../store";
import { setPreview } from "../render";
import { applyFilterToLayer, computeFilter, filterTarget, useFilterDialog } from "../filterOps";

/** Filtros con vista previa en vivo sobre la capa activa. */
export function FilterDialog() {
  const id = useFilterDialog((s) => s.id);
  const close = () => useFilterDialog.getState().open(null);
  const [params, setParams] = useState<Record<string, number>>({});
  const [preview, setPrev] = useState(true);
  const layerId = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const box = useRef<HTMLDivElement>(null);

  const render = (p: Record<string, number>, on: boolean) => {
    clearTimeout(timer.current);
    const lid = layerId.current; if (!lid) return;
    if (!on || !id) { setPreview(lid, null); return; }
    timer.current = setTimeout(() => {
      const l = useApp.getState().doc?.layers.find((x) => x.id === lid);
      if (!l || l.kind !== "raster") return;
      const out = computeFilter(l, id, p); if (out) setPreview(lid, out);
    }, 90);
  };

  useEffect(() => {
    if (!id) return;
    const l = filterTarget();
    if (!l) { close(); return; }
    layerId.current = l.id;
    const p = defaultParams(id); setParams(p); setPrev(true);
    box.current?.focus();
    render(p, true);
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") cancel(); };
    window.addEventListener("keydown", k);
    return () => { window.removeEventListener("keydown", k); clearTimeout(timer.current); if (layerId.current) setPreview(layerId.current, null); };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!id) return null;
  const info = filterInfo(id);
  const set = (key: string, v: number) => { const p = { ...params, [key]: v }; setParams(p); render(p, preview); };
  const cancel = () => { clearTimeout(timer.current); if (layerId.current) setPreview(layerId.current, null); close(); };
  const ok = () => { clearTimeout(timer.current); if (layerId.current) applyFilterToLayer(layerId.current, id, params, info.label); close(); };
  return (
    <div className="modal-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) cancel(); }}>
      <div className="modal photo-dialog" role="dialog" aria-modal="true" aria-labelledby="filter-title" data-testid="filter-dialog" tabIndex={-1} ref={box}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.target as HTMLElement).tagName !== "BUTTON") { e.preventDefault(); ok(); } }}>
        <header className="modal-head"><h2 id="filter-title">{info.label}</h2></header>
        <div className="photo-fields">
          {info.params.map((p) => p.max === 1 && p.min === 0 ? (
            <label key={p.key} className="opt"><input type="checkbox" checked={(params[p.key] ?? p.def) >= 1} onChange={(e) => set(p.key, e.target.checked ? 1 : 0)} /> {p.label}</label>
          ) : (
            <label key={p.key} className="opt">{p.label}
              <input data-testid={"flt-" + p.key} type="range" min={p.min} max={p.max} step={p.step} value={params[p.key] ?? p.def} onChange={(e) => set(p.key, +e.target.value)} />
              <b>{params[p.key] ?? p.def}{p.unit ?? ""}</b>
            </label>
          ))}
          {!info.params.length && <p className="hint">Este filtro no tiene opciones.</p>}
          <label className="opt"><input type="checkbox" checked={preview} onChange={(e) => { setPrev(e.target.checked); render(params, e.target.checked); }} /> Vista previa</label>
          <p className="hint">Se aplica a la capa activa{useApp.getState().selection ? ", solo dentro de la selección" : ""}. Se puede deshacer.</p>
        </div>
        <div className="modal-actions">
          <button className="btn primary" onClick={ok} data-testid="filter-ok">Aplicar</button>
          <button className="btn" onClick={cancel}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}
