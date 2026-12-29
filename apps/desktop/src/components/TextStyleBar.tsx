import { rangeStyle, type StyledText, type TextRunStyle } from "@estudio/document";
import { ColorControl } from "../color";
import { useFonts } from "../fonts";
import { useEffect } from "react";
import { styleSelection, useTextEdit } from "../textOps";
import { NumberInput } from "./NumberInput";
import { focusEditor } from "./RichTextInput";

/** Barra para dar estilo a las letras seleccionadas; no quita el foco, así que la selección se conserva. */
export function TextStyleBar({ layer }: { layer: StyledText }) {
  const sel = useTextEdit((s) => s.sel);
  return <StyleBar layer={layer} sel={sel} onStyle={styleSelection} onRefocus={() => focusEditor(sel.start, sel.end)} />;
}

export function StyleBar({ layer, sel, onStyle, onRefocus, inline }: { layer: StyledText; sel: { start: number; end: number }; onStyle(patch: TextRunStyle): void; onRefocus(): void; inline?: boolean }) {
  const { families, load } = useFonts();
  useEffect(() => { load(); }, [load]);
  if (sel.end <= sel.start) return null;
  const s = rangeStyle(layer, sel.start, sel.end);
  const keep = (e: React.PointerEvent | React.MouseEvent) => { if (!(e.target as HTMLElement).closest("input,select")) e.preventDefault(); e.stopPropagation(); };
  const toggle = (key: "bold" | "italic" | "underline", label: string, face: React.ReactNode) => (
    <button type="button" className={"icon-btn" + (s[key] ? " on" : "")} aria-pressed={!!s[key]} aria-label={label} title={label} onClick={() => onStyle({ [key]: !s[key] } as TextRunStyle)}>{face}</button>
  );
  const list = [...new Set([...(s.fontFamily ? [s.fontFamily] : []), layer.fontFamily, ...families])];
  return (
    <div className={"text-style-bar" + (inline ? " inline" : "")} data-text-style data-testid="text-style-bar" role="toolbar" aria-label="Estilo de la selección" onPointerDown={keep} onMouseDown={keep}
      onFocus={(e) => { if ((e.target as HTMLElement).tagName === "BUTTON") queueMicrotask(onRefocus); }} onDoubleClick={(e) => e.stopPropagation()}>
      {toggle("bold", "Negrita en la selección", <b>B</b>)}
      {toggle("italic", "Cursiva en la selección", <i>I</i>)}
      {toggle("underline", "Subrayado en la selección", <u>U</u>)}
      <ColorControl label="Color de la selección" value={s.color ?? layer.color} onChange={(color) => onStyle({ color })} />
      <label>Tamaño<NumberInput min={1} max={2000} value={Math.round(s.fontSize ?? layer.fontSize)} aria-label="Tamaño de la selección" onValue={(fontSize) => onStyle({ fontSize })} /></label>
      <label>Espaciado<NumberInput min={-200} max={1000} value={s.letterSpacing ?? layer.letterSpacing ?? 0} aria-label="Espaciado de la selección" onValue={(letterSpacing) => onStyle({ letterSpacing })} /></label>
      <select value={s.fontFamily ?? ""} aria-label="Fuente de la selección" onChange={(e) => e.target.value && onStyle({ fontFamily: e.target.value })}>
        {!s.fontFamily && <option value="">Varias</option>}
        {list.map((f) => <option key={f} value={f}>{f.split(",")[0].replace(/["']/g, "")}</option>)}
      </select>
    </div>
  );
}
