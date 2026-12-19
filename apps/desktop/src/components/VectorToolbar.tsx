import { useEffectiveKeys } from "../shortcuts/toolKeys";
import { useApp, type ToolId } from "../store";
import { useVector } from "../vectorStore";
import { Icon } from "./Icon";

export const VECTOR_TOOLS: { id: ToolId; icon: string; label: string; key: string }[] = [
  { id: "move", icon: "select", label: "Selección", key: "V" },
  { id: "direct", icon: "direct", label: "Selección directa (editar nodos)", key: "A" },
  { id: "pen", icon: "penTool", label: "Pluma (curvas Bézier)", key: "P" },
  { id: "pencil", icon: "pen", label: "Lápiz (dibujo libre)", key: "N" },
  { id: "builder", icon: "shape", label: "Constructor de formas (unir o borrar regiones)", key: "Mayús+M" },
  { id: "shape", icon: "shape", label: "Formas", key: "U" },
  { id: "text", icon: "text", label: "Texto", key: "T" },
  { id: "artboard", icon: "artboard", label: "Mesas de trabajo", key: "O" },
  { id: "ruler", icon: "ruler", label: "Regla (medir distancia y ángulo)", key: "Mayús+I" },
  { id: "zoom", icon: "zoom", label: "Zoom", key: "Z" },
  { id: "hand", icon: "hand", label: "Mano", key: "H" },
];

export function VectorToolbar() {
  const keys = useEffectiveKeys("vector");
  const tool = useApp((s) => s.wsUi.vector.tool);
  const setTool = useApp((s) => s.setTool);
  const style = useVector((s) => s.style);
  const setStyle = useVector((s) => s.setStyle);
  const pick = (id: ToolId) => {
    if (tool === "pen" && id !== "pen") { const d = useVector.getState().draft; if (d && d.length >= 2) window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })); else useVector.getState().setDraft(null); }
    setTool(id);
  };
  const solid = (p: unknown) => (typeof p === "string" ? p : "#6d5efc");
  return (
    <aside className="toolbar" aria-label="Herramientas de vector">
      {VECTOR_TOOLS.map((t) => (
        <button key={t.id} className={"tool" + (tool === t.id ? " on" : "")} onClick={() => pick(t.id)} title={`${t.label} (${keys[t.id]?.toUpperCase() ?? t.key})`} aria-pressed={tool === t.id} data-tool={t.id}>
          <Icon name={t.icon} size={21} />
        </button>
      ))}
      <div className="colors" title="Estilo para objetos nuevos">
        <label className="swatch bg" title="Borde"><input type="color" value={solid(style.stroke)} onChange={(e) => setStyle({ stroke: e.target.value })} /><i style={{ background: typeof style.stroke === "string" ? style.stroke : "#111" }} /></label>
        <label className="swatch fg" title="Relleno"><input type="color" value={solid(style.fill)} onChange={(e) => setStyle({ fill: e.target.value })} /><i style={{ background: typeof style.fill === "string" ? style.fill : "#6d5efc" }} /></label>
      </div>
    </aside>
  );
}
