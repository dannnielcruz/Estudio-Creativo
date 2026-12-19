import { clipRemapped, clipSourceTime, type VClip } from "@estudio/document";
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

const keyOf = (c: VClip) => [c.mediaId, c.in, c.duration, c.speed ?? 1, c.reverse ? 1 : 0, JSON.stringify(c.curve ?? null)].join("|");

/**
 * Sonido en la vista previa de los clips que no se pueden reproducir con el elemento de video (al revés o con curva):
 * se prepara el audio ya remapeado y se reproduce con un nodo de WebAudio sincronizado con el cabezal.
 */
export class RemapAudio {
  private decoded = new Map<string, AudioBuffer | null | "pending">();
  private built = new Map<string, { key: string; buf: AudioBuffer | "pending" | null }>();
  private live = new Map<string, { key: string; src: AudioBufferSourceNode; gain: GainNode }>();
  constructor(private ctx: () => AudioContext | null) {}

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
    void this.decode(ctx, c.mediaId!).then((src) => {
      const cur = this.built.get(c.id); if (!cur || cur.key !== key) return;
      this.built.set(c.id, { key, buf: src ? resampleClipAudio((ch, len, r) => ctx.createBuffer(ch, len, r), src, c, ctx.sampleRate) : null });
    });
    return "pending" as const;
  }

  stopAll() { for (const [, l] of this.live) { try { l.src.stop(); } catch { /* ya parado */ } l.src.disconnect(); l.gain.disconnect(); } this.live.clear(); }

  /** Un paso de reproducción hacia adelante en `t`: arranca, ajusta o detiene el sonido de los clips remapeados. */
  sync(t: number, audible: { track: { muted: boolean }; clip: VClip; gain: number }[], rate: number) {
    const ctx = this.ctx(); if (!ctx) return;
    const now = new Set<string>();
    for (const a of audible) {
      if (!clipRemapped(a.clip)) continue;
      const b = this.prepare(ctx, a.clip); if (!b || b === "pending") continue;
      now.add(a.clip.id);
      let l = this.live.get(a.clip.id); const key = keyOf(a.clip);
      if (l && l.key !== key) { try { l.src.stop(); } catch { /* */ } l.src.disconnect(); l.gain.disconnect(); this.live.delete(a.clip.id); l = undefined; }
      if (!l) {
        const src = ctx.createBufferSource(); src.buffer = b; src.playbackRate.value = rate;
        const gain = ctx.createGain(); gain.gain.value = a.gain; src.connect(gain).connect(ctx.destination);
        src.start(0, Math.max(0, Math.min(b.duration - 0.001, t - a.clip.start)));
        l = { key, src, gain }; this.live.set(a.clip.id, l);
      }
      l.gain.gain.setTargetAtTime(a.gain, ctx.currentTime, 0.015);
    }
    for (const [id, l] of this.live) if (!now.has(id)) { try { l.src.stop(); } catch { /* */ } l.src.disconnect(); l.gain.disconnect(); this.live.delete(id); }
  }
}
