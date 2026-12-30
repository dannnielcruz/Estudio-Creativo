import { useApp, type ToolId } from "../store";
import { NOT_PER_LETTER, textColorTarget, toastOnce, useTextColorTarget } from "../textColor";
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
  // Con letras seleccionadas, el relleno va a ellas; el borde no se puede por letra y se avisa.
  const picked = useTextColorTarget();
  const fill = picked?.color ?? style.fill;
  return (
    <FamilyRail ws="vector" tools={VECTOR_TOOL_DEFS} families={VECTOR_FAMILIES} aria="Herramientas de vector" onPick={pick} colors={
      <div className="colors" title="Estilo para objetos nuevos">
        <ColorControl label="Borde" className="swatch bg" testid="swatch-stroke" value={solid(style.stroke)} onChange={(c) => { setStyle({ stroke: c }); if (textColorTarget()) toastOnce(NOT_PER_LETTER); }}><i style={{ background: typeof style.stroke === "string" ? style.stroke : "#111" }} /></ColorControl>
        <ColorControl label="Relleno" className="swatch fg" testid="swatch-fill" value={solid(fill)} onChange={(c) => { setStyle({ fill: c }); textColorTarget()?.set(c, true); }} onCommit={() => textColorTarget()?.end()}><i style={{ background: typeof fill === "string" ? fill : "#6d5efc" }} /></ColorControl>
      </div>
    } />
  );
}
