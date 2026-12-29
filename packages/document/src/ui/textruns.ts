/** Estilos por tramo en los textos de UI/Web: el nodo usa relleno y grosor; los tramos, color y negrita. */
import { patchStyled, type StyledText } from "../textruns";
import type { TextRunStyle } from "../types";
import type { UiNode } from "./types";

export const uiStyled = (n: Pick<UiNode, "text" | "fill" | "fontFamily" | "fontSize" | "lineHeight" | "letterSpacing" | "runs"> & { fontWeight: number }): StyledText => ({
  text: n.text ?? "", color: typeof n.fill === "string" ? n.fill : "#000000", bold: n.fontWeight >= 600, italic: false, underline: false,
  fontFamily: n.fontFamily, fontSize: n.fontSize, letterSpacing: n.letterSpacing, lineHeight: n.lineHeight, runs: n.runs,
});

/** Grosor CSS de un tramo: el del nodo salvo que el tramo lo ponga o lo quite de negrita. */
export const runWeight = (nodeWeight: number, bold: boolean): number => (bold === nodeWeight >= 600 ? nodeWeight : bold ? 700 : 400);

/** Aplica `patch` a un nodo haciendo que sus tramos sigan al texto y cedan ante un cambio a todo el nodo. */
export function patchUiNode(n: UiNode, patch: Partial<UiNode>): UiNode {
  const next = { ...n, ...patch } as UiNode;
  if ("runs" in patch) { if (!patch.runs?.length) delete next.runs; return next; }
  if (!n.runs) return next;
  const before = uiStyled(n), after = uiStyled(next);
  const changed: Partial<StyledText> = {};
  if ("text" in patch) changed.text = after.text;
  if ("fill" in patch) changed.color = after.color;
  if ("fontWeight" in patch) changed.bold = after.bold;
  if ("fontFamily" in patch) changed.fontFamily = after.fontFamily;
  if ("fontSize" in patch) changed.fontSize = after.fontSize;
  if ("letterSpacing" in patch) changed.letterSpacing = after.letterSpacing;
  const runs = patchStyled(before, changed).runs;
  if (runs) next.runs = runs; else delete next.runs;
  return next;
}

/** Propiedades de CSS/SVG de un tramo: solo lo que difiere del nodo. */
export function runProps(n: UiNode, run: TextRunStyle): [string, string][] {
  const base = uiStyled(n), out: [string, string][] = [];
  if (run.fontFamily !== undefined && run.fontFamily !== base.fontFamily) out.push(["font-family", run.fontFamily]);
  if (run.fontSize !== undefined && run.fontSize !== base.fontSize) out.push(["font-size", `${run.fontSize}px`]);
  if (run.bold !== undefined && run.bold !== base.bold) out.push(["font-weight", String(runWeight(n.fontWeight, run.bold))]);
  if (run.italic) out.push(["font-style", "italic"]);
  if (run.underline) out.push(["text-decoration", "underline"]);
  if (run.color !== undefined && (run.color !== base.color || typeof n.fill !== "string")) out.push(["color", run.color]);
  if (run.letterSpacing !== undefined && run.letterSpacing !== base.letterSpacing) out.push(["letter-spacing", `${run.letterSpacing}px`]);
  return out;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Contenido HTML de un texto: un `<span>` por tramo y `<br>` en los saltos de línea. */
export function textToHtml(n: UiNode): string {
  const text = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
  let out = "", at = 0;
  for (const r of [...(n.runs ?? [])].sort((a, b) => a.start - b.start)) {
    const from = Math.max(at, r.start), to = Math.min((n.text ?? "").length, r.end);
    if (to <= from) continue;
    const css = runProps(n, r).map(([k, v]) => `${k}: ${v}`).join("; ");
    out += text(n.text.slice(at, from)) + (css ? `<span style="${esc(css)}">${text(n.text.slice(from, to))}</span>` : text(n.text.slice(from, to)));
    at = to;
  }
  return out + text((n.text ?? "").slice(at));
}
