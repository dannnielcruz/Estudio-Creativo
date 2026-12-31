import { useEffect, useRef } from "react";
import { useApp } from "../store";
import { ACCENT_THEMES, useAppearance } from "../appearanceStore";
import { useTouch } from "../touch/touchStore";
import { DEFAULT_PREFS, HISTORY_STEPS, MEMORY_MB, usePrefs } from "../prefsStore";
import { useShortcuts } from "../shortcuts/dialogStore";
import { UI_SCALES, scaleLabel } from "../uiScale";
import { useSchool } from "../school/schoolStore";
import { Block, Field, Num, Segmented } from "./newProject/fields";

function Check({ label, id, checked, onChange }: { label: string; id: string; checked: boolean; onChange(v: boolean): void }) {
  return <label className="opt"><input type="checkbox" data-testid={id} checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}</label>;
}

/** Preferencias de la app en este equipo. Todo se aplica al momento. */
export function PreferencesDialog() {
  const open = usePrefs((s) => s.open);
  return open ? <Body /> : null;
}

function Body() {
  const prefs = usePrefs();
  const look = useAppearance();
  const touch = useTouch();
  const { theme, setTheme, snapEdges, setSnapEdges, gridSize, setGridSize } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  const close = () => usePrefs.getState().show(false);
  useEffect(() => {
    ref.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, []);
  const go = (fn: () => void) => { close(); fn(); };
  const setStep = (n: number) => { prefs.set({ gridStep: n }); if (gridSize > 0) setGridSize(usePrefs.getState().gridStep); };
  const reset = () => {
    prefs.set(DEFAULT_PREFS);
    look.set({ accent: "clasico", tint: true, sounds: false, reduceMotion: false, highContrast: false, uiScale: 1 });
    touch.setTabletMode("auto"); touch.setFingerMode("pan"); touch.setTiltShading(false);
    setSnapEdges(true);
    if (gridSize > 0) setGridSize(DEFAULT_PREFS.gridStep);
  };
  return (
    <div className="modal-scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="modal photo-dialog" role="dialog" aria-modal="true" aria-labelledby="prefs-title" data-testid="preferences" tabIndex={-1} ref={ref}>
        <header className="modal-head"><h2 id="prefs-title">Preferencias</h2></header>
        <div style={{ overflowY: "auto", minHeight: 0, flex: "1 1 auto" }}>
          <Block title="Apariencia">
            <Field label="Tema"><Segmented label="Tema" value={theme} options={[["light", "Claro"], ["dark", "Oscuro"]]} onChange={setTheme} testid="pref-theme" /></Field>
            <Field label="Colores de los modos"><Segmented label="Colores de los modos" value={look.accent} options={ACCENT_THEMES.map((t): [typeof look.accent, string] => [t.id, t.label])} onChange={(accent) => look.set({ accent })} /></Field>
            <Check id="pref-tint" label="Tinte del modo en menús y botones" checked={look.tint} onChange={(v) => look.set({ tint: v })} />
            <Check id="pref-sounds" label="Sonidos sutiles" checked={look.sounds} onChange={(v) => look.set({ sounds: v })} />
            <Check id="pref-motion" label="Reducir movimiento" checked={look.reduceMotion} onChange={(v) => look.set({ reduceMotion: v })} />
            <Check id="pref-contrast" label="Alto contraste" checked={look.highContrast} onChange={(v) => look.set({ highContrast: v })} />
          </Block>
          <Block title="Interfaz">
            <Field label="Tamaño"><Segmented label="Tamaño de la interfaz" value={look.uiScale} options={UI_SCALES.map((v): [typeof v, string] => [v, scaleLabel(v)])} onChange={(uiScale) => look.set({ uiScale })} testid="pref-scale" /></Field>
            {look.shownScale < look.uiScale && <p className="hint">En esta ventana cabe hasta {scaleLabel(look.shownScale)}.</p>}
            <Field label="Diseño"><Segmented label="Diseño" value={touch.tabletMode} options={[["auto", "Automático"], ["on", "Tablet"], ["off", "Escritorio"]]} onChange={touch.setTabletMode} /></Field>
            {touch.touchCapable && (
              <>
                <Field label="Un dedo"><Segmented label="Un dedo" value={touch.fingerMode} options={[["pan", "Mueve la vista"], ["tool", "Usa la herramienta"]]} onChange={touch.setFingerMode} /></Field>
                <Check id="pref-tilt" label="Sombrear al inclinar el lápiz" checked={touch.tiltShading} onChange={touch.setTiltShading} />
              </>
            )}
          </Block>
          <Block title="Lienzo">
            <Check id="pref-snap" label="Guías automáticas con imán" checked={snapEdges} onChange={setSnapEdges} />
            <Field label="Separación de la cuadrícula (px)"><Num label="Separación de la cuadrícula" testid="pref-grid" value={prefs.gridStep} min={2} max={500} onChange={setStep} /></Field>
          </Block>
          <Block title="Rendimiento">
            <Field label="Pasos para deshacer"><Segmented label="Pasos para deshacer" value={prefs.historySteps} options={HISTORY_STEPS.map((n): [number, string] => [n, String(n)])} onChange={(historySteps) => prefs.set({ historySteps })} testid="pref-history" /></Field>
            <Field label="Memoria del historial de imágenes"><Segmented label="Memoria del historial de imágenes" value={prefs.memoryMB} options={MEMORY_MB.map((n): [number, string] => [n, n < 1024 ? `${n} MB` : `${n / 1024} GB`])} onChange={(memoryMB) => prefs.set({ memoryMB })} /></Field>
            <p className="hint">En equipos con 8 GB conviene 1 GB o menos.</p>
          </Block>
          <Block title="Ayuda">
            <div className="row">
              <button className="btn sm" data-testid="pref-shortcuts" onClick={() => go(() => useShortcuts.getState().show())}>Atajos de teclado…</button>
              <button className="btn sm" data-testid="pref-school" onClick={() => go(() => useSchool.getState().openCatalog())}>Escuela…</button>
            </div>
          </Block>
        </div>
        <div className="modal-actions">
          <button className="btn primary" onClick={close} data-testid="prefs-close">Listo</button>
          <button className="btn" data-testid="prefs-reset" onClick={reset}>Restablecer</button>
        </div>
      </div>
    </div>
  );
}
