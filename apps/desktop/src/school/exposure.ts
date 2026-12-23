/** Modelo simple del triángulo de exposición para el simulador: todo relativo a f/5.6, 1/125 s, ISO 400. */
export const APERTURES = [1.8, 2.8, 4, 5.6, 8, 11, 16];
export const SHUTTERS = [1 / 1000, 1 / 500, 1 / 250, 1 / 125, 1 / 60, 1 / 30, 1 / 15, 1 / 4];
export const ISOS = [100, 200, 400, 800, 1600, 3200, 6400];
export const BASE = { aperture: 5.6, shutter: 1 / 125, iso: 400 };

export interface Shot {
  /** Pasos de luz frente a la base: +1 = el doble de luz. */
  ev: number;
  /** Desenfoque del fondo en px de la escena (320 de ancho). */
  bgBlur: number;
  /** Largo de la estela del objeto en movimiento, en px. */
  trail: number;
  /** Opacidad del ruido, 0 a 1. */
  noise: number;
  verdict: string;
}

export function shot(aperture: number, shutter: number, iso: number): Shot {
  const ev = 2 * Math.log2(BASE.aperture / aperture) + Math.log2(shutter / BASE.shutter) + Math.log2(iso / BASE.iso);
  const rounded = Math.round(ev * 10) / 10 || 0;
  return {
    ev: rounded,
    bgBlur: Math.max(0, 14 / aperture - 1),
    trail: Math.max(0, shutter * 480 - 2),
    noise: Math.min(0.55, Math.max(0, Math.log2(iso / 200) * 0.11)),
    verdict:
      rounded > 1 ? "Sobreexpuesta: se pierden las luces." : rounded < -1 ? "Subexpuesta: se pierden las sombras." : "Bien expuesta.",
  };
}

export const shutterLabel = (s: number) => `1/${Math.round(1 / s)} s`;
