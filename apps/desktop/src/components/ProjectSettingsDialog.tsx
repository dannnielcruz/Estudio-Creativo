import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import {
  DEFAULT_AUDIO, VIDEO_FPS, activeComp, audioSettings, clampSize, fpsLabel, getMotion, marginGuides, pxToUnit, renameDocument, resizeCanvas, setColorMode,
  setProjectFps, unitToPx, updateComposition, withSetup, type DocUnit, type StudioDocument,
} from "@estudio/document";
import { useApp } from "../store";
import { gamutHex } from "../colorMode";
import { Background, Block, Field, Num, Segmented, SizeFields } from "./newProject/fields";

export const useProjectSettings = create<{ open: boolean; set(open: boolean): void }>((set) => ({ open: false, set: (open) => set({ open }) }));

interface Form {
  name: string; width: number; height: number; unit: DocUnit; dpi: number; dpiTouched: boolean;
  background: string | null; cmyk: boolean; bleedMm: number; marginPx: number;
  fps: number; duration: number; sampleRate: 48000 | 44100; channels: 1 | 2;
}

function formOf(d: StudioDocument): Form {
  return {
    name: d.name, width: d.width, height: d.height, unit: d.setup?.unit ?? "px", dpi: d.setup?.dpi ?? 72, dpiTouched: false,
    background: d.background, cmyk: d.colorMode === "cmyk", bleedMm: d.setup?.bleedMm ?? 0, marginPx: 0,
    fps: d.timeline.fps, duration: activeComp(getMotion(d)).duration, ...(d.setup?.audio ?? DEFAULT_AUDIO),
  };
}

/** Aplica al documento solo lo que cambió (un único paso de deshacer). */
function applyForm(d: StudioDocument, f: Form, was: Form): StudioDocument {
  let n = d;
  if (f.name.trim() && f.name !== was.name) n = renameDocument(n, f.name);
  const w = clampSize(f.width), h = clampSize(f.height);
  if (w !== d.width || h !== d.height) n = resizeCanvas(n, w, h);
  if (f.background !== was.background) n = { ...n, background: f.background };
  if (f.cmyk !== was.cmyk) n = setColorMode(n, f.cmyk ? "cmyk" : "rgb");
  if (f.fps !== was.fps) n = setProjectFps(n, f.fps);
  if (f.duration !== was.duration) n = updateComposition(n, activeComp(getMotion(n)).id, { duration: f.duration });
  const audio = audioSettings(d);
  const patch = {
    ...(f.unit !== was.unit ? { unit: f.unit } : {}),
    // Con una unidad física la resolución define el tamaño en papel, así que se guarda.
    ...(f.dpiTouched || (f.unit !== was.unit && f.unit !== "px") ? { dpi: f.dpi } : {}),
    ...(f.bleedMm !== was.bleedMm ? { bleedMm: f.bleedMm } : {}),
    ...(f.sampleRate !== audio.sampleRate || f.channels !== audio.channels ? { audio: { sampleRate: f.sampleRate, channels: f.channels } } : {}),
  };
  if (Object.keys(patch).length) n = withSetup(n, patch);
  if (f.marginPx > 0) n = marginGuides(n, f.marginPx);
  return n === d ? d : { ...n, updatedAt: Date.now() };
}

/** Ajustes del proyecto: lo definido al crearlo, editable en cualquier momento y desde cualquier modo. */
export function ProjectSettingsDialog() {
  const open = useProjectSettings((s) => s.open);
  const hasDoc = useApp((s) => !!s.doc && s.screen === "editor");
  return open && hasDoc ? <Dialog /> : null;
}

function Dialog() {
  const close = () => useProjectSettings.getState().set(false);
  const [doc] = useState(() => useApp.getState().doc!);
  const [was] = useState(() => formOf(doc));
  const [f, setF] = useState<Form>(was);
  const set = (patch: Partial<Form>) => setF((s) => ({ ...s, ...patch }));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus(); }, []);
  // El tamaño del lienzo solo se cambia aquí con una sola mesa; con varias o con pantallas, cada una tiene el suyo.
  const oneCanvas = doc.artboards.length <= 1 && !doc.ui;

  const ok = () => {
    const s = useApp.getState();
    const next = applyForm(doc, f, was);
    if (next !== doc) {
      s.commit("Ajustes del proyecto", (d) => applyForm(d, f, was));
      if (f.width !== was.width || f.height !== was.height) s.setView({ fitted: true });
      if (f.marginPx > 0) s.setShowRulers(true);
      if (f.cmyk && !was.cmyk) s.setColors({ fg: gamutHex(s.fg), bg: gamutHex(s.bg) });
    }
    close();
  };
  const margin = f.unit;

  return createPortal(
    <div className="modal-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="modal project-settings" role="dialog" aria-modal="true" aria-labelledby="ps-title" data-testid="project-settings" tabIndex={-1} ref={box}
        onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
        <header className="modal-head"><h2 id="ps-title">Ajustes del proyecto</h2></header>
        <div className="np-details">
          <label className="np-name"><span className="np-label">Nombre</span><input type="text" data-testid="ps-name" value={f.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <Block title="Lienzo" scope="Todo el proyecto">
            {oneCanvas ? <SizeFields width={f.width} height={f.height} unit={f.unit} dpi={f.dpi} units onSize={(width, height) => set({ width, height })} onUnit={(unit) => set({ unit })} />
              : <p className="hint np-field wide">Este proyecto tiene varias mesas o pantallas: el tamaño de cada una se cambia en su modo.</p>}
            <Field label="Resolución"><Num label="Resolución en píxeles por pulgada" testid="ps-dpi" value={f.dpi} min={1} max={2400} suffix="ppp" onChange={(dpi) => set({ dpi, dpiTouched: true })} /></Field>
            <Background value={f.background} onChange={(background) => set({ background: background ?? null })} />
            <Field label="Modo de color" wide><Segmented label="Modo de color" testid="ps-cmyk" value={f.cmyk ? 1 : 0} options={[[0, "RGB (pantalla)"], [1, "CMYK (imprenta)"]]} onChange={(v) => set({ cmyk: v === 1 })} /></Field>
          </Block>
          <Block title="Imprenta" scope="Todo el proyecto">
            <Field label="Sangrado"><Num label="Sangrado en milímetros" testid="ps-bleed" value={f.bleedMm} min={0} max={10} step={0.5} suffix="mm" onChange={(bleedMm) => set({ bleedMm })} /></Field>
            <Field label="Añadir guías de margen"><Num label="Márgenes" testid="ps-margin" value={pxToUnit(f.marginPx, margin, f.dpi)} min={0} max={pxToUnit(4096, margin, f.dpi)} step={margin === "px" || margin === "mm" ? 1 : 0.1} suffix={margin} onChange={(v) => set({ marginPx: unitToPx(v, margin, f.dpi) })} /></Field>
          </Block>
          <Block title="Tiempo y audio" scope="Video y Motion">
            <Field label="Fotogramas por segundo"><select aria-label="Fotogramas por segundo" data-testid="ps-fps" value={f.fps} onChange={(e) => set({ fps: +e.target.value })}>{[...new Set([12, 15, ...VIDEO_FPS, was.fps])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{fpsLabel(n)} fps</option>)}</select></Field>
            <Field label="Duración de la animación"><Num label="Duración en segundos" testid="ps-duration" value={f.duration} min={0.1} max={600} step={0.5} suffix="s" onChange={(duration) => set({ duration })} /></Field>
            <Field label="Audio del video exportado" wide>
              <Segmented label="Frecuencia de muestreo" testid="ps-rate" value={f.sampleRate} options={[[48000, "48 kHz"], [44100, "44,1 kHz"]]} onChange={(sampleRate) => set({ sampleRate })} />
              <Segmented label="Canales de audio" testid="ps-channels" value={f.channels} options={[[2, "Estéreo"], [1, "Mono"]]} onChange={(channels) => set({ channels })} />
            </Field>
          </Block>
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={close}>Cancelar</button>
          <button className="btn primary" data-testid="ps-ok" onClick={ok}>Aplicar</button>
        </div>
      </div>
    </div>,
    document.querySelector(".app") ?? document.body,
  );
}
