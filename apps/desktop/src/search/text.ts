/** Normaliza: minúsculas, sin acentos ni signos. */
export const norm = (s: string): string =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9ñ+\s]/g, " ").replace(/\s+/g, " ").trim();

export const tokens = (s: string): string[] => norm(s).split(" ").filter(Boolean);

/** Raíz ligera (español + inglés): quita plurales y terminaciones comunes para que "filtros" ≈ "filtro", "cropping" ≈ "crop". */
export function stem(w: string): string {
  if (w.length <= 3) return w;
  const rules: [RegExp, string][] = [
    [/(aciones|acion)$/, "a"], [/(amiento|imiento)s?$/, ""], [/(ando|iendo|ing)$/, ""], [/(ados|adas|ado|ada|ido|ida|idos|idas|ed)$/, ""],
    [/(ar|er|ir)$/, ""], [/(es|s)$/, ""],
  ];
  for (const [re, to] of rules) { const r = w.replace(re, to); if (r !== w && r.length >= 3) return r; }
  return w;
}

/** Distancia de Damerau-Levenshtein con tope (devuelve max+1 si lo supera). */
export function editDistance(a: string, b: string, max: number): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const m = a.length, n = b.length;
  let prev2: number[] = [], prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i]; let min = i;
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v; if (v < min) min = v;
    }
    if (min > max) return max + 1;
    prev2 = prev; prev = cur;
  }
  return prev[n];
}

const STOP = new Set(("el la los las un una unos unas de del al a en y o u que para por con sin se me mi mis te tu es son lo le les su sus como cual quiero quisiera necesito puedo hay hacer hago poner pongo ver mas muy este esta esto ese esa eso donde the a an of to in on for with and or i my me want need how do can make get is it this that where").split(" "));

/** Palabras de la consulta sin las vacías ("hacer más grande la foto" → "grande foto"). Si todo era vacío, se conserva. */
export function queryTokens(s: string): string[] {
  const t = tokens(s); const k = t.filter((w) => !STOP.has(w));
  return k.length ? k : t;
}
