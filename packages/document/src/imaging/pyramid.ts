/** Pirámides de imagen para mezclar exposiciones y unir panoramas sin costuras visibles. */
export interface Plane { w: number; h: number; d: Float32Array }
export const plane = (w: number, h: number): Plane => ({ w, h, d: new Float32Array(w * h) });

/** Suaviza con [1 4 6 4 1]/16 y deja un píxel de cada dos. */
export function down(p: Plane, out = plane((p.w + 1) >> 1, (p.h + 1) >> 1), tmp = new Float32Array(out.w * p.h)): Plane {
  const { w, h, d } = p, nw = out.w, nh = out.h;
  for (let y = 0; y < h; y++) {
    const r = y * w;
    for (let x = 0; x < nw; x++) {
      const c = x * 2, a = c >= 2 ? c - 2 : 0, b = c >= 1 ? c - 1 : 0, e = c + 1 < w ? c + 1 : w - 1, f = c + 2 < w ? c + 2 : w - 1;
      tmp[y * nw + x] = (d[r + a] + 4 * d[r + b] + 6 * d[r + c] + 4 * d[r + e] + d[r + f]) / 16;
    }
  }
  for (let y = 0; y < nh; y++) {
    const c = y * 2;
    const a = (c >= 2 ? c - 2 : 0) * nw, b = (c >= 1 ? c - 1 : 0) * nw, m = c * nw, e = (c + 1 < h ? c + 1 : h - 1) * nw, f = (c + 2 < h ? c + 2 : h - 1) * nw;
    for (let x = 0; x < nw; x++) out.d[y * nw + x] = (tmp[a + x] + 4 * tmp[b + x] + 6 * tmp[m + x] + 4 * tmp[e + x] + tmp[f + x]) / 16;
  }
  return out;
}

/** Amplía (interpolando) a `w`×`h`. */
export function up(p: Plane, w: number, h: number, out = plane(w, h)): Plane {
  for (let y = 0; y < h; y++) {
    const fy = y / 2, y0 = Math.min(p.h - 1, fy | 0), y1 = Math.min(p.h - 1, y0 + (y & 1)), r0 = y0 * p.w, r1 = y1 * p.w;
    for (let x = 0; x < w; x++) {
      const x0 = Math.min(p.w - 1, x >> 1), x1 = Math.min(p.w - 1, x0 + (x & 1));
      out.d[y * w + x] = (p.d[r0 + x0] + p.d[r0 + x1] + p.d[r1 + x0] + p.d[r1 + x1]) / 4;
    }
  }
  return out;
}

export function gaussianPyramid(p: Plane, levels: number): Plane[] {
  const out = [p];
  for (let i = 1; i < levels; i++) out.push(down(out[i - 1]));
  return out;
}

/** Detalle de cada escala; el último nivel es la imagen pequeña. */
export function laplacianPyramid(p: Plane, levels: number): Plane[] {
  const g = gaussianPyramid(p, levels);
  for (let i = 0; i < levels - 1; i++) {
    const big = up(g[i + 1], g[i].w, g[i].h), d = i === 0 ? plane(g[0].w, g[0].h) : g[i];
    for (let k = 0; k < d.d.length; k++) d.d[k] = g[i].d[k] - big.d[k];
    g[i] = d;
  }
  return g;
}

export function collapse(levels: Plane[]): Plane {
  let cur = levels[levels.length - 1];
  for (let i = levels.length - 2; i >= 0; i--) {
    const big = up(cur, levels[i].w, levels[i].h);
    for (let k = 0; k < big.d.length; k++) big.d[k] += levels[i].d[k];
    cur = big;
  }
  return cur;
}

/** Niveles que admite una imagen sin que el último baje de unos 8 px. */
export const levelsFor = (w: number, h: number, max = 16) => Math.max(1, Math.min(max, Math.floor(Math.log2(Math.min(w, h) / 8)) + 1));

/**
 * Pirámides sobre los mismos bloques de memoria, para repetir la mezcla sin dejar basura: en fotos grandes
 * cada plano son decenas de MB y el equipo se llena antes de que el navegador los recoja.
 */
export function pyramidScratch(w: number, h: number, levels: number) {
  const sizes = [[w, h]];
  for (let i = 1; i < levels; i++) sizes.push([(sizes[i - 1][0] + 1) >> 1, (sizes[i - 1][1] + 1) >> 1]);
  const small = () => sizes.slice(1).map(([a, b]) => plane(a, b));
  const tmp = new Float32Array(((w + 1) >> 1) * h),
    big = new Float32Array(w * h),
    detail = small(),
    mask = small();
  const gaussian = (p: Plane, into: Plane[]) => {
    const out = [p];
    for (let i = 1; i < levels; i++) out.push(down(out[i - 1], into[i - 1], tmp.subarray(0, sizes[i][0] * out[i - 1].h)));
    return out;
  };
  return {
    sizes,
    /** Pirámide de la máscara; `p` queda como primer nivel. */
    mask: (p: Plane) => gaussian(p, mask),
    /** Suma a `acc` el detalle de cada escala de `p` pesado por `m`. Modifica `p`. */
    accumulate(acc: Plane[], p: Plane, m: Plane[]) {
      const g = gaussian(p, detail);
      for (let l = 0; l < levels; l++) {
        const [a, b] = sizes[l],
          out = acc[l].d,
          weight = m[l].d,
          v = g[l].d;
        if (l < levels - 1) {
          const wide = up(g[l + 1], a, b, { w: a, h: b, d: big.subarray(0, a * b) }).d;
          for (let k = 0; k < out.length; k++) out[k] += (v[k] - wide[k]) * weight[k];
        } else for (let k = 0; k < out.length; k++) out[k] += v[k] * weight[k];
      }
    },
  };
}
