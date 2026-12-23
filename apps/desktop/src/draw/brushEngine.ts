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
      g.globalCompositeOperation = "destination-out";
      const dot = Math.max(1, Math.round(px / 28));
      for (let y = 0; y < px; y += dot) for (let x = 0; x < px; x += dot) if (rnd() < 0.55) g.fillRect(x, y, dot, dot);
      g.globalCompositeOperation = "source-over";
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
  const img = tipImage(s.tip, Math.min(256, Math.max(2, Math.ceil(s.size))), s.hard, s.color);
  const turn = (s.angle * Math.PI) / 180 + (s.tip === "grain" ? rnd() * Math.PI * 2 : 0);
  if (!turn) { ctx.drawImage(img, x - s.size / 2, y - s.size / 2, s.size, s.size); return; }
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.drawImage(img, -s.size / 2, -s.size / 2, s.size, s.size); ctx.restore();
}

const patterns = new Map<BrushTexture, HTMLCanvasElement>();
const TILE = 128;

/** Baldosa de la textura: solo importa su transparencia, que deja pasar más o menos pintura. */
export function textureTile(kind: Exclude<BrushTexture, "none">): HTMLCanvasElement {
  const hit = patterns.get(kind);
  if (hit) return hit;
  const c = canvas(TILE, TILE), g = c.getContext("2d")!, img = g.createImageData(TILE, TILE), rnd = random(kind.length * 31);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const n = rnd();
      const a = kind === "paper" ? 0.55 + 0.45 * n : kind === "canvas" ? 0.45 + 0.3 * ((x % 4 < 2 ? 1 : 0) + (y % 4 < 2 ? 1 : 0)) * (0.7 + 0.3 * n) : n < 0.35 ? 0.05 : 0.6 + 0.4 * n;
      img.data[(y * TILE + x) * 4 + 3] = Math.round(255 * Math.min(1, a));
    }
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
