import { Icon } from "../components/Icon";
import { useApp } from "../store";
import { useVector } from "../vectorStore";
import { useUi } from "../uiStore";
import { useTouch } from "./touchStore";
import { hasPaste, run, useClipTick } from "../commands/universal";

interface Act { id: string; label: string; icon: string; run(): void; danger?: boolean }

/** Acciones de la selección para tocar (Procreate / Keynote): duplicar, agrupar y borrar sin teclado ni menús. Solo con interfaz de tablet. */
export function ContextBar() {
  const isTouch = useTouch((s) => s.isTouch);
  const workspace = useApp((s) => s.workspace);
  const photoSel = useApp((s) => (s.workspace === "foto" && s.doc && s.activeLayerId ? s.activeLayerId : null));
  const vSel = useVector((s) => s.sel.length);
  const uSel = useUi((s) => s.sel.length);
  useClipTick((c) => c.tick);
  if (!isTouch) return null;
  const selected = (workspace === "foto" && photoSel) || (workspace === "vector" && vSel) || (workspace === "ui" && uSel);
  const acts: Act[] = [];
  if (selected) {
    acts.push(
      { id: "dup", label: "Duplicar", icon: "copy", run: () => run("duplicate") },
      { id: "copy", label: "Copiar", icon: "copy", run: () => run("copy") },
    );
  }
  if ((workspace === "foto" || workspace === "vector" || workspace === "ui") && hasPaste(workspace)) acts.push({ id: "paste", label: "Pegar", icon: "plus", run: () => run("paste") });
  if (selected) {
    acts.push(
      { id: "group", label: "Agrupar", icon: "group", run: () => run("group") },
      { id: "del", label: "Borrar", icon: "trash", run: () => run("remove"), danger: true },
    );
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
