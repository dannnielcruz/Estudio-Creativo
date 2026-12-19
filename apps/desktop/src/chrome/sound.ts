import { useAppearance } from "../appearanceStore";

/** Sonidos sutiles sintetizados (sin archivos). Apagados por defecto: se activan en Apariencia. */
export type SoundId = "switch" | "save" | "export" | "drop" | "pop";

let ctx: AudioContext | null = null;
const NOTES: Record<SoundId, { f: number[]; d: number; v: number; type: OscillatorType }> = {
  switch: { f: [520, 700], d: 0.09, v: 0.035, type: "sine" },
  save: { f: [660, 990], d: 0.14, v: 0.04, type: "sine" },
  export: { f: [440, 660, 880], d: 0.12, v: 0.04, type: "triangle" },
  drop: { f: [300, 220], d: 0.08, v: 0.04, type: "sine" },
  pop: { f: [800], d: 0.05, v: 0.025, type: "sine" },
};

export function play(id: SoundId) {
  if (!useAppearance.getState().sounds) return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
    const n = NOTES[id];
    const t0 = ctx.currentTime;
    n.f.forEach((f, i) => {
      const o = ctx!.createOscillator(), g = ctx!.createGain();
      o.type = n.type; o.frequency.value = f;
      const t = t0 + i * n.d * 0.7;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(n.v, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + n.d);
      o.connect(g).connect(ctx!.destination);
      o.start(t); o.stop(t + n.d + 0.02);
    });
  } catch { /* sin audio */ }
}
