// Mapa de ganancia de los DNG (OpcodeList2, «GainMap»): corrige la caída de luz y el tinte hacia las
// esquinas de los teléfonos. El decodificador de RAW no lo aplica, así que se aplica sobre su salida:
// se vuelve a luz lineal, se pasa a color de cámara, se multiplica y se regresa.

/** Rejilla de ganancias; posiciones en fracción del tamaño de la foto del sensor. */
interface Grid {
  rows: number;
  cols: number;
  spacingV: number;
  spacingH: number;
  originV: number;
  originH: number;
  values: Float32Array;
}
export interface GainMaps {
  r: Grid[];
  g: Grid[];
  b: Grid[];
}

const SIZES: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 13: 4 };

/** Los mapas de ganancia de un DNG con mosaico de color, o `null` si no trae. */
export function readGainMaps(file: Uint8Array): GainMaps | null {
  try {
    return parse(file);
  } catch {
    return null; // Un archivo dañado o raro se revela como antes.
  }
}

function parse(file: Uint8Array): GainMaps | null {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const order = view.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) return null;
  const le = order === 0x4949;
  if (view.getUint16(2, le) !== 42) return null;
  const pending = [view.getUint32(4, le)];
  for (let seen = 0; pending.length && seen < 16; seen++) {
    const at = pending.shift()!,
      tags = new Map<number, { size: number; count: number; at: number }>();
    for (let i = 0, n = view.getUint16(at, le); i < n; i++) {
      const p = at + 2 + i * 12,
        size = SIZES[view.getUint16(p + 2, le)] ?? 8,
        count = view.getUint32(p + 4, le);
      tags.set(view.getUint16(p, le), { size, count, at: size * count <= 4 ? p + 8 : view.getUint32(p + 8, le) });
    }
    const sub = tags.get(330);
    if (sub) for (let i = 0; i < sub.count; i++) pending.push(view.getUint32(sub.at + i * 4, le));
    const list = tags.get(51009),
      cfa = tags.get(33422);
    if (list && cfa && cfa.count === 4) return opcodes(view, list.at, [...file.subarray(cfa.at, cfa.at + 4)]);
  }
  return null;
}

/** La lista de operaciones va siempre en orden big-endian. `cfa`: 0 rojo, 1 verde, 2 azul. */
function opcodes(view: DataView, start: number, cfa: number[]): GainMaps | null {
  const out: GainMaps = { r: [], g: [], b: [] };
  let q = start + 4;
  for (let k = 0, n = view.getUint32(start); k < n; k++) {
    const id = view.getUint32(q),
      size = view.getUint32(q + 12);
    q += 16;
    if (id === 9) {
      const u = (i: number) => view.getUint32(q + i * 4);
      const top = u(0),
        left = u(1),
        rowPitch = u(6),
        colPitch = u(7),
        rows = u(8),
        cols = u(9),
        planes = view.getUint32(q + 72);
      if (rows * cols < 1 || rows * cols > 65536) return null;
      const values = new Float32Array(rows * cols);
      for (let i = 0; i < values.length; i++) values[i] = view.getFloat32(q + 76 + i * planes * 4);
      const grid: Grid = {
        rows,
        cols,
        spacingV: view.getFloat64(q + 40),
        spacingH: view.getFloat64(q + 48),
        originV: view.getFloat64(q + 56),
        originH: view.getFloat64(q + 64),
        values,
      };
      const colors = rowPitch === 2 && colPitch === 2 ? [cfa[(top % 2) * 2 + (left % 2)]] : [0, 1, 2];
      for (const c of colors) out[c === 0 ? "r" : c === 2 ? "b" : "g"].push(grid);
    }
    q += size;
  }
  return out.r.length && out.g.length && out.b.length ? out : null;
}

/** Ganancia en un punto (u a lo ancho, v a lo alto, de 0 a 1), interpolada. */
function sample(m: Grid, u: number, v: number) {
  const x = Math.min(m.cols - 1, Math.max(0, m.spacingH ? (u - m.originH) / m.spacingH : 0)),
    y = Math.min(m.rows - 1, Math.max(0, m.spacingV ? (v - m.originV) / m.spacingV : 0));
  const x0 = x | 0,
    y0 = y | 0,
    x1 = Math.min(m.cols - 1, x0 + 1),
    y1 = Math.min(m.rows - 1, y0 + 1),
    fx = x - x0,
    fy = y - y0;
  const a = m.values[y0 * m.cols + x0] * (1 - fx) + m.values[y0 * m.cols + x1] * fx;
  const b = m.values[y1 * m.cols + x0] * (1 - fx) + m.values[y1 * m.cols + x1] * fx;
  return a * (1 - fy) + b * fy;
}

function inverse3(m: number[][]): number[][] | null {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (Math.abs(det) < 1e-9) return null;
  return [
    [e * i - f * h, c * h - b * i, b * f - c * e],
    [f * g - d * i, a * i - c * g, c * d - a * f],
    [d * h - e * g, b * g - a * h, a * e - b * d],
  ].map((row) => row.map((x) => x / det));
}

/**
 * Aplica los mapas, en el sitio, a píxeles sRGB con la curva del decodificador (BT.709).
 * `flip` es la orientación del RAW (3 = 180°, 5 = 90° a la izquierda, 6 = 90° a la derecha) y
 * `rgbCam` la matriz de cámara a sRGB con la que se reveló. Con `clip` se ajusta después el brillo para
 * que solo esa fracción de la foto quede en blanco: hay que revelar entonces sin brillo automático, porque
 * el del decodificador se calcula con las esquinas todavía oscuras y al corregirlas se queman las luces.
 */
export function applyGainMaps(
  data: Uint8Array | Uint8ClampedArray | Uint16Array,
  width: number,
  height: number,
  channels: number,
  flip: number,
  rgbCam: number[][],
  maps: GainMaps,
  clip?: number,
): boolean {
  const m = rgbCam.slice(0, 3).map((row) => row.slice(0, 3)),
    inv = m.length === 3 ? inverse3(m) : null;
  if (!inv || channels < 3) return false;
  const max = data instanceof Uint16Array ? 65535 : 255,
    linear = new Float32Array(max + 1),
    curve = new Uint16Array(65536);
  for (let i = 0; i <= max; i++) {
    const v = i / max;
    linear[i] = v < 0.081 ? v / 4.5 : ((v + 0.099) / 1.099) ** (1 / 0.45);
  }
  for (let i = 0; i < 65536; i++) {
    const l = i / 65535;
    curve[i] = Math.round(max * (l < 0.018 ? l * 4.5 : 1.099 * l ** 0.45 - 0.099));
  }
  // La ganancia cambia muy despacio: se calcula en una rejilla fina y se interpola.
  const turned = (flip & 4) !== 0,
    sw = turned ? height : width,
    sh = turned ? width : height;
  const GW = 129,
    table = [maps.r, maps.g, maps.b].map((list) => {
      const t = new Float32Array(GW * GW);
      for (let y = 0; y < GW; y++)
        for (let x = 0; x < GW; x++) t[y * GW + x] = list.reduce((s, g) => s + sample(g, x / (GW - 1), y / (GW - 1)), 0) / list.length;
      return t;
    });
  const gain = [0, 0, 0],
    cam = [0, 0, 0];
  /** Color lineal corregido del píxel (x, y), sin recortar, en `rgb`. */
  const rgb = [0, 0, 0];
  const correct = (x: number, y: number) => {
    // Posición de este píxel en la foto del sensor, antes de girarla.
    let col = turned ? y : x,
      row = turned ? x : y;
    if (flip & 2) row = sh - 1 - row;
    if (flip & 1) col = sw - 1 - col;
    const gx = (col / Math.max(1, sw - 1)) * (GW - 1),
      gy = (row / Math.max(1, sh - 1)) * (GW - 1),
      x0 = Math.min(GW - 2, gx | 0),
      y0 = Math.min(GW - 2, gy | 0),
      fx = gx - x0,
      fy = gy - y0,
      at = y0 * GW + x0;
    for (let c = 0; c < 3; c++) {
      const t = table[c];
      gain[c] = (t[at] * (1 - fx) + t[at + 1] * fx) * (1 - fy) + (t[at + GW] * (1 - fx) + t[at + GW + 1] * fx) * fy;
    }
    const i = (y * width + x) * channels,
      r = linear[data[i]],
      g = linear[data[i + 1]],
      b = linear[data[i + 2]];
    for (let c = 0; c < 3; c++) cam[c] = (inv[c][0] * r + inv[c][1] * g + inv[c][2] * b) * gain[c];
    for (let c = 0; c < 3; c++) rgb[c] = m[c][0] * cam[0] + m[c][1] * cam[1] + m[c][2] * cam[2];
    return i;
  };

  let scale = 1;
  if (clip !== undefined) {
    // Histograma del canal más alto, con una muestra de la foto.
    const bins = new Uint32Array(8192),
      top = 4;
    let total = 0;
    const step = Math.max(1, Math.round(Math.sqrt((width * height) / 500_000)));
    for (let y = 0; y < height; y += step)
      for (let x = 0; x < width; x += step, total++) {
        correct(x, y);
        const v = Math.max(rgb[0], rgb[1], rgb[2], 0);
        bins[Math.min(bins.length - 1, ((v / top) * bins.length) | 0)]++;
      }
    let k = bins.length - 1;
    for (let above = 0; k > 0; k--) if ((above += bins[k]) > total * clip) break;
    scale = 1 / Math.max(0.05, ((k + 1) / bins.length) * top);
  }

  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = correct(x, y);
      for (let c = 0; c < 3; c++) {
        const l = rgb[c] * scale;
        data[i + c] = curve[l <= 0 ? 0 : l >= 1 ? 65535 : (l * 65535 + 0.5) | 0];
      }
    }
  return true;
}
