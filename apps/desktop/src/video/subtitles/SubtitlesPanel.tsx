import { useEffect, useRef, useState } from "react";
import { clipEnd, cueClips, getVideo, subtitleTracks, trackStyle, type VClip } from "@estudio/document";
import { useApp } from "../../store";
import { pickFiles, saveFile } from "../../platform";
import { Icon } from "../../components/Icon";
import { ColorControl } from "../../color";
import { importSrt, srtBlob, transport, useVideo } from "../videoStore";
import { engineAvailable, MODEL_INFO, type ModelId } from "./engine";
import {
  activeTrack, addCueAtPlayhead, cancelDownload, cancelTranscription, cueActions, dropModel, getModel, newSubtitleTrack, refreshModels, transcribe, useSubs,
} from "./subtitleStore";

const LANGS = [["es", "Español"], ["en", "Inglés"], ["pt", "Portugués"], ["fr", "Francés"], ["it", "Italiano"], ["de", "Alemán"], ["auto", "Detectar"]];
const mb = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`;

export async function exportSrt() {
  const b = srtBlob(); const st = useApp.getState();
  if (!b) { st.toast("Todavía no hay subtítulos que exportar."); return; }
  await saveFile({ blob: b, defaultName: `${st.doc?.name || "subtitulos"}.srt`, filterName: "Subtítulos SRT", extensions: ["srt"] });
}

export function SubtitlesPanel() {
  const doc = useApp((s) => s.doc)!; const v = getVideo(doc);
  const trackId = useSubs((s) => s.trackId);
  const tracks = subtitleTracks(v); const track = activeTrack(v, trackId);
  const cues = track ? cueClips(track) : [];
  return (
    <div className="vid-presets subs">
      <Automatic />
      <div className="subs-row">
        <button className="btn sm" data-testid="cue-add" onClick={() => addCueAtPlayhead()}><Icon name="plus" size={14} /> Línea en el cabezal</button>
        <button className="btn sm" data-testid="subs-new-track" onClick={newSubtitleTrack}>Nueva pista</button>
      </div>
      <div className="subs-row">
        <button className="btn sm" data-testid="srt-import" onClick={async () => { const f = (await pickFiles(".srt,.vtt,text/plain"))[0]; if (f) await importSrt(f); }}>Importar .srt</button>
        <button className="btn sm" data-testid="srt-export" onClick={exportSrt}>Exportar .srt</button>
      </div>
      {tracks.length > 1 && (
        <label className="opt-line"><span>Pista</span>
          <select value={track?.id ?? ""} data-testid="subs-track" onChange={(e) => useSubs.getState().set({ trackId: e.target.value })}>{tracks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        </label>
      )}
      {track && cues.length > 0 && <StyleBox trackId={track.id} />}
      {cues.length > 0
        ? <ol className="cue-list" data-testid="cue-list">{cues.map((c, i) => <Cue key={c.id} clip={c} n={i + 1} last={i === cues.length - 1} locked={!!track?.locked} />)}</ol>
        : <p className="vid-help">Aquí aparecen las líneas para corregir su texto y sus tiempos. Puedes generarlas solas, escribirlas a mano o importar un .srt.</p>}
    </div>
  );
}

function Automatic() {
  const s = useSubs();
  const doc = useApp((st) => st.doc)!; const v = getVideo(doc);
  const available = engineAvailable();
  useEffect(() => { if (available) void refreshModels(); }, [available]);
  if (!available) return <p className="vid-help" data-testid="subs-unavailable">Los subtítulos automáticos funcionan en la app instalada (Mac, Windows y tablet). Aquí puedes escribirlos o importarlos.</p>;
  const m = s.models.find((x) => x.id === s.model);
  const busy = s.progress !== null;
  const loading = s.download;
  const sources = v.tracks.filter((t) => t.clips.some((c) => c.kind === "media" && v.media[c.mediaId ?? ""]?.hasAudio));
  return (
    <div className="subs-auto" data-testid="subs-auto">
      <label className="opt-line"><span>Idioma</span><select value={s.language} disabled={busy} data-testid="subs-language" onChange={(e) => s.set({ language: e.target.value })}>{LANGS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
      <label className="opt-line"><span>Precisión</span><select value={s.model} disabled={busy || !!loading} data-testid="subs-model" onChange={(e) => s.set({ model: e.target.value as ModelId })}>{(Object.keys(MODEL_INFO) as ModelId[]).map((id) => <option key={id} value={id}>{MODEL_INFO[id].name}</option>)}</select></label>
      {sources.length > 1 && <label className="opt-line"><span>Escuchar</span><select value={s.source} disabled={busy} data-testid="subs-source" onChange={(e) => s.set({ source: e.target.value })}><option value="">Todo el audio</option>{sources.map((t) => <option key={t.id} value={t.id}>Solo la pista {t.name}</option>)}</select></label>}
      <p className="vid-help">{MODEL_INFO[s.model].hint} Todo se procesa en este equipo: tu video no se sube a ningún sitio.</p>
      {loading ? (
        <>
          <Bar value={(s.models.find((x) => x.id === loading.id)?.bytes ?? 0) ? loading.bytes / s.models.find((x) => x.id === loading.id)!.bytes : 0} label={`Descargando ${mb(loading.bytes)}…`} />
          <button className="btn sm" data-testid="subs-download-cancel" onClick={cancelDownload}>Cancelar descarga</button>
        </>
      ) : busy ? (
        <>
          <Bar value={s.progress!} label={`Escuchando… ${Math.round(s.progress! * 100)}%`} />
          <button className="btn sm" data-testid="subs-cancel" onClick={cancelTranscription}>Cancelar</button>
        </>
      ) : m && !m.downloaded ? (
        <>
          <p className="vid-help">Este modelo de voz se descarga una sola vez.</p>
          <button className="btn primary wide" data-testid="subs-download" onClick={() => getModel(s.model)}><Icon name="download" size={15} /> Descargar ({mb(m.bytes)})</button>
        </>
      ) : (
        <>
          <button className="btn primary wide" data-testid="subs-generate" disabled={!m} onClick={() => void transcribe()}>Subtitular automáticamente</button>
          {m && <button className="link" data-testid="subs-delete-model" onClick={() => dropModel(m.id)}>Borrar el modelo descargado ({mb(m.bytes)})</button>}
        </>
      )}
      {s.error && <p className="vid-err" role="alert" data-testid="subs-error">{s.error}</p>}
    </div>
  );
}

const Bar = ({ value, label }: { value: number; label: string }) => (
  <div className="vid-progress" role="progressbar" aria-valuenow={Math.round(value * 100)} data-testid="subs-progress"><div style={{ width: `${Math.round(value * 100)}%` }} /><span>{label}</span></div>
);

const POSITIONS = [["Arriba", -0.38], ["Centro", 0], ["Abajo", 0.38]] as const;

function StyleBox({ trackId }: { trackId: string }) {
  const doc = useApp((s) => s.doc)!; const v = getVideo(doc);
  const st = trackStyle(v.tracks.find((t) => t.id === trackId), doc.width, doc.height);
  const t = st.title;
  return (
    <details className="subs-style" data-testid="subs-style">
      <summary>Estilo de toda la pista</summary>
      <label className="opt-line"><span>Tamaño</span><input type="number" min={12} max={300} value={t.fontSize ?? 54} data-testid="subs-size" onChange={(e) => { const n = +e.target.value; if (n >= 12 && n <= 300) cueActions.style(trackId, { fontSize: n }); }} /></label>
      <div className="opt-line"><span>Color</span><ColorControl label="Color de los subtítulos" testid="subs-color" value={t.color ?? "#ffffff"} onChange={(color) => cueActions.color(trackId, color)} onCommit={cueActions.endColor} /></div>
      <label className="opt-line"><span>Fondo oscuro</span><input type="checkbox" checked={!!t.background} data-testid="subs-background" onChange={(e) => cueActions.style(trackId, { background: e.target.checked ? "rgba(0,0,0,.6)" : null })} /></label>
      <label className="opt-line"><span>Negrita</span><input type="checkbox" checked={!!t.bold} onChange={(e) => cueActions.style(trackId, { bold: e.target.checked })} /></label>
      <div className="opt-line"><span>Posición</span><div className="seg sm">{POSITIONS.map(([name, f]) => <button key={name} className={st.y === Math.round(doc.height * f) ? "on" : ""} onClick={() => cueActions.style(trackId, {}, Math.round(doc.height * f))}>{name}</button>)}</div></div>
    </details>
  );
}

/** «1:02.50» ↔ segundos. */
export const fmtTime = (t: number) => { const c = Math.round(t * 100); return `${Math.floor(c / 6000)}:${String(Math.floor(c / 100) % 60).padStart(2, "0")}.${String(c % 100).padStart(2, "0")}`; };
export function parseTime(s: string): number | null {
  const p = s.trim().replace(",", ".").split(":");
  if (!p.length || p.length > 3 || p.some((x) => !/^\d+(\.\d+)?$/.test(x))) return null;
  return p.reduce((a, x) => a * 60 + Number(x), 0);
}

/** Campo que solo confirma al salir o con Enter (así cada corrección es un paso de deshacer). */
function Draft({ value, commit, multiline, ...rest }: { value: string; commit: (v: string) => void; multiline?: boolean } & Record<string, unknown>) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  // Si el cambio no se aplica (p. ej. un tiempo fuera de rango) el campo vuelve al valor real.
  const done = () => { if (text !== value) { commit(text); setText(value); } };
  const props = { value: text, onChange: (e: { target: { value: string } }) => setText(e.target.value), onBlur: done, ...rest };
  return multiline
    ? <textarea rows={2} {...props} onKeyDown={(e) => { if (e.key === "Escape") setText(value); }} />
    : <input {...props} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setText(value); }} />;
}

function Cue({ clip: c, n, last, locked }: { clip: VClip; n: number; last: boolean; locked: boolean }) {
  const selected = useVideo((s) => s.selected.includes(c.id));
  const current = useVideo((s) => s.time >= c.start && s.time < clipEnd(c));
  const caret = useRef<number | undefined>(undefined);
  const li = useRef<HTMLLIElement>(null);
  useEffect(() => { if (selected) li.current?.scrollIntoView({ block: "nearest" }); }, [selected]);
  const select = () => { useVideo.setState({ selected: [c.id] }); if (!(useVideo.getState().time >= c.start && useVideo.getState().time < clipEnd(c))) transport.goto(c.start); };
  const time = (which: "start" | "end") => (value: string) => {
    const t = parseTime(value);
    if (t === null) { useApp.getState().toast("Escribe el tiempo como minutos:segundos, por ejemplo 1:02.50", "info"); return; }
    cueActions.times(c.id, which === "start" ? t : c.start, which === "end" ? t : clipEnd(c));
  };
  return (
    <li ref={li} className={"cue" + (selected ? " on" : "") + (current ? " now" : "")} data-testid="cue">
      <div className="cue-head">
        <button className="cue-n" title="Ir a esta línea" onClick={select}>{n}</button>
        <Draft value={fmtTime(c.start)} commit={time("start")} aria-label={`Inicio de la línea ${n}`} data-testid="cue-start" disabled={locked} />
        <span>–</span>
        <Draft value={fmtTime(clipEnd(c))} commit={time("end")} aria-label={`Fin de la línea ${n}`} data-testid="cue-end" disabled={locked} />
      </div>
      <Draft multiline value={c.title!.text} commit={(t: string) => cueActions.text(c.id, t)} aria-label={`Texto de la línea ${n}`} data-testid="cue-text" disabled={locked} spellCheck
        onFocus={select} onSelect={(e: { currentTarget: HTMLTextAreaElement }) => { caret.current = e.currentTarget.selectionStart; }} />
      <div className="cue-actions">
        <button className="link" data-testid="cue-split" disabled={locked} title="Parte la línea donde está el cursor (o el cabezal)" onClick={() => cueActions.split(c.id, caret.current)}>Dividir</button>
        <button className="link" data-testid="cue-merge" disabled={locked || last} onClick={() => cueActions.merge(c.id)}>Unir con la siguiente</button>
        <button className="vbtn sm" data-testid="cue-remove" aria-label={`Borrar la línea ${n}`} disabled={locked} onClick={() => cueActions.remove(c.id)}><Icon name="trash" size={14} /></button>
      </div>
    </li>
  );
}
