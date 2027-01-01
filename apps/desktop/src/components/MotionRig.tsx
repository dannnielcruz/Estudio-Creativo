// Huesos en Motion (ADR 0136): panel para armar el esqueleto y unir capas, y la capa del lienzo para dibujar y posar.
import { useEffect, useRef, useState } from "react";
import {
  addBone, addIk, applyMatrix, ikChain, invertMatrix, newBone, numAt, removeBone, removeIk, renameBone, rigOf, setBind,
  solveRig, toggleAnimated, toggleKeyframe, updateIk, withComp, PROPS,
  type Bone, type Composition, type PropId, type Rig, type RigBind, type StudioDocument,
} from "@estudio/document";
import { useChrome } from "../chrome/chromeStore";
import { useApp } from "../store";
import { compOf, setProps, useMotion } from "../motion/motionStore";
import { NumField } from "./MotionPanels";
import { Section } from "./Panels";
import { Icon } from "./Icon";

type Pt = { x: number; y: number };
const edit = (label: string, fn: (c: Composition) => Composition) => useApp.getState().commit(label, (d) => withComp(d, null, fn));

const depthOf = (rig: Rig, b: Bone) => {
  let n = 0;
  for (let p = b.parentId; p && n < rig.bones.length; p = rig.bones.find((x) => x.id === p)?.parentId ?? null) n++;
  return n;
};

/** Deja un fotograma de cada hueso y objetivo en el instante actual. */
export function keyPose(d: StudioDocument, t: number): StudioDocument {
  const comp = compOf(d)!; const rig = rigOf(comp);
  const parts: [string, PropId[]][] = [
    ...rig.bones.map((b): [string, PropId[]] => [b.id, b.parentId ? ["rotation"] : ["rotation", "x", "y"]]),
    ...rig.iks.map((k): [string, PropId[]] => [k.id, ["x", "y"]]),
  ];
  let out = d;
  for (const [id, props] of parts) {
    for (const p of props) {
      const tr = compOf(out)!.anims[id]?.tracks[p] ?? [];
      if (!tr.length) out = toggleAnimated(out, null, id, p, t);
      else if (!tr.some((k) => Math.abs(k.t - t) < 0.5 / comp.fps)) out = toggleKeyframe(out, null, id, p, t);
    }
  }
  return out;
}

function PropRow({ id, prop, label }: { id: string; prop: PropId; label: string }) {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit);
  const t = useMotion((s) => s.t); const comp = compOf(doc)!;
  const a = comp.anims[id]; const tr = a?.tracks[prop] ?? [];
  const onKey = tr.some((k) => Math.abs(k.t - t) < 0.5 / comp.fps);
  return (
    <div className="mo-prop" data-scrub-group data-rig-prop={prop}>
      <button className={"mo-watch" + (tr.length ? " on" : "")} title={tr.length ? "Quitar animación (conserva el valor actual)" : "Animar esta propiedad"} aria-pressed={tr.length > 0} onClick={() => commit("Animar hueso", (d) => toggleAnimated(d, null, id, prop, t))}><Icon name="stopwatch" size={15} /></button>
      <span className="lbl" data-scrub>{label}</span>
      <NumField value={numAt(a, prop, t)} step={1} min={PROPS[prop].min} max={PROPS[prop].max} suffix={prop === "rotation" ? "°" : "px"} decimals={prop === "rotation" ? 1 : 0} onCommit={(v) => setProps(id, [[prop, v]], "Posar hueso")} />
      <button className={"mo-keybtn" + (onKey ? " on" : "")} disabled={!tr.length} title={onKey ? "Quitar fotograma aquí" : "Agregar fotograma aquí"} onClick={() => commit("Fotograma", (d) => toggleKeyframe(d, null, id, prop, t))}><i /></button>
    </div>
  );
}

export function RigSection() {
  const doc = useApp((s) => s.doc)!; const commit = useApp((s) => s.commit);
  const activeId = useApp((s) => s.activeLayerId);
  const mode = useMotion((s) => s.rigMode); const selId = useMotion((s) => s.rigSel);
  const setRig = useMotion((s) => s.setRig);
  const comp = compOf(doc)!; const rig = rigOf(comp);
  const bone = rig.bones.find((b) => b.id === selId);
  const ik = rig.iks.find((k) => k.id === selId);
  const layer = doc.layers.find((l) => l.id === activeId);
  const bind = layer ? rig.binds[layer.id] : undefined;
  const bindValue = !bind ? "" : bind.mode === "mesh" ? "mesh" : "rigid:" + bind.boneId;
  const onBind = (v: string) => {
    const next: RigBind | null = v === "mesh" ? { mode: "mesh" } : v.startsWith("rigid:") ? { mode: "rigid", boneId: v.slice(6) } : null;
    edit(next ? "Unir capa al esqueleto" : "Separar capa del esqueleto", (c) => setBind(c, layer!.id, next));
  };
  const addTarget = () => {
    let id: string | null = null;
    edit("Cinemática inversa", (c) => { const r = addIk(c, bone!.id, Math.min(2, depthOf(rigOf(c), bone!) + 1)); id = r.id; return r.comp; });
    if (id) setRig({ rigSel: id, rigMode: "pose" });
  };
  // Al elegir una herramienta desde el buscador, el panel queda más abajo: se abre y se trae a la vista.
  const tools = useRef<HTMLDivElement>(null);
  const setSection = useChrome((s) => s.setSection);
  useEffect(() => {
    if (mode === "off") return;
    setSection("motion:Huesos", true);
    // Espera a que la sección termine de desplegarse para saber cuánto ocupa.
    const id = setTimeout(() => tools.current?.closest("section")?.scrollIntoView({ block: "nearest" }), 450);
    return () => clearTimeout(id);
  }, [mode, setSection]);
  // Los huesos se listan como árbol: cada hijo debajo de su principal.
  const tree: Bone[] = [];
  const walk = (parentId: string | null) => { for (const b of rig.bones) if (b.parentId === parentId) { tree.push(b); walk(b.id); } };
  walk(null);

  return (
    <Section title="Huesos" defaultOpen={rig.bones.length > 0}>
      <div ref={tools} className="seg sm mo-rig-modes" role="group" aria-label="Herramienta de huesos">
        {(["draw", "pose"] as const).map((m) => (
          <button key={m} className={mode === m ? "on" : ""} aria-pressed={mode === m} disabled={m === "pose" && !rig.bones.length} data-rig-mode={m}
            onClick={() => setRig({ rigMode: mode === m ? "off" : m })}>{m === "draw" ? "Dibujar huesos" : "Posar"}</button>
        ))}
      </div>
      <div className="hint small">
        {mode === "draw" ? "Arrastra en el lienzo de la articulación a la punta. Empieza en la punta de otro hueso para encadenarlos."
          : mode === "pose" ? "Arrastra un hueso para girarlo, la articulación principal para moverlo o el objetivo (rombo) para la cinemática inversa."
            : rig.bones.length ? "Elige «Posar» para animar el esqueleto." : "Dibuja el esqueleto sobre tu personaje y une sus capas."}
      </div>
      {tree.length > 0 && (
        <ul className="mo-bones" aria-label="Huesos">
          {tree.map((b) => (
            <li key={b.id}>
              <button className={selId === b.id ? "on" : ""} aria-pressed={selId === b.id} style={{ paddingLeft: 8 + depthOf(rig, b) * 12 }} onClick={() => setRig({ rigSel: b.id })}>{b.name}</button>
              {rig.iks.filter((k) => k.boneId === b.id).map((k) => (
                <button key={k.id} className={"ik" + (selId === k.id ? " on" : "")} aria-pressed={selId === k.id} style={{ paddingLeft: 20 + depthOf(rig, b) * 12 }} onClick={() => setRig({ rigSel: k.id })}>◇ {k.name}</button>
              ))}
            </li>
          ))}
        </ul>
      )}
      {bone && (
        <div className="mo-props" data-testid="bone-props">
          <NameField key={bone.id} value={bone.name} onCommit={(n) => edit("Renombrar hueso", (c) => renameBone(c, bone.id, n))} />
          <PropRow id={bone.id} prop="rotation" label="Giro" />
          {!bone.parentId && <><PropRow id={bone.id} prop="x" label="X" /><PropRow id={bone.id} prop="y" label="Y" /></>}
          <div className="btn-row">
            <button className="btn sm" data-act="rig-ik" disabled={rig.iks.some((k) => k.boneId === bone.id)} onClick={addTarget}>Cinemática inversa</button>
            <button className="btn sm" data-act="rig-remove" onClick={() => { edit("Eliminar hueso", (c) => removeBone(c, bone.id)); setRig({ rigSel: null }); }}><Icon name="trash" size={14} /> Eliminar hueso</button>
          </div>
        </div>
      )}
      {ik && (
        <div className="mo-props" data-testid="ik-props">
          <label className="opt-line"><span>Huesos que mueve</span>
            <NumField value={ikChain(rig, ik).length} min={1} max={depthOf(rig, rig.bones.find((b) => b.id === ik.boneId)!) + 1} onCommit={(v) => edit("Cadena de la cinemática inversa", (c) => updateIk(c, ik.id, { length: v }))} />
          </label>
          <label className="opt-line"><span>Doblar al otro lado</span>
            <input type="checkbox" checked={!!ik.flip} onChange={(e) => edit("Doblar la articulación", (c) => updateIk(c, ik.id, { flip: e.target.checked }))} />
          </label>
          <PropRow id={ik.id} prop="x" label="X" />
          <PropRow id={ik.id} prop="y" label="Y" />
          <div className="btn-row"><button className="btn sm" onClick={() => { edit("Quitar cinemática inversa", (c) => removeIk(c, ik.id)); setRig({ rigSel: ik.boneId }); }}><Icon name="trash" size={14} /> Quitar objetivo</button></div>
        </div>
      )}
      {rig.bones.length > 0 && (
        <>
          {layer ? (
            <label className="opt-line mo-bind"><span>Capa «{layer.name}»</span>
              <select value={bindValue} onChange={(e) => onBind(e.target.value)} aria-label="Unir la capa al esqueleto" data-testid="rig-bind">
                <option value="">Sin unir</option>
                <option value="mesh">Se dobla con los huesos</option>
                {tree.map((b) => <option key={b.id} value={"rigid:" + b.id}>Pegada a {b.name}</option>)}
              </select>
            </label>
          ) : <div className="hint small">Selecciona una capa para unirla al esqueleto.</div>}
          <button className="btn sm" data-act="rig-key" onClick={() => commit("Fotograma de pose", (d) => keyPose(d, useMotion.getState().t))}><Icon name="stopwatch" size={14} /> Fotograma de pose</button>
          <div className="hint small">En Lottie y Rive las capas pegadas a un hueso se animan; las que se doblan salen quietas. Video, GIF y APNG las muestran igual que aquí.</div>
        </>
      )}
    </Section>
  );
}

function NameField({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value);
  const done = () => { if (v.trim() && v.trim() !== value) onCommit(v); else setV(value); };
  return (
    <label className="opt-line"><span>Nombre</span>
      <input type="text" value={v} maxLength={120} onChange={(e) => setV(e.target.value)} onBlur={done}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") e.currentTarget.blur(); }} />
    </label>
  );
}

// ---------- Lienzo ----------
export function RigOverlay({ zoom, toDoc }: { zoom: number; toDoc: (e: { clientX: number; clientY: number }) => Pt }) {
  const doc = useApp((s) => s.doc)!; const t = useMotion((s) => s.t);
  const mode = useMotion((s) => s.rigMode); const selId = useMotion((s) => s.rigSel);
  const [draft, setDraft] = useState<{ from: Pt; to: Pt } | null>(null);
  const comp = compOf(doc)!; const rig = rigOf(comp);
  const pose = solveRig(comp, t);
  const px = 1 / zoom;

  /** Sigue el puntero fuera del elemento hasta soltarlo. */
  const track = (move: (p: Pt, e: PointerEvent) => void, end: (p: Pt) => void) => (down: React.PointerEvent) => {
    const id = down.pointerId; let last = toDoc(down);
    const mv = (e: PointerEvent) => { if (e.pointerId !== id) return; last = toDoc(e); move(last, e); };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
      end(last);
    };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
  };
  const press = (e: React.PointerEvent) => { if (e.button !== 0) return false; e.stopPropagation(); e.preventDefault(); return true; };

  const draw = (e: React.PointerEvent) => {
    if (!press(e)) return;
    const start = toDoc(e);
    // Empezar cerca de una punta encadena el hueso nuevo a ese.
    let parent: string | null = null; let from = start; let best = 16 * px;
    for (const b of rig.bones) {
      const tail = pose.bones.get(b.id)!.tail; const d = Math.hypot(tail.x - start.x, tail.y - start.y);
      if (d < best) { best = d; parent = b.id; from = tail; }
    }
    setDraft({ from, to: from });
    track((p) => setDraft({ from, to: p }), (p) => {
      setDraft(null);
      if (Math.hypot(p.x - from.x, p.y - from.y) < 10 * px) return;
      // Los huesos se guardan en la postura de reposo: se deshace la postura del principal.
      const inv = parent ? invertMatrix(pose.bones.get(parent)!.matrix) : null;
      const rest = (q: Pt) => (inv ? applyMatrix(inv, q.x, q.y) : q);
      const bone = newBone(rig, rest(from), rest(p), parent);
      edit("Nuevo hueso", (c) => addBone(c, bone));
      useMotion.getState().setRig({ rigSel: bone.id });
    })(e);
  };

  const rotate = (b: Bone) => (e: React.PointerEvent) => {
    if (!press(e)) return;
    useMotion.getState().setRig({ rigSel: b.id });
    const head = pose.bones.get(b.id)!.head; const p0 = toDoc(e);
    const a0 = Math.atan2(p0.y - head.y, p0.x - head.x); const r0 = numAt(comp.anims[b.id], "rotation", t);
    let moved = false;
    track((p, ev) => {
      if (!moved && Math.hypot(p.x - p0.x, p.y - p0.y) < 3 * px) return; moved = true;
      let d = ((Math.atan2(p.y - head.y, p.x - head.x) - a0) * 180) / Math.PI;
      d = ((((d + 180) % 360) + 360) % 360) - 180;
      const v = ev.shiftKey ? Math.round((r0 + d) / 15) * 15 : Math.round((r0 + d) * 10) / 10;
      setProps(b.id, [["rotation", v]], "Girar hueso", true);
    }, () => { if (moved) useApp.getState().endPreview("Girar hueso"); })(e);
  };

  /** Arrastra la articulación principal o un objetivo: cambia su desplazamiento. */
  const shift = (id: string, label: string) => (e: React.PointerEvent) => {
    if (!press(e)) return;
    useMotion.getState().setRig({ rigSel: id });
    const p0 = toDoc(e); const x0 = numAt(comp.anims[id], "x", t), y0 = numAt(comp.anims[id], "y", t);
    let moved = false;
    track((p) => {
      if (!moved && Math.hypot(p.x - p0.x, p.y - p0.y) < 3 * px) return; moved = true;
      setProps(id, [["x", Math.round(x0 + p.x - p0.x)], ["y", Math.round(y0 + p.y - p0.y)]], label, true);
    }, () => { if (moved) useApp.getState().endPreview(label); })(e);
  };

  return (
    <g className={"mo-rig " + mode}>
      {mode === "draw" && <rect className="mo-rig-pad" data-testid="rig-pad" x={0} y={0} width={doc.width} height={doc.height} fill="transparent" onPointerDown={draw} />}
      {rig.bones.map((b) => {
        const p = pose.bones.get(b.id)!;
        const dx = p.tail.x - p.head.x, dy = p.tail.y - p.head.y, len = Math.hypot(dx, dy) || 1;
        const w = Math.min(9 * px, len / 4), nx = (-dy / len) * w, ny = (dx / len) * w;
        const mx = p.head.x + dx * 0.18, my = p.head.y + dy * 0.18;
        return (
          <g key={b.id} className={"mo-bone" + (selId === b.id ? " sel" : "")} data-bone={b.name}>
            <polygon points={`${p.head.x},${p.head.y} ${mx + nx},${my + ny} ${p.tail.x},${p.tail.y} ${mx - nx},${my - ny}`} strokeWidth={1.5 * px} />
            {mode === "pose" && <line data-direct-touch className="hit" x1={p.head.x} y1={p.head.y} x2={p.tail.x} y2={p.tail.y} strokeWidth={24 * px} onPointerDown={rotate(b)} />}
            <circle cx={p.head.x} cy={p.head.y} r={4 * px} strokeWidth={1.5 * px} />
            {mode === "pose" && !b.parentId && <circle data-direct-touch className="hit root" data-handle="bone-root" cx={p.head.x} cy={p.head.y} r={12 * px} onPointerDown={shift(b.id, "Mover esqueleto")} />}
          </g>
        );
      })}
      {mode === "pose" && rig.iks.map((k) => {
        const p = pose.targets.get(k.id);
        if (!p) return null;
        const r = 10 * px;
        return (
          <g key={k.id} className={"mo-ik" + (selId === k.id ? " sel" : "")} data-handle="ik">
            <path d={`M${p.x} ${p.y - r}L${p.x + r} ${p.y}L${p.x} ${p.y + r}L${p.x - r} ${p.y}Z`} strokeWidth={2 * px} />
            <circle data-direct-touch className="hit" cx={p.x} cy={p.y} r={18 * px} onPointerDown={shift(k.id, "Mover objetivo")} />
          </g>
        );
      })}
      {draft && <line className="mo-draft" x1={draft.from.x} y1={draft.from.y} x2={draft.to.x} y2={draft.to.y} strokeWidth={3 * px} />}
    </g>
  );
}
