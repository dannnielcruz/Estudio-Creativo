import { useEffectiveKeys } from "../../shortcuts/toolKeys";
import { useUi, type UiTool } from "../../uiStore";
import { UiIcon } from "./UiIcon";

const TOOLS: { id: UiTool; icon: string; label: string; key: string }[] = [
  { id: "move", icon: "cursor", label: "Mover y seleccionar", key: "V" },
  { id: "frame", icon: "frame", label: "Frame (pantalla o contenedor)", key: "F" },
  { id: "rect", icon: "rect", label: "Rectángulo", key: "R" },
  { id: "ellipse", icon: "ellipse", label: "Elipse", key: "O" },
  { id: "text", icon: "type", label: "Texto", key: "T" },
  { id: "hand", icon: "hand", label: "Mano (mover la vista)", key: "H" },
];

export function UiToolbar() {
  const keys = useEffectiveKeys("ui");
  const { tool, setTool, mode } = useUi();
  return (
    <aside className="toolbar" aria-label="Herramientas de UI">
      {TOOLS.map((t) => (
        <button key={t.id} className={"tool" + (tool === t.id ? " on" : "")} disabled={mode !== "design" && t.id !== "move" && t.id !== "hand"} onClick={() => setTool(t.id)} title={`${t.label} (${keys[t.id]?.toUpperCase() ?? t.key})`} aria-pressed={tool === t.id} data-tool={t.id}>
          <UiIcon name={t.icon} size={21} />
        </button>
      ))}
    </aside>
  );
}
