/**
 * Mezclador de Video (ADR 0126): cada pista tiene su canal (volumen y balance) y todos pasan por la salida general.
 * La vista previa y la exportación arman el mismo grafo, así suenan igual.
 */
import { masterMix, trackMix, type VTrack, type VideoProject } from "@estudio/document";

interface Channel { input: GainNode; left: GainNode; right: GainNode; meter: AnalyserNode[] | null }

export class MixGraph {
  private tracks = new Map<string, Channel>();
  private master: Channel;
  private buf = new Float32Array(1024);

  constructor(private ctx: BaseAudioContext, private meters = false) {
    this.master = this.channel(ctx.destination);
  }

  private channel(out: AudioNode): Channel {
    const input = this.ctx.createGain();
    // Siempre estéreo: con el balance al centro la señal pasa tal cual.
    input.channelCount = 2; input.channelCountMode = "explicit";
    // Balance: baja el lado contrario sin mover un canal al otro (así no sube el nivel ni satura).
    const split = this.ctx.createChannelSplitter(2), merge = this.ctx.createChannelMerger(2);
    const left = this.ctx.createGain(), right = this.ctx.createGain();
    input.connect(split); split.connect(left, 0); split.connect(right, 1);
    left.connect(merge, 0, 0); right.connect(merge, 0, 1); merge.connect(out);
    let meter: AnalyserNode[] | null = null;
    if (this.meters && "createAnalyser" in this.ctx) {
      meter = [left, right].map((side) => { const a = this.ctx.createAnalyser(); a.fftSize = 1024; side.connect(a); return a; });
    }
    return { input, left, right, meter };
  }

  private set(c: Channel, gain: number, pan: number, at: number | null) {
    const values: [AudioParam, number][] = [[c.input.gain, gain], [c.left.gain, Math.min(1, 1 - pan)], [c.right.gain, Math.min(1, 1 + pan)]];
    for (const [param, value] of values) if (at === null) param.value = value; else param.setTargetAtTime(value, at, 0.015);
  }

  /** Entrada del canal de una pista; las pistas de una secuencia suenan por canales propios que heredan de la de arriba. */
  input(v: VideoProject, track: VTrack): AudioNode {
    let c = this.tracks.get(track.id);
    if (!c) {
      c = this.channel(this.master.input); this.tracks.set(track.id, c);
      const m = trackMix(v, track); this.set(c, m.gain, m.pan, null);
      this.apply(v, false);
    }
    return c.input;
  }

  /** Pone los valores del proyecto. `live` suaviza el cambio para que no haga clic. */
  update(v: VideoProject, tracks: VTrack[], live = true) {
    const at = live ? this.ctx.currentTime : null;
    for (const t of tracks) { const c = this.tracks.get(t.id); if (c) { const m = trackMix(v, t); this.set(c, m.gain, m.pan, at); } }
    this.apply(v, live);
  }

  private apply(v: VideoProject, live: boolean) {
    const m = masterMix(v); this.set(this.master, m.gain, m.pan, live ? this.ctx.currentTime : null);
  }

  private peak(c: Channel | undefined): [number, number] {
    if (!c?.meter) return [0, 0];
    return c.meter.map((a) => {
      a.getFloatTimeDomainData(this.buf as Float32Array<ArrayBuffer>);
      let m = 0; for (let i = 0; i < this.buf.length; i++) m = Math.max(m, Math.abs(this.buf[i]));
      return m;
    }) as [number, number];
  }

  /** Picos recientes izquierda y derecha de una pista (suma sus canales de secuencias) o, sin id, de la salida. */
  level(trackId?: string, children: string[] = []): [number, number] {
    if (trackId === undefined) return this.peak(this.master);
    let l = 0, r = 0;
    for (const id of [trackId, ...children]) { const p = this.peak(this.tracks.get(id)); l = Math.max(l, p[0]); r = Math.max(r, p[1]); }
    return [l, r];
  }
}
