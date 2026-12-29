/** Partículas de Motion: la capa es el «molde» y se emiten copias. Todo es determinista: la vista previa y la exportación coinciden. */
export interface Particles {
  /** Partículas por segundo. */
  rate: number;
  /** Segundos que vive cada una. */
  life: number;
  /** Velocidad inicial en px/s, dirección en grados (0 = derecha, −90 = arriba) y abanico. */
  speed: number; angle: number; spread: number;
  /** Aceleración hacia abajo, px/s². */
  gravity: number;
  /** Tamaño al nacer y al morir, en %. */
  startScale: number; endScale: number;
  /** Giro, grados por segundo (cada una hacia un lado al azar). */
  spin: number;
  /** Se desvanecen al final de su vida. */
  fade: boolean;
  /** Zona de emisión en px alrededor de la capa. */
  areaW: number; areaH: number;
  /** Ya estaban cayendo cuando empieza la composición. */
  prewarm: boolean;
}

export const MAX_PARTICLES = 800;
export const PARTICLE_LIMITS = {
  rate: [0.5, 200], life: [0.1, 20], speed: [0, 4000], angle: [-180, 180], spread: [0, 360], gravity: [-4000, 4000],
  startScale: [1, 400], endScale: [0, 400], spin: [0, 1440], areaW: [0, 8000], areaH: [0, 8000],
} as const;

const base: Particles = { rate: 20, life: 2, speed: 300, angle: -90, spread: 40, gravity: 400, startScale: 30, endScale: 10, spin: 0, fade: true, areaW: 0, areaH: 0, prewarm: false };
export const PARTICLE_PRESETS: { id: string; label: string; value: Particles }[] = [
  { id: "chispas", label: "Chispas", value: { ...base, rate: 60, life: 1.2, speed: 500, spread: 70, gravity: 900, startScale: 16, endScale: 2 } },
  { id: "confeti", label: "Confeti", value: { ...base, rate: 40, life: 3, speed: 600, spread: 60, gravity: 600, startScale: 25, endScale: 25, spin: 540, fade: false } },
  { id: "nieve", label: "Nieve", value: { ...base, rate: 30, life: 6, speed: 90, angle: 90, spread: 30, gravity: 10, startScale: 14, endScale: 14, spin: 40, areaW: 1920, prewarm: true } },
  { id: "burbujas", label: "Burbujas", value: { ...base, rate: 10, life: 4, speed: 120, spread: 30, gravity: -30, startScale: 15, endScale: 40, areaW: 200 } },
];

export function sanitizeParticles(raw: unknown): Particles | undefined {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== "object") return undefined;
  const out = { ...base };
  for (const [key, [min, max]] of Object.entries(PARTICLE_LIMITS)) {
    const v = r[key];
    if (typeof v === "number" && Number.isFinite(v)) (out as unknown as Record<string, number>)[key] = Math.min(max, Math.max(min, v));
  }
  out.fade = r.fade !== false; out.prewarm = !!r.prewarm;
  return out;
}

export interface Particle {
  /** Momento en que nació (para seguir a un emisor que se mueve). */
  birth: number;
  dx: number; dy: number; rotation: number; scale: number; opacity: number;
}

const rand = (i: number, k: number, seed: number) => { const s = Math.sin(i * 127.1 + k * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s); };

/** Partículas vivas en el instante `t`, de la más vieja a la más nueva. */
export function particlesAt(p: Particles, t: number, seed: number): Particle[] {
  const now = p.prewarm ? t + p.life * 1.3 : t;
  const last = Math.floor(now * p.rate), first = Math.max(0, Math.ceil((now - p.life * 1.3) * p.rate), last - MAX_PARTICLES + 1);
  const out: Particle[] = [];
  for (let i = first; i <= last; i++) {
    const born = i / p.rate, age = now - born;
    const life = p.life * (0.7 + 0.6 * rand(i, 1, seed));
    if (age < 0 || age > life) continue;
    const a = ((p.angle + (rand(i, 2, seed) - 0.5) * p.spread) * Math.PI) / 180;
    const v = p.speed * (0.7 + 0.6 * rand(i, 3, seed)), u = age / life;
    out.push({
      birth: born - (now - t),
      dx: (rand(i, 4, seed) - 0.5) * p.areaW + Math.cos(a) * v * age,
      dy: (rand(i, 5, seed) - 0.5) * p.areaH + Math.sin(a) * v * age + (p.gravity * age * age) / 2,
      rotation: (rand(i, 6, seed) < 0.5 ? -1 : 1) * p.spin * age + (p.spin ? rand(i, 7, seed) * 360 : 0),
      scale: (p.startScale + (p.endScale - p.startScale) * u) / 100,
      opacity: p.fade ? Math.min(1, (1 - u) * 2) : 1,
    });
  }
  return out;
}
