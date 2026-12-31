import { useReveal } from "../chrome/reveal";
import { LayerName } from "../chrome/rename";
import { ModBar } from "../touch/ModBar";
import { useSidewaysWheel } from "../wheel";
import { useTimelineTouch } from "../touch/timelineTouch";
import { useEffect, useMemo, useRef, useState } from "react";
import { nominalFps,
  CAMERA_ID, CAMERA_LABELS, CAMERA_PROPS, PROPS, moveKeyframes, numAt, propsFor, setLayerAnim, snapTime, toggleAnimated, toggleKeyframe, valueAt, rigOf,
  type Composition, type KeyRef, type Keyframe, type Layer, type PropId, type StudioDocument,
} from "@estudio/document";
import { useApp } from "../store";
import { Icon } from "./Icon";
import { isDexLayout, useTouch } from "../touch/touchStore";
import { compOf, setProps, stepFrames, togglePlay, useMotion } from "../motion/motionStore";
import { NumField, fmtTime } from "./MotionPanels";
import { ColorControl } from "../color";

const ROW_H = 26, TOUCH_ROW_H = 48, DEX_ROW_H = 44;
const sameRef = (a: KeyRef, b: KeyRef) => a.id === b.id;

const boneLabel = (comp: Composition, id: string) => [...rigOf(comp).bones, ...rigOf(comp).iks].find((x) => x.id === id)?.name ?? null;

function Ruler({ comp, pps, onScrub }: { comp: Composition; pps: number; onScrub: (t: number) => void }) {
  const ticks: React.ReactNode[] = [];
  const major = pps >= 70 ? 1 : pps >= 35 ? 2 : 5;
  const showFrames = pps / comp.fps >= 7;
  for (let s = 0; s <= Math.ceil(comp.duration); s += 1) {
    if (s > comp.duration + 1e-6) break;
    if (s % major === 0) ticks.push(<div key={"m" + s} className="tick major" style={{ left: s * pps }}><span>{s}s</span></div>);
    else ticks.push(<div key={"n" + s} className="tick" style={{ left: s * pps }} />);
    if (showFrames) for (let f = 1; f < nominalFps(comp.fps); f++) { const tt = s + f / comp.fps; if (tt <= comp.duration) ticks.push(<div key={`f${s}_${f}`} className="tick frame" style={{ left: tt * pps }} />); }
  }
  const down = (e: React.PointerEvent) => {
    const el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId);
    const go = (ev: { clientX: number }) => { const r = el.getBoundingClientRect(); onScrub(Math.min(comp.duration, Math.max(0, snapTime((ev.clientX - r.left) / pps, comp.fps)))); };
    go(e);
    const mv = (ev: PointerEvent) => go(ev);
    const up = () => { el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); };
    el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up);
  };
  return <div className="mt-ruler" style={{ width: comp.duration * pps }} onPointerDown={down} role="slider" aria-label="Cabezal de tiempo" aria-valuemin={0} aria-valuemax={comp.duration}>{ticks}</div>;
}

function KfDot({ k, left, selected, onDown, onJump }: { k: Keyframe; left: number; selected: boolean; onDown: (e: React.PointerEvent) => void; onJump: () => void }) {
  const kind = k.ease === "hold" ? "hold" : JSON.stringify(k.ease) === "[0,0,1,1]" ? "lin" : "ease";
  return <div className={"kf " + kind + (selected ? " sel" : "")} style={{ left }} onPointerDown={onDown} onDoubleClick={onJump} title={`${k.t.toFixed(2)} s`} data-kf={k.id} />;
}

export function MotionTimeline() {
  const doc = useApp((s) => s.doc)!;
  const isTouch = useTouch((s) => s.isTouch);
  // En la tablet las filas y la columna de nombres son mayores para que los botones de 48 px no tapen el nombre.
  const dex = isDexLayout(isTouch, navigator.userAgent);
  const rowH = isTouch ? TOUCH_ROW_H : dex ? DEX_ROW_H : ROW_H, LABEL_W = isTouch || dex ? 344 : 252;
  const activeId = useApp((s) => s.activeLayerId); const setActive = useApp((s) => s.setActive);
  const t = useMotion((s) => s.t); const pps = useMotion((s) => s.pps); const playing = useMotion((s) => s.playing);
  const loop = useMotion((s) => s.loop); const sel = useMotion((s) => s.selKeys); const expanded = useMotion((s) => s.expanded);
  const view = useMotion((s) => s.view); const mo = useMotion.getState;
  const comp = compOf(doc)!;
  const scrollRef = useRef<HTMLDivElement>(null);
  useSidewaysWheel(scrollRef);
  useReveal(scrollRef, activeId, useApp((s) => s.layerSel), view);
  useTimelineTouch(scrollRef, (ratio, ax) => {
    const el = scrollRef.current; const m = useMotion.getState(); const next = Math.min(600, Math.max(20, m.pps * ratio));
    const t = el ? (el.scrollLeft + ax) / m.pps : 0; m.setPps(next);
    if (el) requestAnimationFrame(() => { el.scrollLeft = Math.max(0, t * next - ax); });
  });
  const trackW = comp.duration * pps;

  // El cabezal se mantiene a la vista mientras se reproduce
  useEffect(() => {
    const el = scrollRef.current; if (!el || !playing) return;
    const x = LABEL_W + t * pps;
    if (x > el.scrollLeft + el.clientWidth - 24 || x < el.scrollLeft + LABEL_W) el.scrollLeft = Math.max(0, x - LABEL_W - 40);
  }, [t, playing, pps]);

  // Al seleccionar una capa se despliegan sus propiedades
  useEffect(() => { if (activeId && expanded[activeId] === undefined) mo().toggleExpanded(activeId, true); }, [activeId]);  

  const select = (ref: KeyRef, add: boolean): KeyRef[] => {
    const cur = mo().selKeys; const has = cur.some((r) => sameRef(r, ref));
    const next = add ? (has ? cur.filter((r) => !sameRef(r, ref)) : [...cur, ref]) : has ? cur : [ref];
    mo().setSelKeys(next); return next;
  };
  const startKeyDrag = (e: React.PointerEvent, ref: KeyRef) => {
    e.stopPropagation(); if (e.button !== 0) return;
    const refs = select(ref, e.shiftKey || e.metaKey || e.ctrlKey);
    // Los huesos no son capas: se seleccionan en su panel.
    if (boneLabel(comp, ref.layerId)) mo().setRig({ rigSel: ref.layerId }); else setActive(ref.layerId);
    const x0 = e.clientX; const startDoc = useApp.getState().doc!; let moved = false;
    const mv = (ev: PointerEvent) => {
      const dx = ev.clientX - x0; if (!moved && Math.abs(dx) < 3) return; moved = true;
      useApp.getState().preview(() => moveKeyframes(startDoc, null, refs, dx / mo().pps));
    };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (moved) useApp.getState().endPreview("Mover fotogramas"); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const startLifeDrag = (e: React.PointerEvent, layer: Layer, mode: "in" | "out" | "move") => {
    e.stopPropagation(); if (e.button !== 0) return;
    const a = comp.anims[layer.id]; const in0 = a?.inT ?? 0; const out0 = a?.outT ?? comp.duration; const x0 = e.clientX;
    const startDoc = useApp.getState().doc!; let moved = false;
    const mv = (ev: PointerEvent) => {
      const dt = (ev.clientX - x0) / mo().pps; moved = true; const q = (v: number) => snapTime(Math.min(comp.duration, Math.max(0, v)), comp.fps);
      let i = in0, o = out0;
      if (mode === "in") i = Math.min(q(in0 + dt), out0 - 1 / comp.fps);
      else if (mode === "out") o = Math.max(q(out0 + dt), in0 + 1 / comp.fps);
      else { const len = out0 - in0; i = Math.min(Math.max(0, q(in0 + dt)), comp.duration - len); o = i + len; }
      useApp.getState().preview(() => setLayerAnim(startDoc, null, layer.id, { inT: i, outT: o >= comp.duration - 1e-6 ? null : o }));
    };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (moved) useApp.getState().endPreview("Duración de la capa"); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };

  const rows: React.ReactNode[] = [];
  // La cámara, si existe, es la primera fila: sin ojo ni duración.
  if (comp.anims[CAMERA_ID]) {
    const a = comp.anims[CAMERA_ID];
    const times = Array.from(new Set(Object.values(a.tracks).flatMap((tr) => tr?.map((k) => k.t) ?? [])));
    rows.push(
      <div key={CAMERA_ID} className="mt-row layer" style={{ height: rowH }} data-testid="camera-row">
        <div className="mt-label">
          <button className={"mt-twirl" + (expanded[CAMERA_ID] ? " open" : "")} aria-label={expanded[CAMERA_ID] ? "Plegar" : "Desplegar"} aria-expanded={!!expanded[CAMERA_ID]} onClick={() => mo().toggleExpanded(CAMERA_ID)}><Icon name="chevron" size={13} /></button>
          <span className="mt-name">Cámara</span>
        </div>
        <div className="mt-track" style={{ width: trackW }}>{times.map((tt) => <i key={tt} className="kf-sum" style={{ left: tt * pps }} />)}</div>
      </div>,
    );
    if (expanded[CAMERA_ID]) {
      for (const p of CAMERA_PROPS) {
        const tr = a.tracks[p] ?? []; const animated = tr.length > 0;
        const onKey = tr.some((k) => Math.abs(k.t - t) < 0.5 / comp.fps);
        rows.push(
          <div key={CAMERA_ID + p} className="mt-row prop" style={{ height: rowH }}>
            <div className="mt-label sub">
              <button className={"mo-watch" + (animated ? " on" : "")} title={animated ? "Quitar animación" : "Animar"} aria-pressed={animated} onClick={() => useApp.getState().commit("Animar cámara", (d) => toggleAnimated(d, null, CAMERA_ID, p, t))}><Icon name="stopwatch" size={14} /></button>
              <button className="mt-propname" onClick={() => mo().setGraphProp({ layerId: CAMERA_ID, prop: p })}>{CAMERA_LABELS[p]}</button>
              <NumField value={numAt(a, p, t)} width={58} step={PROPS[p].step} min={PROPS[p].min} max={PROPS[p].max} decimals={p === "rotation" ? 1 : 0} onCommit={(v) => setProps(CAMERA_ID, [[p, v]], "Cámara")} />
              <button className={"mo-keybtn" + (onKey ? " on" : "")} disabled={!animated} title={onKey ? "Quitar fotograma" : "Agregar fotograma en el cabezal"} onClick={() => useApp.getState().commit("Fotograma", (d) => toggleKeyframe(d, null, CAMERA_ID, p, t))}><i /></button>
            </div>
            <div className="mt-track" style={{ width: trackW }}>
              {tr.map((k) => <KfDot key={k.id} k={k} left={k.t * pps} selected={sel.some((r) => r.id === k.id)}
                onDown={(e) => startKeyDrag(e, { layerId: CAMERA_ID, prop: p, id: k.id })} onJump={() => mo().setT(k.t)} />)}
            </div>
          </div>,
        );
      }
    }
  }
  // Huesos y objetivos con animación.
  const rig = rigOf(comp);
  for (const part of [...rig.bones, ...rig.iks]) {
    const a = comp.anims[part.id];
    const props = (["rotation", "x", "y"] as const).filter((p) => (a?.tracks[p]?.length ?? 0) > 0);
    if (!props.length) continue;
    const open = expanded[part.id] ?? true;
    rows.push(
      <div key={part.id} className="mt-row layer" style={{ height: rowH }} data-testid="bone-row">
        <div className="mt-label">
          <button className={"mt-twirl" + (open ? " open" : "")} aria-label={open ? "Plegar" : "Desplegar"} aria-expanded={open} onClick={() => mo().toggleExpanded(part.id, !open)}><Icon name="chevron" size={13} /></button>
          <button className="mt-propname" onClick={() => mo().setRig({ rigSel: part.id })}>{part.name}</button>
        </div>
        <div className="mt-track" style={{ width: trackW }} />
      </div>,
    );
    if (!open) continue;
    for (const p of props) {
      const tr = a!.tracks[p]!;
      const onKey = tr.some((k) => Math.abs(k.t - t) < 0.5 / comp.fps);
      rows.push(
        <div key={part.id + p} className="mt-row prop" style={{ height: rowH }}>
          <div className="mt-label sub">
            <button className="mo-watch on" title="Quitar animación" aria-pressed onClick={() => useApp.getState().commit("Animar hueso", (d) => toggleAnimated(d, null, part.id, p, t))}><Icon name="stopwatch" size={14} /></button>
            <button className="mt-propname" onClick={() => mo().setGraphProp({ layerId: part.id, prop: p })}>{PROPS[p].label}</button>
            <NumField value={numAt(a, p, t)} width={58} step={1} decimals={p === "rotation" ? 1 : 0} onCommit={(v) => setProps(part.id, [[p, v]], "Posar hueso")} />
            <button className={"mo-keybtn" + (onKey ? " on" : "")} title={onKey ? "Quitar fotograma" : "Agregar fotograma en el cabezal"} onClick={() => useApp.getState().commit("Fotograma", (d) => toggleKeyframe(d, null, part.id, p, t))}><i /></button>
          </div>
          <div className="mt-track" style={{ width: trackW }}>
            {tr.map((k) => <KfDot key={k.id} k={k} left={k.t * pps} selected={sel.some((r) => r.id === k.id)}
              onDown={(e) => startKeyDrag(e, { layerId: part.id, prop: p, id: k.id })} onJump={() => mo().setT(k.t)} />)}
          </div>
        </div>,
      );
    }
  }
  const layers = doc.layers.slice().reverse();
  for (const l of layers) {
    const a = comp.anims[l.id]; const open = !!expanded[l.id]; const isActive = l.id === activeId;
    const allKeys = a ? (Object.entries(a.tracks) as [PropId, Keyframe[]][]).flatMap(([p, tr]) => tr.map((k) => ({ k, p }))) : [];
    const times = Array.from(new Set(allKeys.map((x) => x.k.t)));
    const inT = a?.inT ?? 0, outT = a?.outT ?? comp.duration;
    const parent = a?.parentId ? doc.layers.find((x) => x.id === a.parentId) : null;
    rows.push(
      <div key={l.id} data-reveal={l.id} className={"mt-row layer" + (isActive ? " active" : "")} style={{ height: rowH }}>
        <div className="mt-label" onClick={() => setActive(l.id)}>
          <button className={"mt-twirl" + (open ? " open" : "")} aria-label={open ? "Plegar" : "Desplegar"} aria-expanded={open} onClick={(e) => { e.stopPropagation(); mo().toggleExpanded(l.id); }}><Icon name="chevron" size={13} /></button>
          <button className="mt-eye" title={l.visible ? "Ocultar" : "Mostrar"} onClick={(e) => { e.stopPropagation(); useApp.getState().patchLayer(l.id, { visible: !l.visible }, "Visibilidad"); }}><Icon name={l.visible ? "eye" : "eyeOff"} size={14} /></button>
          <span className={"mt-kind " + l.kind} aria-hidden="true" />
          <LayerName className="mt-name" id={l.id} name={l.name} onRename={(v) => useApp.getState().patchLayer(l.id, { name: v }, "Renombrar capa")} />
          {parent && <span className="mt-parent" title={`Principal: ${parent.name}`}>↳ {parent.name}</span>}
        </div>
        <div className="mt-track" style={{ width: trackW }}>
          <div className="mt-life" style={{ left: inT * pps, width: Math.max(4, (outT - inT) * pps) }} onPointerDown={(e) => startLifeDrag(e, l, "move")}>
            <i className="h in" onPointerDown={(e) => startLifeDrag(e, l, "in")} /><i className="h out" onPointerDown={(e) => startLifeDrag(e, l, "out")} />
          </div>
          {times.map((tt) => <i key={tt} className="kf-sum" style={{ left: tt * pps }} />)}
        </div>
      </div>,
    );
    if (open) {
      for (const p of propsFor(l, a)) {
        const tr = a?.tracks[p] ?? []; const info = PROPS[p]; const animated = tr.length > 0;
        const onKey = tr.some((k) => Math.abs(k.t - t) < 0.5 / comp.fps);
        const graphSel = mo().graphProp?.layerId === l.id && mo().graphProp?.prop === p;
        rows.push(
          <div key={l.id + p} className={"mt-row prop" + (isActive ? " active" : "")} style={{ height: rowH }}>
            <div className="mt-label sub">
              <button className={"mo-watch" + (animated ? " on" : "")} title={animated ? "Quitar animación" : "Animar"} aria-pressed={animated} onClick={() => useApp.getState().commit("Animar " + info.label, (d) => toggleAnimated(d, null, l.id, p, t))}><Icon name="stopwatch" size={14} /></button>
              <button className={"mt-propname" + (graphSel ? " on" : "")} title="Ver la curva de esta propiedad" onClick={() => { setActive(l.id); mo().setGraphProp({ layerId: l.id, prop: p }); }}>{info.label}</button>
              {p === "color"
                ? <ColorControl label="Color" className="color-trigger mt-color" value={String(valueAt(a, "color", t) || "#6d5efc")} onChange={(c) => setProps(l.id, [["color", c]], "Color", true)} onCommit={() => useApp.getState().endPreview("Color")} />
                : <NumField value={numAt(a, p, t)} width={58} step={info.step} min={info.min} max={info.max} decimals={p === "x" || p === "y" ? 0 : 1} onCommit={(v) => setProps(l.id, [[p, v]], info.label)} />}
              <button className={"mo-keybtn" + (onKey ? " on" : "")} disabled={!animated} title={onKey ? "Quitar fotograma" : "Agregar fotograma en el cabezal"} onClick={() => useApp.getState().commit("Fotograma", (d) => toggleKeyframe(d, null, l.id, p, t))}><i /></button>
            </div>
            <div className="mt-track" style={{ width: trackW }}>
              {tr.map((k) => <KfDot key={k.id} k={k} left={k.t * pps} selected={sel.some((r) => r.id === k.id)}
                onDown={(e) => startKeyDrag(e, { layerId: l.id, prop: p, id: k.id })} onJump={() => mo().setT(k.t)} />)}
            </div>
          </div>,
        );
      }
    }
  }

  return (
    <div className="mt" aria-label="Línea de tiempo">
      <div className="mt-head">
        <ModBar inline />
        <div className="mt-transport" role="group" aria-label="Reproducción">
          <button className="icon-btn" title="Ir al inicio (Inicio)" onClick={() => { mo().setPlaying(false); mo().setT(0); }}><Icon name="skipStart" size={16} /></button>
          <button className="icon-btn" title="Fotograma anterior (←)" onClick={() => stepFrames(-1)}><Icon name="stepBack" size={16} /></button>
          <button className="icon-btn play" title={playing ? "Pausar (Espacio)" : "Reproducir (Espacio)"} aria-pressed={playing} onClick={togglePlay} data-act="play"><span key={String(playing)} className="ico-swap"><Icon name={playing ? "pause" : "play"} size={17} /></span></button>
          <button className="icon-btn" title="Fotograma siguiente (→)" onClick={() => stepFrames(1)}><Icon name="stepFwd" size={16} /></button>
          <button className="icon-btn" title="Ir al final (Fin)" onClick={() => { mo().setPlaying(false); mo().setT(comp.duration); }}><Icon name="skipEnd" size={16} /></button>
          <button className={"icon-btn" + (loop ? " on" : "")} title="Repetir" aria-pressed={loop} onClick={() => mo().setLoop(!loop)}><Icon name="loop" size={16} /></button>
        </div>
        <div className="mt-time" data-testid="timecode"><b>{fmtTime(t, comp.fps)}</b><span>{t.toFixed(2)} s · {Math.round(t * comp.fps)} / {Math.round(comp.duration * comp.fps)}</span></div>
        <span className="grow" />
        <div className="seg sm" role="tablist" aria-label="Vista">
          <button className={view === "timeline" ? "on" : ""} role="tab" aria-selected={view === "timeline"} onClick={() => mo().setView("timeline")}><Icon name="list" size={13} /> Líneas</button>
          <button className={view === "graph" ? "on" : ""} role="tab" aria-selected={view === "graph"} onClick={() => mo().setView("graph")} data-act="graph"><Icon name="easeCurve" size={13} /> Curvas</button>
        </div>
        <div className="mt-zoomctl" title="Zoom de la línea de tiempo">
          <button className="icon-btn sm" title="Alejar la línea de tiempo" aria-label="Alejar la línea de tiempo" onClick={() => mo().setPps(pps / 1.3)}><Icon name="minus" size={13} /></button>
          <input type="range" min={20} max={600} value={pps} onChange={(e) => mo().setPps(+e.target.value)} aria-label="Zoom de la línea de tiempo" />
          <button className="icon-btn sm" title="Acercar la línea de tiempo" aria-label="Acercar la línea de tiempo" onClick={() => mo().setPps(pps * 1.3)}><Icon name="plus" size={13} /></button>
        </div>
      </div>
      {view === "graph" ? <MotionGraph doc={doc} comp={comp} /> : (
        <div className="mt-scroll" ref={scrollRef} data-layer-list>
          <div className="mt-inner" style={{ width: LABEL_W + trackW + 48 }}>
            <div className="mt-row ruler-row" style={{ height: 24 }}>
              <div className="mt-label head"><span>Capas</span><span className="hint small" style={{ margin: 0 }}>{doc.layers.length}</span></div>
              <Ruler comp={comp} pps={pps} onScrub={(tt) => { mo().setPlaying(false); mo().setT(tt); }} />
            </div>
            {rows.length ? rows : <div className="mt-empty">Todavía no hay capas. Agrega texto, una forma o una imagen con los botones de arriba, o crea capas en Foto o Vector: aparecen aquí al instante.</div>}
            <div className="mt-playhead" style={{ left: LABEL_W + t * pps }}><i /></div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- Vista de curvas ----------
function MotionGraph({ doc, comp }: { doc: StudioDocument; comp: Composition }) {
  const activeId = useApp((s) => s.activeLayerId); const t = useMotion((s) => s.t); const sel = useMotion((s) => s.selKeys);
  const gp = useMotion((s) => s.graphProp);
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 600, h: 200 });
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight }); return () => ro.disconnect();
  }, []);
  const layer = gp?.layerId === CAMERA_ID && comp.anims[CAMERA_ID] ? { id: CAMERA_ID, name: "Cámara" } : gp && boneLabel(comp, gp.layerId) ? { id: gp.layerId, name: boneLabel(comp, gp.layerId)! } : doc.layers.find((l) => l.id === (gp?.layerId ?? activeId));
  const a = layer ? comp.anims[layer.id] : undefined;
  const animated = (Object.keys(a?.tracks ?? {}) as PropId[]).filter((p) => p !== "color" && (a!.tracks[p]?.length ?? 0) > 0);
  const prop: PropId | null = gp && gp.layerId === layer?.id && animated.includes(gp.prop) ? gp.prop : animated[0] ?? null;
  const tr = layer && prop ? a!.tracks[prop]! : null;

  const L = 54, R = 16, T0 = 14, B = 22;
  const W = Math.max(50, size.w - L - R), H = Math.max(40, size.h - T0 - B);
  const model = useMemo(() => {
    if (!tr || !a) return null;
    const samples: number[] = []; const N = 160;
    for (let i = 0; i <= N; i++) samples.push(numAt(a, prop!, (comp.duration * i) / N));
    let lo = Math.min(...samples, ...tr.map((k) => +k.v)), hi = Math.max(...samples, ...tr.map((k) => +k.v));
    if (hi - lo < 1e-6) { lo -= 1; hi += 1; }
    const pad = (hi - lo) * 0.14; lo -= pad; hi += pad;
    return { samples, lo, hi };
  }, [tr, a, prop, comp.duration]);

  if (!tr || !model || !layer || !prop) return <div className="mt-empty" ref={wrap}>Anima una propiedad de la capa seleccionada (cronómetro) para ver su curva aquí. Cambia entre propiedades con el menú.</div>;
  const X = (tt: number) => L + (tt / comp.duration) * W;
  const Y = (v: number) => T0 + (1 - (v - model.lo) / (model.hi - model.lo)) * H;
  const vOf = (py: number) => model.lo + (1 - (py - T0) / H) * (model.hi - model.lo);
  const d = model.samples.map((v, i) => `${i ? "L" : "M"}${X((comp.duration * i) / (model.samples.length - 1)).toFixed(1)} ${Y(v).toFixed(1)}`).join("");
  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => model.lo + (model.hi - model.lo) * f);

  const svgPos = (e: { clientX: number; clientY: number }, el: Element) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const dotDown = (e: React.PointerEvent, k: Keyframe) => {
    e.stopPropagation(); const svg = (e.currentTarget as SVGElement).ownerSVGElement!;
    const ref: KeyRef = { layerId: layer.id, prop, id: k.id };
    const cur = useMotion.getState().selKeys; const add = e.shiftKey;
    const refs = add ? (cur.some((r) => r.id === ref.id) ? cur.filter((r) => r.id !== ref.id) : [...cur, ref]) : cur.some((r) => r.id === ref.id) ? cur : [ref];
    useMotion.getState().setSelKeys(refs);
    const p0 = svgPos(e, svg); const startDoc = useApp.getState().doc!; let moved = false;
    const mv = (ev: PointerEvent) => {
      const p = svgPos(ev, svg); if (!moved && Math.hypot(p.x - p0.x, p.y - p0.y) < 3) return; moved = true;
      const dt = ((p.x - p0.x) / W) * comp.duration; const dv = vOf(p.y) - vOf(p0.y);
      useApp.getState().preview(() => moveKeyframes(startDoc, null, refs, dt, ev.shiftKey ? 0 : dv));
    };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (moved) useApp.getState().endPreview("Mover fotogramas"); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  };
  const scrub = (e: React.PointerEvent) => {
    const svg = e.currentTarget as SVGElement; (svg as Element).setPointerCapture(e.pointerId);
    const go = (ev: { clientX: number; clientY: number }) => { const p = svgPos(ev, svg); useMotion.getState().setT(Math.min(comp.duration, Math.max(0, snapTime(((p.x - L) / W) * comp.duration, comp.fps)))); };
    go(e); const mv = (ev: PointerEvent) => go(ev); const up = () => { svg.removeEventListener("pointermove", mv); svg.removeEventListener("pointerup", up); };
    svg.addEventListener("pointermove", mv); svg.addEventListener("pointerup", up);
  };
  return (
    <div className="mt-graph">
      <div className="mt-graph-bar">
        <span>Curva de</span>
        <select value={prop} onChange={(e) => useMotion.getState().setGraphProp({ layerId: layer.id, prop: e.target.value as PropId })} aria-label="Propiedad">
          {animated.map((p) => <option key={p} value={p}>{layer.name} · {PROPS[p].label}</option>)}
        </select>
        <span className="hint small kbd-hint" style={{ margin: 0 }}>Arrastra los puntos para cambiar tiempo y valor · Mayús = solo tiempo</span>
      </div>
      <div className="mt-graph-plot" ref={wrap}>
        <svg width={size.w} height={size.h} onPointerDown={scrub} data-testid="graph">
          {grid.map((v, i) => <g key={i}><line x1={L} x2={L + W} y1={Y(v)} y2={Y(v)} className="g-grid" /><text x={L - 8} y={Y(v) + 4} textAnchor="end" className="g-lbl">{+v.toFixed(Math.abs(v) < 10 ? 1 : 0)}</text></g>)}
          {Array.from({ length: Math.floor(comp.duration) + 1 }, (_, s) => <g key={s}><line x1={X(s)} x2={X(s)} y1={T0} y2={T0 + H} className="g-grid v" /><text x={X(s)} y={T0 + H + 15} textAnchor="middle" className="g-lbl">{s}s</text></g>)}
          <path d={d} className="g-curve" />
          <line x1={X(t)} x2={X(t)} y1={T0} y2={T0 + H} className="g-head" />
          {tr.map((k) => <circle key={k.id} className={"g-dot" + (sel.some((r) => r.id === k.id) ? " sel" : "")} cx={X(k.t)} cy={Y(+k.v)} r={6} onPointerDown={(e) => dotDown(e, k)} />)}
        </svg>
      </div>
    </div>
  );
}
