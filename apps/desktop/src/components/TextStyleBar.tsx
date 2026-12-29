import { rangeStyle, type StyledText, type TextLayer, type TextRunStyle } from "@estudio/document";
import { ColorControl } from "../color";
import { FontSelect } from "./FontSelect";
import { endStyleSelection, previewTextFont, styleSelection, useTextEdit } from "../textOps";
import { NumberInput } from "./NumberInput";
import { focusEditor } from "./RichTextInput";

/** Barra para dar estilo a las letras seleccionadas; no quita el foco, así que la selección se conserva. */
export function TextStyleBar({ layer }: { layer: TextLayer }) {
  const sel = useTextEdit((s) => s.sel);
  return <StyleBar layer={layer} sel={sel} onStyle={styleSelection} onStyleEnd={endStyleSelection} onRefocus={() => focusEditor(sel.start, sel.end)} onPreview={(css) => previewTextFont(layer.id, css)} />;
}

export function StyleBar({ layer, sel, onStyle, onStyleEnd, onRefocus, onPreview, inline }: { layer: StyledText; sel: { start: number; end: number }; onStyle(patch: TextRunStyle, live?: boolean): void; onStyleEnd?(): void; onRefocus(): void; onPreview?(css: string | null): void; inline?: boolean }) {
  if (sel.end <= sel.start) return null;
  const s = rangeStyle(layer, sel.start, sel.end);
  const keep = (e: React.PointerEvent | React.MouseEvent) => { if (!(e.target as HTMLElement).closest("input,select")) e.preventDefault(); e.stopPropagation(); };
  const toggle = (key: "bold" | "italic" | "underline", label: string, face: React.ReactNode) => (
    <button type="button" className={"icon-btn" + (s[key] ? " on" : "")} aria-pressed={!!s[key]} aria-label={label} title={label} onClick={() => onStyle({ [key]: !s[key] } as TextRunStyle)}>{face}</button>
  );
  return (
    <div className={"text-style-bar" + (inline ? " inline" : "")} data-text-style data-testid="text-style-bar" role="toolbar" aria-label="Estilo de la selección" onPointerDown={keep} onMouseDown={keep}
      onFocus={(e) => { if ((e.target as HTMLElement).tagName === "BUTTON") queueMicrotask(onRefocus); }} onDoubleClick={(e) => e.stopPropagation()}>
      {toggle("bold", "Negrita en la selección", <b>B</b>)}
      {toggle("italic", "Cursiva en la selección", <i>I</i>)}
      {toggle("underline", "Subrayado en la selección", <u>U</u>)}
      <ColorControl label="Color de la selección" value={s.color ?? layer.color} onChange={(color) => onStyle({ color }, true)} onCommit={onStyleEnd} />
      <label>Tamaño<NumberInput min={1} max={2000} value={Math.round(s.fontSize ?? layer.fontSize)} aria-label="Tamaño de la selección" onValue={(fontSize) => onStyle({ fontSize })} /></label>
      <label>Espaciado<NumberInput min={-200} max={1000} value={s.letterSpacing ?? layer.letterSpacing ?? 0} aria-label="Espaciado de la selección" onValue={(letterSpacing) => onStyle({ letterSpacing })} /></label>
      <FontSelect label="Fuente de la selección" testId="style-font" value={s.fontFamily ?? ""} onChange={(fontFamily) => onStyle({ fontFamily })} onPreview={onPreview} />
    </div>
  );
}
