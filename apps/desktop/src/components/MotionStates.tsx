import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  MAX_STATES, activeComp, advance, fireEvent, getMotion, machineTime, newState, removeState, startMachine, withComp,
  type MachineAt, type MotionState, type StateEvent,
} from "@estudio/document";
import { useApp } from "../store";
import { useMotion } from "../motion/motionStore";
import { renderMotionFrame } from "../motion/motionRender";
import { Section } from "./Panels";
import { Icon } from "./Icon";
import { NumField } from "./MotionPanels";

const EVENTS: { id: StateEvent; label: string }[] = [
  { id: "click", label: "Al hacer clic" },
  { id: "hover", label: "Al pasar el cursor" },
  { id: "end", label: "Al terminar" },
];

/** Estados de la composición: tramos de la línea de tiempo enlazados entre sí (máquina de estados). */
export function StatesSection() {
  const doc = useApp((s) => s.doc)!;
  const c = activeComp(getMotion(doc));
  const states = c.states ?? [];
  const [testing, setTesting] = useState(false);
  const change = (label: string, fn: (list: MotionState[]) => MotionState[]) =>
    useApp.getState().commit(label, (d) => withComp(d, c.id, (x) => ({ ...x, states: fn(x.states ?? []) })));
  const patch = (id: string, p: Partial<MotionState>, label = "Editar estado") => change(label, (l) => l.map((s) => (s.id === id ? { ...s, ...p } : s)));
  return (
    <Section title="Estados" defaultOpen={states.length > 0}>
      {!states.length && <p className="hint small">Parte la animación en estados (reposo, activo…) que cambian al hacer clic, al pasar el cursor o al terminar.</p>}
      {states.map((s, i) => (
        <div key={s.id} className="inter-card" data-testid="motion-state">
          <div className="btn-row state-head">
            <input type="text" aria-label="Nombre del estado" defaultValue={s.name} key={s.name} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== s.name) patch(s.id, { name: v }); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); e.stopPropagation(); }} />
            <button className="icon-btn sm" title="Quitar estado" onClick={() => change("Quitar estado", (l) => removeState(l, s.id))}><Icon name="trash" size={14} /></button>
          </div>
          {i === 0 && <span className="hint small">Estado inicial</span>}
          <label className="opt-line"><span>Desde</span><NumField value={s.start} step={0.1} min={0} max={s.end} decimals={2} suffix="s" onCommit={(v) => patch(s.id, { start: Math.min(v, s.end) })} /></label>
          <label className="opt-line"><span>Hasta</span><NumField value={s.end} step={0.1} min={s.start} max={c.duration} decimals={2} suffix="s" onCommit={(v) => patch(s.id, { end: Math.max(v, s.start) })} /></label>
          <label className="opt"><input type="checkbox" checked={s.loop} onChange={(e) => patch(s.id, { loop: e.target.checked })} /> Repetir</label>
          {EVENTS.map((ev) => (
            <label key={ev.id} className="opt-line"><span>{ev.label}</span>
              <select aria-label={`${ev.label} en ${s.name}`} data-testid={`state-on-${ev.id}`} value={s.on[ev.id] ?? ""} onChange={(e) => { const on = { ...s.on }; if (e.target.value) on[ev.id] = e.target.value; else delete on[ev.id]; patch(s.id, { on }, "Transición de estado"); }}>
                <option value="">Nada</option>
                {states.map((t) => <option key={t.id} value={t.id}>Ir a {t.name}</option>)}
              </select>
            </label>
          ))}
        </div>
      ))}
      <div className="btn-row">
        <button className="btn sm" data-act="add-state" disabled={states.length >= MAX_STATES} title="El estado empieza en el instante actual" onClick={() => change("Agregar estado", (l) => [...l, newState(l, useMotion.getState().t, c.duration)])}><Icon name="plus" size={14} /> Estado desde aquí</button>
        <button className="btn sm" data-act="test-states" disabled={!states.length} onClick={() => { useMotion.getState().setPlaying(false); setTesting(true); }}><Icon name="play" size={14} /> Probar</button>
      </div>
      {testing && <StatesPlayer onClose={() => setTesting(false)} />}
    </Section>
  );
}

/** Reproduce la máquina de estados: el clic y el cursor sobre el dibujo la hacen avanzar. */
function StatesPlayer({ onClose }: { onClose: () => void }) {
  const doc = useApp((s) => s.doc)!;
  const c = activeComp(getMotion(doc));
  const states = c.states ?? [];
  const canvas = useRef<HTMLCanvasElement>(null);
  const at = useRef<MachineAt | null>(startMachine(states));
  const [current, setCurrent] = useState(at.current?.id ?? "");
  const move = (next: MachineAt) => { at.current = next; setCurrent(next.id); };

  useEffect(() => {
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      const cv = canvas.current, a = at.current;
      if (cv && a) {
        const next = advance(states, a, Math.min(0.1, (now - last) / 1000));
        move(next);
        const ctx = cv.getContext("2d")!;
        ctx.setTransform(cv.width / doc.width, 0, 0, cv.height / doc.height, 0, 0);
        renderMotionFrame(ctx, doc, c, machineTime(states, next));
      }
      last = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener("keydown", esc, true);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("keydown", esc, true); };
  }, [doc, c.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const k = Math.min(1, 1600 / Math.max(doc.width, doc.height));
  const event = (e: StateEvent) => { if (at.current) move(fireEvent(states, at.current, e)); };
  return createPortal(
    <div className="player-backdrop" data-testid="states-player" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="player-bar">
        <b>Estados</b><span className="hint small" data-testid="state-current">{states.find((s) => s.id === current)?.name}</span><span className="grow" />
        <button className="btn sm" onClick={() => { const s = startMachine(states); if (s) move(s); }}>Reiniciar</button>
        <button className="btn sm" data-act="close-states" onClick={onClose}>Cerrar</button>
      </div>
      <div className="mo-states-stage">
        <canvas ref={canvas} width={Math.round(doc.width * k)} height={Math.round(doc.height * k)} data-testid="states-canvas" onPointerEnter={() => event("hover")} onClick={() => event("click")} />
      </div>
    </div>,
    document.querySelector(".app") ?? document.body,
  );
}
