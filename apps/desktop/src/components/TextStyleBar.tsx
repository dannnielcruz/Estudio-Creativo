import { rangeStyle, type TextLayer, type TextRunStyle } from "@estudio/document";
import { ColorControl } from "../color";
import { useFonts } from "../fonts";
import { useEffect } from "react";
import { styleSelection, useTextEdit } from "../textOps";
import { NumberInput } from "./NumberInput";
import { focusEditor } from "./RichTextInput";

/** Barra para dar estilo a las letras seleccionadas; no quita el foco, así que la selección se conserva. */
export function TextStyleBar({ layer }: { layer: TextLayer }) {
  const sel = useTextEdit((s) => s.sel);
  const { families, load } = useFonts();
  useEffect(() => { load(); }, [load]);
  if (sel.end <= sel.start) return null;
  const s = rangeStyle(layer, sel.start, sel.end);
  const keep = (e: React.PointerEvent | React.MouseEvent) => { if (!(e.target as HTMLElement).closest("input,select")) e.preventDefault(); e.stopPropagation(); };
  const toggle = (key: "bold" | "italic" | "underline", label: string, face: React.ReactNode) => (
    <button type="button" className={"icon-btn" + (s[key] ? " on" : "")} aria-pressed={!!s[key]} aria-label={label} title={label} onClick={() => styleSelection({ [key]: !s[key] } as TextRunStyle)}>{face}</button>
  );
  const list = [...new Set([...(s.fontFamily ? [s.fontFamily] : []), layer.fontFamily, ...families])];
  return (
    <div className="text-style-bar" data-text-style data-testid="text-style-bar" role="toolbar" aria-label="Estilo de la selección" onPointerDown={keep} onMouseDown={keep}
      onFocus={(e) => { if ((e.target as HTMLElement).tagName === "BUTTON") queueMicrotask(() => focusEditor(sel.start, sel.end)); }} onDoubleClick={(e) => e.stopPropagation()}>
      {toggle("bold", "Negrita en la selección", <b>B</b>)}
      {toggle("italic", "Cursiva en la selección", <i>I</i>)}
      {toggle("underline", "Subrayado en la selección", <u>U</u>)}
      <ColorControl label="Color de la selección" value={s.color ?? layer.color} onChange={(color) => styleSelection({ color })} />
      <label>Tamaño<NumberInput min={1} max={2000} value={Math.round(s.fontSize ?? layer.fontSize)} aria-label="Tamaño de la selección" onValue={(fontSize) => styleSelection({ fontSize })} /></label>
      <label>Espaciado<NumberInput min={-200} max={1000} value={s.letterSpacing ?? layer.letterSpacing ?? 0} aria-label="Espaciado de la selección" onValue={(letterSpacing) => styleSelection({ letterSpacing })} /></label>
      <select value={s.fontFamily ?? ""} aria-label="Fuente de la selección" onChange={(e) => e.target.value && styleSelection({ fontFamily: e.target.value })}>
        {!s.fontFamily && <option value="">Varias</option>}
        {list.map((f) => <option key={f} value={f}>{f.split(",")[0]}</option>)}
      </select>
    </div>
  );
}
