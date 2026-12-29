/** Sellos de retoque sobre RGBA: clonar, difuminar, esquivar y quemar. Operan sobre una región (`ImageData`-like). */

export interface Region { x: number; y: number; width: number; height: number; data: Uint8ClampedArray }
/** Cobertura 0..1 de la selección en un píxel del documento (1 si no hay selección). */
export type Cover = (x: number, y: number) => number;

/** Peso del sello a distancia `d` del centro: 1 en el núcleo duro y cae suavemente hasta 0 en el borde. */
export function falloff(d: number, radius: number, hardness: number): number {
  if (d >= radius) return 0;
  const core = radius * Math.min(0.99, Math.max(0, hardness / 100));
  if (d <= core) return 1;
  const t = (d - core) / (radius - core);
  return 1 - t * t * (3 - 2 * t);
}

function each(r: Region, cx: number, cy: number, radius: number, hardness: number, cover: Cover | undefined, fn: (i: number, w: number, x: number, y: number) => void) {
  const x0 = Math.max(r.x, Math.floor(cx - radius)), x1 = Math.min(r.x + r.width, Math.ceil(cx + radius));
  const y0 = Math.max(r.y, Math.floor(cy - radius)), y1 = Math.min(r.y + r.height, Math.ceil(cy + radius));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const w = falloff(Math.hypot(x + 0.5 - cx, y + 0.5 - cy), radius, hardness) * (cover ? cover(x, y) : 1);
    if (w > 0) fn(((y - r.y) * r.width + (x - r.x)) * 4, w, x, y);
  }
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Clonar: mezcla hacia el píxel de `src` desplazado `(ox, oy)` (origen = destino + offset). */
export function stampClone(dst: Region, src: Region, cx: number, cy: number, ox: number, oy: number, radius: number, hardness: number, strength: number, cover?: Cover) {
  each(dst, cx, cy, radius, hardness, cover, (i, w, x, y) => {
    const sx = Math.round(x + ox), sy = Math.round(y + oy);
    if (sx < src.x || sy < src.y || sx >= src.x + src.width || sy >= src.y + src.height) return;
    const j = ((sy - src.y) * src.width + (sx - src.x)) * 4; const t = w * strength;
    for (let c = 0; c < 4; c++) dst.data[i + c] = lerp(dst.data[i + c], src.data[j + c], t);
  });
}

/** Difuminar: arrastra el color de la posición anterior (`px, py`) hacia la nueva. `before` es la región antes de este sello. */
export function stampSmudge(dst: Region, before: Region, cx: number, cy: number, px: number, py: number, radius: number, hardness: number, strength: number, cover?: Cover) {
  const dx = cx - px, dy = cy - py;
  each(dst, cx, cy, radius, hardness, cover, (i, w, x, y) => {
    const sx = Math.round(x - dx), sy = Math.round(y - dy);
    if (sx < before.x || sy < before.y || sx >= before.x + before.width || sy >= before.y + before.height) return;
    const j = ((sy - before.y) * before.width + (sx - before.x)) * 4; const t = w * strength;
    for (let c = 0; c < 4; c++) dst.data[i + c] = lerp(dst.data[i + c], before.data[j + c], t);
  });
}

/** Esquivar (aclarar) o quemar (oscurecer) los píxeles con contenido. `strength` 0..1. */
export function stampDodgeBurn(dst: Region, cx: number, cy: number, radius: number, hardness: number, strength: number, mode: "dodge" | "burn", cover?: Cover) {
  each(dst, cx, cy, radius, hardness, cover, (i, w) => {
    if (dst.data[i + 3] === 0) return;
    const k = w * strength * 0.35;
    for (let c = 0; c < 3; c++) {
      const v = dst.data[i + c];
      dst.data[i + c] = mode === "dodge" ? v + (255 - v) * k : v * (1 - k);
    }
  });
}

/**
 * Desenfocar o enfocar bajo el pincel. `before` es la región (algo mayor que el sello) antes de este sello.
 * Cada color vecino pesa según su opacidad, para que los bordes de una capa no se oscurezcan.
 */
export function stampFocus(dst: Region, before: Region, cx: number, cy: number, radius: number, hardness: number, strength: number, mode: "blur" | "sharpen", cover?: Cover) {
  each(dst, cx, cy, radius, hardness, cover, (i, w, x, y) => {
    if (dst.data[i + 3] === 0 && mode === "sharpen") return;
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let yy = Math.max(before.y, y - 2); yy <= Math.min(before.y + before.height - 1, y + 2); yy++)
      for (let xx = Math.max(before.x, x - 2); xx <= Math.min(before.x + before.width - 1, x + 2); xx++) {
        const j = ((yy - before.y) * before.width + (xx - before.x)) * 4; const al = before.data[j + 3];
        r += before.data[j] * al; g += before.data[j + 1] * al; b += before.data[j + 2] * al; a += al; n++;
      }
    if (!a) return;
    const avg = [r / a, g / a, b / a];
    const t = w * strength;
    if (mode === "blur") {
      // Un píxel transparente que gana opacidad toma directamente el color de sus vecinos.
      const own = dst.data[i + 3] === 0 ? 1 : t;
      for (let c = 0; c < 3; c++) dst.data[i + c] = lerp(dst.data[i + c], avg[c], own);
      dst.data[i + 3] = lerp(dst.data[i + 3], a / n, t);
    } else for (let c = 0; c < 3; c++) dst.data[i + c] = dst.data[i + c] + (dst.data[i + c] - avg[c]) * t * 0.6;
  });
}

/** Esponja: subir o bajar la saturación de lo que se pinta. */
export function stampSponge(dst: Region, cx: number, cy: number, radius: number, hardness: number, strength: number, mode: "saturate" | "desaturate", cover?: Cover) {
  each(dst, cx, cy, radius, hardness, cover, (i, w) => {
    if (dst.data[i + 3] === 0) return;
    const gray = 0.299 * dst.data[i] + 0.587 * dst.data[i + 1] + 0.114 * dst.data[i + 2];
    const k = w * strength * 0.35, f = mode === "saturate" ? 1 + k : 1 - k;
    for (let c = 0; c < 3; c++) dst.data[i + c] = gray + (dst.data[i + c] - gray) * f;
  });
}
