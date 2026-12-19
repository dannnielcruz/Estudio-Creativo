import { useEffectiveKeys } from "../shortcuts/toolKeys";
import { useApp, type ToolId } from "../store";
import { Icon } from "./Icon";

export const TOOLS: { id: ToolId; icon: string; label: string; key: string }[] = [
  { id: "move", icon: "move", label: "Mover", key: "V" },
  { id: "marquee", icon: "marquee", label: "Selección rectangular o elíptica", key: "M" },
  { id: "lasso", icon: "lasso", label: "Lazo", key: "L" },
  { id: "wand", icon: "wand", label: "Varita mágica", key: "W" },
  { id: "brush", icon: "brush", label: "Pincel", key: "B" },
  { id: "eraser", icon: "eraser", label: "Borrador", key: "E" },
  { id: "bgEraser", icon: "bgEraser", label: "Borrador de fondo (Mayús+E alterna)", key: "⇧E" },
  { id: "magicEraser", icon: "magicEraser", label: "Borrador mágico (Mayús+E alterna)", key: "⇧E" },
  { id: "clone", icon: "clone", label: "Sello de clonar", key: "S" },
  { id: "spot", icon: "spot", label: "Curación puntual", key: "J" },
  { id: "heal", icon: "heal", label: "Pincel corrector", key: "Q" },
  { id: "redeye", icon: "redeye", label: "Ojos rojos", key: "Y" },
  { id: "smudge", icon: "smudge", label: "Dedo (difuminar)", key: "R" },
  { id: "dodge", icon: "dodge", label: "Esquivar / quemar", key: "O" },
  { id: "gradient", icon: "gradient", label: "Degradado", key: "G" },
  { id: "bucket", icon: "bucket", label: "Bote de pintura", key: "K" },
  { id: "eyedropper", icon: "eyedropper", label: "Cuentagotas", key: "I" },
  { id: "ruler", icon: "ruler", label: "Regla (medir distancia y ángulo)", key: "Mayús+I" },
  { id: "text", icon: "text", label: "Texto", key: "T" },
  { id: "shape", icon: "shape", label: "Formas", key: "U" },
  { id: "crop", icon: "crop", label: "Recortar", key: "C" },
  { id: "zoom", icon: "zoom", label: "Zoom", key: "Z" },
  { id: "hand", icon: "hand", label: "Mano", key: "H" },
];

export function Toolbar() {
  const keys = useEffectiveKeys("foto");
  const { workspace, wsUi, setTool, fg, bg, setColors, swapColors } = useApp();
  const tool = wsUi[workspace].tool;
  return (
    <aside className="toolbar" aria-label="Herramientas">
      {TOOLS.map((t) => (
        <button key={t.id} className={"tool" + (tool === t.id ? " on" : "")} onClick={() => setTool(t.id)} title={`${t.label} (${keys[t.id]?.toUpperCase() ?? t.key})`} aria-pressed={tool === t.id}>
          <Icon name={t.icon} size={21} />
        </button>
      ))}
      <div className="colors">
        <label className="swatch bg" title="Color de fondo"><input type="color" value={bg} onChange={(e) => setColors({ bg: e.target.value })} /><i style={{ background: bg }} /></label>
        <label className="swatch fg" title="Color principal"><input type="color" value={fg} onChange={(e) => setColors({ fg: e.target.value })} /><i style={{ background: fg }} /></label>
        <button className="tool tiny" onClick={swapColors} title="Intercambiar (X)"><Icon name="swap" size={14} /></button>
      </div>
    </aside>
  );
}
