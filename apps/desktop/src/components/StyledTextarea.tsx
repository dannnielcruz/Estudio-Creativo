import { styleRange, type StyledText, type TextRun, type TextRunStyle } from "@estudio/document";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { StyleBar } from "./TextStyleBar";
import { previewText } from "../textPreview";
import { useTextSelection, type TextColorTarget } from "../textColor";
import { TEXT_CONTROLS } from "../textFocus";
import { rangeStyle } from "@estudio/document";

type Props = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onBlur"> & {
  value: StyledText;
  /** Cambio de estilo de las letras seleccionadas: recibe los tramos resultantes. */
  onRuns(runs: TextRun[] | undefined, live?: boolean): void;
  /** Fin de un cambio en vivo (arrastre en el selector de color). */
  onRunsEnd?(): void;
  /** Capa, clip o nodo del texto, para que los colores de fuera del cuadro lleguen a la selección. */
  targetId?: string;
  /** El foco sale del cuadro y de su barra de estilo. */
  onLeave?(): void;
  /** Con él, la lista de fuentes de la selección se prueba en la vista (capa, clip o nodo). */
  previewId?: string;
  /** Avisa del cursor o las letras seleccionadas; null al salir del cuadro. */
  onSel?(sel: { start: number; end: number } | null): void;
};

const keeps = (to: EventTarget | null) => to instanceof Element && !!to.closest(TEXT_CONTROLS);

/**
 * Cuadro de texto de un panel con la barra para dar color, tamaño, negrita… solo a lo seleccionado.
 * El resultado se ve en el lienzo; el cuadro muestra el texto sin formato.
 */
export const StyledTextarea = forwardRef<HTMLTextAreaElement, Props>(function StyledTextarea({ value, onRuns, onRunsEnd, targetId, onLeave, onSel, previewId, onSelect, onChange, ...rest }, ref) {
  const ta = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ta.current!, []);
  const [sel, setState] = useState({ start: 0, end: 0 });
  const setSel = (next: { start: number; end: number } | null) => { setState(next ?? { start: 0, end: 0 }); onSel?.(next); };
  // Un toque en otra parte de la app suelta el cursor, también si antes se pasó por un campo del panel.
  // Con `click` y no con `pointerdown`: desplazar el panel con el dedo no cuenta.
  const wrap = useRef<HTMLDivElement>(null);
  const leave = useRef(() => {});
  leave.current = () => { setSel(null); };
  useEffect(() => {
    const out = (e: MouseEvent) => {
      const to = e.target as Element;
      if (!wrap.current?.contains(to) && !keeps(to)) leave.current();
    };
    document.addEventListener("click", out, true);
    return () => document.removeEventListener("click", out, true);
  }, []);
  const clipped = { start: Math.min(sel.start, value.text.length), end: Math.min(sel.end, value.text.length) };
  const style = (patch: TextRunStyle, live?: boolean) => onRuns(styleRange(value, clipped.start, clipped.end, patch), live);
  // Las letras elegidas aquí reciben también el color del panel, de las muestras y de las barras.
  const latest = useRef({ style, end: onRunsEnd });
  latest.current = { style, end: onRunsEnd };
  const id = targetId ?? previewId;
  const color = clipped.end > clipped.start ? rangeStyle(value, clipped.start, clipped.end).color ?? value.color : null;
  useEffect(() => {
    if (!id || color === null) return;
    const target: TextColorTarget = { id, color, set: (c, live) => latest.current.style({ color: c }, live), end: () => latest.current.end?.() };
    useTextSelection.setState({ target });
    return () => { if (useTextSelection.getState().target === target) useTextSelection.setState({ target: null }); };
  }, [id, color]);
  return (
    <div ref={wrap} className="styled-textarea" onBlur={(e) => {
      const to = e.relatedTarget as Node | null;
      // La barra y su selector de color son parte del cuadro: lo que se cierra dentro de ellos no cuenta como salir.
      if (keeps(to) || (to && e.currentTarget.contains(to)) || (!to && (e.target as Node) !== ta.current)) return;
      setSel(null); onLeave?.();
    }}>
      <textarea {...rest} ref={ta} value={value.text}
        onChange={(e) => { setSel({ start: e.target.selectionStart, end: e.target.selectionStart }); onChange?.(e); }}
        onSelect={(e) => { setSel({ start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd }); onSelect?.(e); }} />
      <StyleBar onPreview={previewId ? (css) => previewText([previewId], css ? { runs: styleRange(value, clipped.start, clipped.end, { fontFamily: css }) } : null) : undefined} inline layer={value} sel={clipped} onStyle={style} onStyleEnd={onRunsEnd} onRefocus={() => { ta.current?.focus(); ta.current?.setSelectionRange(clipped.start, clipped.end); }} />
    </div>
  );
});
