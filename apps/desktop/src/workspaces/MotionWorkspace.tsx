import { scrollCue } from "../chrome/scrollCue";
import { GeneratorSection } from "../components/GeneratorSection";
import { useEffect } from "react";
import { LottieNotes, pickLottie } from "../motion/lottieImport";
import { fpsLabel, buildShape, newPathLayer, newShapeLayer, newTextLayer, addLayer } from "@estudio/document";
import { useApp } from "../store";
import { pickFiles } from "../platform";
import { MotionCanvas } from "../components/MotionCanvas";
import { MotionTimeline } from "../components/MotionTimeline";
import { RigSection } from "../components/MotionRig";
import { StatesSection } from "../components/MotionStates";
import { CameraSection, CompositionSection, EaseSection, ExportSection, LayerSection, OnionSection, PresetsSection, PropertiesSection, runExport } from "../components/MotionPanels";
import { HistoryPanel } from "../components/Panels";
import { Icon } from "../components/Icon";
import { compOf, stepFrames, togglePlay, useMotion } from "../motion/motionStore";
import { EXPORT_INFO } from "../motion/motionExport";
import "../motion/motion.css";
import { typing } from "../shortcuts/keys";
import { PanelPin } from "../touch/PanelPin";

function MotionOptions() {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit); const activeId = useApp((s) => s.activeLayerId);
  const onion = useMotion((s) => s.onion); const setOnion = useMotion((s) => s.setOnion);
  const kind = useMotion((s) => s.exportKind); const busy = useMotion((s) => s.exporting);
  const comp = compOf(doc)!;
  const add = (label: string, make: () => ReturnType<typeof newTextLayer> | ReturnType<typeof newShapeLayer> | ReturnType<typeof newPathLayer>) => {
    const layer = make();
    commit(label, (d) => addLayer(d, layer, activeId));
    useApp.getState().setActive(layer.id);
  };
  const cx = doc.width / 2, cy = doc.height / 2, u = Math.min(doc.width, doc.height);
  return (
    <div className="optionsbar wrap" ref={scrollCue} role="toolbar" aria-label="Opciones de Motion">
      <div className="mo-addbar" role="group" aria-label="Agregar capa">
        <button className="btn sm" onClick={() => { const fs = Math.round(u / 7); add("Nuevo texto", () => newTextLayer({ x: Math.round(cx - fs * 1.6), y: Math.round(cy - fs * 0.6), fontSize: fs, text: "Hola", bold: true, color: "#191b24" })); }} data-act="add-text"><Icon name="text" size={14} /> Texto</button>
        <button className="btn sm" onClick={() => { const s = Math.round(u / 4); add("Nuevo rectángulo", () => newShapeLayer({ x: Math.round(cx - s / 2), y: Math.round(cy - s / 2), width: s, height: s, shape: "rect", radius: Math.round(s / 8), fill: "#ec4899" })); }} data-act="add-rect"><Icon name="square" size={14} /> Rectángulo</button>
        <button className="btn sm" onClick={() => { const s = Math.round(u / 4); add("Nueva elipse", () => newShapeLayer({ x: Math.round(cx - s / 2), y: Math.round(cy - s / 2), width: s, height: s, shape: "ellipse", fill: "#6d5efc" })); }} data-act="add-ellipse"><Icon name="circle" size={14} /> Elipse</button>
        <button className="btn sm" onClick={() => { const s = Math.round(u / 4); add("Nueva estrella", () => ({ ...newPathLayer({ x: Math.round(cx - s / 2), y: Math.round(cy - s / 2), subpaths: buildShape("star", s, s), fill: "#f59e0b" }), name: "Estrella" })); }}>★ Estrella</button>
        <button className="btn sm" onClick={async () => { const f = await pickFiles("image/*", true); for (const x of f) await useApp.getState().importImage(x); }}><Icon name="image" size={14} /> Imagen</button>
        <button className="btn sm" onClick={() => void pickLottie()} data-act="import-lottie" title="Traer una animación Lottie (.json o .lottie) como capas editables"><Icon name="upload" size={14} /> Lottie</button>
      </div>
      <span className="vsep" />
      <div className="btn-row">
        <button className="btn sm" disabled={!activeId} onClick={() => useApp.getState().duplicateActive()}><Icon name="copy" size={14} /> Duplicar</button>
        <button className="btn sm" disabled={!activeId} onClick={() => useApp.getState().deleteActive()}><Icon name="trash" size={14} /> Eliminar capa</button>
      </div>
      <span className="vsep" />
      <button className={"btn sm" + (onion.on ? " primary" : "")} aria-pressed={onion.on} onClick={() => setOnion({ on: !onion.on })} title="Muestra fotogramas anteriores (rojo) y siguientes (verde)" data-act="onion"><Icon name="onion" size={14} /> Papel cebolla</button>
      <span className="hint small">{comp.name} · {fpsLabel(comp.fps)} fps · {comp.duration}s</span>
      <span className="grow" />
      <LottieNotes />
      <button className="btn sm" disabled={busy !== null} onClick={() => void runExport()}><Icon name="download" size={14} /> {busy !== null ? `Exportando ${Math.round(busy * 100)}%` : `Exportar ${EXPORT_INFO[kind].label}`}</button>
    </div>
  );
}

export function MotionWorkspace() {
  const playing = useMotion((s) => s.playing);
  // Reproducción
  useEffect(() => {
    if (!playing) return;
    let raf = 0; let last = performance.now();
    const tick = (now: number) => {
      const m = useMotion.getState(); const c = compOf(useApp.getState().doc);
      if (!c) return;
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      let nt = m.t + dt;
      if (nt >= c.duration) {
        if (m.loop) nt = nt % c.duration;
        else { m.setT(c.duration); m.setPlaying(false); return; }
      }
      m.setT(nt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); const m = useMotion.getState(); const c = compOf(useApp.getState().doc); if (c) m.setT(Math.round(m.t * c.fps) / c.fps); };
  }, [playing]);
  // Al salir del espacio se pausa
  useEffect(() => () => useMotion.getState().setPlaying(false), []);
  // Que el tiempo nunca pase de la duración (p. ej. al acortarla)
  const dur = useApp((s) => compOf(s.doc)?.duration ?? 0);
  useEffect(() => { const m = useMotion.getState(); if (m.t > dur) m.setT(dur); }, [dur]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement; if (typing(el, e)) return;
      const st = useApp.getState(); if (st.screen !== "editor" || st.workspace !== "motion") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const m = useMotion.getState(); const c = compOf(st.doc);
      if (e.code === "Space") { e.preventDefault(); togglePlay(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); stepFrames(e.shiftKey ? -10 : -1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); stepFrames(e.shiftKey ? 10 : 1); }
      else if (e.key === "Home") { e.preventDefault(); m.setPlaying(false); m.setT(0); }
      else if (e.key === "End" && c) { e.preventDefault(); m.setPlaying(false); m.setT(c.duration); }
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);

  return (
    <div className="ws ws-motion">
      <MotionOptions />
      <div className="ws-body">
        <div className="mo-main">
          <MotionCanvas />
          <MotionTimeline />
        </div>
        <aside className="sidepanel"><PanelPin side="right" />
          <CompositionSection />
          <CameraSection />
          <PropertiesSection />
          <PresetsSection />
          <RigSection />
          <EaseSection />
          <StatesSection />
          <LayerSection />
          <GeneratorSection animated />
          <OnionSection />
          <ExportSection />
          <HistoryPanel />
        </aside>
      </div>
    </div>
  );
}
