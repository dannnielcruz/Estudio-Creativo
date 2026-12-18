import { useEffect, useRef } from "react";
import { formatTimecode, getVideo, projectDuration } from "@estudio/document";
import { useApp } from "../store";
import { player, transport, useVideo } from "./videoStore";
import { Icon } from "../components/Icon";

export function Preview() {
  const doc = useApp((s) => s.doc)!;
  const ref = useRef<HTMLCanvasElement>(null);
  const v = getVideo(doc);
  const empty = v.tracks.every((t) => t.clips.length === 0);
  useEffect(() => { player.attach(ref.current); player.refresh(); return () => player.attach(null); }, []);
  // Cambios de documento (deshacer/rehacer u otros espacios) redibujan el cuadro actual.
  useEffect(() => { if (!player.playing) player.refresh(); }, [doc.timeline.tracks, doc.width, doc.height]);
  return (
    <div className="vid-preview">
      <div className="vid-screen" style={{ aspectRatio: `${doc.width} / ${doc.height}` }}>
        <canvas ref={ref} width={1280} height={Math.round((1280 * doc.height) / doc.width)} data-testid="video-canvas" />
        {empty && (
          <div className="vid-empty">
            <Icon name="film" size={34} />
            <b>Tu video empieza aquí</b>
            <span>Importa clips en “Medios” o arrástralos a esta ventana.</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function Transport() {
  const doc = useApp((s) => s.doc)!;
  const time = useVideo((s) => s.time); const playing = useVideo((s) => s.playing);
  const v = getVideo(doc); const dur = projectDuration(v);
  const rate = playing ? player.rate : 1; const dir = player.direction;
  return (
    <div className="vid-transport">
      <div className="tc" data-testid="timecode"><b>{formatTimecode(time, v.fps)}</b><span> / {formatTimecode(dur, v.fps)}</span></div>
      <div className="vt-btns">
        <button className="vbtn" title="Ir al inicio (Inicio)" onClick={() => transport.goto(0)}><Icon name="skipStart" size={18} /></button>
        <button className="vbtn" title="Un fotograma atrás (←)" onClick={() => transport.step(-1)}><Icon name="stepBack" size={18} /></button>
        <button className="vbtn play" data-testid="play" title={playing ? "Pausa (Espacio)" : "Reproducir (Espacio)"} onClick={transport.toggle}><Icon name={playing ? "pause" : "play"} size={22} /></button>
        <button className="vbtn" title="Un fotograma adelante (→)" onClick={() => transport.step(1)}><Icon name="stepFwd" size={18} /></button>
        <button className="vbtn" title="Ir al final (Fin)" onClick={transport.end}><Icon name="skipEnd" size={18} /></button>
      </div>
      <div className="vt-rate">{playing && (rate !== 1 || dir === -1) ? `${dir === -1 ? "◀ " : ""}${rate}×` : <span title="J retrocede · K pausa · L avanza (pulsa de nuevo para acelerar)">J K L</span>}</div>
    </div>
  );
}
