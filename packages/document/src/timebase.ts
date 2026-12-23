/**
 * Fotogramas por segundo. Los de televisión (23,976 / 29,97 / 59,94) son fracciones exactas n×1000/1001;
 * el documento guarda el cociente y aquí se recupera la fracción, para que la exportación y el código de tiempo
 * no acumulen error en clips largos.
 */
export const NTSC_23976 = 24000 / 1001;
export const NTSC_2997 = 30000 / 1001;
export const NTSC_5994 = 60000 / 1001;

/** Valores que se ofrecen en Video (Motion añade 12 y 15). */
export const VIDEO_FPS: number[] = [NTSC_23976, 24, 25, NTSC_2997, 30, 50, NTSC_5994, 60];

/** Fracción exacta { num, den } de un valor de fps. Lo que no es NTSC se redondea al entero. */
export function fpsRational(fps: number): { num: number; den: number } {
  for (const base of [24, 30, 60]) if (Math.abs(fps - (base * 1000) / 1001) < 0.005) return { num: base * 1000, den: 1001 };
  return { num: Math.max(1, Math.round(fps) || 30), den: 1 };
}
export const normalizeFps = (fps: number, max = 240) => {
  const r = fpsRational(Math.min(max, fps));
  return r.num / r.den;
};
export const isNtsc = (fps: number) => fpsRational(fps).den === 1001;
/** Base entera del código de tiempo: 23,976 → 24, 29,97 → 30, 59,94 → 60. */
export const nominalFps = (fps: number) => (isNtsc(fps) ? fpsRational(fps).num / 1000 : fpsRational(fps).num);
export const fpsLabel = (fps: number) => (isNtsc(fps) ? (Math.round(normalizeFps(fps) * 1000) / 1000).toLocaleString("es", { maximumFractionDigits: nominalFps(fps) === 24 ? 3 : 2 }) : String(Math.round(fps)));
/** Instante (s) del fotograma `i`, calculado desde la fracción (sin sumar duraciones). */
export const frameTime = (i: number, fps: number) => { const { num, den } = fpsRational(fps); return (i * den) / num; };
export const frameCountFor = (seconds: number, fps: number) => { const { num, den } = fpsRational(fps); return Math.max(1, Math.round((seconds * num) / den)); };

/**
 * Código de tiempo. En 29,97 y 59,94 usa «drop frame» (SMPTE: se saltan 2 o 4 números por minuto, salvo cada décimo)
 * para que coincida con el reloj, y separa los fotogramas con «;». El resto cuenta todos los números.
 */
export function formatTimecode(t: number, fps: number): string {
  const { num, den } = fpsRational(fps);
  const base = nominalFps(fps);
  let n = Math.max(0, Math.round((t * num) / den));
  const drop = den === 1001 && base !== 24;
  if (drop) {
    const d = base / 15; // 2 en 29,97, 4 en 59,94
    const perMin = base * 60 - d, per10 = base * 600 - d * 9;
    const tens = Math.floor(n / per10), rest = n % per10;
    n += d * 9 * tens + (rest >= base * 60 ? d * (1 + Math.floor((rest - base * 60) / perMin)) : 0);
  }
  const f = n % base, s = Math.floor(n / base), m = Math.floor(s / 60), h = Math.floor(m / 60);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${h ? p(h) + ":" : ""}${p(m % 60)}:${p(s % 60)}${drop ? ";" : ":"}${p(f)}`;
}
