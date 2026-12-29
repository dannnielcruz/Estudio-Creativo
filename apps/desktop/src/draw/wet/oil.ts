/** Óleo: cada cerda lleva su propia carga, recoge color de la capa, lo arrastra y lo mezcla con el suyo. */
import { heightTile, random } from "../brushEngine";
import { joinBox, Surface, TILE, type Box, type ReadPixels, type WetStroke } from "./surface";

interface Hair { at: number; along: number; thick: number; width: number; r: number; g: number; b: number; paint: number }

export interface OilOptions { color: [number, number, number]; opacity: number; mix: number; maxHairs?: number }

const PAPER = 512;

export class OilStroke implements WetStroke {
  private surface: Surface;
  private lanes: { hairs: Hair[]; dir: { x: number; y: number } | null; left: number }[] = [];
  private grain = heightTile("canvas");
  private tap: { x: number; y: number; size: number; pressure: number } | null = null;

  constructor(width: number, height: number, source: ReadPixels, private o: OilOptions) {
    this.surface = new Surface(width, height, source);
  }

  private hairs(size: number): Hair[] {
    const n = Math.min(this.o.maxHairs ?? 48, Math.max(9, Math.round(size / 2.2)));
    const rnd = random(31), [r, g, b] = this.o.color;
    return Array.from({ length: n }, (_, i) => ({ at: (i + 0.15 + rnd() * 0.7) / n - 0.5, along: (rnd() - 0.5) * 0.18, thick: (0.6 + rnd() * 0.75) / n, width: n * (0.4 + rnd() * 0.8), r, g, b, paint: 0.75 + rnd() * 0.25 }));
  }

  segment(lane: number, from: { x: number; y: number }, to: { x: number; y: number }, size: number, pressure: number): Box | null {
    const L = (this.lanes[lane] ??= { hairs: this.hairs(size), dir: null, left: 0 });
    const dx = to.x - from.x, dy = to.y - from.y, dist = Math.hypot(dx, dy);
    if (dist > 0.01) {
      // La dirección se suaviza para que las cerdas no salten en las curvas.
      const k = L.dir ? Math.min(1, dist / (size * 0.35 + 1)) : 1;
      const x = (L.dir?.x ?? 0) * (1 - k) + (dx / dist) * k, y = (L.dir?.y ?? 0) * (1 - k) + (dy / dist) * k;
      const len = Math.hypot(x, y) || 1;
      L.dir = { x: x / len, y: y / len };
    }
    if (!L.dir) { this.tap = { ...to, size, pressure }; return null; } // un toque aún no tiene cómo orientar las cerdas
    this.tap = null;
    const tx = L.dir.x, ty = L.dir.y, nx = -ty, ny = tx;
    const step = Math.max(1, size / 40);
    let at = step - L.left, box: Box | null = null;
    for (; at <= dist; at += step) {
      const cx = from.x + (dx * at) / dist, cy = from.y + (dy * at) / dist;
      for (const h of L.hairs) {
        const x = cx + nx * h.at * size + tx * h.along * size, y = cy + ny * h.at * size + ty * h.along * size;
        const radius = Math.max(1, h.thick * size * 1.3);
        this.pickUp(h, x + tx * radius * 0.7, y + ty * radius * 0.7, step / size);
        this.dab(x, y, radius, h, pressure);
      }
      const pad = size * 0.7 + 3;
      box = joinBox(box, { x0: cx - pad, y0: cy - pad, x1: cx + pad, y1: cy + pad });
    }
    L.left = dist - (at - step);
    return box;
  }

  /** La cerda toma color de lo que pisa; `run` es lo avanzado, en anchos de pincel. */
  private pickUp(h: Hair, x: number, y: number, run: number) {
    const s = this.surface, px = Math.round(x), py = Math.round(y);
    // Sin pintura encima se va secando; el color del lienzo la vuelve a cargar un poco.
    h.paint = Math.max(0, h.paint - run * 0.032);
    // El cuerpo del pincel sigue bajando su propio color: lo arrastrado se va desvaneciendo.
    const back = Math.min(1, run * 0.9 * (1.2 - this.o.mix)), [or, og, ob] = this.o.color;
    h.r += (or - h.r) * back; h.g += (og - h.g) * back; h.b += (ob - h.b) * back;
    if (px < 0 || py < 0 || px >= s.width || py >= s.height) return;
    const tx = (px / TILE) | 0, ty = (py / TILE) | 0, t = s.tile(tx, ty), i = ((py - ty * TILE) * TILE + px - tx * TILE) * 4;
    const a = t[i + 3] / 255;
    if (a <= 0.02) return;
    const k = Math.min(0.9, run * 7 * this.o.mix * a * (0.4 + h.thick * h.width));
    h.r += (t[i] - h.r) * k; h.g += (t[i + 1] - h.g) * k; h.b += (t[i + 2] - h.b) * k;
    h.paint = Math.min(1, h.paint + k * a * 0.6);
  }

  private dab(cx: number, cy: number, radius: number, h: Hair, pressure: number) {
    const s = this.surface, grain = this.grain;
    const x0 = Math.max(0, Math.floor(cx - radius)), y0 = Math.max(0, Math.floor(cy - radius));
    const x1 = Math.min(s.width - 1, Math.ceil(cx + radius)), y1 = Math.min(s.height - 1, Math.ceil(cy + radius));
    const flow = this.o.opacity * (0.45 + 0.55 * pressure) * Math.min(1, h.paint * 1.6);
    if (flow <= 0.01) return;
    // Con poca pintura solo mancha las crestas de la tela.
    const dry = Math.max(0, 0.65 - h.paint) * 1.2;
    const inv = 1 / radius;
    for (let ty = (y0 / TILE) | 0; ty <= ((y1 / TILE) | 0); ty++) {
      for (let tx = (x0 / TILE) | 0; tx <= ((x1 / TILE) | 0); tx++) {
        if (y1 < y0 || x1 < x0) return;
        const t = s.tile(tx, ty);
        const ya = Math.max(y0, ty * TILE), yb = Math.min(y1, ty * TILE + TILE - 1);
        const xa = Math.max(x0, tx * TILE), xb = Math.min(x1, tx * TILE + TILE - 1);
        for (let y = ya; y <= yb; y++) {
          const ry = (y + 0.5 - cy) * inv;
          for (let x = xa; x <= xb; x++) {
            const rx = (x + 0.5 - cx) * inv, d = rx * rx + ry * ry;
            if (d >= 1) continue;
            const height = grain[(y % PAPER) * PAPER + (x % PAPER)];
            let a = flow * Math.min(1, (1 - d) * 2.2);
            if (dry > 0) a *= Math.max(0, Math.min(1, (height - dry) * 4 + 0.5));
            if (a <= 0.004) continue;
            const i = ((y - ty * TILE) * TILE + x - tx * TILE) * 4;
            const ba = t[i + 3] / 255, out = a + ba * (1 - a), w = a / out;
            // La tela modula un poco la luz del color: textura sin un paso aparte.
            const lit = 0.95 + 0.1 * height;
            t[i] += (h.r * lit - t[i]) * w; t[i + 1] += (h.g * lit - t[i + 1]) * w; t[i + 2] += (h.b * lit - t[i + 2]) * w;
            t[i + 3] = out * 255 + 0.5;
          }
        }
      }
    }
  }

  flow() { return null; }
  /** Un toque sin arrastre deja una pincelada corta. */
  finish(): Box[] {
    const t = this.tap;
    if (!t) return [];
    this.lanes = [];
    const box = this.segment(0, { x: t.x - t.size * 0.12, y: t.y }, { x: t.x + t.size * 0.12, y: t.y }, t.size, t.pressure);
    return box ? [box] : [];
  }
  read(x: number, y: number, w: number, h: number, out: Uint8ClampedArray) { this.surface.copy(x, y, w, h, out); }
  reset() { this.surface.reset(); this.lanes = []; }
}
