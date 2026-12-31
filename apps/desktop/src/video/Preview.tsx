import { FrameComments } from "../review/surfaces";
import { useEffect, useMemo, useRef, useState } from "react";
import { clipEnd, computeScopes, findClip, formatById, formatTimecode, getVideo, projectDuration, trackedPoint, type ScopeData } from "@estudio/document";
import { useApp } from "../store";
import { player, transport, useVideo } from "./videoStore";
import { MulticamBar } from "./Multicam";
import { pickTrackPoint } from "./trackStore";
import { RotoOverlay } from "./Roto";
import { Icon } from "../components/Icon";
import { useTouchNav, type NavAdapter, type View } from "../touch/touchNav";
import { useTouchGestures } from "../touch/gestures";

export function Preview() {
  const doc = useApp((s) => s.doc)!;
  const ref = useRef<HTMLCanvasElement>(null);
  const v = getVideo(doc);
  const [scopesOn, setScopesOn] = useState(false);
  const empty = v.tracks.every((t) => t.clips.length === 0);
  // Gestos de la vista previa: pellizco = zoom, dos dedos o un dedo = desplazar, doble toque = ajustar, 2/3 dedos = deshacer/rehacer.
  const screen = useRef<HTMLDivElement>(null);
  const guides = useVideo((s) => s.guides);
  const viewRef = useRef<View>({ zoom: 1, panX: 0, panY: 0 });
  const [view, setView] = useState<View>(viewRef.current);
  const adapter = useMemo<NavAdapter>(() => ({
    get: () => viewRef.current,
    set: (n) => {
      const z = Math.min(8, Math.max(1, n.zoom));
      const el = screen.current; const w = el?.clientWidth ?? 0, h = el?.clientHeight ?? 0;
      // Sin zoom no hay desplazamiento; con zoom, la imagen no puede salirse del marco.
      const v = z <= 1 ? { zoom: 1, panX: 0, panY: 0 } : { zoom: z, panX: Math.min(0, Math.max(w - w * z, n.panX)), panY: Math.min(0, Math.max(h - h * z, n.panY)) };
      viewRef.current = v; setView(v);
    },
    onTap: (n) => { const s = useApp.getState(); if (n === 2) s.undo(); else if (n === 3) s.redo(); },
  }), []);
  useTouchNav(screen, adapter);
  useTouchGestures(screen, useMemo(() => ({ onDouble: () => adapter.set({ zoom: 1, panX: 0, panY: 0 }) }), [adapter]));
  useEffect(() => { player.attach(ref.current); player.refresh(); return () => player.attach(null); }, []);
  // Cambios de documento (deshacer/rehacer u otros espacios) redibujan el cuadro actual.
  useEffect(() => { if (!player.playing) player.refresh(); }, [doc.timeline.tracks, doc.width, doc.height]);
  return (
    <div className="vid-preview">
      <button className={`vbtn vid-scopes-btn${scopesOn ? " on" : ""}`} data-testid="scopes-toggle" title="Instrumentos: forma de onda, parada RGB, histograma y vectorscopio" onClick={() => setScopesOn(!scopesOn)}>Scopes</button>
      {doc.height > doc.width && (
        <select className="vid-guides-select" data-testid="guides" aria-label="Guía de zonas seguras" title="Zonas que la plataforma tapa (G). No se exportan." value={guides} onChange={(e) => useVideo.setState({ guides: e.target.value })}>
          {GUIDES.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      )}
      <div className="vid-fit">
      <div className="vid-screen" ref={screen} data-testid="video-screen" data-zoom={view.zoom.toFixed(2)} style={{ "--ar": doc.width / doc.height } as React.CSSProperties}>
        <div className="vid-zoom" style={{ transform: `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})` }}>
        <canvas ref={ref} width={1280} height={Math.round((1280 * doc.height) / doc.width)} data-testid="video-canvas" />
        {doc.height > doc.width && <SafeGuides id={guides} />}
        <TrackOverlay />
        <RotoOverlay />
        <FrameComments width={doc.width} height={doc.height} zoom={view.zoom} />
        {empty && (
          <div className="vid-empty">
            <Icon name="film" size={34} />
            <b>Tu video empieza aquí</b>
            <span>Importa clips en “Medios” o arrástralos a esta ventana.</span>
          </div>
        )}
        </div>
      </div>
      </div>
      <MulticamBar />
      {scopesOn && <Scopes source={ref} />}
    </div>
  );
}

/** Capa de seguimiento: pide el punto y marca dónde está en el fotograma actual. */
function TrackOverlay() {
  const doc = useApp((s) => s.doc)!;
  const pick = useVideo((s) => s.trackPick), time = useVideo((s) => s.time), selected = useVideo((s) => s.selected);
  const v = getVideo(doc);
  const clip = selected.length === 1 ? findClip(v, selected[0])?.clip : undefined;
  const at = clip && !pick && time >= clip.start - 1e-3 && time < clipEnd(clip) ? trackedPoint(v, clip, { projW: doc.width, projH: doc.height }, time) : null;
  return (
    <>
      {pick && (
        <div className="vid-track-pick" data-testid="track-pick" data-direct-touch onPointerDown={(e) => {
          e.stopPropagation();
          const r = e.currentTarget.getBoundingClientRect();
          pickTrackPoint({ x: ((e.clientX - r.left) / r.width - 0.5) * doc.width, y: ((e.clientY - r.top) / r.height - 0.5) * doc.height });
        }}><span>Pulsa el punto que quieres seguir</span></div>
      )}
      {at && <i className="vid-track-mark" data-testid="track-mark" style={{ left: `${(0.5 + at.x / doc.width) * 100}%`, top: `${(0.5 + at.y / doc.height) * 100}%` }} />}
    </>
  );
}

export const GUIDES = [{ id: "", name: "Sin guía" }, { id: "ig-story", name: "Guía: Reel de Instagram" }, { id: "tt-video", name: "Guía: TikTok" }, { id: "fb-story", name: "Guía: historia de Facebook" }];

/** Zonas seguras de la plataforma, solo en pantalla. */
function SafeGuides({ id }: { id: string }) {
  const f = id ? formatById(id) : undefined;
  if (!f) return null;
  const pct = (n: number) => `${n * 100}%`;
  return (
    <div className="vid-guides" data-testid="safe-guides" aria-hidden="true">
      {f.avoid.map((a) => <div key={a.label} className="vg-avoid" style={{ left: pct(a.x), top: pct(a.y), width: pct(a.width), height: pct(a.height) }}><span>{a.label}</span></div>)}
      <div className="vg-safe" style={{ left: pct(f.safe.left), top: pct(f.safe.top), right: pct(f.safe.right), bottom: pct(f.safe.bottom) }} />
    </div>
  );
}

const HIST_COLORS = { r: "#ff5a5a", g: "#4cd964", b: "#5ab0ff", y: "#d0d0d0" } as const;

function Scopes({ source }: { source: React.RefObject<HTMLCanvasElement | null> }) {
  const time = useVideo((s) => s.time);
  const doc = useApp((s) => s.doc);
  const wave = useRef<HTMLCanvasElement>(null), hist = useRef<HTMLCanvasElement>(null), vec = useRef<HTMLCanvasElement>(null), parade = useRef<HTMLCanvasElement>(null);
  const [stats, setStats] = useState<ScopeData["stats"] | null>(null);
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const src = source.current; if (!src || !src.width) return;
      const w = 192, h = Math.max(1, Math.round((192 * src.height) / src.width));
      const tmp = document.createElement("canvas"); tmp.width = w; tmp.height = h;
      const tc = tmp.getContext("2d", { willReadFrequently: true })!; tc.drawImage(src, 0, 0, w, h);
      const d = computeScopes(tc.getImageData(0, 0, w, h).data, w, h);
      setStats(d.stats);
      paint(wave.current, d.cols, 256, (img) => {
        for (let c = 0; c < d.cols; c++)
          for (let y = 0; y < 256; y++) {
            const v = d.waveform[c * 256 + y];
            if (v <= 0) continue;
            for (let k = -2; k <= 2; k++) {
              const yy = Math.min(255, Math.max(0, y + k));
              const o = ((255 - yy) * d.cols + c) * 4;
              img[o] = 90; img[o + 1] = Math.max(img[o + 1], 140 + 115 * v); img[o + 2] = 130; img[o + 3] = 255;
            }
          }
      });
      paint(parade.current, d.cols * 3, 256, (img) => {
        const colors = [[255, 90, 90], [76, 217, 100], [90, 176, 255]];
        [d.parade.r, d.parade.g, d.parade.b].forEach((data, ch) => {
          for (let c = 0; c < d.cols; c++)
            for (let y = 0; y < 256; y++) {
              const v = data[c * 256 + y];
              if (v <= 0) continue;
              const k = 0.5 + 0.5 * v;
              for (let j = -2; j <= 2; j++) {
                const yy = Math.min(255, Math.max(0, y + j)), o = ((255 - yy) * d.cols * 3 + ch * d.cols + c) * 4;
                img[o] = colors[ch][0] * k; img[o + 1] = colors[ch][1] * k; img[o + 2] = colors[ch][2] * k; img[o + 3] = 255;
              }
            }
        });
      });
      paint(vec.current, d.size, d.size, (img) => {
        for (let i = 0; i < d.vector.length; i++) {
          const v = d.vector[i];
          if (v <= 0) continue;
          const k = 0.45 + 0.55 * v, x0 = i % d.size, y0 = Math.floor(i / d.size);
          for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
            const x = Math.min(d.size - 1, x0 + dx), y = Math.min(d.size - 1, y0 + dy), o = (y * d.size + x) * 4;
            img[o] = 255 * k; img[o + 1] = 210 * k; img[o + 2] = 255 * k; img[o + 3] = 255;
          }
        }
      });
      const hc = hist.current;
      if (hc) {
        hc.width = 256; hc.height = 100; const x = hc.getContext("2d")!; x.clearRect(0, 0, 256, 100); x.globalCompositeOperation = "lighter";
        for (const k of ["r", "g", "b"] as const) { x.fillStyle = HIST_COLORS[k] + "99"; for (let i = 0; i < 256; i++) x.fillRect(i - 1, 100 - d.hist[k][i] * 100, 3, d.hist[k][i] * 100); }
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [time, doc?.timeline, source]);
  return (
    <div className="vid-scopes" data-testid="scopes">
      <figure><canvas ref={wave} data-testid="scope-wave" /><figcaption>Forma de onda</figcaption></figure>
      <figure><canvas ref={parade} data-testid="scope-parade" /><figcaption>Parada RGB</figcaption></figure>
      <figure><canvas ref={hist} data-testid="scope-hist" /><figcaption>Histograma RGB</figcaption></figure>
      <figure><canvas ref={vec} data-testid="scope-vec" /><figcaption>Vectorscopio</figcaption></figure>
      {stats && <div className="scope-stats" data-testid="scope-stats">Luma {Math.round(stats.min)}–{Math.round(stats.max)} · media {Math.round(stats.mean)} · fuera de rango {stats.clipped.toFixed(1)}%</div>}
    </div>
  );
}

function paint(c: HTMLCanvasElement | null, w: number, h: number, fill: (img: Uint8ClampedArray) => void) {
  if (!c) return; c.width = w; c.height = h;
  const x = c.getContext("2d")!; const img = x.createImageData(w, h); fill(img.data); x.putImageData(img, 0, 0);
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
        <button className="vbtn play" data-testid="play" title={playing ? "Pausa (Espacio)" : "Reproducir (Espacio)"} onClick={transport.toggle}><span key={String(playing)} className="ico-swap"><Icon name={playing ? "pause" : "play"} size={22} /></span></button>
        <button className="vbtn" title="Un fotograma adelante (→)" onClick={() => transport.step(1)}><Icon name="stepFwd" size={18} /></button>
        <button className="vbtn" title="Ir al final (Fin)" onClick={transport.end}><Icon name="skipEnd" size={18} /></button>
      </div>
      <div className="vt-rate">{playing && (rate !== 1 || dir === -1) ? `${dir === -1 ? "◀ " : ""}${rate}×` : <span title="J retrocede · K pausa · L avanza (pulsa de nuevo para acelerar)">J K L</span>}</div>
    </div>
  );
}
