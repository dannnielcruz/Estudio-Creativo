import { useRef, useState } from "react";
import { fpsLabel, getVideo, projectDuration, formatDuration, subtitleTracks, updateTrack, updateVideo, usesClonedVoice } from "@estudio/document";
import { useApp } from "../store";
import { saveFile } from "../platform";
import { ExportCancelled, exportVideo, type ExportResult } from "./export";
import { activeRange, transport, useVideo } from "./videoStore";
import { beginTask } from "../busy";

const SIZES = [{ h: 0, label: "Igual que el proyecto" }, { h: 2160, label: "4K (2160p)" }, { h: 1080, label: "Full HD (1080p)" }, { h: 720, label: "HD (720p)" }, { h: 480, label: "480p" }];
const QUALITIES = [{ id: "media", label: "Estándar" }, { id: "alta", label: "Alta" }, { id: "maxima", label: "Máxima" }] as const;

export function ExportDialog() {
  const doc = useApp((s) => s.doc)!; const set = useVideo((s) => s.set);
  const v = getVideo(doc); const full = projectDuration(v);
  const marked = activeRange(doc.id, useVideo((s) => s.range));
  const [onlyRange, setOnlyRange] = useState(true);
  const range = onlyRange ? marked ?? undefined : undefined;
  const dur = range ? range.end - range.start : full;
  const [audioOnly, setAudioOnly] = useState(false); const [gif, setGif] = useState(false); const [gifFps, setGifFps] = useState(15); const [mbps, setMbps] = useState(0);
  const [h, setH] = useState(0); const [q, setQ] = useState<(typeof QUALITIES)[number]["id"]>("alta");
  const [state, setState] = useState<"idle" | "working" | "done" | "error">("idle");
  const [prog, setProg] = useState({ phase: "audio", value: 0 }); const [msg, setMsg] = useState(""); const [res, setRes] = useState<ExportResult | null>(null);
  const abort = useRef<AbortController | null>(null);
  const subs = subtitleTracks(v).filter((t) => !t.hidden && t.clips.length);
  const [burn, setBurn] = useState(true);
  // Con voz se ofrece ya marcado; sin voz no se toca la mezcla salvo que se pida.
  const [level, setLevel] = useState(() => v.tracks.some((t) => t.voice && t.clips.length));
  const close = () => { abort.current?.abort(); set({ exportOpen: false }); };

  const start = async () => {
    transport.pause(); setState("working"); setMsg(""); abort.current = new AbortController();
    const end = beginTask("una exportación de video");
    try {
      // Sin quemarlos, las pistas de subtítulos se ocultan solo para esta exportación.
      const out = burn ? doc : updateVideo(doc, (p) => subs.reduce((acc, t) => updateTrack(acc, t.id, { hidden: true }), p));
      const r = await exportVideo(out, { height: h, quality: q, audioOnly, range, gifFps: gif && !audioOnly ? gifFps : undefined, normalize: level, bitrateMbps: mbps || undefined, signal: abort.current.signal, onProgress: (p) => setProg(p) });
      setRes(r);
      const saved = await saveFile({ blob: r.blob, defaultName: `${doc.name}.${r.ext}`, filterName: { mp4: "Video MP4", wav: "Audio WAV", webm: "Video WebM", gif: "GIF animado" }[r.ext], extensions: [r.ext] });
      setState("done"); setMsg(saved ? (r.note ?? "") : "Exportación lista. No se guardó el archivo.");
    } catch (e) {
      if (e instanceof ExportCancelled) { setState("idle"); return; }
      setState("error"); setMsg((e as Error).message || "No se pudo exportar el video.");
    } finally { end(); }
  };
  const pct = Math.round((prog.phase === "audio" ? prog.value * 0.1 : prog.phase === "video" ? 0.1 + prog.value * 0.9 : 1) * 100);
  return (
    <div className="vid-modal" role="dialog" aria-modal="true" aria-label="Exportar video" onPointerDown={(e) => { if (e.target === e.currentTarget && state !== "working") close(); }}>
      <div className="vid-dialog" data-testid="export-dialog">
        <h2>Exportar video</h2>
        {dur <= 0 ? <p className="empty">La línea de tiempo está vacía. Añade clips para poder exportar.</p> : (
          <>
            <div className="vid-facts"><div><span>Duración</span><b>{formatDuration(dur)}</b></div><div><span>Fotogramas</span><b>{fpsLabel(v.fps)} fps</b></div><div><span>Formato</span><b>{audioOnly ? "WAV (audio)" : gif ? "GIF animado" : "MP4 (H.264)"}</b></div></div>
            {marked && <label className="opt-line"><span>Solo el rango</span><input type="checkbox" checked={onlyRange} disabled={state === "working"} onChange={(e) => setOnlyRange(e.target.checked)} data-testid="export-range" /> <small>De {formatDuration(marked.start)} a {formatDuration(marked.end)}</small></label>}
            <label className="opt-line"><span>Tipo</span><div className="seg sm">{[["mp4", "Video"], ["gif", "GIF animado"]].map(([id, l]) => <button key={id} className={(id === "gif") === gif ? "on" : ""} aria-pressed={(id === "gif") === gif} data-testid={`export-type-${id}`} disabled={state === "working" || audioOnly} onClick={() => { setGif(id === "gif"); if (id === "gif" && !h) setH(480); }}>{l}</button>)}</div></label>
            {gif && !audioOnly && <label className="opt-line"><span>Fotogramas por segundo</span><select value={gifFps} disabled={state === "working"} onChange={(e) => setGifFps(+e.target.value)} data-testid="export-gif-fps">{[10, 15, 24].map((f) => <option key={f} value={f}>{f}</option>)}</select> <small>Sin sonido, hasta 60 s</small></label>}
            <label className="opt-line"><span>Tamaño</span><select value={h} disabled={state === "working" || audioOnly} onChange={(e) => setH(+e.target.value)} data-testid="export-size">{SIZES.map((s) => <option key={s.h} value={s.h}>{s.label}</option>)}</select></label>
            <label className="opt-line"><span>Calidad</span><div className="seg sm">{QUALITIES.map((o) => <button key={o.id} className={q === o.id ? "on" : ""} disabled={state === "working" || gif} onClick={() => setQ(o.id)}>{o.label}</button>)}</div></label>
            <label className="opt-line"><span>Tasa de video</span><select value={mbps} disabled={state === "working" || audioOnly || gif} onChange={(e) => setMbps(+e.target.value)} data-testid="export-bitrate"><option value={0}>Automática (según la calidad)</option>{[2, 5, 8, 12, 20, 35, 50].map((m) => <option key={m} value={m}>{m} Mbps</option>)}</select></label>
            {subs.length > 0 && <label className="opt-line"><span>Subtítulos</span><input type="checkbox" checked={burn && !audioOnly} disabled={state === "working" || audioOnly} onChange={(e) => setBurn(e.target.checked)} data-testid="export-burn-subs" /> <small>Escritos sobre la imagen (el .srt se exporta aparte)</small></label>}
            <label className="opt-line"><span>Volumen</span><input type="checkbox" checked={level} disabled={state === "working"} onChange={(e) => setLevel(e.target.checked)} data-testid="export-normalize" /> <small>Igualarlo al de las redes (-14 LUFS)</small></label>
            <label className="opt-line"><span>Solo audio</span><input type="checkbox" checked={audioOnly} disabled={state === "working"} onChange={(e) => setAudioOnly(e.target.checked)} data-testid="export-audio-only" /> <small>WAV sin pérdida</small></label>
          </>
        )}
        {usesClonedVoice(v) && <p className="vid-help" data-testid="export-ai-voice">Este video usa voz generada con IA. Al publicarlo, márcalo como contenido generado con IA en TikTok, Instagram o YouTube.</p>}
        {state === "working" && <div className="vid-progress" data-testid="export-progress"><div style={{ width: `${pct}%` }} /><span>{prog.phase === "audio" ? "Preparando audio…" : prog.phase === "video" ? `Creando video… ${pct}%` : "Terminando…"}</span></div>}
        {state === "done" && <p className="vid-ok" data-testid="export-done">{res?.ext === "wav" ? "Audio exportado" : res?.ext === "gif" ? "GIF exportado" : "Video exportado"}{res ? ` (${res.ext.toUpperCase()}, ${(res.blob.size / 1048576).toFixed(1)} MB)` : ""}. {msg}</p>}
        {state === "error" && <p className="vid-err">{msg}</p>}
        <div className="vid-dialog-actions">
          {state === "working" ? <button className="btn" onClick={() => abort.current?.abort()}>Cancelar exportación</button>
            : <><button className="btn" onClick={close}>{state === "done" ? "Cerrar" : "Cancelar"}</button>
              {state !== "done" && dur > 0 && <button className="btn primary" onClick={start} data-testid="export-start">Exportar</button>}</>}
        </div>
      </div>
    </div>
  );
}
