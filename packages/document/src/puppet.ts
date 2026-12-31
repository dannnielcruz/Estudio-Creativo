/**
 * Deformación de marioneta: chinchetas que se arrastran. Mínimos cuadrados móviles rígidos (Schaefer y otros, 2006):
 * cada punto sigue a las chinchetas cercanas con un giro y un desplazamiento, sin estirarse.
 */
export interface PuppetPin { x: number; y: number; tx: number; ty: number }

export const MAX_PINS = 32;

/** ¿Alguna chincheta se movió de donde se puso? */
export const pinsMoved = (pins: PuppetPin[]) => pins.some((p) => Math.hypot(p.tx - p.x, p.ty - p.y) > 0.05);

/** Lleva un punto del original a su sitio deformado. */
export function puppetFunction(pins: PuppetPin[]): (x: number, y: number) => [number, number] {
  if (!pins.length) return (x, y) => [x, y];
  const w = new Float64Array(pins.length);
  return (x, y) => {
    let sum = 0, px = 0, py = 0, qx = 0, qy = 0;
    for (let i = 0; i < pins.length; i++) {
      const p = pins[i], d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
      if (d < 1e-8) return [p.tx, p.ty];
      w[i] = 1 / (d * d);
      sum += w[i]; px += w[i] * p.x; py += w[i] * p.y; qx += w[i] * p.tx; qy += w[i] * p.ty;
    }
    px /= sum; py /= sum; qx /= sum; qy /= sum;
    // Giro que mejor lleva las chinchetas a su destino, visto desde este punto.
    let c = 0, s = 0;
    for (let i = 0; i < pins.length; i++) {
      const p = pins[i], ax = p.x - px, ay = p.y - py, bx = p.tx - qx, by = p.ty - qy;
      c += w[i] * (ax * bx + ay * by); s += w[i] * (ax * by - ay * bx);
    }
    const n = Math.hypot(c, s);
    if (n < 1e-12) { c = 1; s = 0; } else { c /= n; s /= n; }
    const dx = x - px, dy = y - py;
    return [qx + c * dx - s * dy, qy + s * dx + c * dy];
  };
}
