import { layoutRuns, type StyledText } from "@estudio/document";
import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from "react";
import { runFont } from "../render";

/** Posición (en letras) de un punto del DOM dentro de `root`. */
function offsetOf(root: Node, node: Node, offset: number): number {
  const r = document.createRange();
  r.selectNodeContents(root);
  r.setEnd(node, offset);
  return r.toString().length;
}
export function selectedRange(root: HTMLElement): { start: number; end: number } | null {
  const s = document.getSelection();
  if (!s?.rangeCount || !root.contains(s.anchorNode) || !root.contains(s.focusNode)) return null;
  const a = offsetOf(root, s.anchorNode!, s.anchorOffset), b = offsetOf(root, s.focusNode!, s.focusOffset);
  return { start: Math.min(a, b), end: Math.max(a, b) };
}
export function select(root: HTMLElement, start: number, end: number) {
  const point = (at: number): [Node, number] => {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const len = n.textContent!.length;
      if (at <= len) return [n, at];
      at -= len;
    }
    return [root, root.childNodes.length];
  };
  const r = document.createRange();
  r.setStart(...point(start)); r.setEnd(...point(end));
  const s = document.getSelection()!;
  s.removeAllRanges(); s.addRange(r);
}

/** Devuelve el cursor a la escritura (al cerrar el selector de color, el foco queda en la barra). */
export function focusEditor(start: number, end: number) {
  const el = document.querySelector<HTMLElement>('[data-testid="text-canvas-input"]');
  if (!el) return;
  el.focus();
  if (el instanceof HTMLTextAreaElement) el.setSelectionRange(start, end);
  else select(el, start, end);
}

type Props = Omit<React.HTMLAttributes<HTMLDivElement>, "onChange"> & { layer: StyledText; initial: { start: number; end: number }; onText(text: string): void; /** Las letras se ven con su color (si no, son transparentes y las pinta el lienzo). */ paint?: boolean };

/**
 * Escritura sobre el lienzo de un texto con varios estilos. Las letras son transparentes (las pinta el lienzo, debajo);
 * aquí viven el cursor y la selección, con la misma fuente y tamaño por tramo para que caigan en su sitio.
 */
export const RichTextInput = forwardRef<HTMLDivElement, Props>(function RichTextInput({ layer, initial, onText, paint, ...rest }, ref) {
  const root = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => root.current!, []);
  const composing = useRef(false);
  const drawn = useRef("");
  const mounted = useRef(false);
  const styleKey = JSON.stringify([layer.runs, layer.color, layer.fontFamily, layer.fontSize, layer.bold, layer.italic, layer.letterSpacing]);

  // El DOM se rehace solo cuando cambian los estilos o el texto viene de fuera: rehacerlo al teclear movería el cursor.
  useLayoutEffect(() => {
    const el = root.current!;
    if (composing.current || (drawn.current === styleKey && el.textContent === layer.text)) return;
    const keep = mounted.current ? selectedRange(el) : initial;
    // Sin ajuste de líneas: un tramo por estilo, con los saltos de línea dentro.
    const runs = layoutRuns({ ...layer, text: layer.text.replace(/\n/g, "\u2028"), boxWidth: undefined }, () => 0)[0].segments;
    el.replaceChildren(...runs.map((s) => {
      const span = document.createElement("span");
      span.textContent = s.text.replace(/\u2028/g, "\n");
      span.style.font = runFont(s.style);
      span.style.letterSpacing = `${s.style.letterSpacing}px`;
      if (paint) { span.style.color = s.style.color; span.style.textDecoration = s.style.underline ? "underline" : "none"; }
      return span;
    }));
    drawn.current = styleKey;
    // El primer estilo puede llegar desde el selector de color: el foco se queda ahí (robarlo metería su Intro en el
    // texto y cerraría el selector); al cerrarlo, la barra devuelve el cursor a la escritura.
    // (Tras Intro el foco puede haber caído en la página: basta con que el selector siga abierto.)
    const inBar = !mounted.current && (!!document.querySelector(".color-window") || !!document.activeElement?.closest("[data-text-style]"));
    if (keep && !inBar) { if (!mounted.current) el.focus(); select(el, keep.start, keep.end); }
    mounted.current = true;
  });

  const insert = (text: string) => document.execCommand("insertText", false, text);
  return (
    <div {...rest} ref={root} role="textbox" aria-multiline="true" contentEditable="plaintext-only" suppressContentEditableWarning spellCheck={false}
      onInput={() => onText(root.current!.textContent ?? "")}
      onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={() => { composing.current = false; onText(root.current!.textContent ?? ""); }}
      // El salto de línea se inserta como "\n": un <br> o un <div> no saldrían en `textContent`.
      onBeforeInput={(e) => { const t = (e.nativeEvent as InputEvent).inputType; if (t === "insertLineBreak" || t === "insertParagraph") { e.preventDefault(); insert("\n"); } }}
    />
  );
});
