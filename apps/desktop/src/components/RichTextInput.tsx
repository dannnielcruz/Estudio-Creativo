import { baseStyle, layoutRuns, paragraphStyle, type StyledText } from "@estudio/document";
import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from "react";
import { measureRun, runFont } from "../render";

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
  const base = baseStyle(layer);
  const styleKey = JSON.stringify([layer.runs, base, layer.align]);

  // El DOM se rehace solo cuando cambian los estilos o el texto viene de fuera: rehacerlo al teclear movería el cursor.
  useLayoutEffect(() => {
    const el = root.current!;
    if (composing.current || (drawn.current === styleKey && el.textContent === layer.text)) return;
    const keep = mounted.current ? selectedRange(el) : initial;
    // Sin ajuste de líneas: un tramo por estilo, con los saltos de línea dentro.
    const runs = layoutRuns({ ...layer, text: layer.text.replace(/\n/g, "\u2028"), boxWidth: undefined, indentLeft: 0, indentRight: 0, indentFirst: 0 }, measureRun)[0].segments;
    const spanOf = (s: (typeof runs)[number], text: string) => {
      const span = document.createElement("span");
      // El texto real no cambia: las mayúsculas y la escala se imitan con CSS para que el cursor caiga en su sitio.
      const source = text;
      span.textContent = source;
      span.style.font = runFont(s.style, s.size);
      span.style.fontKerning = s.style.kerning ? "auto" : "none";
      span.style.textTransform = s.style.caps === "upper" || (s.style.caps === "small" && source === source.toLowerCase()) ? "uppercase" : "none";
      const chars = [...s.text].length || 1, natural = measureRun(s.text, { ...s.style, fontSize: s.size, letterSpacing: 0, kern: 0 });
      span.style.letterSpacing = `${(s.width - natural) / chars}px`;
      if (s.shift) { span.style.position = "relative"; span.style.top = `${s.shift}px`; }
      if (paint) {
        span.style.color = s.style.color;
        span.style.textDecoration = [s.style.underline && "underline", s.style.strike && "line-through"].filter(Boolean).join(" ") || "none";
      }
      return span;
    };
    // Un bloque por párrafo, con su alineación y sangrías. El salto va dentro de su bloque: el texto no cambia.
    let at = 0;
    el.replaceChildren(...layer.text.split("\n").map((raw, i, all) => {
      const from = at, to = from + raw.length + (i < all.length - 1 ? 1 : 0);
      at = to;
      const block = document.createElement("span"), f = paragraphStyle(layer, from, from);
      block.style.display = "block";
      block.style.textAlign = f.justify && f.justify !== "none" ? "justify" : f.align ?? "left";
      if (f.justify && f.justify !== "none") block.style.textAlignLast = f.justify === "all" ? "justify" : f.align ?? "left";
      block.style.textIndent = `${f.indentFirst ?? 0}px`;
      block.style.padding = `${f.spaceBefore ?? 0}px ${f.indentRight ?? 0}px ${f.spaceAfter ?? 0}px ${f.indentLeft ?? 0}px`;
      block.append(...runs.flatMap((s) => {
        const a = Math.max(from, s.start), b = Math.min(to, s.start + s.text.length);
        return b > a ? [spanOf(s, layer.text.slice(a, b))] : [];
      }));
      return block;
    }).filter((b) => b.childNodes.length));
    // Sin esto, el cursor no baja tras un salto de línea final; no cuenta como texto.
    if (layer.text.endsWith("\n")) el.lastElementChild?.append(document.createElement("br"));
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
    <div {...rest} ref={root} role="textbox" aria-multiline="true" contentEditable="plaintext-only" suppressContentEditableWarning spellCheck={false} lang={layer.lang || "es"}
      onInput={() => onText(root.current!.textContent ?? "")}
      onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={() => { composing.current = false; onText(root.current!.textContent ?? ""); }}
      // El salto de línea se inserta como "\n": un <br> o un <div> no saldrían en `textContent`.
      onBeforeInput={(e) => { const t = (e.nativeEvent as InputEvent).inputType; if (t === "insertLineBreak" || t === "insertParagraph") { e.preventDefault(); insert("\n"); } }}
    />
  );
});
