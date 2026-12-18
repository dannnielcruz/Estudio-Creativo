import { useLayoutEffect, useRef } from "react";
import { useApp } from "../store";
import { WORKSPACES } from "../workspaces";
import { Icon } from "./Icon";
import { fileActions, useFile } from "../fileStore";
import { desktopFiles } from "../fileio";
import { SaveStatus } from "./SaveStatus";
import { Menu } from "../chrome/Menu";
import { useChrome } from "../chrome/chromeStore";
import { reducedMotion } from "../chrome/flip";
import { useAi } from "../ai/aiStore";
import { invertSelection } from "../selectionOps";
import { addMask, applyLayerMask, deleteMask, invertLayerMask, toggleClip, toggleMask } from "../maskOps";
import { flipActive, rotateActive90, usePhotoDialog } from "../photoOps";

/** Píldora deslizante del switcher de espacios: se anima con FLIP (solo transform) entre pestañas. */
function useSwitcherPill(activeId: string | null) {
  const nav = useRef<HTMLElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const prev = useRef<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const place = (animate: boolean) => {
      const n = nav.current, p = pill.current; if (!n || !p) return;
      const tab = activeId ? n.querySelector<HTMLElement>(`[data-ws="${activeId}"]`) : null;
      if (!tab) { p.style.opacity = "0"; prev.current = null; return; }
      const x = tab.offsetLeft, w = tab.offsetWidth;
      p.style.width = w + "px"; p.style.transform = `translateX(${x}px)`; p.style.opacity = "1";
      if (animate && prev.current && !reducedMotion() && (prev.current.x !== x || prev.current.w !== w)) {
        p.animate([{ transform: `translateX(${prev.current.x}px) scaleX(${prev.current.w / w})` }, { transform: `translateX(${x}px) scaleX(1)` }], { duration: 280, easing: "cubic-bezier(.32,.72,0,1)" });
      }
      prev.current = { x, w };
    };
    place(true);
    const re = () => place(false); window.addEventListener("resize", re);
    return () => window.removeEventListener("resize", re);
  }, [activeId]);
  return { nav, pill };
}

export function TopBar({ onOpen, onSave, onExport }: { onOpen(): void; onSave(): void; onExport(t: "png" | "jpg"): void }) {
  const { workspace, screen, doc, theme, setTheme, switchWorkspace, goHome, undo, redo, histIndex, histLabels, rename } = useApp();
  const setDialog = useFile((s) => s.setDialog);
  const { panelCollapsed, togglePanel, setFocus } = useChrome();
  const inEditor = screen === "editor" && !!doc;
  const { nav, pill } = useSwitcherPill(inEditor ? workspace : null);
  return (
    <header className="topbar">
      <button className="brand" onClick={goHome} title="Inicio">
        <span className="logo" /> <span className="brand-name">Estudio</span>
      </button>
      <nav className={"switcher" + (inEditor ? " has-active" : "")} aria-label="Espacios de trabajo" ref={nav}>
        <span className="ws-pill" ref={pill} aria-hidden />
        {WORKSPACES.map((w) => (
          <button key={w.id} data-ws={w.id} className={"ws-tab" + (inEditor && workspace === w.id ? " active" : "")}
            style={{ ["--ws" as string]: `var(--ws-${w.id})` }} onClick={() => switchWorkspace(w.id)}
            title={w.tagline + (doc ? "" : " (crea o abre un proyecto primero)")}>
            <Icon name={w.icon} size={17} /> <span>{w.label}</span>
          </button>
        ))}
      </nav>
      <div className="topbar-right">
        {inEditor && doc && (
          <>
            <input className="doc-name" aria-label="Nombre del proyecto" style={{ width: `${Math.min(26, Math.max(9, doc.name.length + 2))}ch` }}
              onBlur={(e) => e.target.value !== doc.name && rename(e.target.value)}
              defaultValue={doc.name} key={doc.id + doc.name} />
            <button className="icon-btn" disabled={histIndex <= 0} onClick={undo} title="Deshacer (Ctrl/⌘+Z)" aria-label="Deshacer"><Icon name="undo" /></button>
            <button className="icon-btn" disabled={histIndex >= histLabels.length - 1} onClick={redo} title="Rehacer (Ctrl/⌘+Shift+Z)" aria-label="Rehacer"><Icon name="redo" /></button>
            {workspace === "foto" && (() => {
              const lay = doc.layers.find((x) => x.id === useApp.getState().activeLayerId);
              return (
                <Menu testid="layer-menu" trigger={<>Capa</>} items={[
                  { label: "Añadir máscara (mostrar todo)", onClick: () => addMask("reveal"), testid: "mask-add-reveal", disabled: !lay || !!lay.mask },
                  { label: "Añadir máscara (ocultar todo)", onClick: () => addMask("hide"), testid: "mask-add-hide", disabled: !lay || !!lay.mask },
                  { label: "Máscara desde la selección", onClick: () => addMask("selection"), testid: "mask-add-sel", disabled: !lay || !!lay.mask },
                  { label: lay?.mask?.enabled === false ? "Activar máscara" : "Desactivar máscara", onClick: toggleMask, testid: "mask-toggle", disabled: !lay?.mask },
                  { label: "Invertir máscara", onClick: invertLayerMask, testid: "mask-invert", disabled: !lay?.mask },
                  { label: "Aplicar máscara", onClick: applyLayerMask, testid: "mask-apply", disabled: !lay?.mask },
                  { label: "Eliminar máscara", onClick: deleteMask, testid: "mask-delete", disabled: !lay?.mask },
                  { label: lay?.clip ? "Liberar recorte" : "Recortar a la capa inferior", onClick: toggleClip, testid: "clip-toggle", disabled: !lay },
                ]} />
              );
            })()}
            {workspace === "foto" && (
              <Menu testid="select-menu" trigger={<>Seleccionar</>} items={[
                { label: "Todo", onClick: () => useApp.getState().setSelection({ x: 0, y: 0, width: doc.width, height: doc.height }), testid: "sel-all" },
                { label: "Deseleccionar", onClick: () => useApp.getState().setSelection(null), testid: "sel-none" },
                { label: "Invertir selección", onClick: () => invertSelection(), testid: "sel-invert" },
                { label: "Ampliar…", onClick: () => usePhotoDialog.getState().open("selGrow"), testid: "sel-grow" },
                { label: "Contraer…", onClick: () => usePhotoDialog.getState().open("selShrink"), testid: "sel-shrink" },
                { label: "Suavizar bordes…", onClick: () => usePhotoDialog.getState().open("selFeather"), testid: "sel-feather" },
              ]} />
            )}
            {workspace === "foto" && (
              <Menu testid="image-menu" trigger={<>Imagen</>} items={[
                { label: "Voltear capa horizontal", onClick: () => flipActive("h"), testid: "img-flip-h" },
                { label: "Voltear capa vertical", onClick: () => flipActive("v"), testid: "img-flip-v" },
                { label: "Girar capa 90° a la derecha", onClick: () => rotateActive90(1), testid: "img-rot-cw" },
                { label: "Girar capa 90° a la izquierda", onClick: () => rotateActive90(-1), testid: "img-rot-ccw" },
                { label: "Transformar capa…", onClick: () => usePhotoDialog.getState().open("transform"), testid: "img-transform" },
                { label: "Tamaño de imagen…", onClick: () => usePhotoDialog.getState().open("imageSize"), testid: "img-size" },
                { label: "Tamaño de lienzo…", onClick: () => usePhotoDialog.getState().open("canvasSize"), testid: "img-canvas" },
              ]} />
            )}
            <button className="btn" onClick={() => useAi.getState().openDialog()} title="Imagen con IA (Ctrl/⌘+Shift+I)" data-testid="ai-open"><Icon name="sparkle" size={16} /> IA</button>
            <SaveStatus />
            <button className="btn" onClick={onSave}><Icon name="save" size={16} /> Guardar</button>
            {desktopFiles() && (
              <Menu testid="cloud-menu" trigger={<><Icon name="cloud" size={16} /> Nube</>} items={[
                { label: "Abrir desde la nube…", onClick: () => setDialog("open"), testid: "cloud-open-item" },
                { label: "Guardar en la nube…", onClick: () => setDialog("save"), testid: "cloud-save-item" },
                { label: "Importar desde la nube…", onClick: () => setDialog("import"), testid: "cloud-import-item" },
                { label: "Guardar como…", onClick: () => void fileActions.saveAs(), testid: "save-as-item" },
              ]} />
            )}
            <Menu primary trigger={<><Icon name="download" size={16} /> Exportar</>} items={[
              { label: "PNG (con transparencia)", onClick: () => onExport("png") },
              { label: "JPG (más ligero)", onClick: () => onExport("jpg") },
            ]} />
            <button className={"icon-btn" + (panelCollapsed ? "" : " lit")} onClick={togglePanel} aria-pressed={!panelCollapsed} title="Panel derecho (Ctrl/⌘+.)" aria-label="Mostrar u ocultar panel derecho"><Icon name="sidebar" /></button>
            <button className="icon-btn" onClick={() => setFocus(true)} title="Modo enfoque (Ctrl/⌘+\)" aria-label="Modo enfoque"><Icon name="fit" /></button>
          </>
        )}
        {!inEditor && <button className="btn" onClick={onOpen}><Icon name="open" size={16} /> Abrir</button>}
        {!inEditor && desktopFiles() && <button className="btn" onClick={() => setDialog("open")} data-testid="cloud-open-top"><Icon name="cloud" size={16} /> Nube</button>}
        <button className="icon-btn" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} title="Cambiar tema" aria-label="Cambiar tema">
          <Icon name={theme === "dark" ? "sun" : "moon"} />
        </button>
      </div>
    </header>
  );
}
