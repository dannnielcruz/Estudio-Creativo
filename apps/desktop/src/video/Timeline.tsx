import { LayerName, useRename } from "../chrome/rename";
import { ModBar } from "../touch/ModBar";
import { sideways, wheelDelta, zoomFactor } from "../wheel";
import { useTimelineTouch } from "../touch/timelineTouch";
import { useTouchGestures } from "../touch/gestures";
import { openCtxAt } from "../touch/ctxMenu";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mixer } from "./Mixer";
import {
  clipBeatTimes, clipEnd, clipFitsTrack, openSequenceName, formatDuration, fpsLabel, getVideo, moveClip, projectDuration, snapMove, snapPoints, snapTo, trimClip, updateVideo,
  type VClip, type VTrack, type VideoProject,
} from "@estudio/document";
import type { TimelineMarker } from "@estudio/document";
import { useApp } from "../store";
import { PEAKS_PER_SEC, hasMedia, peaksFor, subscribeMedia } from "./mediaStore";
import { patchClip,
  addToTimeline, addAdjustment, freezeAtPlayhead, insertAtPlayhead, toggleMarker, deleteSelected, duplicateSelected, nestSelected, leaveSequence, openClipSequence, importFiles, player, splitAtPlayhead, splitClipAt, trackActions, transport, useVideo,
} from "./videoStore";
import { Icon } from "../components/Icon";
import { scrollCue } from "../chrome/scrollCue";

const HEAD_W = 148, RULER_H = 28, ROW_V = 58, ROW_A = 46;
const rowH = (t: VTrack) => (t.kind === "video" ? ROW_V : ROW_A);

function useMediaTick() {
  const [, set] = useState(0);
  useEffect(() => subscribeMedia(() => set((n) => n + 1)), []);
}

// ---------- Onda de audio ----------
function Wave({ mediaId, from, duration, width, height }: { mediaId: string; from: number; duration: number; width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const peaks = peaksFor(mediaId);
  const w = Math.max(1, Math.min(4000, Math.round(width)));
  useEffect(() => {
    const c = ref.current; if (!c || !peaks) return;
    const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = "rgba(255,255,255,.55)";
    const mid = c.height / 2; let top = 0.12; for (let i = 0; i < peaks.length; i++) if (peaks[i] > top) top = peaks[i];
    for (let x = 0; x < c.width; x++) {
      const a = Math.floor((from + (x / c.width) * duration) * PEAKS_PER_SEC), b = Math.max(a + 1, Math.floor((from + ((x + 1) / c.width) * duration) * PEAKS_PER_SEC));
      let m = 0; for (let i = a; i < b && i < peaks.length; i++) if (peaks[i] > m) m = peaks[i];
      const h = Math.max(1, Math.min(1, m / top) * (c.height - 4)); ctx.fillRect(x, mid - h / 2, 1, h);
    }
  }, [peaks, from, duration, w, height]);
  if (!peaks) return null;
  return <canvas ref={ref} className="clip-wave" width={w} height={height} />;
}

// ---------- Clip ----------
interface ClipProps { clip: VClip; track: VTrack; project: VideoProject; pps: number; selected: boolean; razor: boolean;
  onDown(e: React.PointerEvent, mode: "move" | "start" | "end"): void }

function ClipView({ clip, track, project, pps, selected, razor, onDown }: ClipProps) {
  const renaming = useRename((s) => s.id === clip.id);
  const m = clip.mediaId ? project.media[clip.mediaId] : undefined;
  const left = clip.start * pps, width = Math.max(4, clip.duration * pps);
  const h = rowH(track) - 8;
  const missing = clip.kind === "media" && !!m && !hasMedia(m.id);
  const isAudio = m?.kind === "audio";
  const cls = ["clip", clip.kind === "title" ? "title" : clip.kind === "adjust" ? "adjust" : clip.kind === "sequence" ? "sequence" : isAudio ? "audio" : "video", selected ? "sel" : "", razor ? "razor" : "", missing ? "missing" : "", clip.transition ? "has-tr" : "", renaming ? "renaming" : ""].join(" ");
  const style: React.CSSProperties = { left, width };
  if (m?.thumb && !isAudio) style.backgroundImage = `url(${m.thumb})`;
  return (
    <div className={cls} style={style} data-clip={clip.id} data-testid="clip" title={`${clip.name} · ${formatDuration(clip.duration)}`}
      onPointerDown={(e) => onDown(e, "move")}
      onDoubleClick={() => { if (clip.kind === "sequence") openClipSequence(clip.id); else if (!razor && !track.locked) useRename.getState().start(clip.id); }}>
      {m && (m.kind === "audio" || m.hasAudio) && width > 8 && <Wave mediaId={m.id} from={clip.in} duration={clip.duration} width={width} height={m.kind === "audio" ? h : Math.round(h * 0.38)} />}
      {clip.transition && <div className="clip-tr" style={{ width: clip.transition.duration * pps }} title="Transición"><Icon name={clip.transition.type === "wipe" || clip.transition.type === "slide" ? clip.transition.type : "dissolve"} size={12} /></div>}
      {clip.fadeIn > 0 && <svg className="clip-fade in" width={clip.fadeIn * pps} height={h} preserveAspectRatio="none" viewBox="0 0 10 10"><polygon points="0,0 10,0 0,10" /></svg>}
      {clip.fadeOut > 0 && <svg className="clip-fade out" width={clip.fadeOut * pps} height={h} preserveAspectRatio="none" viewBox="0 0 10 10"><polygon points="0,0 10,0 10,10" /></svg>}
      {clipBeatTimes(clip).map((t) => <i key={t} className="clip-beat" style={{ left: (t - clip.start) * pps }} />)}
      <div className="clip-label"><LayerName className="clip-name" id={clip.id} name={clip.name} onRename={(v) => patchClip(clip.id, { name: v }, false, "Renombrar clip")} />{missing && <b> · falta el archivo</b>}</div>
      <i className="handle l" onPointerDown={(e) => { e.stopPropagation(); onDown(e, "start"); }} />
      <i className="handle r" onPointerDown={(e) => { e.stopPropagation(); onDown(e, "end"); }} />
    </div>
  );
}

// ---------- Regla ----------
function Ruler({ pps, width, fps, markers, onScrub }: { pps: number; width: number; fps: number; markers?: TimelineMarker[]; onScrub(e: React.PointerEvent): void }) {
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800];
  const step = steps.find((s) => s * pps >= 84) ?? 3600;
  const marks: number[] = []; for (let t = 0; t * pps < width; t += step) marks.push(t);
  const minor = step / (step >= 10 ? 5 : step >= 2 ? 4 : 5) * pps;
  return (
    <div className="tl-ruler" style={{ width, backgroundSize: `${minor}px 6px` }} onPointerDown={onScrub} data-testid="ruler">
      {marks.map((t) => <span key={t} style={{ left: t * pps }}>{formatDuration(t) + (step < 1 ? (t % 1 ? ".5" : "") : "")}</span>)}
      <i hidden>{fps}</i>
      <RangeBand pps={pps} width={width} />
      {(markers ?? []).map((m) => <button key={m.id} className="tl-marker" style={{ left: m.t * pps, color: m.color }} title={m.name || "Marcador"} data-testid="marker" onPointerDown={(e) => { e.stopPropagation(); transport.goto(m.t); }}><b>{m.name}</b></button>)}
    </div>
  );
}

/** Tramo marcado para exportar. */
function RangeBand({ pps, width }: { pps: number; width: number }) {
  const range = useVideo((s) => s.range); const docId = useApp((s) => s.doc?.id);
  if (!range || range.docId !== docId) return null;
  const a = (range.in ?? 0) * pps, b = range.out === null ? width : range.out * pps;
  return <div className="tl-range" data-testid="range-band" style={{ left: a, width: Math.max(2, b - a) }} />;
}

function Playhead({ pps }: { pps: number }) {
  const time = useVideo((s) => s.time);
  return <div className="tl-playhead" style={{ left: HEAD_W + time * pps }} data-testid="playhead"><b /></div>;
}

// ---------- Línea de tiempo ----------
type Drag = { mode: "move" | "start" | "end"; id: string; sx: number; sy: number; orig: VideoProject; origStart: number; origEnd: number; moved: boolean; ids: string[] };

export function Timeline() {
  useMediaTick();
  const doc = useApp((s) => s.doc)!;
  const { selected, tool, snap, pps } = useVideo();
  const set = useVideo((s) => s.set);
  const mixerOpen = useVideo((s) => s.mixerOpen);
  const project = getVideo(doc); const dur = projectDuration(project);
  const openName = openSequenceName(project);
  const scroller = useRef<HTMLDivElement>(null);
  const lanes = useRef(new Map<string, HTMLDivElement>());
  const [snapLine, setSnapLine] = useState<number | null>(null);
  const [vw, setVw] = useState(900);
  const drag = useRef<Drag | null>(null);

  useEffect(() => {
    const el = scroller.current; if (!el) return;
    const ro = new ResizeObserver(() => setVw(el.clientWidth)); ro.observe(el); setVw(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const contentW = Math.max(vw - HEAD_W, (dur + 30) * pps);
  const rows = useMemo(() => [...project.tracks.filter((t) => t.kind === "video").reverse(), ...project.tracks.filter((t) => t.kind === "audio")], [project]);

  // Sigue al cabezal durante la reproducción
  const playing = useVideo((s) => s.playing);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      const el = scroller.current; if (!el) return; const x = HEAD_W + useVideo.getState().time * pps;
      if (x > el.scrollLeft + el.clientWidth - 60 || x < el.scrollLeft + HEAD_W) el.scrollLeft = Math.max(0, x - HEAD_W - 80);
    }, 120);
    return () => clearInterval(id);
  }, [playing, pps]);

  const setZoom = useCallback((next: number, anchorX?: number) => {
    const el = scroller.current; const z = Math.min(400, Math.max(4, next));
    if (!el) return set({ pps: z });
    const ax = anchorX ?? (el.clientWidth / 2); const t = (el.scrollLeft + ax - HEAD_W) / pps;
    set({ pps: z }); requestAnimationFrame(() => { el.scrollLeft = Math.max(0, t * z - ax + HEAD_W); });
  }, [pps, set]);

  const fit = () => { const w = (scroller.current?.clientWidth ?? 900) - HEAD_W - 40; setZoom(Math.min(400, Math.max(4, w / Math.max(dur, 5)))); requestAnimationFrame(() => { if (scroller.current) scroller.current.scrollLeft = 0; }); };

  useTimelineTouch(scroller, (ratio, ax) => setZoom(pps * ratio, ax));
  // Pulsación larga sobre un clip: menú con cortar, duplicar, congelar y borrar (el clip ya queda seleccionado al tocarlo).
  useTouchGestures(scroller, useMemo(() => ({ always: true, onLong: (x: number, y: number, t: Element | null) => { if (t?.closest(".clip")) openCtxAt(x, y); } }), []));
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (sideways(e) && !(e.ctrlKey || e.metaKey)) { e.preventDefault(); el.scrollLeft += wheelDelta(e)[0]; return; }
      if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault();
      const r = el.getBoundingClientRect(); setZoom(pps * zoomFactor(e), e.clientX - r.left);
    };
    el.addEventListener("wheel", wheel, { passive: false }); return () => el.removeEventListener("wheel", wheel);
  }, [pps, setZoom, mixerOpen]);

  const timeAt = (clientX: number) => { const el = scroller.current; if (!el) return player.time; const r = el.getBoundingClientRect(); return Math.max(0, (clientX - r.left + el.scrollLeft - HEAD_W) / pps); };

  // Mover el cabezal arrastrando la regla
  const scrub = (e: React.PointerEvent) => {
    e.preventDefault(); (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const go = (x: number) => { let t = timeAt(x); if (useVideo.getState().snap) { const s = snapTo(t, snapPoints(getVideo(useApp.getState().doc!), -1), 8 / pps); if (s !== null) t = s; } transport.goto(t); };
    go(e.clientX);
    const mv = (ev: PointerEvent) => go(ev.clientX);
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };

  const laneAtY = (y: number): string | null => {
    for (const [id, el] of lanes.current) { const r = el.getBoundingClientRect(); if (y >= r.top && y < r.bottom) return id; }
    return null;
  };

  const onClipDown = (e: React.PointerEvent, clip: VClip, track: VTrack, mode: "move" | "start" | "end") => {
    if (e.button !== 0) return; e.stopPropagation();
    const st = useVideo.getState();
    if (st.tool === "razor" && mode === "move") { splitClipAt(clip.id, snapTo(timeAt(e.clientX), [player.time], 8 / pps) ?? timeAt(e.clientX)); return; }
    let ids = st.selected;
    if (e.shiftKey || e.metaKey || e.ctrlKey) ids = ids.includes(clip.id) ? ids.filter((x) => x !== clip.id) : [...ids, clip.id];
    else if (!ids.includes(clip.id)) ids = [clip.id];
    set({ selected: ids });
    if (track.locked || !ids.includes(clip.id)) return;
    drag.current = { mode, id: clip.id, sx: e.clientX, sy: e.clientY, orig: getVideo(useApp.getState().doc!), origStart: clip.start, origEnd: clipEnd(clip), moved: false, ids: mode === "move" ? ids : [clip.id] };
    const mv = (ev: PointerEvent) => onDrag(ev);
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); endDrag(); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };

  const onDrag = (ev: PointerEvent) => {
    const d = drag.current; if (!d) return;
    if (!d.moved && Math.hypot(ev.clientX - d.sx, ev.clientY - d.sy) < 3) return;
    d.moved = true;
    const dt = (ev.clientX - d.sx) / pps; const useSnap = useVideo.getState().snap && !ev.altKey; const thr = 9 / pps;
    let next = d.orig; let line: number | null = null;
    const pts = snapPoints(d.orig, player.time, d.ids);
    if (d.mode === "move") {
      const base = d.orig.tracks.flatMap((t) => t.clips).find((c) => c.id === d.id)!;
      let start = d.origStart + dt;
      if (useSnap) { const r = snapMove(start, base.duration, pts, thr); start = r.start; line = r.snapped; }
      start = Math.max(0, start);
      if (d.ids.length === 1) {
        const hover = laneAtY(ev.clientY); const tr = d.orig.tracks.find((t) => t.id === hover);
        const cur = d.orig.tracks.find((t) => t.clips.some((c) => c.id === d.id))!;
        next = moveClip(d.orig, d.id, tr && clipFitsTrack(d.orig, base, tr) ? tr.id : cur.id, start);
      } else {
        const delta = start - d.origStart; const order = d.ids.slice().sort((a, b) => { const sa = d.orig.tracks.flatMap((t) => t.clips).find((c) => c.id === a)!.start, sb = d.orig.tracks.flatMap((t) => t.clips).find((c) => c.id === b)!.start; return delta > 0 ? sb - sa : sa - sb; });
        for (const id of order) { const f = d.orig.tracks.find((t) => t.clips.some((c) => c.id === id))!; const c = f.clips.find((x) => x.id === id)!; next = moveClip(next, id, f.id, Math.max(0, c.start + delta)); }
      }
    } else {
      let t = (d.mode === "start" ? d.origStart : d.origEnd) + dt;
      if (useSnap) { const s = snapTo(t, pts, thr); if (s !== null) { t = s; line = s; } }
      next = trimClip(d.orig, d.id, d.mode, t);
    }
    setSnapLine(line);
    useApp.getState().preview((doc) => updateVideo(doc, () => next));
    player.refresh();
  };

  const endDrag = () => {
    const d = drag.current; drag.current = null; setSnapLine(null);
    if (d?.moved) { useApp.getState().endPreview(d.mode === "move" ? "Mover clip" : "Recortar clip"); player.refresh(); }
  };

  // Soltar medios desde el panel o archivos del sistema
  const onDropLane = (e: React.DragEvent, track: VTrack) => {
    e.preventDefault(); e.stopPropagation();
    const r = lanes.current.get(track.id)!.getBoundingClientRect(); const at = Math.max(0, (e.clientX - r.left) / pps);
    const id = e.dataTransfer.getData("application/x-estudio-media");
    if (id) { if (e.altKey) insertAtPlayhead(id, track.id, at); else addToTimeline(id, track.id, at); return; }
    if (e.dataTransfer.files.length) void importFiles(Array.from(e.dataTransfer.files), { addToTimeline: true, at });
  };

  const empty = rows.every((t) => !t.clips.length);

  return (
    <div className="vid-timeline" data-testid="timeline">
      <div className="tl-toolbar" ref={scrollCue}>
        <ModBar inline />
        <button className={"btn sm" + (mixerOpen ? " active" : "")} aria-pressed={mixerOpen} onClick={() => set({ mixerOpen: !mixerOpen })} title="Mezclador: volumen, balance, silenciar y solo por pista" aria-label="Mezclador" data-testid="mixer-toggle"><Icon name="sliders" size={14} /><span className="tl-lbl"> Mezclador</span></button>
        <button className="btn sm" onClick={addAdjustment} title="Capa de ajuste: un mismo color para todos los clips que queden debajo (elige clips para cubrirlos)" aria-label="Capa de ajuste" data-testid="add-adjust"><Icon name="palette" size={14} /><span className="tl-lbl"> Ajuste</span></button>
        <span className="vsep" />
        <div className="seg sm">
          <button className={tool === "select" ? "on" : ""} onClick={() => set({ tool: "select" })} title="Seleccionar y mover (V)" aria-label="Seleccionar"><Icon name="cursor" size={14} /><span className="tl-lbl"> Seleccionar</span></button>
          <button className={tool === "razor" ? "on" : ""} onClick={() => set({ tool: "razor" })} title="Cuchilla: clic en un clip para cortarlo (C)" aria-label="Cuchilla" data-testid="razor"><Icon name="razor" size={14} /><span className="tl-lbl"> Cuchilla</span></button>
        </div>
        <button className="btn sm" onClick={toggleMarker} title="Poner o quitar un marcador en el cabezal (M)" aria-label="Marcador" data-testid="marker-add"><Icon name="flag" size={14} /><span className="tl-lbl"> Marcador</span></button>
        <span className="vsep" />
        <button className="btn sm" onClick={splitAtPlayhead} title="Cortar en el cabezal (S)" aria-label="Cortar" data-testid="split"><Icon name="scissors" size={14} /><span className="tl-lbl"> Cortar</span></button>
        <button className="btn sm" onClick={() => void freezeAtPlayhead()} title="Congelar el fotograma bajo el cabezal durante 2 s (F)" aria-label="Congelar" data-testid="freeze"><Icon name="image" size={14} /><span className="tl-lbl"> Congelar</span></button>
        <button className="btn sm" disabled={!selected.length} onClick={() => deleteSelected(false)} title="Borrar (Supr)" aria-label="Borrar" data-testid="delete"><Icon name="trash" size={14} /><span className="tl-lbl"> Borrar</span></button>
        <button className="btn sm" disabled={!selected.length} onClick={() => deleteSelected(true)} title="Borrar y cerrar el hueco (Mayús+Supr)" aria-label="Borrar y unir" data-testid="ripple"><Icon name="ripple" size={14} /><span className="tl-lbl"> Borrar y unir</span></button>
        <button className="btn sm" disabled={!selected.length} onClick={nestSelected} title="Agrupar los clips elegidos en una secuencia" aria-label="Secuencia" data-testid="nest"><Icon name="group" size={14} /><span className="tl-lbl"> Secuencia</span></button>
        {openName && <button className="btn sm active" onClick={leaveSequence} title="Volver a la línea de tiempo anterior" data-testid="seq-back">← Salir de «{openName}»</button>}
        <button className="btn sm" disabled={!selected.length} onClick={duplicateSelected} title="Duplicar (Ctrl/⌘+D)" aria-label="Duplicar"><Icon name="copy" size={14} /><span className="tl-lbl"> Duplicar</span></button>
        <span className="vsep" />
        <button className={"btn sm" + (snap ? " active" : "")} aria-pressed={snap} onClick={() => set({ snap: !snap })} title="Imán: pega los clips a bordes y al cabezal (Alt al arrastrar lo desactiva)" aria-label="Imán" data-testid="snap"><Icon name="magnet" size={14} /><span className="tl-lbl"> Imán</span></button>
        <span className="grow" />
        <button className="vbtn sm" onClick={() => setZoom(pps / 1.4)} title="Alejar" aria-label="Alejar"><Icon name="zoomOut" size={16} /></button>
        <input type="range" className="tl-zoom" min={Math.log(4)} max={Math.log(400)} step={0.01} value={Math.log(pps)} onChange={(e) => setZoom(Math.exp(+e.target.value))} aria-label="Zoom de la línea de tiempo" data-testid="zoom" />
        <button className="vbtn sm" onClick={() => setZoom(pps * 1.4)} title="Acercar (Ctrl/⌘ + rueda)" aria-label="Acercar"><Icon name="zoom" size={16} /></button>
        <button className="btn sm" onClick={fit} title="Ajustar todo el proyecto a la ventana" aria-label="Ajustar"><Icon name="fit" size={14} /><span className="tl-lbl"> Ajustar</span></button>
      </div>
      {mixerOpen && <Mixer />}
      <div className="tl-scroll" style={mixerOpen ? { display: "none" } : undefined} ref={scroller} onPointerDown={(e) => { if ((e.target as HTMLElement).closest(".clip,.tl-head,.tl-ruler")) return; set({ selected: [] }); }}>
        <div className="tl-content" style={{ width: HEAD_W + contentW }}>
          <div className="tl-rulerrow" style={{ height: RULER_H }}>
            <div className="tl-corner" style={{ width: HEAD_W }}><span>{fpsLabel(project.fps)} fps</span></div>
            <Ruler pps={pps} width={contentW} fps={project.fps} markers={project.markers} onScrub={scrub} />
          </div>
          {rows.map((t) => (
            <div key={t.id} className={"tl-row " + t.kind + (t.locked ? " locked" : "")} style={{ height: rowH(t) }} data-track={t.name}>
              <div className="tl-head" style={{ width: HEAD_W }}>
                <b title={t.kind === "video" ? "Pista de video" : "Pista de audio"}>{t.name}</b>
                <div className="th-btns">
                  {t.kind === "video"
                    ? <button className={t.hidden ? "off" : ""} title={t.hidden ? "Mostrar pista" : "Ocultar pista"} onClick={() => trackActions.patch(t.id, { hidden: !t.hidden })}><Icon name={t.hidden ? "eyeOff" : "eye"} size={14} /></button>
                    : <button className={t.muted ? "off" : ""} title={t.muted ? "Activar sonido" : "Silenciar pista"} onClick={() => trackActions.patch(t.id, { muted: !t.muted })}><Icon name={t.muted ? "mute" : "volume"} size={14} /></button>}
                  <button className={t.locked ? "off" : ""} title={t.locked ? "Desbloquear pista" : "Bloquear pista"} onClick={() => trackActions.patch(t.id, { locked: !t.locked })}><Icon name="lock" size={14} /></button>
                  {project.tracks.filter((x) => x.kind === t.kind).length > 1 && !t.clips.length && <button className="rm" title="Quitar pista vacía" onClick={() => trackActions.remove(t.id)}><Icon name="x" size={14} /></button>}
                </div>
              </div>
              <div className="tl-lane" style={{ width: contentW }} ref={(el) => { if (el) lanes.current.set(t.id, el); else lanes.current.delete(t.id); }}
                onDragOver={(e) => { if (e.dataTransfer.types.includes("application/x-estudio-media") || e.dataTransfer.types.includes("Files")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
                onDrop={(e) => onDropLane(e, t)}>
                {t.clips.map((c) => <ClipView key={c.id} clip={c} track={t} project={project} pps={pps} selected={selected.includes(c.id)} razor={tool === "razor"} onDown={(e, m) => onClipDown(e, c, t, m)} />)}
              </div>
            </div>
          ))}
          <div className="tl-add" style={{ width: HEAD_W }}>
            <button className="link" onClick={() => trackActions.add("video")}>+ Pista de video</button>
            <button className="link" onClick={() => trackActions.add("audio")}>+ Pista de audio</button>
          </div>
          {empty && <div className="tl-hint" style={{ left: HEAD_W + 24 }}>Arrastra aquí tus medios o haz doble clic sobre uno en “Medios”.</div>}
          {snapLine !== null && <div className="tl-snap" style={{ left: HEAD_W + snapLine * pps }} />}
          <Playhead pps={pps} />
        </div>
      </div>
    </div>
  );
}
