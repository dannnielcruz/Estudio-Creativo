import { NEUTRAL_AUDIOFX, type ClipAudioFx } from "@estudio/document";

/** Cadena de audio de un clip: graves (200 Hz), medios (1 kHz), agudos (4 kHz) y balance. Sirve en vivo y en la exportación. */
export interface FxChain { input: AudioNode; output: AudioNode; update(fx: ClipAudioFx | undefined, at?: number): void }

export function buildFxChain(ctx: BaseAudioContext): FxChain {
  const low = ctx.createBiquadFilter(); low.type = "lowshelf"; low.frequency.value = 200;
  const mid = ctx.createBiquadFilter(); mid.type = "peaking"; mid.frequency.value = 1000; mid.Q.value = 0.9;
  const high = ctx.createBiquadFilter(); high.type = "highshelf"; high.frequency.value = 4000;
  const pan = ctx.createStereoPanner();
  low.connect(mid).connect(high).connect(pan);
  return {
    input: low, output: pan,
    update(fx, at = ctx.currentTime) {
      const f = fx ?? NEUTRAL_AUDIOFX;
      low.gain.setTargetAtTime(f.low, at, 0.015); mid.gain.setTargetAtTime(f.mid, at, 0.015); high.gain.setTargetAtTime(f.high, at, 0.015); pan.pan.setTargetAtTime(f.pan, at, 0.015);
    },
  };
}
