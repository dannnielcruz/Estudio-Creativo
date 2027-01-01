import { hasLocalEffect, localMask, type LocalAdjust, BAND_HUES, BAND_WIDTH, applyColorOps, hasColorOps, buildChannelLuts, computeHistogram, developImageData, isNeutral, downscaleDeep, type Deep, type Adjustments, type Histogram } from "@estudio/document";

/**
 * Motor de revelado en WebGL. Procesa una imagen con los ajustes (misma matemática que
 * `developPixel` del paquete de documento) y entrega un canvas 2D con el resultado.
 * Si el equipo no tiene WebGL, usa el respaldo en CPU (sin claridad ni nitidez).
 */

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex;
uniform sampler2D uLut;
uniform vec2 uTexel;
uniform float uRadius;
uniform float uExposure, uContrast, uHighlights, uShadows, uWhites, uBlacks;
uniform float uTemp, uTint, uVibrance, uSaturation, uClarity, uSharpen, uVignette;
uniform float uDehaze, uTexture, uGrain, uDenoise, uShH, uShS, uHiH, uHiS;
uniform float uLensK, uLensCa, uLensVig;
uniform float uHasHsl;
uniform vec3 uHsl[8];
uniform float uBandHue[8];

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 toLin(vec3 c){ c = max(c, 0.0); return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c){ c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float lum(vec3 c){ return dot(c, LUMA); }

vec3 rgb2hsl(vec3 c){
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  float l = (mx + mn) * 0.5, d = mx - mn;
  if (d < 1e-6) return vec3(0.0, 0.0, l);
  float s = d / (1.0 - abs(2.0 * l - 1.0) + 1e-6);
  float h;
  if (mx == c.r) h = mod((c.g - c.b) / d, 6.0);
  else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
  else h = (c.r - c.g) / d + 4.0;
  h *= 60.0; if (h < 0.0) h += 360.0;
  return vec3(h, clamp(s, 0.0, 1.0), l);
}
vec3 hsl2rgb(vec3 hsl){
  float c = (1.0 - abs(2.0 * hsl.z - 1.0)) * hsl.y;
  float hp = mod(mod(hsl.x, 360.0) + 360.0, 360.0) / 60.0;
  float x = c * (1.0 - abs(mod(hp, 2.0) - 1.0));
  float m = hsl.z - c * 0.5;
  vec3 r;
  if (hp < 1.0) r = vec3(c, x, 0.0); else if (hp < 2.0) r = vec3(x, c, 0.0);
  else if (hp < 3.0) r = vec3(0.0, c, x); else if (hp < 4.0) r = vec3(0.0, x, c);
  else if (hp < 5.0) r = vec3(x, 0.0, c); else r = vec3(c, 0.0, x);
  return r + m;
}
float hueDist(float a, float b){ float d = mod(abs(a - b), 360.0); return d > 180.0 ? 360.0 - d : d; }
vec3 lutAt(vec3 c){
  c = clamp(c, 0.0, 1.0);
  float r = texture2D(uLut, vec2((c.r * 255.0 + 0.5) / 256.0, 0.5)).r;
  float g = texture2D(uLut, vec2((c.g * 255.0 + 0.5) / 256.0, 0.5)).g;
  float b = texture2D(uLut, vec2((c.b * 255.0 + 0.5) / 256.0, 0.5)).b;
  return vec3(r, g, b);
}
vec3 blur3(vec2 uv, float k){
  vec3 s = vec3(0.0);
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) s += texture2D(uTex, uv + vec2(float(i), float(j)) * uTexel * k).rgb;
  return s / 9.0;
}

vec3 denoise3(vec2 uv, vec3 c0, float dn){
  float sg = 0.03 + dn * 0.2, k = 1.0 + dn * 1.5;
  vec3 s = vec3(0.0); float ws = 0.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec3 p = texture2D(uTex, uv + vec2(float(i), float(j)) * uTexel * k).rgb;
    vec3 dc = p - c0; float w = exp(-dot(dc, dc) / (2.0 * sg * sg));
    s += p * w; ws += w;
  }
  return mix(c0, s / ws, clamp(dn * 1.2, 0.0, 1.0));
}
float hash21(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main(){
  // corrección de lente: de dónde leer (misma fórmula que lensSource del paquete de documento)
  vec2 dl = vUv - 0.5; float lr2 = dot(dl, dl) / 0.5;
  float lf = (1.0 + uLensK * lr2) / (1.0 + uLensK);
  vec2 uv = 0.5 + dl * lf;
  float lca = uLensCa * sqrt(lr2);
  vec4 src4 = texture2D(uTex, uv);
  if (uLensCa != 0.0) { src4.r = texture2D(uTex, 0.5 + dl * lf * (1.0 + lca * 4.0)).r; src4.b = texture2D(uTex, 0.5 + dl * lf * (1.0 - lca * 4.0)).b; }
  vec3 src = uDenoise > 0.0 ? denoise3(uv, src4.rgb, uDenoise / 100.0) : src4.rgb;
  float gain = pow(2.0, uExposure) * (1.0 + uLensVig * 1.2 * lr2 * lr2), tk = uTemp / 100.0, nk = uTint / 100.0;
  vec3 lin = toLin(src) * gain * vec3(1.0 + 0.3 * tk, 1.0 - 0.2 * nk, 1.0 - 0.3 * tk);
  vec3 c = clamp(toSrgb(clamp(lin, 0.0, 16.0)), 0.0, 1.0);
  // niveles
  float b0 = -uBlacks / 100.0 * 0.12, w0 = 1.0 - uWhites / 100.0 * 0.12, span = max(0.05, w0 - b0);
  c = clamp((c - b0) / span, 0.0, 1.0);
  // sombras / altas luces
  float L0 = clamp(lum(c), 0.0, 1.0);
  c = clamp(c + (uShadows / 100.0) * 0.25 * (1.0 - L0) * (1.0 - L0) + (uHighlights / 100.0) * 0.25 * L0 * L0, 0.0, 1.0);
  // contraste
  float k = uContrast / 100.0, f = k >= 0.0 ? 1.0 + k : 1.0 + k * 0.9;
  c = clamp((c - 0.5) * f + 0.5, 0.0, 1.0);
  // neblina
  if (uDehaze != 0.0) {
    float dk = min(c.r, min(c.g, c.b)), A = 0.85;
    float t = uDehaze > 0.0 ? max(0.35, 1.0 - (uDehaze / 100.0) * 0.55 * dk) : 1.0 + (uDehaze / 100.0) * 0.4;
    c = uDehaze > 0.0 ? (c - A * (1.0 - t)) / t : c * t + A * (1.0 - t);
    c = clamp(c, 0.0, 1.0);
  }
  // curvas
  c = lutAt(c);
  // HSL por color
  if (uHasHsl > 0.5) {
    vec3 hsl = rgb2hsl(c);
    float dh = 0.0, ds = 0.0, dl = 0.0;
    for (int i = 0; i < 8; i++) {
      float w = clamp(1.0 - hueDist(hsl.x, uBandHue[i]) / ${BAND_WIDTH.toFixed(1)}, 0.0, 1.0) * smoothstep(0.0, 0.12, hsl.y);
      dh += w * (uHsl[i].x / 100.0) * 30.0; ds += w * (uHsl[i].y / 100.0); dl += w * (uHsl[i].z / 100.0) * 0.25;
    }
    hsl.x += dh; hsl.y = clamp(hsl.y * (1.0 + ds), 0.0, 1.0); hsl.z = clamp(hsl.z + dl, 0.0, 1.0);
    c = hsl2rgb(hsl);
  }
  // vibrance y saturación
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  float sat = (mx - mn) / (mx + 1e-5), gray = lum(c);
  c = vec3(gray) + (c - vec3(gray)) * (1.0 + (uVibrance / 100.0) * (1.0 - sat));
  float g2 = lum(c);
  c = clamp(vec3(g2) + (c - vec3(g2)) * (1.0 + uSaturation / 100.0), 0.0, 1.0);
  // nitidez y claridad (detalle local)
  if (uTexture != 0.0) c += (src - blur3(uv, uRadius * 0.6)) * (uTexture / 100.0) * 1.2;
  if (uSharpen > 0.0 || uClarity != 0.0 || uTexture != 0.0) {
    if (uSharpen > 0.0) c += (src - blur3(uv, uRadius)) * (uSharpen / 100.0) * 1.5;
    if (uClarity != 0.0) {
      float mid = 1.0 - pow(2.0 * clamp(lum(c), 0.0, 1.0) - 1.0, 2.0);
      c += (src - blur3(uv, uRadius * 4.0)) * (uClarity / 100.0) * 0.8 * mid;
    }
    c = clamp(c, 0.0, 1.0);
  }
  // graduación de color
  if (uShS > 0.0 || uHiS > 0.0) {
    float Ls = clamp(lum(c), 0.0, 1.0);
    vec3 ts = hsl2rgb(vec3(uShH, 1.0, 0.5)), th = hsl2rgb(vec3(uHiH, 1.0, 0.5));
    c += (ts - lum(ts)) * (uShS / 100.0) * (1.0 - Ls) * (1.0 - Ls) * 0.5;
    c += (th - lum(th)) * (uHiS / 100.0) * Ls * Ls * 0.5;
    c = clamp(c, 0.0, 1.0);
  }
  // grano
  if (uGrain > 0.0) c = clamp(c + (hash21(vUv) - 0.5) * (uGrain / 100.0) * 0.35, 0.0, 1.0);
  // viñeta
  if (uVignette != 0.0) {
    vec2 d = (vUv - 0.5) * 2.0;
    float dd = length(d) / 1.41421356;
    float m = pow(smoothstep(0.35, 1.0, dd), 1.5), v = uVignette / 100.0;
    if (v < 0.0) c *= 1.0 + v * m; else c += (1.0 - c) * v * m * 0.7;
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), src4.a);
}`;

interface Gpu {
  canvas: HTMLCanvasElement; gl: WebGLRenderingContext; prog: WebGLProgram; lut: WebGLTexture;
  u: Record<string, WebGLUniformLocation | null>; maxTex: number;
  cache: Map<CanvasImageSource, { tex: WebGLTexture; w: number; h: number }>;
}
let gpu: Gpu | null | undefined;

function init(): Gpu | null {
  if (gpu !== undefined) return gpu;
  gpu = null;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const gl = canvas.getContext("webgl", { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false, alpha: true }) as WebGLRenderingContext | null;
    if (!gl) return null;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? "link");
    gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "aPos"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const names = ["uTex", "uLut", "uTexel", "uRadius", "uExposure", "uContrast", "uHighlights", "uShadows", "uWhites", "uBlacks", "uTemp", "uTint",
      "uVibrance", "uSaturation", "uClarity", "uSharpen", "uVignette", "uDehaze", "uTexture", "uGrain", "uDenoise", "uShH", "uShS", "uHiH", "uHiS", "uLensK", "uLensCa", "uLensVig", "uHasHsl", "uHsl", "uBandHue"];
    const u: Record<string, WebGLUniformLocation | null> = {};
    for (const n of names) u[n] = gl.getUniformLocation(prog, n);
    const lut = gl.createTexture()!;
    gpu = { canvas, gl, prog, lut, u, maxTex: Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number), cache: new Map() };
  } catch (e) {
    console.warn("WebGL no disponible, se usa el respaldo en CPU", e);
    gpu = null;
  }
  return gpu;
}

export const hasWebGL = () => !!init();

function setTex(gl: WebGLRenderingContext, t: WebGLTexture, unit: number) {
  gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

function sourceTexture(g: Gpu, src: HTMLCanvasElement, fresh: boolean) {
  const { gl } = g;
  let e = g.cache.get(src);
  if (e && !fresh && e.w === src.width && e.h === src.height) { g.cache.delete(src); g.cache.set(src, e); return e; }
  if (!e) {
    e = { tex: gl.createTexture()!, w: src.width, h: src.height };
    g.cache.set(src, e);
    while (g.cache.size > 3) { const k = g.cache.keys().next().value!; gl.deleteTexture(g.cache.get(k)!.tex); g.cache.delete(k); }
  }
  e.w = src.width; e.h = src.height;
  setTex(gl, e.tex, 0);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  return e;
}

// ---------- Origen de 16 bits ----------

/** 0..65535 → número de media precisión (0..1), de una vez para todos los valores posibles. */
let halfLut: Uint16Array | null = null;
function halfTable(): Uint16Array {
  if (halfLut) return halfLut;
  const f = new Float32Array(1), u = new Uint32Array(f.buffer);
  halfLut = new Uint16Array(65536);
  for (let i = 1; i < 65536; i++) {
    f[0] = i / 65535;
    const x = u[0], exp = ((x >>> 23) & 255) - 112, man = x & 0x7fffff;
    halfLut[i] = exp <= 0 ? (man | 0x800000) >> (14 - exp) : (exp << 10) + ((man + 0x1000) >> 13);
  }
  return halfLut;
}

const deepTextures = new WeakMap<Deep, Map<number, { tex: WebGLTexture; w: number; h: number }>>();
/** Se recuerda el mapa de texturas y no la foto, para no retenerla en memoria. */
let lastDeep: { tex: WebGLTexture; sizes: Map<number, unknown>; size: number }[] = [];
/** Sube la foto de 16 bits a la GPU reducida a `size`; null si el equipo no admite texturas de media precisión. */
function deepTexture(g: Gpu, deep: Deep, size: number) {
  const { gl } = g;
  const half = gl.getExtension("OES_texture_half_float");
  if (!half || !gl.getExtension("OES_texture_half_float_linear")) return null;
  const sizes = deepTextures.get(deep) ?? new Map<number, { tex: WebGLTexture; w: number; h: number }>();
  deepTextures.set(deep, sizes);
  const hit = sizes.get(size);
  if (hit) return hit;
  const small = downscaleDeep(deep, size), { width: w, height: h } = small, lut = halfTable();
  // Con los renglones de abajo arriba, igual que las texturas de 8 bits (que se suben volteadas).
  const data = new Uint16Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w * 3, o = (h - 1 - y) * w * 3; x < w * 3; x++) data[o + x] = lut[small.data[i + x]];
  const e = { tex: gl.createTexture()!, w, h };
  setTex(gl, e.tex, 0);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
  gl.getError();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, w, h, 0, gl.RGB, half.HALF_FLOAT_OES, data);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  if (gl.getError() !== gl.NO_ERROR) { gl.deleteTexture(e.tex); return null; }
  sizes.set(size, e);
  lastDeep.push({ tex: e.tex, sizes, size });
  while (lastDeep.length > 3) { const old = lastDeep.shift()!; gl.deleteTexture(old.tex); old.sizes.delete(old.size); }
  return e;
}

export interface DevelopOptions {
  /** Lado máximo del resultado (vista previa rápida). */
  maxSize?: number;
  /** Si el origen cambia sin cambiar de objeto (pintura en curso), vuelve a subirlo a la GPU. */
  fresh?: boolean;
  /** La misma imagen con 16 bits: el revelado parte de ella (el resultado en pantalla es de 8). */
  deep?: Deep;
}

/** Revela `src` con `adj` y dibuja el resultado en `target` (se crea si no se pasa). */
export function developInto(target: HTMLCanvasElement, src: HTMLCanvasElement, adj: Adjustments, opts: DevelopOptions = {}): HTMLCanvasElement {
  const g = init();
  const limit = Math.min(opts.maxSize ?? 4096, g?.maxTex ?? 4096);
  const k = Math.min(1, limit / Math.max(src.width, src.height));
  const w = Math.max(1, Math.round(src.width * k)), h = Math.max(1, Math.round(src.height * k));
  if (target.width !== w) target.width = w;
  if (target.height !== h) target.height = h;
  const tctx = target.getContext("2d")!;
  tctx.clearRect(0, 0, w, h);

  if (isNeutral(adj)) { tctx.drawImage(src, 0, 0, w, h); return target; }

  if (!g) { // respaldo CPU
    tctx.drawImage(src, 0, 0, w, h);
    const img = tctx.getImageData(0, 0, w, h);
    developImageData(img.data, w, h, adj);
    tctx.putImageData(img, 0, 0);
    return target;
  }

  const { gl, u } = g;
  // Si hay que reducir, el origen reducido es otro lienzo (no se guarda en caché).
  let source = src, fresh = !!opts.fresh;
  if (k < 1) { source = document.createElement("canvas"); source.width = w; source.height = h; source.getContext("2d")!.drawImage(src, 0, 0, w, h); fresh = true; }
  g.canvas.width = w; g.canvas.height = h;
  gl.viewport(0, 0, w, h);
  gl.useProgram(g.prog);
  const wide = opts.deep ? deepTexture(g, opts.deep, Math.max(w, h)) : null;
  const e = wide ?? sourceTexture(g, source, fresh);
  setTex(gl, e.tex, 0); gl.uniform1i(u.uTex, 0);

  const luts = buildChannelLuts(adj.curves, 256, adj.levels, adj.wheels);
  const bytes = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) { bytes[i * 4] = Math.round(luts.r[i] * 255); bytes[i * 4 + 1] = Math.round(luts.g[i] * 255); bytes[i * 4 + 2] = Math.round(luts.b[i] * 255); bytes[i * 4 + 3] = 255; }
  setTex(gl, g.lut, 1);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
  gl.uniform1i(u.uLut, 1);

  gl.uniform2f(u.uTexel, 1 / w, 1 / h);
  gl.uniform1f(u.uRadius, Math.max(1, Math.max(w, h) / 1500));
  gl.uniform1f(u.uExposure, adj.exposure); gl.uniform1f(u.uContrast, adj.contrast);
  gl.uniform1f(u.uHighlights, adj.highlights); gl.uniform1f(u.uShadows, adj.shadows);
  gl.uniform1f(u.uWhites, adj.whites); gl.uniform1f(u.uBlacks, adj.blacks);
  gl.uniform1f(u.uTemp, adj.temperature); gl.uniform1f(u.uTint, adj.tint);
  gl.uniform1f(u.uVibrance, adj.vibrance); gl.uniform1f(u.uSaturation, adj.saturation);
  gl.uniform1f(u.uClarity, adj.clarity); gl.uniform1f(u.uSharpen, adj.sharpen); gl.uniform1f(u.uVignette, adj.vignette);
  gl.uniform1f(u.uDehaze, adj.dehaze); gl.uniform1f(u.uTexture, adj.texture); gl.uniform1f(u.uGrain, adj.grain); gl.uniform1f(u.uDenoise, adj.denoise);
  gl.uniform1f(u.uShH, adj.toneShadowHue); gl.uniform1f(u.uShS, adj.toneShadowSat); gl.uniform1f(u.uHiH, adj.toneHighHue); gl.uniform1f(u.uHiS, adj.toneHighSat);
  gl.uniform1f(u.uLensK, (adj.lensDistortion / 100) * 0.3); gl.uniform1f(u.uLensCa, (adj.lensCa / 100) * 0.004); gl.uniform1f(u.uLensVig, adj.lensVignette / 100);
  gl.uniform1f(u.uHasHsl, adj.hsl.some((b) => b.h || b.s || b.l) ? 1 : 0);
  gl.uniform3fv(u.uHsl, new Float32Array(adj.hsl.flatMap((b) => [b.h, b.s, b.l])));
  gl.uniform1fv(u.uBandHue, new Float32Array(BAND_HUES));
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  tctx.drawImage(g.canvas, 0, 0);
  if (hasColorOps(adj)) { const img = tctx.getImageData(0, 0, w, h); applyColorOps(img.data, adj); tctx.putImageData(img, 0, 0); }
  if (k < 1 && !wide) { gl.deleteTexture(e.tex); g.cache.delete(source); }
  return target;
}

/** Máscara de un ajuste local como lienzo (alfa = intensidad). */
const autoMasks = new Map<string, HTMLCanvasElement>();
export function maskCanvas(l: LocalAdjust, w: number, h: number): HTMLCanvasElement {
  // la máscara automática no cambia mientras se mueven los ajustes: se guarda la última de cada tamaño
  const key = l.kind === "mask" && l.mask ? `${w}x${h}|${l.invert}|${l.mask.rle}` : null;
  const hit = key ? autoMasks.get(key) : undefined; if (hit) return hit;
  const c = buildMaskCanvas(l, w, h);
  if (key) { autoMasks.set(key, c); while (autoMasks.size > 4) autoMasks.delete(autoMasks.keys().next().value!); }
  return c;
}

function buildMaskCanvas(l: LocalAdjust, w: number, h: number): HTMLCanvasElement {
  const m = localMask(l, w, h); const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d")!; const img = ctx.createImageData(w, h);
  for (let i = 0; i < m.length; i++) img.data[i * 4 + 3] = m[i];
  ctx.putImageData(img, 0, 0); return c;
}

/** Revela con los ajustes globales y después aplica cada ajuste local, limitado por su máscara. */
export function developLayerInto(target: HTMLCanvasElement, src: HTMLCanvasElement, adj: Adjustments, local: LocalAdjust[] | undefined, opts: DevelopOptions = {}): HTMLCanvasElement {
  developInto(target, src, adj, opts);
  if (!hasLocalEffect(local)) return target;
  const w = target.width, h = target.height, tctx = target.getContext("2d")!;
  for (const l of local!) {
    if (!l.enabled || isNeutral(l.adj) || (l.kind === "brush" && !l.strokes.length)) continue;
    const dev = developInto(document.createElement("canvas"), target, l.adj, { fresh: true, maxSize: Math.max(w, h) });
    const dctx = dev.getContext("2d")!; dctx.globalCompositeOperation = "destination-in"; dctx.drawImage(maskCanvas(l, w, h), 0, 0);
    tctx.drawImage(dev, 0, 0);
  }
  return target;
}

export function develop(src: HTMLCanvasElement, adj: Adjustments, opts?: DevelopOptions): HTMLCanvasElement {
  return developInto(document.createElement("canvas"), src, adj, opts);
}

/** Histograma del resultado (se calcula sobre una copia pequeña). */
export function histogramOf(c: HTMLCanvasElement, size = 256): Histogram {
  const k = Math.min(1, size / Math.max(c.width, c.height));
  const t = document.createElement("canvas"); t.width = Math.max(1, Math.round(c.width * k)); t.height = Math.max(1, Math.round(c.height * k));
  const x = t.getContext("2d", { willReadFrequently: true })!; x.drawImage(c, 0, 0, t.width, t.height);
  return computeHistogram(x.getImageData(0, 0, t.width, t.height).data);
}
