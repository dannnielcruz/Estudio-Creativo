/**
 * Acuarela: el agua y el pigmento viven en una rejilla más gruesa que la capa. El agua se extiende según el papel,
 * arrastra pigmento, levanta el que aún estaba húmedo y al secar deja el borde más oscuro.
 */
import { heightTile, noiseField } from "../brushEngine";
import { joinBox, Surface, type Box, type ReadPixels, type WetStroke } from "./surface";
import { markBox, wetness } from "./wetMemory";

export interface WaterOptions {
  color: [number, number, number]; opacity: number; mix: number; layer: string;
  /** Versión ligera para equipos lentos: rejilla más gruesa y menos pasadas. */
  light?: boolean;
  now?: () => number;
}

const PAPER = 512;
let soakField: Float32Array | null = null;
/** Manchas anchas del papel: donde absorbe más, el agua llega más lejos y el borde sale irregular. */
const soak = () => (soakField ??= noiseField(PAPER, 23, [16, 32, 64]));
/** Lado de la celda (px de la capa) según el tamaño del pincel. */
export const cellFor = (size: number, light = false): number => (size <= 20 ? 1 : size <= 70 ? 2 : size <= 160 ? 3 : size <= 260 ? 4 : 6) + (light ? 1 : 0);

export class WaterStroke implements WetStroke {
  private surface: Surface;
  private paper = heightTile("wash");
  private k = 0;
  // Rejilla que crece con el trazo (en celdas).
  private gx = 0; private gy = 0; private gw = 0; private gh = 0;
  private water = new Float32Array(0);
  private dens = new Float32Array(0);
  private red = new Float32Array(0); private green = new Float32Array(0); private blue = new Float32Array(0);
  private lifted = new Float32Array(0);
  private active: Box | null = null; // celdas
  private total: Box | null = null; // celdas
  private edge = 2;
  private pass = 0;
  private now: () => number;

  constructor(private width: number, private height: number, source: ReadPixels, private o: WaterOptions) {
    this.surface = new Surface(width, height, source);
    this.now = o.now ?? (() => Date.now());
  }

  private grow(b: Box) {
    if (this.gw && b.x0 >= this.gx && b.y0 >= this.gy && b.x1 < this.gx + this.gw && b.y1 < this.gy + this.gh) return;
    const pad = 48, maxX = Math.ceil(this.width / this.k), maxY = Math.ceil(this.height / this.k);
    const x0 = Math.max(0, Math.min(this.gw ? this.gx : b.x0, b.x0 - pad)), y0 = Math.max(0, Math.min(this.gw ? this.gy : b.y0, b.y0 - pad));
    const x1 = Math.min(maxX, Math.max(this.gw ? this.gx + this.gw : b.x1, b.x1 + pad)), y1 = Math.min(maxY, Math.max(this.gw ? this.gy + this.gh : b.y1, b.y1 + pad));
    const w = x1 - x0, h = y1 - y0;
    const move = (from: Float32Array) => {
      const to = new Float32Array(w * h);
      for (let y = 0; y < this.gh; y++) to.set(from.subarray(y * this.gw, (y + 1) * this.gw), (y + this.gy - y0) * w + this.gx - x0);
      return to;
    };
    this.water = move(this.water); this.dens = move(this.dens); this.red = move(this.red); this.green = move(this.green); this.blue = move(this.blue); this.lifted = move(this.lifted);
    this.gx = x0; this.gy = y0; this.gw = w; this.gh = h;
  }

  private clampCells(b: Box): Box {
    return { x0: Math.max(0, b.x0), y0: Math.max(0, b.y0), x1: Math.min(Math.ceil(this.width / this.k) - 1, b.x1), y1: Math.min(Math.ceil(this.height / this.k) - 1, b.y1) };
  }

  /** Celda mojada: si debajo quedaba pintura húmeda, parte se suelta y se mezcla. */
  private lift(i: number, cx: number, cy: number) {
    if (this.lifted[i]) return;
    const x = Math.min(this.width - 1, (cx + 0.5) * this.k), y = Math.min(this.height - 1, (cy + 0.5) * this.k);
    const wet = wetness(this.o.layer, x, y, this.now());
    if (wet <= 0) return;
    const t = this.surface.tile((x / 128) | 0, (y / 128) | 0), p = (((y | 0) % 128) * 128 + ((x | 0) % 128)) * 4;
    const a = t[p + 3] / 255;
    if (a < 0.03) return;
    const f = 0.65 * wet;
    this.lifted[i] = f;
    const d = -Math.log(1 - Math.min(0.9, a)) / 2.2 * f;
    this.dens[i] += d; this.red[i] += t[p] * d; this.green[i] += t[p + 1] * d; this.blue[i] += t[p + 2] * d;
  }

  private drop(cx: number, cy: number, radius: number, pressure: number) {
    const [r, g, b] = this.o.color;
    const target = this.o.opacity * (0.25 + 0.45 * pressure) * (1.15 - 0.45 * this.o.mix);
    const water = 0.45 + 0.55 * this.o.mix;
    const c = this.clampCells({ x0: Math.floor(cx - radius), y0: Math.floor(cy - radius), x1: Math.ceil(cx + radius), y1: Math.ceil(cy + radius) });
    for (let y = c.y0; y <= c.y1; y++) {
      for (let x = c.x0; x <= c.x1; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.sqrt(dx * dx + dy * dy) / radius;
        if (d >= 1) continue;
        const i = (y - this.gy) * this.gw + x - this.gx;
        this.lift(i, x, y);
        const soft = Math.min(1, (1 - d) * 3);
        this.water[i] += Math.max(0, water * soft - this.water[i]);
        const add = target * soft - this.dens[i];
        if (add > 0) { this.dens[i] += add; this.red[i] += r * add; this.green[i] += g * add; this.blue[i] += b * add; }
        else {
          // Ya había tanto pigmento: el color nuevo se va imponiendo sin oscurecer.
          const k = 0.08 * soft, n = this.dens[i];
          this.red[i] += (r * n - this.red[i]) * k; this.green[i] += (g * n - this.green[i]) * k; this.blue[i] += (b * n - this.blue[i]) * k;
        }
      }
    }
  }

  segment(_lane: number, from: { x: number; y: number }, to: { x: number; y: number }, size: number, pressure: number): Box | null {
    if (!this.k) { this.k = cellFor(size, this.o.light); this.edge = Math.max(2, Math.round((size * 0.07) / this.k)); }
    const k = this.k, radius = Math.max(0.8, size / 2 / k);
    const ax = from.x / k, ay = from.y / k, bx = to.x / k, by = to.y / k;
    const reach = Math.ceil(radius) + 2;
    const box = this.clampCells({ x0: Math.floor(Math.min(ax, bx)) - reach, y0: Math.floor(Math.min(ay, by)) - reach, x1: Math.ceil(Math.max(ax, bx)) + reach, y1: Math.ceil(Math.max(ay, by)) + reach });
    if (box.x1 < box.x0 || box.y1 < box.y0) return null;
    this.grow(box);
    const dist = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(dist / Math.max(1, radius * 0.35)));
    for (let i = 1; i <= n; i++) this.drop(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, radius, pressure);
    this.active = joinBox(this.active, box);
    this.total = joinBox(this.total, box);
    this.spread(box);
    return this.pixels(box);
  }

  /** Una pasada de difusión sobre `box` (celdas): el agua baja hacia donde hay menos y se lleva pigmento. */
  private spread(box: Box) {
    const { water, dens, red, green, blue, gw } = this;
    const x0 = Math.max(box.x0, this.gx + 1), y0 = Math.max(box.y0, this.gy + 1);
    const x1 = Math.min(box.x1, this.gx + this.gw - 2), y1 = Math.min(box.y1, this.gy + this.gh - 2);
    // Con más agua el papel frena menos y la mancha llega más lejos.
    const hold = 0.16 - 0.12 * this.o.mix, field = soak();
    // El sentido del recorrido se alterna: si no, el agua correría más hacia un lado que hacia el otro.
    const back = (this.pass++ & 1) === 1;
    for (let v = y0; v <= y1; v++) {
      const y = back ? y1 - (v - y0) : v;
      for (let u = x0; u <= x1; u++) {
        const x = back ? x1 - (u - x0) : u;
        const i = (y - this.gy) * gw + x - this.gx;
        if (water[i] < 0.05) continue;
        for (let n = 0; n < 2; n++) {
          // Solo derecha y abajo: cada par se trata una vez, en el sentido que toque.
          const j = n ? i + gw : i + 1;
          let a = i, b = j;
          if (water[b] > water[a]) { a = j; b = i; }
          const diff = water[a] - water[b];
          if (diff < 0.01) continue;
          const bx = b === i ? x : x + 1 - n, by = b === i ? y : y + n;
          if (water[b] < 0.02) {
            const s = field[((by * this.k) % PAPER) * PAPER + ((bx * this.k) % PAPER)];
            if (water[a] < hold + Math.max(0, s - 0.3) * 1.3) continue;
            this.lift(b, bx, by);
          }
          const flow = diff * 0.24, f = Math.min(0.3, (flow / water[a]) * 0.8);
          water[a] -= flow; water[b] += flow;
          // El pigmento viaja con el agua y además se iguala entre celdas mojadas (así se funden los colores).
          const mix = 0.2 * this.o.mix;
          const dd = dens[a] * f + (dens[a] - dens[b]) * mix;
          const from = dd > 0 ? a : b, to = dd > 0 ? b : a, part = Math.min(0.3, Math.abs(dd) / (dens[from] || 1));
          const d = dens[from] * part, r = red[from] * part, g = green[from] * part, bl = blue[from] * part;
          dens[from] -= d; red[from] -= r; green[from] -= g; blue[from] -= bl;
          dens[to] += d; red[to] += r; green[to] += g; blue[to] += bl;
        }
        water[i] *= 0.992;
      }
    }
  }

  flow(): Box | null {
    if (!this.active) return null;
    const grown = this.clampCells({ x0: this.active.x0 - 1, y0: this.active.y0 - 1, x1: this.active.x1 + 1, y1: this.active.y1 + 1 });
    this.grow(grown);
    this.spread(grown);
    // La zona activa se encoge poco a poco hacia lo último pintado.
    return this.pixels(grown);
  }

  finish(): Box[] {
    if (!this.total) return [];
    const t = this.total, cells = (t.x1 - t.x0 + 1) * (t.y1 - t.y0 + 1);
    const passes = this.o.light || cells > 60_000 ? 5 : 12;
    const reach = this.clampCells({ x0: t.x0 - passes, y0: t.y0 - passes, x1: t.x1 + passes, y1: t.y1 + passes });
    this.grow(reach);
    for (let i = 0; i < passes; i++) this.spread(reach);
    this.total = reach;
    this.active = null;
    markBox(this.o.layer, this.pixels(reach), (x, y) => this.at(this.dens, x, y) > 0.02, this.now());
    return this.painted(reach);
  }

  /** La zona con pigmento en trozos: en un trazo diagonal largo se rehace solo lo que se tocó, no todo su rectángulo. */
  private painted(c: Box): Box[] {
    const side = Math.max(8, Math.ceil(160 / this.k)), out: Box[] = [];
    for (let y0 = c.y0; y0 <= c.y1; y0 += side) {
      for (let x0 = c.x0; x0 <= c.x1; x0 += side) {
        const x1 = Math.min(c.x1, x0 + side - 1), y1 = Math.min(c.y1, y0 + side - 1);
        let some = false;
        for (let y = y0; y <= y1 && !some; y++)
          for (let x = x0; x <= x1; x++)
            if (this.dens[(y - this.gy) * this.gw + x - this.gx] > 0.004) { some = true; break; }
        if (some) out.push({ x0: x0 * this.k, y0: y0 * this.k, x1: (x1 + 1) * this.k, y1: (y1 + 1) * this.k });
      }
    }
    return out;
  }

  private pixels(c: Box): Box {
    const k = this.k, pad = (this.edge + 1) * k;
    return { x0: c.x0 * k - pad, y0: c.y0 * k - pad, x1: (c.x1 + 1) * k + pad, y1: (c.y1 + 1) * k + pad };
  }

  private at(field: Float32Array, x: number, y: number): number {
    const cx = Math.floor(x / this.k) - this.gx, cy = Math.floor(y / this.k) - this.gy;
    return cx < 0 || cy < 0 || cx >= this.gw || cy >= this.gh ? 0 : field[cy * this.gw + cx];
  }

  /** Fracción de celdas con pigmento alrededor de cada celda de la zona: el borde de la mancha queda por debajo de 1. */
  private inside(cx0: number, cy0: number, w: number, h: number): Float32Array {
    const e = this.edge, W = w + e * 2, H = h + e * 2, sum = new Float32Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) {
      let row = 0;
      const gy = cy0 - e + y - this.gy;
      for (let x = 0; x < W; x++) {
        const gx = cx0 - e + x - this.gx;
        if (gx >= 0 && gy >= 0 && gx < this.gw && gy < this.gh && this.dens[gy * this.gw + gx] > 0.04) row++;
        sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + row;
      }
    }
    const out = new Float32Array(w * h), side = e * 2 + 1, area = side * side;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        out[y * w + x] = (sum[(y + side) * (W + 1) + x + side] - sum[y * (W + 1) + x + side] - sum[(y + side) * (W + 1) + x] + sum[y * (W + 1) + x]) / area;
    return out;
  }

  read(x: number, y: number, w: number, h: number, out: Uint8ClampedArray) {
    this.surface.copy(x, y, w, h, out);
    const k = this.k;
    if (!k || !this.gw) return;
    const cx0 = Math.floor(x / k) - 1, cy0 = Math.floor(y / k) - 1;
    const cw = Math.ceil((x + w) / k) + 2 - cx0, ch = Math.ceil((y + h) / k) + 2 - cy0;
    const inside = this.inside(cx0, cy0, cw, ch);
    // Valores por celda de la zona, con el borde ya oscurecido.
    const n = cw * ch, D = new Float32Array(n), R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), L = new Float32Array(n);
    for (let cy = 0; cy < ch; cy++) {
      const gy = cy0 + cy - this.gy;
      if (gy < 0 || gy >= this.gh) continue;
      for (let cx = 0; cx < cw; cx++) {
        const gx = cx0 + cx - this.gx;
        if (gx < 0 || gx >= this.gw) continue;
        const g = gy * this.gw + gx, i = cy * cw + cx, d = this.dens[g];
        L[i] = this.lifted[g];
        if (d <= 0.001) continue;
        const rim = Math.max(0, 1 - inside[i]);
        D[i] = d * (0.62 + 2.6 * Math.min(0.55, rim));
        R[i] = this.red[g] / d; G[i] = this.green[g] / d; B[i] = this.blue[g] / d;
      }
    }
    // Las celdas vacías toman el color de su vecina para que el borde no se ensucie al interpolar.
    for (let i = 0; i < n; i++) {
      if (D[i]) continue;
      for (const j of [i - 1, i + 1, i - cw, i + cw]) if (j >= 0 && j < n && D[j]) { R[i] = R[j]; G[i] = G[j]; B[i] = B[j]; break; }
    }
    // Un suavizado corto de la densidad redondea el contorno de la mancha.
    const S = k > 1 ? D.slice() : D;
    if (k > 1)
      for (let cy = 1; cy < ch - 1; cy++)
        for (let i = cy * cw + 1, end = cy * cw + cw - 1; i < end; i++) S[i] = (D[i] * 4 + (D[i - 1] + D[i + 1] + D[i - cw] + D[i + cw]) * 2 + D[i - cw - 1] + D[i - cw + 1] + D[i + cw - 1] + D[i + cw + 1]) / 16;
    const paper = this.paper, fine = heightTile("canvas");
    for (let py = 0; py < h; py++) {
      const fy = (y + py + 0.5) / k - 0.5 - cy0, iy = fy | 0, ty = fy - iy;
      for (let px = 0; px < w; px++) {
        // El grano del papel desplaza un poco la muestra: el borde sale irregular y no en escalones de la rejilla.
        const n0 = ((y + py) % PAPER) * PAPER + ((x + px) % PAPER), jitter = k > 1 ? (fine[n0] - 0.5) * 0.7 : 0;
        const fx = Math.max(0, Math.min(cw - 1.001, (x + px + 0.5) / k - 0.5 - cx0 + jitter)), ix = fx | 0, tx = fx - ix;
        const a = iy * cw + ix, b = a + 1, c = a + cw, d = c + 1;
        const wa = (1 - tx) * (1 - ty), wb = tx * (1 - ty), wc = (1 - tx) * ty, wd = tx * ty;
        const dens = S[a] * wa + S[b] * wb + S[c] * wc + S[d] * wd;
        const lift = L[a] * wa + L[b] * wb + L[c] * wc + L[d] * wd;
        if (dens <= 0.004 && !lift) continue;
        const i = (py * w + px) * 4;
        const grain = paper[n0];
        const e = dens * (1.75 + 0.9 * grain);
        // Aproximación rápida de 1 - exp(-e).
        const sa = dens <= 0.004 ? 0 : (e * (1 + 0.5 * e)) / (1 + e + 0.5 * e * e) * 0.96;
        const ba = (out[i + 3] / 255) * (1 - lift);
        const oa = sa + ba * (1 - sa);
        if (oa <= 0) { out[i + 3] = 0; continue; }
        const sr = R[a] * wa + R[b] * wb + R[c] * wc + R[d] * wd;
        const sg = G[a] * wa + G[b] * wb + G[c] * wc + G[d] * wd;
        const sb = B[a] * wa + B[b] * wb + B[c] * wc + B[d] * wd;
        // Veladura: sobre pintura se multiplica; sobre transparente queda el color tal cual.
        const br = out[i], bg = out[i + 1], bb = out[i + 2];
        out[i] = (sa * ((1 - ba) * sr + (ba * sr * br) / 255) + ba * (1 - sa) * br) / oa;
        out[i + 1] = (sa * ((1 - ba) * sg + (ba * sg * bg) / 255) + ba * (1 - sa) * bg) / oa;
        out[i + 2] = (sa * ((1 - ba) * sb + (ba * sb * bb) / 255) + ba * (1 - sa) * bb) / oa;
        out[i + 3] = oa * 255 + 0.5;
      }
    }
  }

  reset() {
    this.surface.reset();
    this.gw = this.gh = 0;
    this.water = new Float32Array(0); this.dens = new Float32Array(0); this.red = new Float32Array(0); this.green = new Float32Array(0); this.blue = new Float32Array(0); this.lifted = new Float32Array(0);
    this.active = this.total = null;
  }
}
