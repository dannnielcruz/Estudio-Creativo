import { useEffect, useId, useRef, useState } from "react";
import { ACCENT_THEMES, useAppearance, type AccentTheme } from "../appearanceStore";
import { play } from "../chrome/sound";
import { Icon } from "./Icon";
import { useTouch } from "../touch/touchStore";
import { usePrefs } from "../prefsStore";
import { UI_SCALES, scaleLabel } from "../uiScale";

const SWATCH: Record<AccentTheme, string[]> = {
  clasico: ["#266cdd", "#976817", "#1b7e73", "#9646e2", "#d02c7d"],
  pastel: ["#88a7dd", "#ddbe88", "#88ddd3", "#b588dd", "#dd88b2"],
  neon: ["#1569f9", "#ffb83d", "#3dffe8", "#b866ff", "#ff3d9e"],
};

/** Apariencia: tema de acento de los modos, tinte tenue del modo, sonidos (apagados por defecto), movimiento reducido, alto contraste y tamaño. */
export function AppearanceMenu() {
  const { accent, tint, sounds, reduceMotion, highContrast, uiScale, shownScale, set } = useAppearance();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const id = useId();
  const tabletMode = useTouch((t) => t.tabletMode);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="menu appearance" ref={wrap} data-open={open}>
      <button className="icon-btn" aria-haspopup="dialog" aria-expanded={open} aria-controls={id} data-testid="appearance-open" title={open ? undefined : "Apariencia: colores, contraste, tamaño, sonidos y movimiento"} aria-label="Apariencia" onClick={() => setOpen(!open)}>
        <Icon name="palette" />
      </button>
      <div className="menu-pop appearance-pop" id={id} role="dialog" aria-label="Apariencia" data-open={open} hidden={!open} inert={!open}>
        <h3>Colores de los modos</h3>
        <div className="accent-options" role="radiogroup" aria-label="Tema de acento">
          {ACCENT_THEMES.map((t) => (
            <button key={t.id} role="radio" aria-checked={accent === t.id} className={"accent-opt" + (accent === t.id ? " on" : "")} data-testid={`accent-${t.id}`} onClick={() => { set({ accent: t.id }); play("pop"); }}>
              <span className="accent-dots" aria-hidden>{SWATCH[t.id].map((c) => <i key={c} style={{ background: c }} />)}</span>
              <strong>{t.label}</strong><small>{t.hint}</small>
            </button>
          ))}
        </div>
        <button role="switch" aria-checked={tint} className="switch-row" data-testid="tint-toggle" onClick={() => set({ tint: !tint })}>
          <span><strong>Tinte del modo</strong><small>Un tono sutil del modo en menús y botones</small></span><i className="switch" aria-hidden />
        </button>
        <button role="switch" aria-checked={sounds} className="switch-row" data-testid="sounds-toggle" onClick={() => { set({ sounds: !sounds }); if (!sounds) setTimeout(() => play("pop"), 30); }}>
          <span><strong>Sonidos sutiles</strong><small>Al cambiar de modo, guardar y exportar</small></span><i className="switch" aria-hidden />
        </button>
        <button role="switch" aria-checked={reduceMotion} className="switch-row" data-testid="motion-toggle" onClick={() => set({ reduceMotion: !reduceMotion })}>
          <span><strong>Reducir movimiento</strong><small>Fundidos en lugar de desplazamientos y rebotes</small></span><i className="switch" aria-hidden />
        </button>
        <button role="switch" aria-checked={highContrast} className="switch-row" data-testid="contrast-toggle" onClick={() => set({ highContrast: !highContrast })}>
          <span><strong>Alto contraste</strong><small>Fondos lisos, letra más marcada y bordes visibles</small></span><i className="switch" aria-hidden />
        </button>
        <h3>Tamaño de la interfaz</h3>
        <div className="scale-options" role="radiogroup" aria-label="Tamaño de la interfaz" data-testid="scale-options">
          {UI_SCALES.map((v) => (
            <button key={v} role="radio" aria-checked={uiScale === v} className={"accent-opt" + (uiScale === v ? " on" : "")} data-testid={`scale-${Math.round(v * 100)}`} onClick={() => set({ uiScale: v })}>{scaleLabel(v)}</button>
          ))}
        </div>
        {shownScale < uiScale && <p className="hint" data-testid="scale-clamped">En esta ventana cabe hasta {scaleLabel(shownScale)}.</p>}
        <h3>Interfaz</h3>
        <div className="accent-options" role="radiogroup" aria-label="Interfaz" data-testid="layout-options">
          {([["auto", "Automática", "Tablet con la pantalla; escritorio si conectas ratón (Samsung DeX)"], ["on", "Tablet", "Paneles a la vista y botones grandes"], ["off", "Escritorio", "Menús y paneles fijos, con teclado y ratón"]] as const).map(([m, label, hint]) => (
            <button key={m} role="radio" aria-checked={tabletMode === m} className={"accent-opt" + (tabletMode === m ? " on" : "")} data-testid={`layout-${m}`} onClick={() => useTouch.getState().setTabletMode(m)}>
              <strong>{label}</strong><small>{hint}</small>
            </button>
          ))}
        </div>
        <button className="btn sm" data-testid="open-preferences" onClick={() => { setOpen(false); usePrefs.getState().show(); }}>Todas las preferencias…</button>
      </div>
    </div>
  );
}
