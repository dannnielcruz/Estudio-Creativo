/**
 * Perfil ICC CMYK sintético (v2, lut8) solo para pruebas: modelo de tintas simple, sin valor de imprenta.
 * Sirve para comprobar que la app carga el perfil, convierte con LittleCMS y lo incrusta en el TIFF.
 */
const f2lab = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const lin = (u: number) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
  const R = lin(r),
    G = lin(g),
    B = lin(b);
  const X = (0.4360747 * R + 0.3850649 * G + 0.1430804 * B) / 0.9642,
    Y = 0.2225045 * R + 0.7168786 * G + 0.0606169 * B,
    Z = (0.0139322 * R + 0.0971045 * G + 0.7141733 * B) / 0.8249;
  const fx = f2lab(X),
    fy = f2lab(Y),
    fz = f2lab(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
function labToRgb(L: number, a: number, b: number): [number, number, number] {
  const fy = (L + 16) / 116,
    fx = fy + a / 500,
    fz = fy - b / 200;
  const inv = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
  const X = inv(fx) * 0.9642,
    Y = inv(fy),
    Z = inv(fz) * 0.8249;
  const R = 3.1338561 * X - 1.6168667 * Y - 0.4906146 * Z,
    G = -0.9787684 * X + 1.9161415 * Y + 0.033454 * Z,
    B = 0.0719453 * X - 0.2289914 * Y + 1.4052427 * Z;
  const gam = (u: number) => {
    const c = Math.min(1, Math.max(0, u));
    return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  };
  return [gam(R), gam(G), gam(B)];
}
const inkRgb = (c: number, m: number, y: number, k: number): [number, number, number] => {
  const ch = (v: number) => (1 - Math.min(1, v * 0.85)) * (1 - Math.min(1, k * 0.92));
  return [ch(c), ch(m), ch(y)];
};
const enc = (L: number, a: number, b: number) => [
  Math.round(Math.min(255, Math.max(0, (L * 255) / 100))),
  Math.round(Math.min(255, Math.max(0, a + 128))),
  Math.round(Math.min(255, Math.max(0, b + 128))),
];

function lut8(inCh: number, outCh: number, grid: number, clut: number[]): number[] {
  const out: number[] = [0x6d, 0x66, 0x74, 0x31, 0, 0, 0, 0, inCh, outCh, grid, 0];
  const id = [0x00, 0x01, 0x00, 0x00, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  // matriz 3×3 identidad en s15Fixed16
  const m = [1, 0, 0, 0, 1, 0, 0, 0, 1].flatMap((v) => [0, v, 0, 0]);
  out.push(...m);
  for (let c = 0; c < inCh; c++) for (let i = 0; i < 256; i++) out.push(i);
  out.push(...clut);
  for (let c = 0; c < outCh; c++) for (let i = 0; i < 256; i++) out.push(i);
  void id;
  return out;
}

export function syntheticCmykIcc(): Uint8Array {
  // A2B0: CMYK → Lab (malla 5)
  const G1 = 5,
    a2b: number[] = [];
  for (let c = 0; c < G1; c++)
    for (let m = 0; m < G1; m++)
      for (let y = 0; y < G1; y++)
        for (let k = 0; k < G1; k++) {
          const [r, g, b] = inkRgb(c / (G1 - 1), m / (G1 - 1), y / (G1 - 1), k / (G1 - 1));
          a2b.push(...enc(...rgbToLab(r, g, b)));
        }
  // B2A0: Lab → CMYK (malla 9, separación con sustitución de gris)
  const G2 = 9,
    b2a: number[] = [];
  for (let i = 0; i < G2; i++)
    for (let j = 0; j < G2; j++)
      for (let l = 0; l < G2; l++) {
        const [r, g, b] = labToRgb((i * 100) / (G2 - 1), -128 + (j * 255) / (G2 - 1), -128 + (l * 255) / (G2 - 1));
        const k = 1 - Math.max(r, g, b),
          d = 1 - k || 1;
        b2a.push(...[(1 - r - k) / d, (1 - g - k) / d, (1 - b - k) / d, k].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)));
      }
  const text = (s: string) => {
    const a = Array.from(new TextEncoder().encode(s));
    return [0x64, 0x65, 0x73, 0x63, 0, 0, 0, 0, 0, 0, 0, a.length + 1, ...a, 0, ...new Array(78).fill(0)];
  };
  const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const s15 = (v: number) => be32(Math.round(v * 65536) >>> 0);
  const pad4 = (a: number[]) => {
    while (a.length % 4) a.push(0);
    return a;
  };
  const tags: [string, number[]][] = [
    ["A2B0", pad4(lut8(4, 3, G1, a2b))],
    ["B2A0", pad4(lut8(3, 4, G2, b2a))],
    ["cprt", pad4([0x74, 0x65, 0x78, 0x74, 0, 0, 0, 0, ...Array.from(new TextEncoder().encode("Sintético de prueba")), 0])],
    ["desc", pad4(text("Estudio prueba CMYK"))],
    ["wtpt", [0x58, 0x59, 0x5a, 0x20, 0, 0, 0, 0, ...s15(0.9642), ...s15(1), ...s15(0.8249)]],
  ];
  const tableLen = 4 + tags.length * 12;
  let off = 128 + tableLen;
  const table: number[] = [...be32(tags.length)];
  const body: number[] = [];
  for (const [sig, data] of tags) {
    table.push(...Array.from(new TextEncoder().encode(sig)), ...be32(off), ...be32(data.length));
    body.push(...data);
    off += data.length;
  }
  const size = 128 + tableLen + body.length;
  const head = new Array(128).fill(0);
  head.splice(0, 4, ...be32(size));
  head.splice(8, 4, 0x02, 0x40, 0, 0);
  head.splice(12, 4, ...Array.from(new TextEncoder().encode("prtr")));
  head.splice(16, 4, ...Array.from(new TextEncoder().encode("CMYK")));
  head.splice(20, 4, ...Array.from(new TextEncoder().encode("Lab ")));
  head.splice(24, 12, 0x07, 0xe8, 0, 12, 0, 18, 0, 0, 0, 0, 0, 0);
  head.splice(36, 4, ...Array.from(new TextEncoder().encode("acsp")));
  head.splice(68, 12, ...s15(0.9642), ...s15(1), ...s15(0.8249));
  return new Uint8Array([...head, ...table, ...body]);
}
