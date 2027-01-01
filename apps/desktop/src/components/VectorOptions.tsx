import { useState } from "react";
import { NumberInput } from "./NumberInput";
import type { BooleanOp, VectorShape } from "@estudio/document";
import { SHAPE_NAMES } from "@estudio/document";
import { useApp } from "../store";
import { useVector } from "../vectorStore";
import { useWidth } from "../widthTool";
import { Icon } from "./Icon";
import { Menu } from "../chrome/Menu";
import { ToolModes } from "./Toolbar";
import { booleanOp, cutSelectedNodes, offsetSelection, outlineStrokeSelection, simplifySelection, exportSvgFile, exportPdfFile, groupSelection, ungroupSelection, importSvgFile, importEpsFile, exportEpsFile } from "../vectorActions";
import { pickFiles } from "../platform";

const SHAPES: VectorShape[] = ["rect", "ellipse", "polygon", "star", "line"];
const OPS: { op: BooleanOp; icon: string; label: string; tip: string }[] = [
  { op: "union", icon: "union", label: "Unir", tip: "Unir: junta las formas en una" },
  { op: "subtract", icon: "subtract", label: "Restar", tip: "Restar: quita las formas de arriba a la de abajo" },
  { op: "intersect", icon: "intersect", label: "Intersecar", tip: "Intersecar: deja solo la zona compartida" },
  { op: "exclude", icon: "exclude", label: "Excluir", tip: "Excluir: quita la zona compartida" },
];

export function VectorOptions() {
  const tool = useApp((s) => s.wsUi.vector.tool);
  const v = useVector();
  const width = useWidth();
  const nSel = v.sel.length;
  const hasGroup = useApp((st) => !!st.doc?.layers.some((l) => v.sel.includes(l.id) && (l as { groupId?: string }).groupId));
  const [offset, setOffset] = useState(8);
  const slider = (label: string, key: "sides" | "points" | "innerRatio" | "radius", min: number, max: number, step = 1, fmt = (n: number) => String(n)) => (
    <label className="opt">{label}<input type="range" min={min} max={max} step={step} value={v.shapeOpts[key]} onChange={(e) => v.setShapeOpts({ [key]: +e.target.value })} /><b>{fmt(v.shapeOpts[key])}</b></label>
  );
  return (
    <div className="optionsbar vector-opts one-row" role="toolbar" aria-label="Opciones de vector">
      <ToolModes />
      {tool === "shape" && (
        <>
          <div className="seg sm" aria-label="Tipo de forma">
            {SHAPES.map((s) => <button key={s} className={v.shape === s ? "on" : ""} onClick={() => v.setShape(s)} data-shape={s}>{SHAPE_NAMES[s]}</button>)}
          </div>
          {v.shape === "rect" && slider("Esquinas", "radius", 0, 120)}
          {v.shape === "polygon" && slider("Lados", "sides", 3, 16)}
          {v.shape === "star" && (<>{slider("Puntas", "points", 3, 16)}{slider("Profundidad", "innerRatio", 0.1, 0.9, 0.05, (n) => `${Math.round(n * 100)}%`)}</>)}
          <span className="hint small kbd-hint">Arrastra · Mayús = proporcional · Alt o Ctrl/⌘ = desde el centro</span>
        </>
      )}
      {tool === "pen" && <span className="hint small" style={{ marginLeft: 0 }}>Clic = esquina · Arrastrar = curva · Clic en el primer punto = cerrar · Enter = terminar</span>}
      {tool === "builder" && <span className="hint small kbd-hint" style={{ marginLeft: 0 }}>Selecciona 2 o más formas · Arrastra sobre las regiones para unirlas · Alt + clic o arrastre = borrar regiones · Esc = salir</span>}
      {tool === "livepaint" && <span className="hint small kbd-hint" style={{ marginLeft: 0 }}>Clic en un recinto entre trazos = pintarlo con el relleno actual · Con trazos seleccionados solo cuentan esos</span>}
      {tool === "ruler" && <span className="hint small kbd-hint" style={{ marginLeft: 0 }}>Arrastra para medir: distancia, ángulo y desplazamientos (Mayús = ángulos de 45°).</span>}
      {tool === "pencil" && <span className="hint small kbd-hint" style={{ marginLeft: 0 }}>Dibuja a mano alzada: se convierte en una curva con pocos nodos. Con Alt cierra la forma.</span>}
      {tool === "pencil" && <label className="opt" title="Con S Pen o tableta, apretar más engrosa el trazo"><input type="checkbox" checked={width.pressure} onChange={(e) => width.set({ pressure: e.target.checked })} data-testid="vector-pressure" /> Presión del lápiz</label>}
      {tool === "width" && <span className="hint small" style={{ marginLeft: 0 }}>Arrastra sobre el borde de un trazado para engrosar o afinar · El cuadrado mueve el punto · Alt = un solo lado · Supr = borrar punto</span>}
      {tool === "direct" && <span className="hint small" style={{ marginLeft: 0 }}>Clic en un trazado y luego en sus nodos · Doble clic en la línea = agregar nodo · Doble clic en un nodo = suave/esquina · Supr = borrar nodo</span>}
      {tool === "move" && <span className="hint small kbd-hint" style={{ marginLeft: 0 }}>Clic o arrastra para seleccionar · Mayús = sumar · Esquinas = cambiar tamaño</span>}
      {tool === "artboard" && <span className="hint small" style={{ marginLeft: 0 }}>Arrastra para crear una mesa · Clic en una mesa para elegirla o moverla</span>}
      {(nSel >= 2 || tool === "builder") && (
        <div className="btn-row" aria-label="Combinar formas">
          {OPS.map((o) => <button key={o.op} className="btn sm" disabled={nSel < 2} title={o.tip} onClick={() => booleanOp(o.op)} data-op={o.op}><Icon name={o.icon} size={15} /> {o.label}</button>)}
        </div>
      )}
      {nSel >= 1 && (
        <div className="btn-row" aria-label="Operaciones de trazado">
          <button className="btn sm" onClick={outlineStrokeSelection} title="Convierte el trazo en una forma rellena" data-act="outline-stroke">Contorno de trazo</button>
          <button className="btn sm" onClick={() => offsetSelection(offset)} title="Copia ensanchada (+) o encogida (−) de la forma" data-act="offset-path">Desplazar</button>
          <NumberInput className="num-field" step={1} aria-label="Distancia de desplazamiento en px" data-testid="offset-dist" style={{ width: 56 }} value={offset} onValue={setOffset} />
          <button className="btn sm" onClick={() => simplifySelection(2)} title="Menos nodos, misma forma" data-act="simplify-path">Simplificar</button>
        </div>
      )}
      {(tool === "direct" || nSel >= 1) && (
        <button className="btn sm" onClick={cutSelectedNodes} title="Corta el trazado en los nodos seleccionados (Selección directa)" data-act="cut-nodes">Tijeras</button>
      )}
      {(nSel >= 2 || hasGroup) && (
        <div className="btn-row">
          {nSel >= 2 && <button className="btn sm" onClick={groupSelection} title="Agrupar (Ctrl/⌘+G)" data-act="group"><Icon name="group" size={15} /> Agrupar</button>}
          {hasGroup && <button className="btn sm" onClick={ungroupSelection} title="Desagrupar (Ctrl/⌘+Mayús+G)"><Icon name="ungroup" size={15} /> Desagrupar</button>}
        </div>
      )}
      <span className="grow" />
      <Menu className="btn sm" testid="vector-file-menu" trigger={<><Icon name="more" size={15} /> Archivo SVG/PDF/EPS</>} items={[
        { label: "Importar SVG…", testid: "vopt-import-svg", onClick: async () => { const f = await pickFiles(".svg,image/svg+xml"); if (f[0]) await importSvgFile(f[0]); } },
        { label: "Exportar SVG…", testid: "vopt-export-svg", onClick: () => void exportSvgFile() },
        { label: "Exportar PDF vectorial…", testid: "vopt-export-pdf", onClick: () => void exportPdfFile() },
        { label: "Importar EPS…", testid: "vopt-import-eps", onClick: async () => { const f = await pickFiles(".eps,application/postscript"); if (f[0]) await importEpsFile(f[0]); } },
        { label: "Exportar EPS…", testid: "vopt-export-eps", onClick: () => void exportEpsFile() },
      ]} />
    </div>
  );
}
