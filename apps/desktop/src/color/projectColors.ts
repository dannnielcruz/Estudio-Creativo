import type { StudioDocument } from "@estudio/document";

const KEYS = new Set(["color", "fill", "stroke", "fg", "bg", "background", "headerFill", "value"]);
const HEX = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i;

/** Colores que ya usa el proyecto, los más repetidos primero. No mira imágenes ni el kit de marca (va aparte). */
export function projectColors(doc: StudioDocument, limit = 14): string[] {
  const count = new Map<string, number>();
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    for (const [key, v] of Object.entries(node)) {
      if (typeof v === "string") {
        if (KEYS.has(key) && HEX.test(v)) count.set(v.toLowerCase(), (count.get(v.toLowerCase()) ?? 0) + 1);
      } else if (key !== "assets" && key !== "brand") walk(v);
    }
  };
  walk(doc);
  return [...count]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([c]) => c);
}
