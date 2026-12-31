import { useEffect, useRef, useState } from "react";
import {
  ROTO_MAX, ROTO_MAX_FEATHER, ROTO_MIN, addRotoPoint, clipEnd, clipSourceTime, findClip, getVideo, mediaToProject, newRoto, projectToMedia,
  removeRotoKey, removeRotoPoint, rotoAt, rotoKeyAt, setRotoKey, type ClipRoto, type VClip,
} from "@estudio/document";
import { useApp } from "../store";
import { patchClip, player, transport, useVideo } from "./videoStore";
import { Section } from "../components/Panels";
import { autoRoto } from "./auto/autoStore";

const inside = (clip: VClip, t: number) => t >= clip.start - 1e-3 && t < clipEnd(clip);
/** Instante del medio que se ve en el cabezal. */
const sourceAt = (clip: VClip, t: number) => clipSourceTime(clip, Math.min(clipEnd(clip) - 1e-3, Math.max(clip.start, t)));

function setRoto(clipId: string, roto: ClipRoto | undefined, label: string, live = false) {
  patchClip(clipId, { roto }, live, label);
  if (!live) setTimeout(() => player.refresh(), 0);
}

export function RotoSection({ clip }: { clip: VClip }) {
  const editing = useVideo((s) => s.rotoEdit === clip.id);
  const time = useVideo((s) => s.time);
  const r = clip.roto;
  const t = sourceAt(clip, time);
  const edit = (on: boolean) => useVideo.getState().set({ rotoEdit: on ? clip.id : null });
  const create = () => {
    setRoto(clip.id, newRoto(t), "Máscara de rotoscopía");
    edit(true);
  };
  // saltar a la clave anterior o siguiente (en tiempo de la línea de tiempo, buscando por el tramo del clip)
  const jump = (dir: 1 | -1) => {
    const list = dir > 0 ? r!.keys.filter((k) => k.t > t + 0.02) : r!.keys.filter((k) => k.t < t - 0.02).reverse();
    const target = list[0]; if (!target) return;
    let best = clip.start, diff = Infinity;
    const fps = getVideo(useApp.getState().doc!).fps;
    for (let x = clip.start; x < clipEnd(clip); x += 1 / fps) { const d = Math.abs(clipSourceTime(clip, x) - target.t); if (d < diff) { diff = d; best = x; } }
    transport.goto(best);
  };
  return (
    <Section title="Rotoscopía" defaultOpen={!!r}>
      {!r && <>
        <p className="hint small">Recorta a una persona automáticamente, o dibuja a mano su contorno en algunos fotogramas y la máscara se mueve sola entre ellos.</p>
        <button className="btn sm primary" data-testid="roto-auto" onClick={() => void autoRoto(clip.id)}>Recortar persona automáticamente</button>
        <button className="btn sm" data-testid="roto-new" onClick={create}>Dibujar a mano</button>
      </>}
      {r && <>
        <button className={"btn sm" + (editing ? " primary" : "")} data-testid="roto-edit" aria-pressed={editing} onClick={() => edit(!editing)}>{editing ? "Terminar de dibujar" : "Dibujar sobre el video"}</button>
        <span className="hint small" data-testid="roto-keys">{r.keys.length} {r.keys.length === 1 ? "fotograma clave" : "fotogramas clave"}{rotoKeyAt(r, t) ? " · este es uno" : ""}</span>
        <div className="btn-row">
          <button className="btn sm" data-testid="roto-prev" onClick={() => jump(-1)}>◀ Clave</button>
          <button className="btn sm" data-testid="roto-next" onClick={() => jump(1)}>Clave ▶</button>
          <button className="btn sm" data-testid="roto-key-remove" disabled={!rotoKeyAt(r, t) || r.keys.length < 2} onClick={() => setRoto(clip.id, removeRotoKey(r, t), "Quitar clave de máscara")}>Quitar clave</button>
        </div>
        <label className="opt">Borde suave
          <input type="range" data-testid="roto-feather" min={0} max={ROTO_MAX_FEATHER * 1000} value={Math.round(r.feather * 1000)}
            onChange={(e) => { setRoto(clip.id, { ...r, feather: +e.target.value / 1000 }, "Borde de la máscara", true); player.refresh(); }}
            onPointerUp={() => useApp.getState().endPreview("Borde de la máscara")} onKeyUp={() => useApp.getState().endPreview("Borde de la máscara")} />
        </label>
        <label className="opt"><input type="checkbox" data-testid="roto-invert" checked={r.invert} onChange={(e) => setRoto(clip.id, { ...r, invert: e.target.checked }, "Invertir máscara")} /> Invertir (borrar lo de dentro)</label>
        <label className="opt"><input type="checkbox" data-testid="roto-follow" checked={!!r.follow} disabled={!clip.tracker} onChange={(e) => setRoto(clip.id, { ...r, follow: e.target.checked || undefined }, "Máscara sigue el punto")} /> Acompañar al punto seguido</label>
        {!clip.tracker && <p className="hint small">Para acompañarlo, sigue primero un punto en la sección de seguimiento.</p>}
        <button className="btn sm" data-testid="roto-auto" onClick={() => void autoRoto(clip.id)}>Volver a recortar la persona</button>
        <button className="btn sm" data-testid="roto-remove" onClick={() => { edit(false); setRoto(clip.id, undefined, "Quitar máscara"); }}>Quitar máscara</button>
      </>}
    </Section>
  );
}

/** Contorno editable sobre la vista previa: arrastrar vértices, tocar el centro de un lado para añadir otro. */
export function RotoOverlay() {
  const doc = useApp((s) => s.doc)!;
  const id = useVideo((s) => s.rotoEdit), time = useVideo((s) => s.time), selected = useVideo((s) => s.selected);
  const v = getVideo(doc);
  const clip = id ? findClip(v, id)?.clip : undefined;
  const media = clip ? v.media[clip.mediaId ?? ""] : undefined;
  const [sel, setSel] = useState<number | null>(null);
  const drag = useRef<{ i: number; base: ClipRoto; t: number; moved: boolean } | null>(null);
  const frame = { projW: doc.width, projH: doc.height };

  useEffect(() => {
    player.ghostRoto(id);
    setSel(null);
    return () => player.ghostRoto(null);
  }, [id]);
  // Al elegir otro clip se deja de dibujar.
  useEffect(() => { if (id && !selected.includes(id)) useVideo.getState().set({ rotoEdit: null }); }, [selected, id]);
  useEffect(() => {
    if (!clip?.roto || sel === null) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if ((e.target as HTMLElement).closest?.("input, textarea, select")) return;
      e.preventDefault(); e.stopImmediatePropagation();
      setRoto(clip.id, removeRotoPoint(clip.roto!, sel), "Quitar vértice"); setSel(null);
    };
    window.addEventListener("keydown", key, true); return () => window.removeEventListener("keydown", key, true);
  }, [clip, sel]);

  if (!clip?.roto || !media || !inside(clip, time)) return null;
  const roto = clip.roto, t = clipSourceTime(clip, time);
  const p = rotoAt(roto, t, clip.tracker);
  const n = p.length / 2;
  const pts = Array.from({ length: n }, (_, i) => {
    const q = mediaToProject(clip, media, frame, time, { x: p[i * 2], y: p[i * 2 + 1] });
    return { x: q.x + doc.width / 2, y: q.y + doc.height / 2 };
  });
  const toMedia = (e: React.PointerEvent) => {
    const r = (e.currentTarget as Element).closest("svg")!.getBoundingClientRect();
    return projectToMedia(clip, media, frame, time, { x: ((e.clientX - r.left) / r.width - 0.5) * doc.width, y: ((e.clientY - r.top) / r.height - 0.5) * doc.height });
  };
  const down = (i: number) => (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    if (player.playing) transport.toggle();
    setSel(i);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* puntero ya suelto */ }
    drag.current = { i, base: roto, t, moved: false };
  };
  const move = (e: React.PointerEvent) => {
    const g = drag.current; if (!g) return;
    const q = toMedia(e);
    const next = [...rotoAt(g.base, g.t, clip.tracker)]; next[g.i * 2] = q.x; next[g.i * 2 + 1] = q.y;
    g.moved = true;
    setRoto(clip.id, setRotoKey(g.base, g.t, next), "Dibujar máscara", true); player.refresh();
  };
  const up = () => {
    if (drag.current?.moved) useApp.getState().endPreview("Dibujar máscara");
    drag.current = null;
  };
  const u = Math.max(doc.width, doc.height) / 100;
  return (
    <svg className="vid-roto" data-testid="roto-overlay" data-direct-touch viewBox={`0 0 ${doc.width} ${doc.height}`} preserveAspectRatio="none">
      <polygon points={pts.map((q) => `${q.x},${q.y}`).join(" ")} />
      {n < ROTO_MAX && pts.map((a, i) => {
        const b = pts[(i + 1) % n];
        return <circle key={"m" + i} className="vr-mid" data-testid="roto-mid" cx={(a.x + b.x) / 2} cy={(a.y + b.y) / 2} r={u * 0.8}
          onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); setRoto(clip.id, addRotoPoint(roto, i), "Añadir vértice"); setSel(i + 1); }} />;
      })}
      {pts.map((q, i) => (
        <g key={i} data-testid="roto-point" onPointerDown={down(i)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onDoubleClick={() => { if (n > ROTO_MIN) { setRoto(clip.id, removeRotoPoint(roto, i), "Quitar vértice"); setSel(null); } }}>
          <circle className="vr-hit" cx={q.x} cy={q.y} r={u * 2.6} />
          <circle className={"vr-dot" + (sel === i ? " on" : "")} cx={q.x} cy={q.y} r={u * 1.2} />
        </g>
      ))}
    </svg>
  );
}
