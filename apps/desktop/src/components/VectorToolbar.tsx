import { useApp, type ToolId } from "../store";
import { useVector } from "../vectorStore";
import { VECTOR_FAMILIES, VECTOR_TOOL_DEFS } from "../vectorTools";
import { FamilyRail } from "./Toolbar";
import { ColorControl } from "../color";

export const VECTOR_TOOLS = VECTOR_TOOL_DEFS;

export function VectorToolbar() {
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
    <FamilyRail ws="vector" tools={VECTOR_TOOL_DEFS} families={VECTOR_FAMILIES} aria="Herramientas de vector" onPick={pick} colors={
      <div className="colors" title="Estilo para objetos nuevos">
        <ColorControl label="Borde" className="swatch bg" testid="swatch-stroke" value={solid(style.stroke)} onChange={(c) => setStyle({ stroke: c })}><i style={{ background: typeof style.stroke === "string" ? style.stroke : "#111" }} /></ColorControl>
        <ColorControl label="Relleno" className="swatch fg" testid="swatch-fill" value={solid(style.fill)} onChange={(c) => setStyle({ fill: c })}><i style={{ background: typeof style.fill === "string" ? style.fill : "#6d5efc" }} /></ColorControl>
      </div>
    } />
  );
}
