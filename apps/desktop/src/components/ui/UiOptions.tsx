import { scrollCue } from "../../chrome/scrollCue";
import { useApp } from "../../store";
import { useUi, type UiMode } from "../../uiStore";
import { UiIcon } from "./UiIcon";
import { exportSelectedFrame, groupSelection, toggleAutoLayout, createComponentFromSelection } from "../../uiActions";

const MODES: { id: UiMode; label: string; icon: string }[] = [
  { id: "design", label: "Diseño", icon: "frame" }, { id: "prototype", label: "Prototipo", icon: "link" }, { id: "inspect", label: "Inspeccionar", icon: "code" }, { id: "board", label: "Pizarra", icon: "frame" },
];

import { useFigma } from "../../figmaStore";
import { exportUiRive, useRiveNotes } from "../../rive/uiExport";

export function UiOptions() {
  const rive = useRiveNotes();
  const { mode, setMode, zoom, setView, fit, showGrids, setShowGrids, sel, setPlaying } = useUi();
  const has = sel.length > 0; void useApp;
  const zoomBy = (f: number) => { const s = useUi.getState(); const z = Math.min(8, Math.max(0.05, s.zoom * f)); const el = document.querySelector(".ui-viewport") as HTMLElement | null; const cx = (el?.clientWidth ?? 800) / 2, cy = (el?.clientHeight ?? 600) / 2; setView({ zoom: z, panX: cx - ((cx - s.panX) / s.zoom) * z, panY: cy - ((cy - s.panY) / s.zoom) * z }); };
  return (
    <div className="optionsbar one-row ui-options" ref={scrollCue} role="toolbar" aria-label="Opciones de UI / Web">
      <div className="seg" data-testid="ui-modes">{MODES.map((m) => <button key={m.id} className={mode === m.id ? "on" : ""} onClick={() => setMode(m.id)} data-mode={m.id}><UiIcon name={m.icon} size={14} /> {m.label}</button>)}</div>
      <span className="vsep" />
      {mode === "design" && has && <div className="btn-row">
        <button className="btn sm" onClick={groupSelection} title="Agrupar en un frame (Ctrl/⌘+G)"><UiIcon name="group" size={14} /> Agrupar</button>
        <button className="btn sm" onClick={toggleAutoLayout} title="Auto layout (Mayús+A)" data-act="autolayout-top"><UiIcon name="autolayout" size={14} /> Auto layout</button>
        <button className="btn sm" onClick={createComponentFromSelection} title="Crear componente (Ctrl/⌘+Alt+K)"><UiIcon name="component" size={14} /> Componente</button>
      </div>}
      {mode === "prototype" && <span className="hint small" style={{ marginLeft: 0 }}>Selecciona un elemento y arrastra el círculo de su borde derecho hasta otra pantalla para conectarlas.</span>}
      {mode === "inspect" && <span className="hint small" style={{ marginLeft: 0 }}>Haz clic en cualquier elemento para ver sus medidas y su CSS.</span>}
      {mode === "board" && <span className="hint small" style={{ marginLeft: 0 }}>Lienzo sin bordes para ideas: notas, formas, trazos y conectores.</span>}
      <span className="grow" />
      {mode !== "board" && <>
      {mode === "design" && <label className="opt chk"><input type="checkbox" checked={showGrids} onChange={(e) => setShowGrids(e.target.checked)} /> Cuadrículas</label>}
      <div className="btn-row zoom-row">
        <button className="icon-btn sm" onClick={() => zoomBy(1 / 1.25)} title="Alejar"><UiIcon name="minus" size={14} /></button>
        <button className="btn sm zoom-pct" onClick={() => setView({ zoom: 1 })} title="Zoom al 100%" data-testid="ui-zoom">{Math.round(zoom * 100)}%</button>
        <button className="icon-btn sm" onClick={() => zoomBy(1.25)} title="Acercar"><UiIcon name="plus" size={14} /></button>
        <button className="icon-btn sm" onClick={fit} title="Ajustar a la pantalla (Ctrl/⌘+0)"><UiIcon name="fit" size={15} /></button>
      </div>
      <span className="vsep" />
      <button className="btn sm" onClick={() => useFigma.getState().show(true)} title="Traer páginas, marcos y componentes de un archivo de Figma" data-act="import-figma" aria-label="Importar Figma"><span className="opt-long">Importar </span>Figma</button>
      <button className="btn sm" onClick={() => exportSelectedFrame("png")} title="Exportar la pantalla seleccionada como PNG"><UiIcon name="download" size={14} /> PNG</button>
      <button className="btn sm" onClick={() => exportSelectedFrame("svg")} title="Exportar la pantalla seleccionada como SVG"><UiIcon name="download" size={14} /> SVG</button>
      <button className="btn sm" onClick={() => void exportUiRive()} disabled={rive.busy} title="Exportar el prototipo, con sus interacciones, a Rive" data-act="export-rive"><UiIcon name="download" size={14} /> Rive</button>
      <button className="btn sm primary" onClick={() => setPlaying(true)} data-act="play-top"><UiIcon name="playBtn" size={14} /> Reproducir</button>
      </>}
      {rive.warnings.length > 0 && (
        <div className="rive-notes" role="status" data-testid="export-warnings">
          <b>Lo que Rive no pudo llevar igual</b>
          <ul>{rive.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          <button className="btn sm" onClick={() => useRiveNotes.setState({ warnings: [] })}>Entendido</button>
        </div>
      )}
    </div>
  );
}
