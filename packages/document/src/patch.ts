/**
 * Parche: copia sobre la zona elegida la textura de otra zona (desplazada `dx, dy`) y ajusta su color y
 * su luz para que case con el borde (mezcla de Poisson resuelta por relajación).
 * `cover` devuelve 0..1 por píxel; `box` es la caja de la zona. Modifica `data` en sitio.
 */
export function patchHeal(
  data: Uint8ClampedArray, width: number, height: number,
  box: { x: number; y: number; width: number; height: number },
  cover: (x: number, y: number) => number, dx: number, dy: number,
  /** De dónde se copia la textura; por defecto, la propia imagen antes de parchear. */
  source?: Uint8ClampedArray,
): void {
  const x0 = Math.max(0, Math.floor(box.x) - 1), y0 = Math.max(0, Math.floor(box.y) - 1);
  const x1 = Math.min(width, Math.ceil(box.x + box.width) + 1), y1 = Math.min(height, Math.ceil(box.y + box.height) + 1);
  const w = x1 - x0, h = y1 - y0;
  if (w <= 0 || h <= 0) return;
  const orig = new Uint8ClampedArray(data);
  const from = source ?? orig;
  const ox = Math.round(dx), oy = Math.round(dy);
  const at = (x: number, y: number) => (Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))) * 4;
  const inside = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) inside[y * w + x] = cover(x0 + x, y0 + y) > 0 ? 1 : 0;
  const omega = 2 / (1 + Math.PI / Math.max(3, Math.min(w, h)));
  const rounds = Math.min(400, 2 * Math.max(w, h) + 20);
  for (let c = 0; c < 4; c++) {
    const diff = new Float32Array(w * h);
    let sum = 0, count = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (inside[y * w + x]) continue;
      const v = orig[at(x0 + x, y0 + y) + c] - from[at(x0 + x + ox, y0 + y + oy) + c];
      diff[y * w + x] = v; sum += v; count++;
    }
    const mean = count ? sum / count : 0;
    for (let i = 0; i < diff.length; i++) if (inside[i]) diff[i] = mean;
    for (let n = 0; n < rounds; n++) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!inside[i]) continue;
        let s = 0, k = 0;
        if (x > 0) { s += diff[i - 1]; k++; }
        if (x < w - 1) { s += diff[i + 1]; k++; }
        if (y > 0) { s += diff[i - w]; k++; }
        if (y < h - 1) { s += diff[i + w]; k++; }
        if (k) diff[i] += omega * (s / k - diff[i]);
      }
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!inside[y * w + x]) continue;
      const i = at(x0 + x, y0 + y) + c, t = cover(x0 + x, y0 + y);
      const healed = from[at(x0 + x + ox, y0 + y + oy) + c] + diff[y * w + x];
      data[i] = orig[i] + (Math.max(0, Math.min(255, healed)) - orig[i]) * t;
    }
  }
}
