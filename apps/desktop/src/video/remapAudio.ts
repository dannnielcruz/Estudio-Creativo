import { clipRemapped, clipSourceTime, clipSpeed, denoiseSteps, type VClip, type VTrack } from "@estudio/document";
import { buildFxChain, fxChains, type FxChain } from "./audioFx";
import { mediaBlob } from "./mediaStore";

/** Audio de un clip invertido o con curva, vuelto a muestrear al tiempo del clip (lo usan la vista previa y la exportación). */
export function resampleClipAudio(make: (channels: number, length: number, rate: number) => AudioBuffer, buf: AudioBuffer, c: VClip, rate: number): AudioBuffer {
  const n = Math.max(1, Math.ceil(c.duration * rate)); const out = make(Math.min(2, buf.numberOfChannels), n, rate);
  for (let ch = 0; ch < out.numberOfChannels; ch++) {
    const from = buf.getChannelData(ch), to = out.getChannelData(ch);
    for (let i = 0; i < n; i++) {
      const pos = clipSourceTime(c, c.start + i / rate) * buf.sampleRate; const k = Math.floor(pos); const f = pos - k;
      const last = from.length - 1; const a = from[Math.min(k, last)] ?? 0, b = from[Math.min(k + 1, last)] ?? a; to[i] = a + (b - a) * f;
    }
  }
  return out;
}

const keyOf = (c: VClip) => [c.mediaId, c.in, c.duration, c.speed ?? 1, c.reverse ? 1 : 0, JSON.stringify(c.curve ?? null), c.audioFx?.denoise ?? 0].join("|");

/** El sonido de este clip no lo puede dar el elemento de video: hay que prepararlo aparte. */
export const needsBuffer = (c: VClip) => clipRemapped(c) || !!c.audioFx?.denoise;

/** Copia del audio del medio con el ruido reducido en el tramo que usa el clip (todo, si va al revés o con curva). */
export async function cleanAudio(make: (channels: number, length: number, rate: number) => AudioBuffer, buf: AudioBuffer, c: VClip): Promise<AudioBuffer> {
  const amount = c.audioFx?.denoise; if (!amount) return buf;
  const rate = buf.sampleRate, remapped = clipRemapped(c);
  const from = remapped ? 0 : Math.max(0, Math.floor((c.in - 0.5) * rate));
  const to = remapped ? buf.length : Math.min(buf.length, Math.ceil((c.in + c.duration * clipSpeed(c) + 0.5) * rate));
  const out = make(buf.numberOfChannels, buf.length, rate);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const data = buf.getChannelData(ch), steps = denoiseSteps(data.subarray(from, to), amount);
    let r = steps.next();
    while (!r.done) { await new Promise((res) => setTimeout(res, 0)); r = steps.next(); }
    out.getChannelData(ch).set(data);
    out.getChannelData(ch).set(r.value, from);
  }
  return out;
}

/**
 * Sonido en la vista previa de los clips que no se pueden reproducir con el elemento de video (al revés o con curva):
 * se prepara el audio ya remapeado y se reproduce con un nodo de WebAudio sincronizado con el cabezal.
 */
export class RemapAudio {
  private decoded = new Map<string, AudioBuffer | null | "pending">();
  private built = new Map<string, { key: string; buf: AudioBuffer | "pending" | null }>();
  private live = new Map<string, { key: string; bus: AudioNode; src: AudioBufferSourceNode; gain: GainNode; fx: FxChain }>();
  constructor(private ctx: () => AudioContext | null, private busFor: (track: VTrack) => AudioNode | null) {}

  private async decode(ctx: AudioContext, mediaId: string): Promise<AudioBuffer | null> {
    const have = this.decoded.get(mediaId); if (have && have !== "pending") return have; if (have === "pending") return null;
    this.decoded.set(mediaId, "pending");
    const blob = mediaBlob(mediaId);
    try { const b = blob ? await ctx.decodeAudioData((await blob.arrayBuffer()).slice(0)) : null; this.decoded.set(mediaId, b); return b; } catch { this.decoded.set(mediaId, null); return null; }
  }

  private prepare(ctx: AudioContext, c: VClip) {
    const key = keyOf(c); const e = this.built.get(c.id);
    if (e && e.key === key) return e.buf;
    this.built.set(c.id, { key, buf: "pending" });
    const make = (ch: number, len: number, r: number) => ctx.createBuffer(ch, len, r);
    void this.decode(ctx, c.mediaId!).then(async (src) => {
      const clean = src ? await cleanAudio(make, src, c) : null;
      const cur = this.built.get(c.id); if (!cur || cur.key !== key) return;
      this.built.set(c.id, { key, buf: clean ? resampleClipAudio(make, clean, c, ctx.sampleRate) : null });
    });
    return "pending" as const;
  }

  private stop(id: string) {
    const l = this.live.get(id); if (!l) return;
    try { l.src.stop(); } catch { /* ya parado */ }
    l.src.disconnect(); l.gain.disconnect(); l.fx.output.disconnect(); this.live.delete(id);
  }

  stopAll() { for (const id of [...this.live.keys()]) this.stop(id); }

  /** Un paso de reproducción hacia adelante en `t`: arranca, ajusta o detiene el sonido de los clips remapeados. */
  sync(t: number, audible: { track: VTrack; clip: VClip; gain: number }[], rate: number) {
    const ctx = this.ctx(); if (!ctx) return;
    const now = new Set<string>();
    for (const a of audible) {
      if (!needsBuffer(a.clip)) continue;
      const b = this.prepare(ctx, a.clip); if (!b || b === "pending") continue;
      now.add(a.clip.id);
      let l = this.live.get(a.clip.id); const key = keyOf(a.clip);
      const bus = this.busFor(a.track) ?? ctx.destination;
      if (l && (l.key !== key || l.bus !== bus)) { this.stop(a.clip.id); l = undefined; }
      if (!l) {
        const src = ctx.createBufferSource(); src.buffer = b; src.playbackRate.value = rate;
        const gain = ctx.createGain(); gain.gain.value = a.gain;
        // mismo ecualizador, compresor y balance que los demás clips
        const fx = buildFxChain(ctx); fxChains.set(a.clip.id, fx); src.connect(gain).connect(fx.input); fx.output.connect(bus);
        src.start(0, Math.max(0, Math.min(b.duration - 0.001, t - a.clip.start)));
        l = { key, bus, src, gain, fx }; this.live.set(a.clip.id, l);
      }
      l.fx.update(a.clip.audioFx, ctx.currentTime);
      l.gain.gain.setTargetAtTime(a.gain, ctx.currentTime, 0.015);
    }
    for (const id of [...this.live.keys()]) if (!now.has(id)) this.stop(id);
  }
}
