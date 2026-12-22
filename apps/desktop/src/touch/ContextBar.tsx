import { Icon } from "../components/Icon";
import { useApp } from "../store";
import { useVector } from "../vectorStore";
import { useUi } from "../uiStore";
import { useTouch } from "./touchStore";
import * as vec from "../vectorActions";
import * as ui from "../uiActions";
import { groupSelectedLayers } from "../groupOps";

interface Act { id: string; label: string; icon: string; run(): void; danger?: boolean }

/** Acciones de la selección para tocar (Procreate / Keynote): duplicar, agrupar y borrar sin teclado ni menús. Solo con interfaz de tablet. */
export function ContextBar() {
  const isTouch = useTouch((s) => s.isTouch);
  const workspace = useApp((s) => s.workspace);
  const photoSel = useApp((s) => (s.workspace === "foto" && s.doc && s.activeLayerId ? s.activeLayerId : null));
  const vSel = useVector((s) => s.sel.length);
  const uSel = useUi((s) => s.sel.length);
  if (!isTouch) return null;
  let acts: Act[] = [];
  if (workspace === "foto" && photoSel) {
    acts = [
      { id: "dup", label: "Duplicar", icon: "copy", run: () => useApp.getState().duplicateActive() },
      { id: "group", label: "Agrupar", icon: "group", run: () => groupSelectedLayers() },
      { id: "del", label: "Borrar", icon: "trash", run: () => useApp.getState().deleteActive(), danger: true },
    ];
  } else if (workspace === "vector" && vSel) {
    acts = [
      { id: "dup", label: "Duplicar", icon: "copy", run: () => vec.duplicateSelection() },
      { id: "group", label: "Agrupar", icon: "group", run: () => vec.groupSelection() },
      { id: "del", label: "Borrar", icon: "trash", run: () => vec.deleteSelection(), danger: true },
    ];
  } else if (workspace === "ui" && uSel) {
    acts = [
      { id: "dup", label: "Duplicar", icon: "copy", run: () => ui.duplicateSelection() },
      { id: "group", label: "Agrupar", icon: "group", run: () => ui.groupSelection() },
      { id: "del", label: "Borrar", icon: "trash", run: () => ui.deleteSelection(), danger: true },
    ];
  }
  if (!acts.length) return null;
  return (
    <div className="context-bar" role="toolbar" aria-label="Acciones de la selección" data-testid="context-bar" onContextMenu={(e) => e.preventDefault()}>
      {acts.map((a) => (
        <button key={a.id} className={"cb-btn" + (a.danger ? " danger" : "")} data-testid={`cb-${a.id}`} onClick={a.run} aria-label={a.label}>
          <Icon name={a.icon} size={22} />
          <span>{a.label}</span>
        </button>
      ))}
    </div>
  );
}
