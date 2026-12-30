/** Estilos por tramo en los textos de UI/Web: el nodo usa relleno y grosor; los tramos, color y negrita. */
import { paragraphStyle, patchStyled, sliceRuns, type StyledText } from "../textruns";
import { CHAR_KEYS, PARAGRAPH_FORMAT_KEYS, PARAGRAPH_KEYS, TYPOGRAPHY_KEYS, featureSettings, hasTypography, type CharTypography, type ParagraphFormat, type Typography } from "../typography";
import type { TextRunStyle } from "../types";
import type { UiNode } from "./types";

type UiText = Pick<UiNode, "text" | "fill" | "fontFamily" | "fontSize" | "lineHeight" | "letterSpacing" | "runs" | "underline" | "textAlign"> & Typography & { fontWeight: number };

/** ¿El texto del nodo necesita componerse por tramos? */
export const uiRich = (n: UiText): boolean => !!n.runs?.length || !!n.underline || hasTypography(uiTypography(n));

/** Ajustes del nodo (sin el grosor: el del nodo es `fontWeight`). */
export function uiTypography(n: Typography): Typography {
  const out: Record<string, unknown> = {};
  for (const k of TYPOGRAPHY_KEYS) if (k !== "weight" && n[k] !== undefined) out[k] = n[k];
  return out as Typography;
}

export const uiStyled = (n: UiText): StyledText => ({
  ...uiTypography(n), align: n.textAlign, underline: !!n.underline,
  text: n.text ?? "", color: typeof n.fill === "string" ? n.fill : "#000000", bold: n.fontWeight >= 600, italic: false,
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
  for (const k of [...CHAR_KEYS, ...PARAGRAPH_KEYS]) if (k in patch) (changed as Record<string, unknown>)[k] = after[k];
  if ("textAlign" in patch) changed.align = after.align;
  if ("underline" in patch) changed.underline = after.underline;
  const runs = patchStyled(before, changed).runs;
  if (runs) next.runs = runs; else delete next.runs;
  return next;
}

/** CSS de los ajustes de carácter (sin subrayado ni tachado, que comparten propiedad). */
export function charCss(c: CharTypography): [string, string][] {
  const out: [string, string][] = [];
  if (c.weight) out.push(["font-weight", String(c.weight)]);
  if (c.caps === "upper") out.push(["text-transform", "uppercase"]);
  if (c.caps === "small") out.push(["font-variant-caps", "small-caps"]);
  if (c.script === "super" || c.script === "sub") out.push(["vertical-align", c.script], ["font-size", "58.3%"]);
  else if (c.baseline) out.push(["position", "relative"], ["bottom", `${c.baseline}px`]);
  if ((c.scaleX ?? 100) !== 100 || (c.scaleY ?? 100) !== 100) out.push(["display", "inline-block"], ["transform", `scale(${(c.scaleX ?? 100) / 100}, ${(c.scaleY ?? 100) / 100})`], ["transform-origin", "left bottom"]);
  if (c.kern) out.push(["margin-right", `${c.kern}px`]);
  if (c.kerning === false) out.push(["font-kerning", "none"]);
  if (c.features) out.push(["font-feature-settings", featureSettings(c.features)]);
  return out;
}

/** Propiedades de CSS/SVG de un tramo: solo lo que difiere del nodo. */
export function runProps(n: UiNode, run: TextRunStyle): [string, string][] {
  const base = uiStyled(n), out: [string, string][] = [];
  if (run.fontFamily !== undefined && run.fontFamily !== base.fontFamily) out.push(["font-family", run.fontFamily]);
  if (run.fontSize !== undefined && run.fontSize !== base.fontSize) out.push(["font-size", `${run.fontSize}px`]);
  if (run.bold !== undefined && run.bold !== base.bold) out.push(["font-weight", String(runWeight(n.fontWeight, run.bold))]);
  if (run.italic) out.push(["font-style", "italic"]);
  const deco = [(run.underline ?? base.underline) && "underline", (run.strike ?? n.strike) && "line-through"].filter(Boolean).join(" ");
  if (deco && (run.underline !== undefined || run.strike !== undefined)) out.push(["text-decoration", deco]);
  const own = charCss(run);
  out.push(...own);
  if (run.color !== undefined && (run.color !== base.color || typeof n.fill !== "string")) out.push(["color", run.color]);
  if (run.letterSpacing !== undefined && run.letterSpacing !== base.letterSpacing) out.push(["letter-spacing", `${run.letterSpacing}px`]);
  return out;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** CSS de un párrafo con formato propio. */
function paragraphCss(f: ParagraphFormat): string {
  const last = f.justify === "all" ? "justify" : f.align ?? "left";
  return [
    "display: block",
    ...(f.justify && f.justify !== "none" ? ["text-align: justify", `text-align-last: ${last}`] : [`text-align: ${f.align ?? "left"}`]),
    `text-indent: ${f.indentFirst ?? 0}px`, `padding: 0 ${f.indentRight ?? 0}px 0 ${f.indentLeft ?? 0}px`,
    `margin: ${f.spaceBefore ?? 0}px 0 ${f.spaceAfter ?? 0}px`, `hyphens: ${f.hyphenate ? "auto" : "manual"}`,
  ].join("; ");
}

/** Contenido HTML de un texto: un `<span>` por tramo y `<br>` en los saltos de línea. */
export function textToHtml(n: UiNode): string {
  if (!n.runs?.some((r) => PARAGRAPH_FORMAT_KEYS.some((k) => r[k] !== undefined))) return inlineHtml(n);
  const styled = uiStyled(n);
  let at = 0;
  return (n.text ?? "").split("\n").map((raw) => {
    const from = at, to = from + raw.length;
    at = to + 1;
    // Un párrafo por bloque; dentro, sus tramos.
    const format = paragraphStyle(styled, from, from);
    return `<span style="${paragraphCss(format)}">${inlineHtml({ ...n, text: raw, runs: sliceRuns(n.runs, from, to) }) || "<br>"}</span>`;
  }).join("");
}

function inlineHtml(n: UiNode): string {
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
