import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { textColorTarget, useTextColorTarget } from "../textColor";
import { monitorSupported, useMonitor } from "./monitor";
import { applyTransform, beginTransform, cancelTransform, useTransform } from "../transformOps";
import { useTimelapse } from "./timelapse";
import type { Perspective, Symmetry } from "./assist";
import { strokeLatency } from "./latency";
import { ColorControl } from "../color";
import { useApp, type ToolId } from "../store";
import { Icon } from "../components/Icon";
import { workspaceById } from "../workspaces";
import { useChrome } from "../chrome/chromeStore";
import { toggleRightPanel } from "../chrome/panel";
import { OptionsBar } from "../components/OptionsBar";
import { LayersPanel } from "../components/Panels";
import { undoTransformStep } from "../transformOps";
import { useDraw } from "./drawStore";
import { useTouch } from "../touch/touchStore";
import { BrushPresets } from "./BrushPresets";
import { toggleAlphaLock, toggleClip, toggleReference } from "../maskOps";
import { usePalmSafeButtons } from "./useDrawHands";

type Pop = "tool" | "select" | "layers" | "hands" | "assist" | null;

const TOOLS: { id: ToolId; icon: string; label: string }[] = [
  { id: "brush", icon: "brush", label: "Pincel" },
  { id: "eraser", icon: "eraser", label: "Borrador" },
  { id: "smudge", icon: "smudge", label: "Difuminar" },
  { id: "bucket", icon: "bucket", label: "Relleno" },
  { id: "gradient", icon: "gradient", label: "Degradado" },
  { id: "shape", icon: "shape", label: "Líneas y formas" },
  { id: "eyedropper", icon: "eyedropper", label: "Cuentagotas" },
];
const KEYS: Partial<Record<ToolId, string>> = { brush: "B", eraser: "E", smudge: "R", bucket: "K", gradient: "G", shape: "U", eyedropper: "I" };
const SELECT: { id: ToolId; icon: string; label: string }[] = [
  { id: "lasso", icon: "lasso", label: "Lazo" },
  { id: "marquee", icon: "marquee", label: "Selección rectangular" },
  { id: "wand", icon: "wand", label: "Varita" },
  { id: "move", icon: "move", label: "Mover capa" },
];

/**
 * La columna cabe siempre en el alto del lienzo (menos la barra de estado): primero con botones más juntos y,
 * si aún no alcanza, en varias columnas. Se usa rejilla porque una columna flexible que se parte no ensancha
 * su fondo y los botones sobrantes quedaban flotando fuera de la cápsula.
 */
function fitColumn(bar: HTMLElement, height: number | null) {
  delete bar.dataset.fit;
  delete bar.dataset.cols;
  bar.style.removeProperty("--draw-cols");
  if (height === null || bar.offsetHeight <= height) return;
  bar.dataset.fit = "compact";
  for (let cols = 2; cols <= 5 && bar.offsetHeight > height; cols++) {
    bar.dataset.cols = String(cols);
    bar.style.setProperty("--draw-cols", String(cols));
  }
}

/** Color principal y de fondo. Aislado para poder cambiarlo por el selector de color de la app. */
function DrawColor() {
  const { fg, bg, setColors, swapColors } = useApp();
  const picked = useTextColorTarget();
  return (
    <>
      <ColorControl label="Color principal" className="draw-btn draw-color" value={picked?.color ?? fg} onChange={(c) => { setColors({ fg: c }); textColorTarget()?.set(c, true); }} onCommit={() => textColorTarget()?.end()}>
        <i style={{ background: picked?.color ?? fg }} />
      </ColorControl>
      <button className="draw-btn" data-testid="draw-swap" title={`Intercambiar con el color de fondo (${bg})`} aria-label="Intercambiar colores" onClick={swapColors}>
        <Icon name="swap" size={18} />
      </button>
    </>
  );
}

const sizeOf = (tool: ToolId, o: ReturnType<typeof useApp.getState>["options"]) =>
  tool === "brush" ? o.brushSize : tool === "eraser" ? o.eraserSize : tool === "smudge" ? o.retouchSize : null;

/** Máscara de recorte de la capa activa: solo se ve donde la capa de debajo tiene contenido. */
function ClipToggle() {
  const layer = useApp((s) => s.doc?.layers.find((l) => l.id === s.activeLayerId));
  const bottom = useApp((s) => s.doc?.layers[0]?.id === s.activeLayerId);
  return (
    <button className={"draw-item" + (layer?.clip ? " on" : "")} role="switch" aria-checked={!!layer?.clip} data-testid="draw-clip" disabled={!layer || bottom} onClick={toggleClip}>
      Recortar a la capa de abajo
    </button>
  );
}

/** Se lee al abrir el panel: sirve para comparar en la tableta antes de decidir si hace falta predecir el trazo. */
function Latency() {
  const l = strokeLatency();
  return <p className="draw-hint" data-testid="draw-latency">{l ? `Retraso del trazo: ${l.median} ms (casi siempre menos de ${l.p95} ms), sin contar la pantalla.` : "Retraso del trazo: dibuja un poco para medirlo."}</p>;
}

function LayerToggles() {
  const layer = useApp((s) => s.doc?.layers.find((l) => l.id === s.activeLayerId));
  const raster = layer?.kind === "raster";
  return (
    <>
      <button className={"draw-item" + (layer?.alphaLock ? " on" : "")} role="switch" aria-checked={!!layer?.alphaLock} data-testid="draw-alpha" disabled={!raster} onClick={toggleAlphaLock}>
        Pintar solo sobre lo pintado
      </button>
      <button className={"draw-item" + (layer?.reference ? " on" : "")} role="switch" aria-checked={!!layer?.reference} data-testid="draw-reference" disabled={!raster} onClick={toggleReference}>
        Referencia para rellenar
      </button>
    </>
  );
}

const SYMMETRY: [Symmetry, string][] = [["off", "Sin simetría"], ["vertical", "Espejo"], ["horizontal", "Arriba y abajo"], ["both", "Cuatro partes"], ["radial", "Radial"]];
const PERSPECTIVE: [Perspective, string][] = [["off", "Sin perspectiva"], ["one", "1 punto"], ["two", "2 puntos"]];

export function AssistPanel({ photo }: { photo?: boolean }) {
  const { symmetry, spokes, perspective, set } = useDraw();
  const shape = useDraw((s) => (photo ? s.shapePhoto : s.shapeAssist));
  return (
    <div className="draw-list">
      <h4 className="draw-title">Simetría</h4>
      <div className="draw-chips" role="group" aria-label="Simetría">
        {SYMMETRY.map(([id, label]) => <button key={id} className={"draw-chip" + (symmetry === id ? (id === "off" ? " on none" : " on") : "")} aria-pressed={symmetry === id} data-testid={`draw-sym-${id}`} onClick={() => set({ symmetry: id })}>{label}</button>)}
      </div>
      {symmetry === "radial" && <label className="draw-range">Divisiones<input type="range" min={3} max={16} value={spokes} data-testid="draw-spokes" onChange={(e) => set({ spokes: Number(e.target.value) })} /><b>{spokes}</b></label>}
      <h4 className="draw-title">Perspectiva</h4>
      <div className="draw-chips" role="group" aria-label="Perspectiva">
        {PERSPECTIVE.map(([id, label]) => <button key={id} className={"draw-chip" + (perspective === id ? (id === "off" ? " on none" : " on") : "")} aria-pressed={perspective === id} data-testid={`draw-persp-${id}`} onClick={() => set({ perspective: id, vps: null })}>{label}</button>)}
      </div>
      {perspective !== "off" && <p className="draw-hint">Arrastra los círculos para mover los puntos de fuga. Cada trazo sigue la dirección con la que empieza.</p>}
      <button className={"draw-item" + (shape ? " on" : "")} role="switch" aria-checked={shape} data-testid="draw-shape-assist" onClick={() => set(photo ? { shapePhoto: !shape } : { shapeAssist: !shape })}>Mantener quieto para corregir formas</button>
    </div>
  );
}

const HINT_KEY = "estudio.draw.hint";
/** La primera vez se explica qué hacen los dedos aquí; después no vuelve a salir. */
function FirstHint() {
  const [top, setTop] = useState(0);
  const [show, setShow] = useState(() => { try { return useTouch.getState().touchCapable && !localStorage.getItem(HINT_KEY); } catch { return false; } });
  // Sobre el lienzo, por debajo de las barras (en vertical ocupan varias filas).
  useLayoutEffect(() => {
    if (!show) return;
    const canvas = document.querySelector(".ws .viewport"); if (!canvas) return;
    const place = () => setTop(Math.round(canvas.getBoundingClientRect().top));
    const watch = new ResizeObserver(place); watch.observe(canvas); place();
    return () => watch.disconnect();
  }, [show]);
  if (!show) return null;
  return (
    <div className="draw-first" role="status" data-testid="draw-first-hint" style={top ? { top: `calc(${top}px + var(--sp-3))` } : undefined}>
      <span>Tu mano no dibuja. Con el lápiz lejos, un toque con dos dedos deshace y al pellizcar acercas y giras.</span>
      <button className="draw-item on" data-testid="draw-first-ok" onClick={() => { try { localStorage.setItem(HINT_KEY, "1"); } catch { /* sin almacenamiento */ } setShow(false); }}>Entendido</button>
    </div>
  );
}

/** Cápsula única del modo de dibujo: se mueve por el asa y se pliega. */
export function DrawMode() {
  const { hands, collapsed, pos, full, from, setHands, setCollapsed, setPos, setFull, exit } = useDraw();
  const layers = useChrome((s) => !s.panelCollapsed);
  const monitor = useMonitor((s) => s.on);
  const recording = useTimelapse((s) => s.recording);
  const frames = useTimelapse((s) => s.frames.length);
  const saving = useTimelapse((s) => s.busy);
  const transforming = useTransform((s) => s.active);
  const assisting = useDraw((s) => s.symmetry !== "off" || s.perspective !== "off");
  const tool = useApp((s) => s.wsUi.dibujo.tool);
  const size = useApp((s) => sizeOf(s.wsUi.dibujo.tool, s.options));
  const { setTool, undo, redo, histIndex, histLabels, selection, selMask, setSelection } = useApp();
  const [pop, setPop] = useState<Pop>(null);
  // Sin pantalla táctil no hay reglas de la mano que explicar ni que elegir.
  const touch = useTouch((s) => s.touchCapable);
  const key = (label: string, k: string) => (touch ? label : `${label} (${k})`);
  const [tall, setTall] = useState(() => window.innerHeight > window.innerWidth);
  const bar = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  // Sube cuando el lienzo o la ventana cambian de tamaño, para recolocar la cápsula.
  const [, setResized] = useState(0);
  usePalmSafeButtons();

  useEffect(() => {
    const onResize = () => setResized((n) => n + 1);
    // Esc deshace un paso: cierra el panel abierto, sale del lienzo completo o vuelve al modo del que se entró.
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { if (pop) setPop(null); else if (full) setFull(false); else if (from) exit(); } };
    window.addEventListener("resize", onResize); window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("resize", onResize); window.removeEventListener("keydown", onKey); };
  }, [pop, full, from, setFull, exit]);

  // Al empezar a dibujar se cierran los ajustes, para dejar el lienzo libre.
  useEffect(() => {
    if (!pop) return;
    const away = (e: PointerEvent) => { if ((e.target as Element).closest?.(".viewport")) setPop(null); };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [pop]);

  // El lienzo cambia de tamaño (barras, panel de capas): la cápsula se recoloca.
  useEffect(() => {
    const v = document.querySelector(".viewport"); if (!v || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setResized((n) => n + 1)); ro.observe(v);
    return () => ro.disconnect();
  }, []);

  // La cápsula y su panel nunca quedan fuera de la pantalla.
  useLayoutEffect(() => {
    const b = bar.current; if (!b) return;
    const view = document.querySelector(".viewport")?.getBoundingClientRect() ?? new DOMRect(0, 0, innerWidth, innerHeight);
    // Fila abajo solo si el hueco del lienzo es más alto que ancho; si no, columna al lado, sin tapar el papel.
    // Con la hoja inferior (tablet en vertical) va en columna, como la barra de herramientas de los demás modos.
    const bottom = view.height > view.width && !document.querySelector(".app[data-sheet]");
    if (bottom !== tall) { setTall(bottom); return; }
    fitColumn(b, tall ? null : view.height - (full ? 16 : 56));
    const clamp = (v: number, max: number) => Math.max(8, Math.min(v, Math.max(8, max - 8)));
    if (pos) { b.style.left = clamp(pos.x, innerWidth - b.offsetWidth) + "px"; b.style.top = clamp(pos.y, innerHeight - b.offsetHeight) + "px"; }
    else {
      const room = view.height - (tall || full ? 0 : 44);
      b.style.left = clamp(tall ? view.left + (view.width - b.offsetWidth) / 2 : view.left + 12, innerWidth - b.offsetWidth) + "px";
      b.style.top = clamp(tall ? view.bottom - b.offsetHeight - 12 : view.top + (room - b.offsetHeight) / 2, innerHeight - b.offsetHeight) + "px";
    }
    const p = popRef.current; if (!p) return;
    const r = b.getBoundingClientRect(), gap = 8;
    const vertical = !tall;
    const x = vertical ? (r.left + r.width / 2 < innerWidth / 2 ? r.right + gap : r.left - p.offsetWidth - gap) : r.left + r.width / 2 - p.offsetWidth / 2;
    const y = vertical ? r.top : r.top + r.height / 2 > innerHeight / 2 ? r.top - p.offsetHeight - gap : r.bottom + gap;
    p.style.left = clamp(x, innerWidth - p.offsetWidth) + "px";
    p.style.top = clamp(y, innerHeight - p.offsetHeight) + "px";
  });

  const pick = (id: ToolId) => {
    if (id === tool) setPop(pop === "tool" ? null : "tool");
    else { setTool(id); setPop(null); }
  };
  const toolTitle = (t: { id: ToolId; label: string }) => (KEYS[t.id] ? key(t.label, KEYS[t.id]!) : t.label);
  const btn = (t: { id: ToolId; icon: string; label: string }, onClick: () => void) => (
    <button key={t.id} className={"draw-btn" + (tool === t.id ? " on" : "")} data-testid={`draw-${t.id}`} title={toolTitle(t)} aria-label={t.label} aria-pressed={tool === t.id} onClick={onClick}>
      <Icon name={t.icon} size={20} />
    </button>
  );
  const toggle = (p: Exclude<Pop, null>) => setPop(pop === p ? null : p);
  const current = [...TOOLS, ...SELECT].find((t) => t.id === tool) ?? TOOLS[0];
  const undoButton = (
    <button className="draw-btn" data-testid="draw-undo" title={key("Deshacer", "Ctrl/⌘+Z")} aria-label="Deshacer" disabled={histIndex <= 0} onClick={() => { if (!undoTransformStep()) undo(); }}>
      <Icon name="undo" size={20} />
    </button>
  );

  return (
    <>
      <FirstHint />
      <div ref={bar} className={"draw-bar " + (tall ? "row" : "col")} role="toolbar" aria-label="Herramientas de dibujo" data-testid="draw-bar">
        <button className="draw-btn draw-grip" data-testid="draw-grip" title="Arrastra para mover la cápsula" aria-label="Mover la cápsula"
          onPointerDown={(e) => { const r = bar.current!.getBoundingClientRect(); grab.current = { dx: e.clientX - r.left, dy: e.clientY - r.top }; e.currentTarget.setPointerCapture(e.pointerId); setPop(null); }}
          onPointerMove={(e) => { if (grab.current) setPos({ x: e.clientX - grab.current.dx, y: e.clientY - grab.current.dy }); }}
          onPointerUp={() => (grab.current = null)} onPointerCancel={() => (grab.current = null)}>
          <Icon name="grip" size={18} />
        </button>
        {collapsed ? (
          <>{btn(current, () => setCollapsed(false))}{undoButton}</>
        ) : (
          <>
            {TOOLS.map((t) => btn(t, () => pick(t.id)))}
            <button className={"draw-btn" + (SELECT.some((t) => t.id === tool) ? " on" : "")} data-testid="draw-select" title="Selección y mover" aria-label="Selección y mover" aria-expanded={pop === "select"} onClick={() => toggle("select")}>
              <Icon name={SELECT.find((t) => t.id === tool)?.icon ?? "lasso"} size={20} />
            </button>
            <span className="draw-sep" />
            <DrawColor />
            <button className="draw-btn draw-size" data-testid="draw-settings" title={touch ? "Tamaño, opacidad y demás ajustes" : "Tamaño, opacidad y demás ajustes ([ y ] cambian el tamaño)"} aria-label="Ajustes de la herramienta" aria-expanded={pop === "tool"} onClick={() => toggle("tool")}>
              {size ?? <Icon name="sliders" size={20} />}
            </button>
            <button className="draw-btn" data-testid="draw-layers" title={full ? "Capas" : layers ? "Ocultar el panel de capas" : "Mostrar el panel de capas"} aria-label="Capas" aria-expanded={full ? pop === "layers" : layers} onClick={() => { if (full) toggle("layers"); else { setPop(null); toggleRightPanel(); } }}>
              <Icon name="layers" size={20} />
            </button>
            <button className={"draw-btn" + (assisting ? " on" : "")} data-testid="draw-assist" title="Simetría y guías" aria-label="Simetría y guías" aria-expanded={pop === "assist"} onClick={() => toggle("assist")}>
              <Icon name="symmetry" size={20} />
            </button>
            <span className="draw-sep" />
            {undoButton}
            <button className="draw-btn" data-testid="draw-redo" title={key("Rehacer", "Ctrl/⌘+Mayús+Z")} aria-label="Rehacer" disabled={histIndex >= histLabels.length - 1} onClick={redo}>
              <Icon name="redo" size={20} />
            </button>
            <button className={"draw-btn" + (hands !== "gestures" ? " on" : "")} data-testid="draw-hands" title={touch ? "Mano y lápiz" : "Vista y video"} aria-label={touch ? "Mano y lápiz" : "Vista y video"} aria-expanded={pop === "hands"} onClick={() => toggle("hands")}>
              <Icon name={touch ? "hand" : "sliders"} size={20} />
            </button>
          </>
        )}
        <button className="draw-btn" data-testid="draw-collapse" title={collapsed ? "Desplegar" : "Plegar"} aria-label={collapsed ? "Desplegar la cápsula" : "Plegar la cápsula"} aria-expanded={!collapsed} onClick={() => { setCollapsed(!collapsed); setPop(null); }}>
          <Icon name={collapsed ? "plus" : "minus"} size={18} />
        </button>
        <button className={"draw-btn" + (full ? " on" : "")} data-testid="draw-full" title={full ? key("Volver a ver las barras", "Esc") : "Lienzo completo"} aria-label="Lienzo completo" aria-pressed={full} onClick={() => { setPop(null); setFull(!full); }}>
          <Icon name="fit" size={18} />
        </button>
        {from && !full && (
          <button className="draw-btn" data-testid="draw-exit" title={key(`Volver a ${workspaceById(from).label}`, "Esc")} aria-label={`Volver a ${workspaceById(from).label}`} onClick={exit}>
            <Icon name="x" size={20} />
          </button>
        )}
      </div>
      {transforming && (
        <div className="draw-confirm" data-testid="draw-confirm">
          <button className="draw-item on" data-testid="draw-tf-apply" onClick={() => { applyTransform(); setTool("brush"); }}>Aplicar</button>
          <button className="draw-item" data-testid="draw-tf-cancel" onClick={() => { cancelTransform(); setTool("brush"); }}>Cancelar</button>
        </div>
      )}
      {pop && !collapsed && (pop !== "layers" || full) && (
        <div ref={popRef} className={"draw-pop draw-pop-" + pop} data-testid={`draw-pop-${pop}`}>
          {pop === "tool" && (<>{tool === "brush" && <BrushPresets />}<OptionsBar /></>)}
          {pop === "layers" && full && (<><ClipToggle /><LayerToggles /><LayersPanel /></>)}
          {pop === "select" && (
            <div className="draw-list">
              {SELECT.map((t) => (
                <button key={t.id} className={"draw-item" + (tool === t.id ? " on" : "")} data-testid={`draw-${t.id}`} onClick={() => { setTool(t.id); setPop(null); }}>
                  <Icon name={t.icon} size={18} /> {t.label}
                </button>
              ))}
              <button className="draw-item" data-testid="draw-transform" onClick={() => { setTool("move"); beginTransform(); setPop(null); }}>{selection || selMask ? "Transformar lo seleccionado" : "Transformar la capa (escalar y girar)"}</button>
              <button className="draw-item" disabled={!selection && !selMask} data-testid="draw-deselect" onClick={() => { setSelection(null); setPop(null); }}>Quitar selección</button>
            </div>
          )}
          {pop === "assist" && <AssistPanel />}
          {pop === "hands" && (
            <div className="draw-list">
              {touch && (<>
              <p className="draw-hint">{hands === "gestures" ? "La mano no dibuja. Con el lápiz lejos, dos dedos mueven, acercan y giran." : hands === "pen" ? "Ningún toque actúa sobre el lienzo." : "Un dedo dibuja; dos dedos mueven y acercan."}</p>
              <button className={"draw-item" + (hands === "pen" ? " on" : "")} role="switch" aria-checked={hands === "pen"} data-testid="draw-pen-only" onClick={() => setHands(hands === "pen" ? "gestures" : "pen")}>Solo lápiz</button>
              <button className={"draw-item" + (hands === "finger" ? " on" : "")} role="switch" aria-checked={hands === "finger"} data-testid="draw-finger" onClick={() => setHands(hands === "finger" ? "gestures" : "finger")}>Dibujar con el dedo</button>
              </>)}
              <button className="draw-item" data-testid="draw-fit" onClick={() => { useApp.getState().setView({ fitted: true, rot: 0 }); setPop(null); }}>Ajustar el lienzo a la pantalla</button>
              <button className={"draw-item" + (recording ? " on" : "")} role="switch" aria-checked={recording} data-testid="draw-record" onClick={() => (recording ? useTimelapse.getState().stop() : useTimelapse.getState().start())}>Grabar el proceso</button>
              <button className="draw-item" data-testid="draw-save-video" disabled={!frames || saving} onClick={() => void useTimelapse.getState().save()}>{saving ? "Creando el video…" : `Guardar video del proceso${frames ? ` (${frames} cuadros)` : ""}`}</button>
              {monitorSupported() && <button className="draw-item" role="switch" aria-checked={monitor} data-testid="draw-monitor" onClick={() => void useMonitor.getState().toggle()}>Ver el lienzo en el monitor externo</button>}
              <Latency />
            </div>
          )}
        </div>
      )}
    </>
  );
}
