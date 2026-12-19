import { NEUTRAL_AUDIOFX, compressorParams, type ClipAudioFx } from "@estudio/document";

/** Cadena de audio de un clip: graves (200 Hz), medios (1 kHz), agudos (4 kHz), compresor, balance y medidor. Sirve en vivo y en la exportación. */
export interface FxChain { input: AudioNode; output: AudioNode; update(fx: ClipAudioFx | undefined, at?: number): void; /** Nivel de pico reciente (0..1); solo para el medidor. */ level(): number }

/** Cadenas vivas por clip, para que el inspector dibuje el medidor sin pasar por el motor. */
export const fxChains = new Map<string, FxChain>();

export function buildFxChain(ctx: BaseAudioContext): FxChain {
  const low = ctx.createBiquadFilter(); low.type = "lowshelf"; low.frequency.value = 200;
  const mid = ctx.createBiquadFilter(); mid.type = "peaking"; mid.frequency.value = 1000; mid.Q.value = 0.9;
  const high = ctx.createBiquadFilter(); high.type = "highshelf"; high.frequency.value = 4000;
  const comp = ctx.createDynamicsCompressor();
  const makeup = ctx.createGain();
  const pan = ctx.createStereoPanner();
  low.connect(mid).connect(high).connect(comp).connect(makeup).connect(pan);
  // medidor: solo se crea con un contexto en tiempo real (en la exportación offline no hace falta)
  const an = "createAnalyser" in ctx ? ctx.createAnalyser() : null;
  if (an) { an.fftSize = 512; pan.connect(an); }
  const buf = an ? new Float32Array(an.fftSize) : null;
  return {
    input: low, output: pan,
    update(fx, at = ctx.currentTime) {
      const f = fx ?? NEUTRAL_AUDIOFX, c = compressorParams(f.comp);
      low.gain.setTargetAtTime(f.low, at, 0.015); mid.gain.setTargetAtTime(f.mid, at, 0.015); high.gain.setTargetAtTime(f.high, at, 0.015); pan.pan.setTargetAtTime(f.pan, at, 0.015);
      comp.threshold.setTargetAtTime(f.comp ? c.threshold : 0, at, 0.015); comp.ratio.setTargetAtTime(f.comp ? c.ratio : 1, at, 0.015);
      comp.knee.value = c.knee; comp.attack.value = c.attack; comp.release.value = c.release;
      makeup.gain.setTargetAtTime(Math.pow(10, c.makeupDb / 20), at, 0.015);
    },
    level() {
      if (!an || !buf) return 0;
      an.getFloatTimeDomainData(buf as Float32Array<ArrayBuffer>);
      let m = 0; for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i]));
      return Math.min(1, m);
    },
  };
}
