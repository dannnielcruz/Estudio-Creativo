import { useRef } from "react";
import { PadFilter, toPenEvent } from "./protocol";
import { usePen } from "./penStore";

/** Pantalla completa para dibujar con el lápiz: lo que se hace aquí se envía a la otra pantalla (modo tableta gráfica). */
export function PadSurface() {
  const { send, setRole, latency, linked } = usePen();
  const el = useRef<HTMLDivElement>(null);
  const filter = useRef(new PadFilter());
  const last = useRef<PointerEvent | null>(null);
  const trail = useRef<HTMLCanvasElement>(null);
  const rect = () => el.current!.getBoundingClientRect();
  const ink = (e: React.PointerEvent, start: boolean) => {
    const c = trail.current; if (!c) return;
    const r = rect(); const g = c.getContext("2d")!;
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (start) { g.beginPath(); g.moveTo(x, y); } else { g.lineTo(x, y); g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = 1 + 5 * (e.pointerType === "pen" ? e.pressure : 0.5); g.lineCap = "round"; g.stroke(); g.beginPath(); g.moveTo(x, y); }
  };
  const fade = () => { const c = trail.current; if (c) c.getContext("2d")!.clearRect(0, 0, c.width, c.height); };
  return (
    <div className="pad-surface" data-testid="pad-surface" ref={el}
      onPointerDown={(e) => {
        e.preventDefault();
        const steps = filter.current.down(e.pointerId, e, performance.now());
        if (steps.includes("cancel-previous")) { send(toPenEvent("cancel", last.current!, rect(), performance.now())); fade(); }
        if (!steps.includes("down")) return;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        last.current = e.nativeEvent; send(toPenEvent("down", e, rect(), performance.now())); ink(e, true);
      }}
      onPointerMove={(e) => {
        const k = filter.current.move(e.pointerId, e, performance.now());
        if (!k) return;
        last.current = e.nativeEvent; send(toPenEvent(k, e, rect(), performance.now())); if (k === "move") ink(e, false);
      }}
      onPointerUp={(e) => { if (!filter.current.end(e.pointerId)) return; send(toPenEvent("up", e, rect(), performance.now())); setTimeout(fade, 400); }}
      onPointerCancel={(e) => { if (!filter.current.end(e.pointerId)) return; send(toPenEvent("cancel", e, rect(), performance.now())); fade(); }}
      onContextMenu={(e) => e.preventDefault()}>
      <canvas ref={trail} width={2400} height={1600} className="pad-trail" />
      <div className="pad-hud" onPointerDown={(e) => e.stopPropagation()}>
        <b>Tableta gráfica</b>
        <span data-testid="pad-link">{linked ? `Conectada · ${latency.median.toFixed(1)} ms (p95 ${latency.p95.toFixed(1)} ms)` : "Buscando la otra pantalla…"}</span>
        <button className="btn sm" data-testid="pad-exit" onClick={() => setRole("off")}>Salir</button>
      </div>
    </div>
  );
}
