import { useEffect, useRef } from "react";
import { LEVEL_HOP, findClip, clipSourceTime, formatTimecode, getVideo, clipEnd } from "@estudio/document";
import { useApp } from "../../store";
import { transport } from "../videoStore";
import { applySilences, cancelAuto, closeSilences, proposedCuts, useAuto, type SilenceState } from "./autoStore";

export function AutoDialogs() {
  const job = useAuto((s) => s.job), silence = useAuto((s) => s.silence);
  return (
    <>
      {silence && !job && <SilenceDialog s={silence} />}
      {job && (
        <div className="vid-modal" role="dialog" aria-modal="true" aria-label={job.title}>
          <div className="vid-dialog" data-testid="auto-job">
            <h2>{job.title}</h2>
            <div className="vid-progress"><div style={{ width: `${Math.round(job.progress * 100)}%` }} /><span>{job.progress ? `${Math.round(job.progress * 100)}%` : "Preparando…"}</span></div>
            <p className="vid-help">Todo se calcula en este equipo.</p>
            <div className="vid-dialog-actions"><button className="btn" data-testid="auto-cancel" onClick={cancelAuto}>Cancelar</button></div>
          </div>
        </div>
      )}
    </>
  );
}

/** Volumen del clip con los cortes propuestos marcados encima. */
function Strip({ s, cuts }: { s: SilenceState; cuts: ReturnType<typeof proposedCuts> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current, doc = useApp.getState().doc; if (!c || !doc) return;
    const clip = findClip(getVideo(doc), s.clipId)?.clip; if (!clip) return;
    const ctx = c.getContext("2d")!, w = c.width, h = c.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(220,60,60,.35)";
    cuts.forEach((r, i) => { if (!s.off.includes(i)) ctx.fillRect(((r.start - clip.start) / clip.duration) * w, 0, Math.max(1, ((r.end - r.start) / clip.duration) * w), h); });
    ctx.fillStyle = getComputedStyle(c).color;
    for (let x = 0; x < w; x++) {
      const i = Math.floor(clipSourceTime(clip, Math.min(clipEnd(clip) - 1e-3, clip.start + (clip.duration * x) / w)) / LEVEL_HOP);
      const bar = Math.max(1, ((Math.max(-60, s.levels[i] ?? -60) + 60) / 60) * h);
      ctx.fillRect(x, (h - bar) / 2, 1, bar);
    }
  }, [s, cuts]);
  return <canvas ref={ref} width={520} height={64} className="vid-strip" data-testid="silence-strip" aria-hidden />;
}

function SilenceDialog({ s }: { s: SilenceState }) {
  const doc = useApp((st) => st.doc)!;
  const cuts = proposedCuts(s);
  const fps = getVideo(doc).fps;
  const on = cuts.filter((_, i) => !s.off.includes(i));
  const saved = on.reduce((n, c) => n + c.end - c.start, 0);
  // Al cambiar los ajustes la lista es otra: las casillas vuelven a estar todas marcadas.
  const tune = (o: Partial<SilenceState["options"]>) => useAuto.setState({ silence: { ...s, options: { ...s.options, ...o }, off: [] } });
  const range = (id: string, label: string, value: number, min: number, max: number, step: number, unit: string, set: (n: number) => void) => (
    <label className="opt-line"><span>{label}</span>
      <input type="range" data-testid={id} min={min} max={max} step={step} value={value} onChange={(e) => set(+e.target.value)} />
      <small>{value}{unit}</small></label>
  );
  return (
    <div className="vid-modal" role="dialog" aria-modal="true" aria-label="Quitar silencios" onPointerDown={(e) => { if (e.target === e.currentTarget) closeSilences(); }}>
      <div className="vid-dialog wide" data-testid="silence-dialog">
        <h2>Quitar silencios</h2>
        <Strip s={s} cuts={cuts} />
        {range("silence-threshold", "Se considera silencio bajo", s.options.threshold, -70, -15, 1, " dB", (threshold) => tune({ threshold }))}
        {range("silence-min", "Silencio más corto", s.options.minSilence, 0.2, 3, 0.1, " s", (minSilence) => tune({ minSilence }))}
        {range("silence-pad", "Aire alrededor de la voz", s.options.pad, 0, 0.5, 0.02, " s", (pad) => tune({ pad }))}
        <p data-testid="silence-summary">{cuts.length ? `${on.length} de ${cuts.length} cortes · ${saved.toFixed(1)} s menos` : "No encontré silencios con estos ajustes."}</p>
        <ul className="vid-cuts">
          {cuts.map((c, i) => (
            <li key={i}>
              <label><input type="checkbox" checked={!s.off.includes(i)} data-testid={"silence-cut-" + i}
                onChange={(e) => useAuto.setState({ silence: { ...s, off: e.target.checked ? s.off.filter((x) => x !== i) : [...s.off, i] } })} />
                {formatTimecode(c.start, fps)} – {formatTimecode(c.end, fps)} <small>({(c.end - c.start).toFixed(1)} s)</small></label>
              <button className="link" onClick={() => transport.goto(c.start)}>Ver</button>
            </li>
          ))}
        </ul>
        <label className="opt-line"><span>Mover también títulos y subtítulos</span><input type="checkbox" checked={s.shiftOthers} data-testid="silence-shift" onChange={(e) => useAuto.setState({ silence: { ...s, shiftOthers: e.target.checked } })} /></label>
        <p className="vid-help">La música de las pistas de audio no se corta. Se puede deshacer.</p>
        <div className="vid-dialog-actions">
          <button className="btn" onClick={closeSilences}>Cancelar</button>
          <button className="btn primary" data-testid="silence-apply" disabled={!on.length} onClick={applySilences}>Cortar {on.length}</button>
        </div>
      </div>
    </div>
  );
}
