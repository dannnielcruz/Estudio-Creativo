import type { Adjustments } from "./types";

/**
 * Sugerencia de corrección de lente según la focal equivalente en 35 mm. No es un perfil de lente
 * (no se incluyen perfiles de fabricantes): es un punto de partida que la persona afina con los controles.
 */
export function suggestLens(focal35: number | undefined | null): Pick<Adjustments, "lensDistortion" | "lensVignette" | "lensCa"> {
  const f = Number(focal35);
  if (!Number.isFinite(f) || f <= 0) return { lensDistortion: 0, lensVignette: 0, lensCa: 0 };
  if (f <= 20) return { lensDistortion: 30, lensVignette: 35, lensCa: 20 };
  if (f <= 28) return { lensDistortion: 18, lensVignette: 25, lensCa: 12 };
  if (f <= 40) return { lensDistortion: 6, lensVignette: 15, lensCa: 6 };
  if (f <= 85) return { lensDistortion: -2, lensVignette: 8, lensCa: 0 };
  return { lensDistortion: -4, lensVignette: 5, lensCa: 0 };
}
