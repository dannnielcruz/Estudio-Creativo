/** Puntas y texturas de pincel. Cada punta se dibuja una vez y se sella como imagen, para no frenar el trazo. */
type BuiltInTip = "round" | "square" | "flat" | "bristle" | "grain" | "leaf" | "splat";
/** `abr:…` = punta importada de Photoshop. */
export type BrushTip = BuiltInTip | `abr:${string}`;
export type BrushTexture = "none" | "paper" | "canvas" | "chalk" | "wash" | "charcoal";

export const TIP_NAMES: Record<BuiltInTip, string> = { round: "Redonda", square: "Cinta", flat: "Plana", bristle: "Cerdas", grain: "Grano", leaf: "Hoja", splat: "Gota" };
export const TEXTURE_NAMES: Record<BrushTexture, string> = { none: "Sin textura", paper: "Papel", canvas: "Lienzo", chalk: "Tiza", wash: "Aguada", charcoal: "Carbón" };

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

const custom = new Map<string, HTMLCanvasElement>();
/** Registra (o quita) la imagen de una punta importada; solo importa su transparencia. */
export function setCustomTip(tip: BrushTip, image: HTMLCanvasElement | null) {
  if (image) custom.set(tip, image); else custom.delete(tip);
  cache.clear();
}

/** Imagen de la punta a `px` píxeles de lado, del color pedido. */
export function tipImage(tip: BrushTip, px: number, hard: number, color: string, variant = 0): HTMLCanvasElement {
  const key = `${tip}|${px}|${hard}|${color}|${variant}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const c = canvas(px, px), g = c.getContext("2d")!, r = px / 2, rnd = random(7 + variant * 13);
  g.fillStyle = color;
  const own = custom.get(tip);
  if (own) {
    g.imageSmoothingQuality = "high"; g.drawImage(own, 0, 0, px, px);
    g.globalCompositeOperation = "source-in"; g.fillRect(0, 0, px, px);
  } else if (tip === "square") g.fillRect(0, 0, px, px);
  else if (tip === "leaf") {
    // Hoja con punta y nervio, apuntando a la derecha.
    g.beginPath(); g.moveTo(0, r); g.quadraticCurveTo(r * 0.9, r - r * 0.95, px, r); g.quadraticCurveTo(r * 0.9, r + r * 0.95, 0, r); g.fill();
    g.globalCompositeOperation = "destination-out"; g.lineWidth = Math.max(0.6, px * 0.035);
    g.beginPath(); g.moveTo(px * 0.12, r); g.quadraticCurveTo(r, r * 0.92, px * 0.82, r); g.stroke();
    g.globalCompositeOperation = "source-over";
  } else if (tip === "splat") {
    // Gota irregular: el radio cambia alrededor y a veces suelta una salpicadura.
    // Contorno redondeado con ondas suaves: sin esquinas a ningún tamaño.
    const k = [2, 3, 5].map((f) => ({ f, amp: (0.05 + rnd() * 0.08) * (f === 5 ? 0.5 : 1), ph: rnd() * Math.PI * 2 }));
    g.beginPath();
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2, rr = r * (0.72 + k.reduce((t, w) => t + Math.sin(a * w.f + w.ph) * w.amp, 0));
      g.lineTo(r + Math.cos(a) * rr, r + Math.sin(a) * rr);
    }
    g.fill();
  }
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
      // Motas suaves a la resolución de la punta.
      const img = g.getImageData(0, 0, px, px), field = noiseField(px, 11, [Math.max(3, Math.round(px / 3)), Math.max(4, Math.round(px / 2))]);
      for (let i = 0; i < field.length; i++) img.data[i * 4 + 3] *= smooth(0.36, 0.68, field[i]);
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
  // Con mucha dispersión, muchas pequeñas y pocas grandes; las hojas, de tamaños parecidos.
  const size = s.tip === "leaf" ? s.size * (0.5 + 0.7 * rnd()) : s.scatter >= 50 ? s.size * (0.08 + 0.92 * rnd() ** 4) : s.size;
  const variant = s.tip === "splat" ? Math.floor(rnd() * 6) : 0;
  const img = tipImage(s.tip, Math.min(256, Math.max(2, Math.ceil(size))), s.hard, s.color, variant);
  const free = s.tip === "grain" || s.tip === "leaf" || s.tip === "splat";
  const turn = (s.angle * Math.PI) / 180 + (free ? rnd() * Math.PI * 2 : 0);
  if (!turn) { ctx.drawImage(img, x - size / 2, y - size / 2, size, size); return; }
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.drawImage(img, -size / 2, -size / 2, size, size); ctx.restore();
}

const TILE = 512;
const heights = new Map<BrushTexture, Float32Array>();

/** Relieve del soporte, repartido por igual entre 0 y 1: así la presión decide qué parte se cubre. */
export function heightTile(kind: Exclude<BrushTexture, "none">): Float32Array {
  const hit = heights.get(kind);
  if (hit) return hit;
  const cells = kind === "paper" ? [150, 256, 360, 40] : kind === "canvas" ? [96, 192, 256, 32] : kind === "chalk" ? [140, 230, 320, 56] : kind === "charcoal" ? [100, 180, 280, 24] : [24, 64, 128];
  const field = noiseField(TILE, kind.length * 7, cells);
  const order = Array.from(field.keys()).sort((a, b) => field[a] - field[b]);
  const out = new Float32Array(field.length);
  order.forEach((at, rank) => (out[at] = rank / (field.length - 1)));
  heights.set(kind, out);
  return out;
}

/** Cuánta pintura queda (0..1) donde el trazo cubre `s` y el soporte tiene la altura `h`. */
export function grainAlpha(kind: BrushTexture, s: number, h: number): number {
  if (kind === "none" || s <= 0) return s;
  if (kind === "canvas") return s * (0.82 + 0.18 * smooth(0.2, 0.8, h));
  if (kind === "wash") return s * (0.93 + 0.07 * h);
  // Grafito (papel): grano fino y gris, nunca negro pleno.
  if (kind === "paper") return Math.min(0.78, s * 0.8) * (0.55 + 0.45 * smooth(0.7 - s * 0.7, 1.15 - s * 0.7, h));
  // Tiza: opaca, pero el papel asoma aun apretando a fondo.
  if (kind === "chalk") { const lo = Math.max(0.12, 0.8 - s * 0.8); return Math.min(1, s * 1.6) * smooth(lo, lo + 0.22, h); }
  // Carboncillo (ceniza): oscuro y de borde difuso.
  const t = 1 - s * 1.3;
  return Math.min(1, s * 1.2) * (0.35 + 0.65 * smooth(t - 0.4, t + 0.4, h));
}

/** Aplica la textura a `ctx`, que representa la zona de la capa que empieza en (ox, oy): el grano no se mueve entre trozos. */
export function applyTexture(ctx: CanvasRenderingContext2D, kind: BrushTexture, ox: number, oy: number) {
  if (kind === "none") return;
  const { width: w, height: h } = ctx.canvas, tile = heightTile(kind), img = ctx.getImageData(0, 0, w, h), d = img.data;
  const x0 = Math.floor(ox), y0 = Math.floor(oy);
  for (let y = 0; y < h; y++) {
    const row = ((((y + y0) % TILE) + TILE) % TILE) * TILE;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4 + 3;
      if (d[i]) d[i] = Math.round(255 * grainAlpha(kind, d[i] / 255, tile[row + ((((x + x0) % TILE) + TILE) % TILE)]));
    }
  }
  ctx.putImageData(img, 0, 0);
}

/** Aguada: el interior se aclara y queda un borde algo más oscuro, como la pintura al secar. */
export function wetEdge(ctx: CanvasRenderingContext2D, edge: number) {
  const { width: w, height: h } = ctx.canvas;
  const inner = canvas(w, h), g = inner.getContext("2d")!;
  g.drawImage(ctx.canvas, 0, 0);
  g.globalCompositeOperation = "destination-in";
  for (const [dx, dy] of [[edge, 0], [-edge, 0], [0, edge], [0, -edge]]) g.drawImage(ctx.canvas, dx, dy);
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.globalAlpha = 0.34;
  ctx.drawImage(inner, 0, 0);
  ctx.restore();
}

export interface Edge { x: number; y: number; nx: number; ny: number }
export interface Bristle { at: number; width: number; alpha: number; dry: number; every: number }

/** Las cerdas de un pincel: repartidas a lo ancho, cada una con su grosor, su carga y su ritmo de quedarse seca. */
export function bristles(count = 24): Bristle[] {
  const rnd = random(5);
  return Array.from({ length: count }, (_, i) => ({ at: (i + rnd() * 0.8) / count - 0.5, width: 0.016 + rnd() * 0.036, alpha: 0.6 + rnd() * 0.4, dry: rnd() * Math.PI * 2, every: 25 + rnd() * 90 }));
}
const BRISTLES = bristles();

/** Carga de una cerda (0..1) a `run` píxeles del inicio: baja poco a poco hasta quedarse seca. */
export function bristleLoad(b: Bristle, run: number, flow: number): number {
  const wave = Math.sin(run / b.every + b.dry) + Math.sin(run / (b.every * 0.37) + b.dry * 3) * 0.5;
  return Math.min(1, Math.max(0, (0.55 + flow * 0.6 - Math.abs(b.at) - wave) / 0.6));
}

/** Tramo continuo entre dos cantos (cinta) o dos abanicos de cerdas: sin escalones en las curvas. */
export function sweep(ctx: CanvasRenderingContext2D, tip: "square" | "bristle", a: Edge, z: Edge, sizeA: number, sizeZ: number, color: string, flow: number, run = 0) {
  const p = (e: Edge, k: number, size: number): [number, number] => [e.x + e.nx * k * size, e.y + e.ny * k * size];
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = color;
  if (tip === "square") {
    ctx.globalAlpha = flow;
    // Cada tramo pisa un poco al anterior para que no se vea la costura.
    const [x0, y0] = [a.x - a.ny * 0.8, a.y + a.nx * 0.8], from = { x: x0, y: y0, nx: a.nx, ny: a.ny };
    ctx.beginPath();
    ctx.moveTo(...p(from, 0.5, sizeA)); ctx.lineTo(...p(z, 0.5, sizeZ)); ctx.lineTo(...p(z, -0.5, sizeZ)); ctx.lineTo(...p(from, -0.5, sizeA));
    ctx.closePath(); ctx.fill();
  } else {
    ctx.lineCap = "butt";
    for (const b of BRISTLES) {
      // Las cerdas de los bordes se secan antes; al apretar, todas pintan más.
      // Al secarse y al volver a cargar, la cerda se afina y se desvanece en vez de cortarse.
      const load = bristleLoad(b, run, flow);
      if (load <= 0) continue;
      ctx.globalAlpha = b.alpha * flow * (0.25 + 0.75 * load);
      ctx.lineWidth = Math.max(0.5, b.width * sizeZ * (0.2 + 0.8 * load));
      ctx.beginPath(); ctx.moveTo(...p(a, b.at, sizeA)); ctx.lineTo(...p(z, b.at, sizeZ)); ctx.stroke();
    }
  }
  ctx.restore();
}
