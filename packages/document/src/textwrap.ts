/**
 * Ajuste de línea para texto en cuadro: parte cada línea del texto en las palabras que caben en `maxWidth`.
 * `measure` devuelve el ancho de una cadena. Una palabra más ancha que el cuadro se parte por letras.
 */
export function wrapTextLines(text: string, measure: (s: string) => number, maxWidth: number): string[] {
  const out: string[] = [];
  for (const raw of text.split("\n")) {
    if (raw === "" || measure(raw) <= maxWidth) { out.push(raw); continue; }
    let cur = "";
    for (const word of raw.split(/(?<=\s)/)) {
      if (measure((cur + word).trimEnd()) <= maxWidth) { cur += word; continue; }
      if (cur) out.push(cur.trimEnd());
      cur = word;
      // palabra suelta más ancha que el cuadro: partir por letras
      while (measure(cur.trimEnd()) > maxWidth && [...cur].length > 1) {
        const chars = [...cur]; let i = chars.length - 1;
        while (i > 1 && measure(chars.slice(0, i).join("")) > maxWidth) i--;
        out.push(chars.slice(0, i).join("")); cur = chars.slice(i).join("");
      }
    }
    out.push(cur.trimEnd());
  }
  return out;
}
