import { styleRange, type StyledText, type TextRun, type TextRunStyle } from "@estudio/document";
import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { StyleBar } from "./TextStyleBar";

type Props = Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onBlur"> & {
  value: StyledText;
  /** Cambio de estilo de las letras seleccionadas: recibe los tramos resultantes. */
  onRuns(runs: TextRun[] | undefined): void;
  /** El foco sale del cuadro y de su barra de estilo. */
  onLeave?(): void;
  /** Avisa de las letras seleccionadas (para los ajustes de Carácter). */
  onSel?(sel: { start: number; end: number }): void;
};

const keeps = (to: EventTarget | null) => to instanceof HTMLElement && !!to.closest("[data-text-style],.color-window");

/**
 * Cuadro de texto de un panel con la barra para dar color, tamaño, negrita… solo a lo seleccionado.
 * El resultado se ve en el lienzo; el cuadro muestra el texto sin formato.
 */
export const StyledTextarea = forwardRef<HTMLTextAreaElement, Props>(function StyledTextarea({ value, onRuns, onLeave, onSel, onSelect, onChange, ...rest }, ref) {
  const ta = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ta.current!, []);
  const [sel, setState] = useState({ start: 0, end: 0 });
  const setSel = (next: { start: number; end: number }) => { setState(next); onSel?.(next); };
  const clipped = { start: Math.min(sel.start, value.text.length), end: Math.min(sel.end, value.text.length) };
  const style = (patch: TextRunStyle) => onRuns(styleRange(value, clipped.start, clipped.end, patch));
  return (
    <div className="styled-textarea" onBlur={(e) => {
      const to = e.relatedTarget as Node | null;
      // La barra y su selector de color son parte del cuadro: lo que se cierra dentro de ellos no cuenta como salir.
      if (keeps(to) || (to && e.currentTarget.contains(to)) || (!to && (e.target as Node) !== ta.current)) return;
      setSel({ start: 0, end: 0 }); onLeave?.();
    }}>
      <textarea {...rest} ref={ta} value={value.text}
        onChange={(e) => { setSel({ start: 0, end: 0 }); onChange?.(e); }}
        onSelect={(e) => { setSel({ start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd }); onSelect?.(e); }} />
      <StyleBar inline layer={value} sel={clipped} onStyle={style} onRefocus={() => { ta.current?.focus(); ta.current?.setSelectionRange(clipped.start, clipped.end); }} />
    </div>
  );
});
