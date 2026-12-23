/** Puntas y texturas de pincel. Cada punta se dibuja una vez y se sella como imagen, para no frenar el trazo. */
export type BrushTip = "round" | "square" | "flat" | "bristle" | "grain";
export type BrushTexture = "none" | "paper" | "canvas" | "chalk";

export const TIP_NAMES: Record<BrushTip, string> = { round: "Redonda", square: "Cuadrada", flat: "Plana", bristle: "Cerdas", grain: "Grano" };
export const TEXTURE_NAMES: Record<BrushTexture, string> = { none: "Sin textura", paper: "Papel", canvas: "Lienzo", chalk: "Tiza" };

/** Generador pequeño y repetible (mulberry32): el mismo trazo se ve igual cada vez. */
export function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ruido suave que se repite sin costuras cada `size` píxeles: varias escalas sumadas, de 0 a 1. */
export function noiseField(size: number, seed: number, cells: number[]): Float32Array {
  const out = new Float32Array(size * size);
  let total = 0;
  cells.forEach((n, o) => {
    const rnd = random(seed + o * 101), lat = Float32Array.from({ length: n * n }, rnd), weight = 1 / (o + 1);
    total += weight;
    const ease = (t: number) => t * t * (3 - 2 * t);
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * n, y0 = Math.floor(fy) % n, y1 = (y0 + 1) % n, ty = ease(fy - Math.floor(fy));
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * n, x0 = Math.floor(fx) % n, x1 = (x0 + 1) % n, tx = ease(fx - Math.floor(fx));
        const a = lat[y0 * n + x0] + (lat[y0 * n + x1] - lat[y0 * n + x0]) * tx, b = lat[y1 * n + x0] + (lat[y1 * n + x1] - lat[y1 * n + x0]) * tx;
        out[y * size + x] += (a + (b - a) * ty) * weight;
      }
    }
  });
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

const smooth = (lo: number, hi: number, v: number) => { const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };

const canvas = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
const cache = new Map<string, HTMLCanvasElement>();

/** Imagen de la punta a `px` píxeles de lado, del color pedido. */
export function tipImage(tip: BrushTip, px: number, hard: number, color: string): HTMLCanvasElement {
  const key = `${tip}|${px}|${hard}|${color}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = canvas(px, px), g = c.getContext("2d")!, r = px / 2, rnd = random(7);
  g.fillStyle = color;
  if (tip === "square") g.fillRect(0, 0, px, px);
  else if (tip === "flat") { g.beginPath(); g.ellipse(r, r, r, Math.max(0.5, r * 0.22), 0, 0, Math.PI * 2); g.fill(); }
  else if (tip === "bristle") {
    for (let i = 0; i < 28; i++) {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r * 0.9;
      g.beginPath(); g.arc(r + Math.cos(a) * d, r + Math.sin(a) * d, Math.max(0.5, r * (0.05 + rnd() * 0.08)), 0, Math.PI * 2); g.fill();
    }
  } else {
    // Redonda (con borde suave según la dureza) o de grano: la misma forma, con huecos.
    if (hard >= 99) { g.beginPath(); g.arc(r, r, r, 0, Math.PI * 2); g.fill(); }
    else {
      const grad = g.createRadialGradient(r, r, r * (hard / 100), r, r, r);
      grad.addColorStop(0, "#000"); grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad; g.beginPath(); g.arc(r, r, r, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = "source-in"; g.fillStyle = color; g.fillRect(0, 0, px, px); g.globalCompositeOperation = "source-over";
    }
    if (tip === "grain") {
      // Huecos irregulares y de borde suave, como el grafito sobre papel.
      const img = g.getImageData(0, 0, px, px), field = noiseField(px, 11, [Math.max(2, Math.round(px / 3)), Math.max(3, Math.round(px / 2))]);
      for (let i = 0; i < field.length; i++) img.data[i * 4 + 3] *= smooth(0.38, 0.66, field[i]);
      g.putImageData(img, 0, 0);
    }
  }
  if (cache.size > 80) cache.clear();
  cache.set(key, c);
  return c;
}

export interface TipStamp { tip: BrushTip; size: number; hard: number; color: string; angle: number; scatter: number }

/** Sella la punta en (x, y). `seed` fija la dispersión y el giro de cada sello. */
export function stampTip(ctx: CanvasRenderingContext2D, x: number, y: number, s: TipStamp, seed: number) {
  const rnd = random(seed);
  if (s.scatter > 0) {
    const a = rnd() * Math.PI * 2, d = rnd() * (s.scatter / 100) * s.size * 1.5;
    x += Math.cos(a) * d; y += Math.sin(a) * d;
  }
  // Con mucha dispersión, gotas y hojas de tamaños distintos.
  const size = s.scatter >= 50 ? s.size * (0.25 + 0.75 * rnd()) : s.size;
  const img = tipImage(s.tip, Math.min(256, Math.max(2, Math.ceil(size))), s.hard, s.color);
  const turn = (s.angle * Math.PI) / 180 + (s.tip === "grain" || (s.tip === "bristle" && s.scatter >= 50) ? rnd() * Math.PI * 2 : 0);
  if (!turn) { ctx.drawImage(img, x - size / 2, y - size / 2, size, size); return; }
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.drawImage(img, -size / 2, -size / 2, size, size); ctx.restore();
}

const patterns = new Map<BrushTexture, HTMLCanvasElement>();
const TILE = 384;

/** Baldosa de la textura: solo importa su transparencia, que deja pasar más o menos pintura. */
export function textureTile(kind: Exclude<BrushTexture, "none">): HTMLCanvasElement {
  const hit = patterns.get(kind);
  if (hit) return hit;
  const c = canvas(TILE, TILE), g = c.getContext("2d")!, img = g.createImageData(TILE, TILE);
  // Papel: grano fino y parejo. Lienzo: fibras algo más grandes. Tiza: manchas con huecos.
  const fine = noiseField(TILE, 3, kind === "paper" ? [128, 192] : kind === "canvas" ? [96, 192] : [128, 192, 256]);
  const broad = noiseField(TILE, 29, [12, 24]);
  for (let i = 0; i < fine.length; i++) {
    const v = fine[i] * 0.9 + broad[i] * 0.1;
    const a = kind === "paper" ? 0.6 + 0.4 * smooth(0.3, 0.7, v) : kind === "canvas" ? 0.72 + 0.28 * smooth(0.36, 0.64, v) : 0.12 + 0.88 * smooth(0.36, 0.62, v);
    img.data[i * 4 + 3] = Math.round(255 * a);
  }
  g.putImageData(img, 0, 0);
  patterns.set(kind, c);
  return c;
}

/** Aplica la textura a `ctx`, que representa la zona de la capa que empieza en (ox, oy): el grano no se mueve entre trozos. */
export function applyTexture(ctx: CanvasRenderingContext2D, kind: BrushTexture, ox: number, oy: number) {
  if (kind === "none") return;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "destination-in";
  ctx.translate(-ox, -oy);
  ctx.fillStyle = ctx.createPattern(textureTile(kind), "repeat")!;
  ctx.fillRect(ox, oy, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}
