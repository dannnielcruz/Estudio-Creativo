import { useApp } from "../store";
import { WORKSPACES } from "../workspaces";
import { Icon } from "./Icon";
import { fileActions, useFile } from "../fileStore";
import { desktopFiles } from "../fileio";
import { SaveStatus } from "./SaveStatus";

export function TopBar({ onOpen, onSave, onExport }: { onOpen(): void; onSave(): void; onExport(t: "png" | "jpg"): void }) {
  const { workspace, screen, doc, theme, setTheme, switchWorkspace, goHome, undo, redo, histIndex, histLabels, rename } = useApp();
  const setDialog = useFile((s) => s.setDialog);
  const inEditor = screen === "editor" && !!doc;
  return (
    <header className="topbar">
      <button className="brand" onClick={goHome} title="Inicio">
        <span className="logo" /> <span className="brand-name">Estudio</span>
      </button>
      <nav className="switcher" aria-label="Espacios de trabajo">
        {WORKSPACES.map((w) => (
          <button key={w.id} className={"ws-tab" + (inEditor && workspace === w.id ? " active" : "")}
            style={{ ["--ws" as string]: w.accent }} onClick={() => switchWorkspace(w.id)}
            title={w.tagline + (doc ? "" : " (crea o abre un proyecto primero)")}>
            <Icon name={w.icon} size={17} /> <span>{w.label}</span>
          </button>
        ))}
      </nav>
      <div className="topbar-right">
        {inEditor && doc && (
          <>
            <input className="doc-name" aria-label="Nombre del proyecto"
              onBlur={(e) => e.target.value !== doc.name && rename(e.target.value)}
              defaultValue={doc.name} key={doc.id + doc.name} />
            <button className="icon-btn" disabled={histIndex <= 0} onClick={undo} title="Deshacer (Ctrl/⌘+Z)"><Icon name="undo" /></button>
            <button className="icon-btn" disabled={histIndex >= histLabels.length - 1} onClick={redo} title="Rehacer (Ctrl/⌘+Shift+Z)"><Icon name="redo" /></button>
            <SaveStatus />
            <button className="btn" onClick={onSave}><Icon name="save" size={16} /> Guardar</button>
            {desktopFiles() && (
              <div className="menu">
                <button className="btn" data-testid="cloud-menu"><Icon name="cloud" size={16} /> Nube</button>
                <div className="menu-pop">
                  <button onClick={() => setDialog("open")} data-testid="cloud-open-item">Abrir desde la nube…</button>
                  <button onClick={() => setDialog("save")} data-testid="cloud-save-item">Guardar en la nube…</button>
                  <button onClick={() => void fileActions.saveAs()} data-testid="save-as-item">Guardar como…</button>
                </div>
              </div>
            )}
            <div className="menu">
              <button className="btn primary"><Icon name="download" size={16} /> Exportar</button>
              <div className="menu-pop">
                <button onClick={() => onExport("png")}>PNG (con transparencia)</button>
                <button onClick={() => onExport("jpg")}>JPG (más ligero)</button>
              </div>
            </div>
          </>
        )}
        {!inEditor && <button className="btn" onClick={onOpen}><Icon name="open" size={16} /> Abrir</button>}
        {!inEditor && desktopFiles() && <button className="btn" onClick={() => setDialog("open")} data-testid="cloud-open-top"><Icon name="cloud" size={16} /> Nube</button>}
        <button className="icon-btn" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} title="Cambiar tema">
          <Icon name={theme === "dark" ? "sun" : "moon"} />
        </button>
      </div>
    </header>
  );
}
