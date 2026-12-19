import { useEffect, useMemo, useRef, useState } from "react";
import { hotspots, layoutRoot, renderFrameSvg, renderSmartFrame, startPlay, stepPlay, type Interaction, type PlayState } from "@estudio/document";
import { useApp } from "../../store";
import { useUi } from "../../uiStore";
import { measurer } from "../../uiActions";
import { UiIcon } from "./UiIcon";

interface Anim { from: string; to: string; type: Interaction["transition"]["type"]; duration: number; easing: string; key: number }

const EASE: Record<string, (k: number) => number> = {
  linear: (k) => k, ease: (k) => k * k * (3 - 2 * k), "ease-in": (k) => k * k, "ease-out": (k) => 1 - (1 - k) * (1 - k), "ease-in-out": (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2),
};

/** Reproductor del prototipo: navega entre pantallas con las transiciones definidas. */
export function UiPlayer() {
  const doc = useApp((s) => s.doc)!; const ui = doc.ui!;
  const [st, setSt] = useState<PlayState | null>(() => startPlay(ui));
  const [anim, setAnim] = useState<Anim | null>(null);
  const [showSpots, setShowSpots] = useState(false);
  const [smartT, setSmartT] = useState(0);
  const [box, setBox] = useState({ w: 900, h: 700 });
  const wrap = useRef<HTMLDivElement>(null); const toRef = useRef<HTMLDivElement>(null); const fromRef = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = wrap.current; if (!el) return; const f = () => setBox({ w: el.clientWidth, h: el.clientHeight }); f(); const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect(); }, []);
  const close = () => useUi.getState().setPlaying(false);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, []);

  const frameSvg = (id: string) => renderFrameSvg(ui, id, { assets: doc.assets, measurer, idPrefix: "p" + id.slice(-4) });
  const smart = anim?.type === "smart" ? renderSmartFrame(ui, anim.from, anim.to, smartT, { assets: doc.assets, measurer, idPrefix: "sm" }, measurer) : null;
  const cur = st ? frameSvg(st.current) : null; const prev = anim && !smart ? frameSvg(anim.from) : null;
  const spots = useMemo(() => { if (!st) return []; const l = layoutRoot(ui, st.current, measurer); return l ? hotspots(l, ui) : []; }, [ui, st]);

  const go = (i: Interaction) => {
    if (!st) return; const r = stepPlay(ui, st, i); if (!r) return;
    setAnim(r.transition && r.transition.type !== "instant" ? { from: st.current, to: r.state.current, type: r.transition.type, duration: r.transition.duration, easing: r.transition.easing, key: Date.now() } : null);
    setSt(r.state);
  };
  // animación
  useEffect(() => {
    if (!anim) return;
    if (anim.type === "smart") {
      const ease = EASE[anim.easing] ?? EASE.ease; const t0 = performance.now(); let raf = 0; setSmartT(0);
      const tick = (now: number) => { const k = Math.min(1, (now - t0) / Math.max(1, anim.duration)); setSmartT(ease(k)); if (k < 1) raf = requestAnimationFrame(tick); else setAnim(null); };
      raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
    }
    const to = toRef.current, from = fromRef.current; if (!to) return;
    const dist: Record<string, [string, string]> = { "slide-left": ["translateX(100%)", "translateX(-30%)"], "slide-right": ["translateX(-100%)", "translateX(30%)"], "slide-up": ["translateY(100%)", "translateY(-30%)"], "slide-down": ["translateY(-100%)", "translateY(30%)"] };
    const opts: KeyframeAnimationOptions = { duration: anim.duration, easing: anim.easing, fill: "both" };
    let a: Animation;
    if (anim.type === "dissolve") a = to.animate([{ opacity: 0 }, { opacity: 1 }], opts);
    else { const [en, ex] = dist[anim.type]; a = to.animate([{ transform: en }, { transform: "none" }], opts); from?.animate([{ transform: "none" }, { transform: ex }], opts); }
    a.onfinish = () => setAnim(null);
    return () => { a.cancel(); };
  }, [anim?.key]);  
  // disparadores "después de un tiempo"
  useEffect(() => {
    const timers = spots.filter((h) => h.interaction.trigger === "after").map((h) => setTimeout(() => go(h.interaction), Math.max(0, h.interaction.delay)));
    return () => timers.forEach(clearTimeout);
  }, [st?.current]);  

  const s = cur ? Math.min(1, (box.w - 40) / cur.width, (box.h - 40) / cur.height) : 1;
  return (
    <div className="player-backdrop" data-testid="ui-player" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="player-bar">
        <b>Prototipo</b><span className="hint small">{ui.nodes[st?.current ?? ""]?.name}</span><span className="grow" />
        <label className="opt"><input type="checkbox" checked={showSpots} onChange={(e) => setShowSpots(e.target.checked)} /> Mostrar zonas interactivas</label>
        <button className="btn sm" onClick={() => { setAnim(null); setSt(startPlay(ui)); }} data-act="restart"><UiIcon name="restart" size={14} /> Reiniciar</button>
        <button className="btn sm" disabled={!st?.stack.length} onClick={() => st && st.stack.length && go({ id: "x", trigger: "click", delay: 0, action: "back", target: null, transition: { type: "slide-right", duration: 250, easing: "ease-out" } })}><UiIcon name="back" size={14} /> Atrás</button>
        <button className="btn sm" onClick={close} data-act="close-player"><UiIcon name="x" size={14} /> Cerrar</button>
      </div>
      <div className="player-stage" ref={wrap}>
        {cur && st && (
          <div className="player-device" style={{ width: cur.width * s, height: cur.height * s }}>
            <div className="player-scale" style={{ width: cur.width, height: cur.height, transform: `scale(${s})` }}>
              {anim && prev && <div ref={fromRef} className="layer" dangerouslySetInnerHTML={{ __html: prev.svg }} />}
              {smart ? <div className="layer" data-testid="smart-frame" dangerouslySetInnerHTML={{ __html: smart.svg }} />
                : <div ref={toRef} className="layer" key={st.current + (anim?.key ?? "")} dangerouslySetInnerHTML={{ __html: cur.svg }} />}
              {!anim && spots.map((h, i) => (
                <div key={h.interaction.id + i} className={"hotspot" + (showSpots ? " show" : "")} data-hotspot={h.nodeId} style={{ left: h.x, top: h.y, width: h.w, height: h.h }}
                  onClick={() => h.interaction.trigger === "click" && go(h.interaction)} onMouseEnter={() => h.interaction.trigger === "hover" && go(h.interaction)} />
              ))}
            </div>
          </div>
        )}
        {!cur && <p className="hint">Crea al menos una pantalla para reproducir el prototipo.</p>}
      </div>
    </div>
  );
}
