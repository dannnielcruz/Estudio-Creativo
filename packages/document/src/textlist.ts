/** Listas en una capa de texto: la viñeta o el número van escritos en el propio texto, así salen igual en todas las exportaciones. */
import { shiftRuns, type StyledText } from "./textruns";
import type { TextRun } from "./types";

export type ListKind = "bullet" | "number";
const MARK: Record<ListKind, RegExp> = { bullet: /^• /, number: /^\d+\. / };
const ANY = /^(• |\d+\. )/;

/**
 * Pone o quita viñetas o números en las líneas que toca `start`–`end` (todas si no hay selección). Las líneas vacías
 * se dejan. Si todas ya tienen esa marca, se quita; si tienen la otra, se cambia. Los tramos de estilo siguen a sus letras.
 */
export function toggleList(l: StyledText, kind: ListKind, start?: number, end?: number): { text: string; runs: TextRun[] | undefined } {
  const lines = l.text.split("\n");
  let at = 0;
  const spans = lines.map((line) => { const from = at; at += line.length + 1; return { line, from }; });
  const inside = spans.map((s) => s.line.trim() !== "" && (start === undefined || end === undefined || (s.from <= end && s.from + s.line.length >= start)));
  const chosen = spans.filter((_, i) => inside[i]);
  const remove = chosen.length > 0 && chosen.every((s) => MARK[kind].test(s.line));
  let n = chosen.length;
  let cur: StyledText = l;
  // De la última línea a la primera, para que los índices de las anteriores no cambien.
  for (let i = spans.length - 1; i >= 0; i--) {
    if (!inside[i]) continue;
    const { line, from } = spans[i];
    const old = ANY.exec(line)?.[0] ?? "";
    const mark = remove ? "" : kind === "bullet" ? "• " : `${n}. `;
    n--;
    if (old) cur = { ...cur, text: cur.text.slice(0, from) + cur.text.slice(from + old.length), runs: shiftRuns(cur, cur.text.slice(0, from) + cur.text.slice(from + old.length)) };
    if (mark) cur = { ...cur, text: cur.text.slice(0, from) + mark + cur.text.slice(from), runs: shiftRuns(cur, cur.text.slice(0, from) + mark + cur.text.slice(from)) };
  }
  return { text: cur.text, runs: cur.runs };
}
