/** Mezclador de Video: volumen, balance, silenciar, solo y medidor por pista y general (ADR 0126). */
import { useEffect, useRef } from "react";
import { getVideo, hasSolo, type VTrack } from "@estudio/document";
import { useApp } from "../store";
import { Icon } from "../components/Icon";
import { endPatch, mixActions, player, useVideo } from "./videoStore";
import "./mixer.css";

const dbText = (gain: number) => (gain <= 0 ? "−∞ dB" : `${gain === 1 ? "0" : (20 * Math.log10(gain) > 0 ? "+" : "") + (20 * Math.log10(gain)).toFixed(1)} dB`);
const panText = (pan: number) => (Math.abs(pan) < 0.005 ? "Centro" : `${Math.round(Math.abs(pan) * 100)} ${pan < 0 ? "I" : "D"}`);

/** Dos barras (izquierda y derecha) que se pintan sin redibujar el resto. La marca roja avisa de saturación. */
function Meter({ id, name }: { id?: string; name: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0; const hold = [0, 0]; let clip = 0;
    const tick = () => {
      const el = ref.current;
      if (el) {
        const now = player.level(id);
        now.forEach((v, i) => {
          hold[i] = Math.max(v, hold[i] * 0.9);
          // De −48 dB a 0 dB.
          const h = hold[i] > 0.004 ? Math.max(0, Math.min(1, 1 + (20 * Math.log10(hold[i])) / 48)) : 0;
          (el.children[i].firstElementChild as HTMLElement).style.height = `${h * 100}%`;
        });
        if (Math.max(...now) >= 0.999) clip = performance.now();
        el.classList.toggle("clipping", clip > 0 && performance.now() - clip < 1500);
        el.dataset.level = Math.max(...hold).toFixed(3);
        el.dataset.left = hold[0].toFixed(3); el.dataset.right = hold[1].toFixed(3);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [id]);
  return <div className="mix-meter" ref={ref} data-testid="mix-meter" role="img" aria-label={`Medidor de ${name}`}><span><i /></span><span><i /></span></div>;
}

interface StripProps {
  id?: string; name: string; volume: number; pan: number; muted: boolean; solo?: boolean; silenced?: boolean;
  onVolume(v: number, live: boolean): void; onPan(v: number, live: boolean): void; onMute(): void; onSolo?(): void;
}

function Strip({ id, name, volume, pan, muted, solo, silenced, onVolume, onPan, onMute, onSolo }: StripProps) {
  const done = (label: string) => () => endPatch(label);
  return (
    <div className={"mix-strip" + (id ? "" : " master") + (silenced ? " silenced" : "")} data-testid={id ? "mix-strip" : "mix-master"} data-strip={name} role="group" aria-label={name}>
      <b className="mix-name" title={name}>{name}</b>
      <div className="mix-body">
        <Meter id={id} name={name} />
        <div className="mix-controls">
          <label><span>Volumen <output>{Math.round(volume * 100)} %</output></span>
            <input type="range" min={0} max={200} step={1} value={Math.round(volume * 100)} aria-label={`Volumen de ${name}`} aria-valuetext={dbText(volume)} data-testid="mix-volume"
              onChange={(e) => onVolume(+e.target.value / 100, true)} onPointerUp={done("Volumen de pista")} onKeyUp={done("Volumen de pista")} onBlur={done("Volumen de pista")}
              onDoubleClick={() => onVolume(1, false)} />
          </label>
          <span className="mix-db">{dbText(volume)}</span>
          <label><span>Balance <output>{panText(pan)}</output></span>
            <input type="range" min={-100} max={100} step={1} value={Math.round(pan * 100)} aria-label={`Balance de ${name}`} aria-valuetext={panText(pan)} data-testid="mix-pan"
              onChange={(e) => onPan(+e.target.value / 100, true)} onPointerUp={done("Balance de pista")} onKeyUp={done("Balance de pista")} onBlur={done("Balance de pista")}
              onDoubleClick={() => onPan(0, false)} />
          </label>
          <div className="mix-toggles">
            <button className={"btn sm" + (muted ? " active mix-mute" : "")} aria-pressed={muted} aria-label={`Silenciar ${name}`} title="Silenciar" data-testid="mix-mute" onClick={onMute}><Icon name={muted ? "mute" : "volume"} size={14} /></button>
            {onSolo && <button className={"btn sm" + (solo ? " active mix-solo" : "")} aria-pressed={!!solo} aria-label={`Solo ${name}`} title="Solo: oír solo las pistas en solo" data-testid="mix-solo" onClick={onSolo}>S</button>}
          </div>
        </div>
      </div>
    </div>
  );
}

const trackStrip = (t: VTrack, anySolo: boolean) => (
  <Strip key={t.id} id={t.id} name={t.name} volume={t.volume ?? 1} pan={t.pan ?? 0} muted={t.muted} solo={t.solo} silenced={t.muted || (anySolo && !t.solo)}
    onVolume={(volume, live) => mixActions.track(t.id, { volume }, live, "Volumen de pista")}
    onPan={(pan, live) => mixActions.track(t.id, { pan }, live, "Balance de pista")}
    onMute={() => mixActions.track(t.id, { muted: !t.muted }, false, t.muted ? "Activar sonido" : "Silenciar pista")}
    onSolo={() => mixActions.track(t.id, { solo: !t.solo }, false, t.solo ? "Quitar solo" : "Solo de pista")} />
);

export function Mixer() {
  const doc = useApp((s) => s.doc)!;
  const v = getVideo(doc); const solo = hasSolo(v); const m = v.master;
  const playing = useVideo((s) => s.playing);
  const rows = [...v.tracks.filter((t) => t.kind === "video"), ...v.tracks.filter((t) => t.kind === "audio")];
  return (
    <div className="mixer" data-testid="mixer">
      <div className="mix-tracks">
        {rows.map((t) => trackStrip(t, solo))}
        {!playing && <p className="hint small mix-hint">Reproduce para ver los medidores. Doble clic en un control lo deja como estaba.</p>}
      </div>
      <Strip name="General" volume={m?.volume ?? 1} pan={m?.pan ?? 0} muted={!!m?.muted}
        onVolume={(volume, live) => mixActions.master({ volume }, live, "Volumen general")}
        onPan={(pan, live) => mixActions.master({ pan }, live, "Balance general")}
        onMute={() => mixActions.master({ muted: !m?.muted }, false, m?.muted ? "Activar sonido" : "Silenciar todo")} />
    </div>
  );
}
