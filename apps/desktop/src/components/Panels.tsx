import { FrameControls } from "./FrameControls";
import { usePhotoDialog } from "../photoOps";
import { useLibrary } from "../elementLibrary";
import { TypographyPanel, applyParagraph, keepCaret, paragraphValue, type Caret, type TextPatch } from "./TypographyPanel";
import { textColorTarget, useTextColorTarget } from "../textColor";
import { useTextEdit } from "../textOps";
import { StyledTextarea } from "./StyledTextarea";
import { xferDragEnd } from "../multiwin/xfer";
import { FxOverlays } from "./FxOverlays";
import { NumberInput } from "./NumberInput";
import { bounceRow } from "../chrome/bounce";
import { FontSelect } from "./FontSelect";
import { endTextPatch, keepTextFocus, patchText, previewTextFont, useShownText } from "../textOps";
import { getBitmap, onBitmapLoaded, textMetrics } from "../render";
import { copyOnDrop } from "../dragMods";
import { useEffect, useId, useRef, useState } from "react";
import { useChrome } from "../chrome/chromeStore";
import { useFlip } from "../chrome/flip";
import { ENVELOPE_PRESETS, type EnvelopePreset, toggleList, BLEND_MODES, defaultRepeater, duplicateLayer, updateLayer, groupOf, moveLayer, placeLayerBeside, withFx, type Layer, type LayerFx, type Repeater, styleRange, type TextRunStyle, type TextRun } from "@estudio/document";
import { useApp, selectedLayerIds } from "../store";
import { useReveal } from "../chrome/reveal";
import { emptyNameToast, LayerName, useRename } from "../chrome/rename";
import { deleteLayers, duplicateLayers, reorderLayers } from "../commands/layerCommands";
import { groupSelectedLayers, patchGroup, ungroupSelectedLayers } from "../groupOps";
import { Icon } from "./Icon";
import { isRaster } from "../workspaces";
import { BrandDots } from "./BrandDots";
import { AdjustSection } from "./AdjustSection";
import { ColorControl } from "../color";

const BLEND_ES: Record<string, string> = {
  normal: "Normal", multiply: "Multiplicar", screen: "Trama", overlay: "Superponer", darken: "Oscurecer", lighten: "Aclarar",
  "color-dodge": "Sobreexponer color", "color-burn": "Subexponer color", "hard-light": "Luz intensa", "soft-light": "Luz suave",
  difference: "Diferencia", exclusion: "Exclusión", hue: "Tono", saturation: "Saturación", color: "Color", luminosity: "Luminosidad",
};

/**
 * Sección plegable con animación de altura/opacidad. Recuerda abierta/cerrada por espacio y título (chromeStore).
 * Las opciones avanzadas futuras pueden vivir en `<Section defaultOpen={false}>`.
 */
export function Section({ title, children, actions, defaultOpen = true }: { title: string; children: React.ReactNode; actions?: React.ReactNode; defaultOpen?: boolean }) {
  const ws = useApp((s) => s.workspace);
  const key = `${ws}:${title}`;
  const open = useChrome((s) => s.sections[key] ?? defaultOpen);
  const setSection = useChrome((s) => s.setSection);
  const id = useId();
  return (
    <section className="side-section" data-open={open}>
      <div className="side-head">
        <button className="side-toggle" aria-expanded={open} aria-controls={id} onClick={() => setSection(key, !open)}>
          <h3><Icon name="chevron" size={12} stroke={2.5} />{title}</h3>
        </button>
        {actions && <div className="side-actions">{actions}</div>}
      </div>
      <div className="side-collapse" id={id} inert={!open}><div className="side-collapse-in"><div className="side-body">{children}</div></div></div>
    </section>
  );
}

/** Estilos con valores propios (las superposiciones son una lista aparte). */
type FxKey = Exclude<keyof LayerFx, "overlays">;

/** Estilos de capa: sombra, brillo, trazo y superposiciones, no destructivos. */
export function FxSection({ l }: { l: Layer }) {
  const patchLayer = useApp((st) => st.patchLayer);
  const fx = l.fx;
  const set = <K extends FxKey>(key: K, patch: Partial<NonNullable<LayerFx[K]>> | null, label = "Estilo de capa", live = false) =>
    patchLayer(l.id, { fx: withFx(l.fx, key, patch) } as Partial<Layer>, label, live);
  const end = (label: string) => useApp.getState().endPreview(label);
  const slider = (label: string, id: string, v: number, min: number, max: number, onChange: (n: number) => void, unit = "") => (
    <label className="opt">{label}
      <input type="range" data-testid={id} min={min} max={max} value={v} onChange={(e) => onChange(+e.target.value)} onPointerUp={() => end("Estilo de capa")} />
      <span className="val">{v}{unit}</span>
    </label>
  );
  const head = (key: FxKey, title: string) => (
    <label className="opt fx-head"><input type="checkbox" data-testid={`fx-${key}`} checked={!!fx?.[key]?.enabled}
      onChange={(e) => set(key, fx?.[key] ? { enabled: e.target.checked } : e.target.checked ? {} : null, `${title} ${e.target.checked ? "activado" : "apagado"}`)} /> {title}</label>
  );
  const color = (key: FxKey, v: string) => (
    <ColorControl label="Color" value={v} onChange={(c) => set(key, { color: c } as never, "Color del estilo", true)} onCommit={() => end("Color del estilo")} />
  );
  return (
    <Section title="Estilos de capa" defaultOpen={false}>
      <div className="fx-group">{head("shadow", "Sombra")}
        {fx?.shadow?.enabled && <>{color("shadow", fx.shadow.color)}
          {slider("Opacidad", "fx-shadow-opacity", Math.round(fx.shadow.opacity * 100), 0, 100, (n) => set("shadow", { opacity: n / 100 }, "Estilo de capa", true), "%")}
          {slider("Distancia X", "fx-shadow-dx", fx.shadow.dx, -100, 100, (n) => set("shadow", { dx: n }, "Estilo de capa", true))}
          {slider("Distancia Y", "fx-shadow-dy", fx.shadow.dy, -100, 100, (n) => set("shadow", { dy: n }, "Estilo de capa", true))}
          {slider("Desenfoque", "fx-shadow-blur", fx.shadow.blur, 0, 100, (n) => set("shadow", { blur: n }, "Estilo de capa", true))}</>}</div>
      <div className="fx-group">{head("glow", "Brillo exterior")}
        {fx?.glow?.enabled && <>{color("glow", fx.glow.color)}
          {slider("Tamaño", "fx-glow-size", fx.glow.size, 1, 100, (n) => set("glow", { size: n }, "Estilo de capa", true))}
          {slider("Opacidad", "fx-glow-opacity", Math.round(fx.glow.opacity * 100), 0, 100, (n) => set("glow", { opacity: n / 100 }, "Estilo de capa", true), "%")}</>}</div>
      <div className="fx-group">{head("stroke", "Trazo")}
        {fx?.stroke?.enabled && <>{color("stroke", fx.stroke.color)}
          {slider("Grosor", "fx-stroke-width", fx.stroke.width, 1, 60, (n) => set("stroke", { width: n }, "Estilo de capa", true))}
          <div className="seg sm">{(["outside", "inside"] as const).map((p) => <button key={p} className={fx.stroke!.position === p ? "on" : ""} data-testid={`fx-stroke-${p}`} onClick={() => set("stroke", { position: p }, "Posición del trazo")}>{p === "outside" ? "Fuera" : "Dentro"}</button>)}</div></>}</div>
      <FxOverlays l={l} />
      {fx && <button className="btn sm" data-testid="fx-clear" onClick={() => patchLayer(l.id, { fx: undefined } as Partial<Layer>, "Quitar estilos")}>Quitar estilos</button>}
    </Section>
  );
}

/** Repetidor (ADR 0050): copias con desplazamiento, giro, escala y opacidad acumulados. */
export function RepeaterSection({ l }: { l: Layer }) {
  const patchLayer = useApp((st) => st.patchLayer);
  const r = l.repeater;
  const set = (patch: Partial<Repeater>, live = true) => patchLayer(l.id, { repeater: { ...(r ?? defaultRepeater()), ...patch } } as Partial<Layer>, "Repetidor", live);
  const end = () => useApp.getState().endPreview("Repetidor");
  const slider = (label: string, key: keyof Repeater, min: number, max: number, step: number, unit = "") => (
    <label className="opt">{label}
      <input type="range" data-testid={`rep-${key}`} min={min} max={max} step={step} value={r ? r[key] : 0} onChange={(e) => set({ [key]: +e.target.value })} onPointerUp={end} />
      <span className="val">{r ? Math.round(r[key] * 100) / 100 : 0}{unit}</span>
    </label>
  );
  return (
    <Section title="Repetidor" defaultOpen={false}>
      <label className="opt fx-head"><input type="checkbox" data-testid="rep-on" checked={!!r} onChange={(e) => patchLayer(l.id, { repeater: e.target.checked ? defaultRepeater() : undefined } as Partial<Layer>, e.target.checked ? "Repetidor activado" : "Repetidor apagado")} /> Repetir esta capa</label>
      {r && <>
        {slider("Copias", "copies", 2, 60, 1)}
        {slider("Desplazar X", "dx", -300, 300, 1, " px")}
        {slider("Desplazar Y", "dy", -300, 300, 1, " px")}
        {slider("Giro por copia", "rotate", -180, 180, 1, "°")}
        {slider("Escala por copia", "scale", 0.5, 1.5, 0.01, "×")}
        {slider("Opacidad por copia", "opacity", 0, 1, 0.01, "×")}
        <p className="hint">Cada copia suma estos cambios a la anterior, alrededor del centro de la capa.</p>
      </>}
    </Section>
  );
}

/** Miniatura de una capa de pintura: en Dibujo las capas se reconocen por lo que tienen, no por el nombre. */
function LayerThumb({ l }: { l: Extract<Layer, { kind: "raster" }> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => onBitmapLoaded(() => setTick((t) => t + 1)), []);
  useEffect(() => {
    const c = ref.current; const x = c?.getContext("2d"); if (!c || !x) return;
    x.clearRect(0, 0, c.width, c.height);
    const bmp = getBitmap(l.assetId); if (!bmp) return;
    const k = Math.min(c.width / bmp.width, c.height / bmp.height);
    x.drawImage(bmp, (c.width - bmp.width * k) / 2, (c.height - bmp.height * k) / 2, bmp.width * k, bmp.height * k);
  }, [l.assetId, tick]);
  return <canvas ref={ref} className="layer-thumb" width={68} height={68} aria-hidden />;
}

export function LayersPanel() {
  const drawing = useApp((st) => st.workspace === "dibujo");
  const editTarget = useApp((st) => st.editTarget);
  const { doc, activeLayerId, setActive, patchLayer, setBlend, addPaintLayer, deleteActive, moveActive, commit } = useApp();
  const [dragId, setDragId] = useState<string | null>(null);
  const [gsel, setGsel] = useState<string | null>(null);
  const renaming = useRename((st) => st.id);
  const sel = useApp((st) => selectedLayerIds(st).join(","));
  const flip = useFlip<HTMLUListElement>([doc?.layers.map((l) => l.id).join(",")]);
  const picked = useApp((st) => st.layerSel);
  const folded = doc?.groups?.filter((g) => g.collapsed).map((g) => g.id).join(",");
  useReveal(flip, activeLayerId, picked, folded);
  if (!doc) return null;
  const active = doc.layers.find((l) => l.id === activeLayerId);
  const list = [...doc.layers].reverse();
  const drop = (target: Layer, copy = false) => {
    if (!dragId || dragId === target.id) return;
    const to = doc.layers.findIndex((l) => l.id === target.id);
    if (copy) {
      // Ctrl/⌘ o Alt al soltar: se duplica la capa arrastrada y la copia queda en esa posición.
      let created: string | null = null;
      commit("Duplicar capa", (d) => { const r = duplicateLayer(d, dragId); if (!r.layer) return d; created = r.layer.id; return moveLayer(r.doc, r.layer.id, to); });
      if (created) useApp.setState({ activeLayerId: created });
      setDragId(null); return;
    }
    // Al soltar sobre una capa de un grupo, la capa entra en el grupo; sobre una suelta, sale de él.
    commit("Reordenar capa", (d) => placeLayerBeside(d, dragId, target.id));
    bounceRow(dragId);
    setDragId(null);
  };
  const dropOnGroup = (gid: string) => {
    if (!dragId) return;
    const top = [...doc.layers].reverse().find((l) => l.groupId === gid); if (!top || top.id === dragId) { setDragId(null); return; }
    commit("Mover al grupo", (d) => placeLayerBeside(d, dragId, top.id)); setDragId(null);
  };
  const clickLayer = (e: React.MouseEvent, l: Layer) => {
    setGsel(null);
    const st = useApp.getState(); const cur = selectedLayerIds(st);
    if (e.metaKey || e.ctrlKey) { st.setLayerSel(cur.includes(l.id) ? cur.filter((x) => x !== l.id) : [...cur, l.id]); if (!cur.includes(l.id)) useApp.setState({ activeLayerId: l.id }); return; }
    if (e.shiftKey && st.activeLayerId) {
      const a = doc.layers.findIndex((x) => x.id === st.activeLayerId), b = doc.layers.findIndex((x) => x.id === l.id);
      st.setLayerSel(doc.layers.slice(Math.min(a, b), Math.max(a, b) + 1).map((x) => x.id)); useApp.setState({ activeLayerId: l.id }); return;
    }
    st.setActive(l.id);
  };
  const rows: ({ type: "group"; id: string } | { type: "layer"; l: Layer; indent: boolean })[] = [];
  { let prev: string | null | undefined = null;
    for (const l of list) {
      if (l.groupId && l.groupId !== prev) rows.push({ type: "group", id: l.groupId });
      prev = l.groupId ?? null;
      if (l.groupId && groupOf(doc, l.groupId).collapsed) continue;
      rows.push({ type: "layer", l, indent: !!l.groupId });
    } }
  const selIds = sel ? sel.split(",") : [];
  const gActive = gsel ? groupOf(doc, gsel) : null;
  return (
    <Section title="Capas" actions={<>
      <button className="icon-btn sm" onClick={() => useLibrary.getState().show(true)} title="Biblioteca de elementos" data-testid="layers-library"><Icon name="library" size={16} /></button>
      <button className="icon-btn sm" onClick={addPaintLayer} title="Nueva capa"><Icon name="plus" size={16} /></button>
      <button className="icon-btn sm" disabled={!selIds.length} onClick={groupSelectedLayers} title="Agrupar capas (Ctrl/⌘ G)" data-testid="layers-group"><Icon name="group" size={16} /></button>
      <button className="icon-btn sm" disabled={!selIds.some((id) => doc.layers.find((l) => l.id === id)?.groupId)} onClick={ungroupSelectedLayers} title="Desagrupar (Ctrl/⌘ ⇧ G)" data-testid="layers-ungroup"><Icon name="ungroup" size={16} /></button>
      <button className="icon-btn sm" disabled={!active} onClick={() => duplicateLayers(selIds)} title="Duplicar"><Icon name="copy" size={16} /></button>
      <button className="icon-btn sm" disabled={!active} onClick={() => (selIds.length > 1 ? reorderLayers(1) : moveActive(1))} title="Subir"><Icon name="up" size={16} /></button>
      <button className="icon-btn sm" disabled={!active} onClick={() => (selIds.length > 1 ? reorderLayers(-1) : moveActive(-1))} title="Bajar"><Icon name="down" size={16} /></button>
      <button className="icon-btn sm" disabled={!active} onClick={() => (selIds.length > 1 ? deleteLayers(selIds) : deleteActive())} title="Eliminar"><Icon name="trash" size={16} /></button>
    </>}>
      {gActive && (
        <div className="layer-controls" data-testid="group-controls">
          <select value={gActive.blendMode} onChange={(e) => patchGroup(gActive.id, { blendMode: e.target.value as any }, "Mezcla del grupo")} aria-label="Modo de mezcla del grupo">
            {BLEND_MODES.map((m) => <option key={m} value={m}>{BLEND_ES[m]}</option>)}
          </select>
          <label className="opt">Opacidad del grupo
            <input type="range" min={0} max={100} data-testid="group-opacity" value={Math.round(gActive.opacity * 100)}
              onChange={(e) => patchGroup(gActive.id, { opacity: +e.target.value / 100 }, "Opacidad del grupo", true)}
              onPointerUp={() => useApp.getState().endPreview("Opacidad del grupo")} onKeyUp={() => useApp.getState().endPreview("Opacidad del grupo")} />
            <b>{Math.round(gActive.opacity * 100)}%</b>
          </label>
        </div>
      )}
      {!gActive && active && (
        <div className="layer-controls">
          <select value={active.blendMode} onChange={(e) => setBlend(active.id, e.target.value as any)} aria-label="Modo de mezcla">
            {BLEND_MODES.map((m) => <option key={m} value={m}>{BLEND_ES[m]}</option>)}
          </select>
          <label className="opt">Opacidad
            <input type="range" min={0} max={100} value={Math.round(active.opacity * 100)}
              onChange={(e) => (selIds.length > 1 ? useApp.getState().preview((d) => selIds.reduce((acc, id) => updateLayer(acc, id, { opacity: +e.target.value / 100 }), d)) : patchLayer(active.id, { opacity: +e.target.value / 100 }, "Opacidad", true))}
              onPointerUp={() => useApp.getState().endPreview("Opacidad")} />
            <b>{Math.round(active.opacity * 100)}%</b>
          </label>
        </div>
      )}
      <ul className="layers" ref={flip} data-layer-list>
        {list.length === 0 && <li className="empty">Sin capas. Usa el pincel, el texto o las formas, o importa una imagen.</li>}
        {rows.map((r) => {
          if (r.type === "group") {
            const g = groupOf(doc, r.id);
            return (
              <li key={"g" + r.id} data-flip={"g" + r.id} className={"layer-group" + (gsel === r.id ? " on" : "")} data-testid="group-row" onDragOver={(e) => e.preventDefault()} onDrop={() => dropOnGroup(r.id)}
                onClick={() => { setGsel(r.id); const ids = doc.layers.filter((x) => x.groupId === r.id).map((x) => x.id); useApp.getState().setLayerSel(ids); }}>
                <button className="icon-btn sm" title={g.collapsed ? "Desplegar" : "Plegar"} data-testid="group-fold" aria-expanded={!g.collapsed}
                  onClick={(e) => { e.stopPropagation(); patchGroup(r.id, { collapsed: !g.collapsed }, "Plegar grupo", true); }}>
                  <span style={{ display: "inline-flex", transform: g.collapsed ? "rotate(-90deg)" : "none" }}><Icon name="chevron" size={14} /></span>
                </button>
                <button className="icon-btn sm" title={g.visible ? "Ocultar grupo" : "Mostrar grupo"} data-testid="group-eye" onClick={(e) => { e.stopPropagation(); patchGroup(r.id, { visible: !g.visible }, g.visible ? "Ocultar grupo" : "Mostrar grupo"); }}>
                  <Icon name={g.visible ? "eye" : "eyeOff"} size={16} />
                </button>
                <span className="kind group"><Icon name="group" size={14} /></span>
                <LayerName id={r.id} name={g.name} testId="group-name" inputTestId="group-rename" onRename={(v) => patchGroup(r.id, { name: v }, "Renombrar grupo")} />
                {(g.opacity < 1 || g.blendMode !== "normal") && <span className="tag" title="El grupo tiene opacidad o mezcla propias">{Math.round(g.opacity * 100)}%</span>}
              </li>
            );
          }
          const l = r.l;
          return (
          <li key={l.id} data-flip={l.id} data-reveal={l.id} className={(selIds.includes(l.id) ? "on " : "") + (dragId === l.id ? "dragging " : "") + (r.indent ? "in-group" : "")} draggable={renaming !== l.id}
            onDragStart={() => setDragId(l.id)} onDragEnd={(e) => void xferDragEnd(e, selIds.includes(l.id) ? selIds : [l.id])} onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(l, copyOnDrop(e))} onClick={(e) => clickLayer(e, l)}>
            <button className="icon-btn sm" title={l.visible ? "Ocultar" : "Mostrar"} onClick={(e) => { e.stopPropagation(); patchLayer(l.id, { visible: !l.visible }, l.visible ? "Ocultar capa" : "Mostrar capa"); }}>
              <Icon name={l.visible ? "eye" : "eyeOff"} size={16} />
            </button>
            {drawing && l.kind === "raster" && !l.adjustsBelow
              ? <LayerThumb l={l} />
              : <span className={"kind " + l.kind}>{l.kind === "raster" ? "▦" : l.kind === "text" ? "T" : "◆"}</span>}
            <LayerName id={l.id} name={l.name} onRename={(v) => patchLayer(l.id, { name: v }, "Renombrar capa")} />
            {l.kind === "raster" && l.adjustments && <span className="tag" title="Tiene ajustes de Revelado">Revelado</span>}
            {l.clip && <span className="tag" title="Recortada a la capa inferior">Recorte</span>}
            {l.alphaLock && <span className="tag" title="Píxeles transparentes bloqueados">Alfa</span>}
            {l.reference && <span className="tag" title="El bote sigue las líneas de esta capa">Referencia</span>}
            {l.mask && (
              <button className={"tag mask-chip" + (l.id === activeLayerId && editTarget === "mask" ? " on" : "") + (l.mask.enabled ? "" : " off")} data-testid="mask-chip"
                title={l.mask.enabled ? "Máscara: clic para pintar en ella" : "Máscara desactivada"} aria-pressed={l.id === activeLayerId && editTarget === "mask"}
                onClick={(e) => { e.stopPropagation(); setActive(l.id); useApp.setState({ editTarget: l.id === activeLayerId && editTarget === "mask" ? "layer" : "mask" }); }}>Máscara</button>
            )}
            <button className={"icon-btn sm" + (l.locked ? " lit" : "")} title={l.locked ? "Desbloquear" : "Bloquear"} onClick={(e) => { e.stopPropagation(); patchLayer(l.id, { locked: !l.locked }, "Bloquear capa"); }}>
              <Icon name="lock" size={14} />
            </button>
          </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** Controles de una capa de texto (contenido, tipografía, color, alineación, interlineado, espaciado, giro). */
export function TextControls({ l }: { l: Extract<Layer, { kind: "text" }> }) {
  const patchLayer = useApp((st) => st.patchLayer);
  const shown = useShownText(l)!;
  const picked = useTextColorTarget(l.id);
  const paint = (c: string, label: string, live?: boolean) => { const t = textColorTarget(l.id); if (t) t.set(c, live); else patch({ color: c }, label, live); };
  const paintEnd = () => { const t = textColorTarget(l.id); if (t) t.end(); else endTextPatch(l.id, "Color de texto"); };
  const patch = (p: Partial<typeof l>, label: string, live?: boolean) => patchText(l.id, p, label, live);
  const focusTextTick = useApp((st) => st.focusTextTick);
  const allLayers = useApp((st) => st.doc?.layers);
  const paths = (allLayers ?? []).filter((x) => x.kind === "path");
  const ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!focusTextTick) return;
    const t = setTimeout(() => { ta.current?.focus(); ta.current?.select(); }, 60);
    return () => clearTimeout(t);
  }, [focusTextTick]);
  const num = (label: string, key: string, v: number, min = -99999) => (
    <label className="opt">{label}<NumberInput min={min} value={Math.round(v)} onValue={(n) => patch({ [key]: n } as any, "Editar capa")} /></label>
  );
  const [panelSel, setPanelSel] = useState<Caret>(null);
  const canvasSel = useTextEdit((st) => (st.id === l.id ? st.sel : null));
  const caret: Caret = canvasSel ?? (panelSel && { start: Math.min(panelSel.start, l.text.length), end: Math.min(panelSel.end, l.text.length) });
  const sel = caret ?? { start: 0, end: 0 };
  // Con `patch`, usar el panel no cierra la escritura en el lienzo. Fuera de ella, antes se guarda lo escrito en el cuadro.
  const typo = (p: Partial<typeof l>, label: string) => { if (useTextEdit.getState().id !== l.id) useApp.getState().endPreview("Editar texto"); patch(p, label); };
  const setRuns = (runs: TextRun[] | undefined) => typo({ runs } as Partial<typeof l>, "Formato de párrafo");
  const whole = (p: TextPatch) => typo(p as Partial<typeof l>, "Tipografía");
  const restyle = (style: TextRunStyle) => typo({ runs: styleRange(l, sel.start, sel.end, style) } as Partial<typeof l>, "Estilo de texto");
  return (<>
        <StyledTextarea ref={ta} rows={3} value={l} onSel={setPanelSel} targetId={l.id} aria-label="Texto" onChange={(e) => patchLayer(l.id, { text: e.target.value }, "Editar texto", true)} onLeave={() => useApp.getState().endPreview("Editar texto")}
          onRuns={(runs, live) => { if (!live) useApp.getState().endPreview("Editar texto"); patchLayer(l.id, { runs } as Partial<Layer>, "Estilo de texto", live); }} onRunsEnd={() => useApp.getState().endPreview("Estilo de texto")} />
        <div style={{ display: "contents" }} data-text-style onMouseDown={keepTextFocus}>
        <label className="opt">Tipografía<FontSelect value={shown.fontFamily} onChange={(f) => patch({ fontFamily: f } as Partial<typeof l>, "Tipografía")} testId="text-font" onPreview={(css) => previewTextFont(l.id, css)} /></label>
        <div className="row">{!l.pathId && <button className={"chip" + (l.boxWidth ? " on" : "")} aria-pressed={!!l.boxWidth} data-testid="text-box-toggle" title="Texto en cuadro: se ajusta al ancho" onClick={() => patch({ boxWidth: l.boxWidth ? undefined : Math.max(120, Math.round(textMetrics(l).width)), ...(l.boxWidth ? { boxHeight: undefined, nextFrame: undefined } : {}) } as Partial<typeof l>, l.boxWidth ? "Texto libre" : "Texto en cuadro")}>{l.boxWidth ? "Cuadro" : "Libre"}</button>}
          {l.boxWidth ? <label className="opt">Ancho<NumberInput min={24} data-testid="text-box-w" value={Math.round(l.boxWidth)} onValue={(n) => patch({ boxWidth: n } as Partial<typeof l>, "Ancho del cuadro")} /></label> : null}</div>
        <FrameControls layer={l} />
        <div className="row" {...keepCaret}>
          <button className="chip" data-testid="text-bullets" title="Pone o quita viñetas en las líneas elegidas (o en todas)" onClick={() => typo(toggleList(l, "bullet", caret?.start, caret?.end) as Partial<typeof l>, "Viñetas")}>• Viñetas</button>
          <button className="chip" data-testid="text-numbers" title="Numera las líneas elegidas (o todas)" onClick={() => typo(toggleList(l, "number", caret?.start, caret?.end) as Partial<typeof l>, "Lista numerada")}>1. Números</button>
        </div>
        <div className="grid2">{num("Tamaño", "fontSize", shown.fontSize, 4)}
          <div className="opt">Color<ColorControl label="Color del texto" value={picked?.color ?? shown.color} onChange={(c) => paint(c, "Color de texto", true)} onCommit={paintEnd} /></div></div>
        <BrandDots current={picked?.color ?? shown.color} onPick={(c) => paint(c, "Color de marca")} />
        <div className="seg sm" {...keepCaret}>{(["left", "center", "right"] as const).map((a) => <button key={a} className={paragraphValue(l, caret).align === a && paragraphValue(l, caret).justify === "none" ? "on" : ""} onClick={() => applyParagraph(l, caret, { align: a, justify: "none" }, setRuns, whole)}>{a === "left" ? "Izq." : a === "center" ? "Centro" : "Der."}</button>)}</div>
        <div className="grid2">
          <label className="opt">Interlineado<NumberInput step={0.1} min={0.5} max={10} data-testid="text-lh" value={l.lineHeight ?? 1.2} onValue={(n) => patch({ lineHeight: n } as Partial<typeof l>, "Interlineado")} /></label>
          <label className="opt">Espaciado<NumberInput step={1} min={-50} max={500} data-testid="text-ls" value={shown.letterSpacing ?? 0} onValue={(n) => patch({ letterSpacing: n } as Partial<typeof l>, "Espaciado de letras")} /></label>
        </div>
        <label className="opt">Giro (°)<NumberInput step={1} min={-360} max={360} data-testid="text-rot" value={l.rotation ?? 0} onValue={(n) => patch({ rotation: n } as Partial<typeof l>, "Girar texto")} /></label>
        </div>
        {!l.pathId && <>
          <label className="opt">Deformar
            <select data-testid="text-warp" value={l.warp?.mesh ? "mesh" : l.warp?.preset ?? ""} onChange={(e) => {
              if (e.target.value === "mesh") return usePhotoDialog.getState().open("textMesh");
              patch({ warp: e.target.value ? { preset: e.target.value as EnvelopePreset, bend: l.warp && !l.warp.mesh ? l.warp.bend : 0.5, vertical: l.warp?.vertical ?? false } : undefined } as Partial<typeof l>, "Deformar texto");
            }}>
              <option value="">Sin deformar</option>
              {ENVELOPE_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              <option value="mesh">Malla libre…</option>
            </select>
          </label>
          {l.warp?.mesh && <button className="btn sm" data-testid="text-mesh-edit" onClick={() => usePhotoDialog.getState().open("textMesh")}>Editar malla</button>}
          {l.warp && !l.warp.mesh && <>
            <label className="opt">Curvatura ({Math.round(l.warp.bend * 100)} %)<input type="range" data-testid="text-warp-bend" min={-100} max={100} value={Math.round(l.warp.bend * 100)}
              onChange={(e) => patch({ warp: { ...l.warp!, bend: +e.target.value / 100 } } as Partial<typeof l>, "Curvatura del texto", true)} onPointerUp={() => useApp.getState().endPreview("Curvatura del texto")} onKeyUp={() => useApp.getState().endPreview("Curvatura del texto")} /></label>
            <label className="opt"><input type="checkbox" data-testid="text-warp-vertical" checked={l.warp.vertical} onChange={(e) => patch({ warp: { ...l.warp!, vertical: e.target.checked } } as Partial<typeof l>, "Deformar en vertical")} /> En vertical</label>
          </>}
        </>}
        <label className="opt">Texto sobre trazado
          <select data-testid="text-path" aria-label="Texto sobre trazado" value={l.pathId ?? ""} onChange={(e) => patch({ pathId: e.target.value || undefined, pathOffset: e.target.value ? l.pathOffset ?? 0 : undefined } as Partial<typeof l>, "Texto sobre trazado")}>
            <option value="">Ninguno</option>
            {paths.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        {l.pathId && <label className="opt">Inicio en el trazado (%)<NumberInput step={1} min={0} max={100} data-testid="text-path-offset" value={l.pathOffset ?? 0} onValue={(n) => patch({ pathOffset: n } as Partial<typeof l>, "Inicio del texto en el trazado")} /></label>}
        <TypographyPanel value={l} sel={sel} caret={caret} onRuns={setRuns} box={!!l.boxWidth && !l.pathId} antialias onRange={restyle} onWhole={whole} />
        <div style={{ display: "contents" }} data-text-style onMouseDown={keepTextFocus}>
        <div className="row"><button className={"chip" + (shown.underline ? " on" : "")} data-testid="text-ul" aria-pressed={!!shown.underline} onClick={() => patch({ underline: !shown.underline } as Partial<typeof l>, "Subrayado")}><u>S</u></button>
          <button className={"chip" + (shown.bold ? " on" : "")} onClick={() => patch({ bold: !shown.bold, weight: undefined }, "Negrita")}><b>N</b></button>
          <button className={"chip" + (shown.italic ? " on" : "")} onClick={() => patch({ italic: !shown.italic }, "Cursiva")}><i>K</i></button></div>
        </div>
      </>);
}

export function PropertiesPanel() {
  const workspace = useApp((st) => st.workspace);
  const { doc, activeLayerId, patchLayer } = useApp();
  const l = doc?.layers.find((x) => x.id === activeLayerId);
  if (!doc) return null;
  if (!l) return <Section title="Propiedades"><p className="empty">Selecciona una capa para ver sus propiedades.</p></Section>;
  const num = (label: string, key: string, v: number, min = -99999) => (
    <label className="opt">{label}<NumberInput min={min} value={Math.round(v)} onValue={(n) => patchLayer(l.id, { [key]: n } as any, "Editar capa")} /></label>
  );
  return (<>
    <Section title="Propiedades">
      <input className="layer-name" key={l.id} value={l.name} onFocus={(e) => { e.currentTarget.dataset.was = l.name; }}
        onChange={(e) => patchLayer(l.id, { name: e.target.value }, "Renombrar capa", true)}
        onBlur={(e) => {
          const was = e.currentTarget.dataset.was ?? "";
          if (!l.name.trim() && was) { patchLayer(l.id, { name: was }, "Renombrar capa", true); emptyNameToast(was); }
          useApp.getState().endPreview("Renombrar capa");
        }} aria-label="Nombre de la capa" />
      <div className="grid2">{num("X", "x", l.x)}{num("Y", "y", l.y)}</div>
      {l.kind === "text" && <TextControls key={`texto-${l.id}`} l={l} />}
      {l.kind === "shape" && (<>
        <div className="grid2">{num("Ancho", "width", l.width)}{num("Alto", "height", l.height)}</div>
        {l.shape !== "line" && <div className="opt">Relleno<ColorControl label="Relleno" value={l.fill ?? "#000000"} onChange={(c) => patchLayer(l.id, { fill: c }, "Relleno", true)} onCommit={() => useApp.getState().endPreview("Relleno")} /></div>}
        {l.shape !== "line" && <BrandDots current={l.fill} onPick={(c) => patchLayer(l.id, { fill: c }, "Relleno de marca")} />}
        <div className="opt">Borde<ColorControl label="Borde" value={l.stroke ?? "#000000"} onChange={(c) => patchLayer(l.id, { stroke: c, strokeWidth: l.strokeWidth || 4 }, "Borde", true)} onCommit={() => useApp.getState().endPreview("Borde")} /></div>
        <div className="grid2">{num("Grosor", "strokeWidth", l.strokeWidth, 0)}{l.shape === "rect" && num("Esquinas", "radius", l.radius, 0)}</div>
      </>)}
      {l.kind === "raster" && l.adjustsBelow && <p className="hint">Capa de ajuste: afecta a todas las capas de abajo. Pinta su máscara para limitar dónde.</p>}
      {l.kind === "raster" && l.assetId && <label className="opt">Giro (°)<NumberInput step={1} min={-360} max={360} data-testid="raster-rot" value={l.rotation ?? 0} onValue={(n) => patchLayer(l.id, { rotation: n || undefined } as Partial<Layer>, "Girar capa")} /></label>}
      {l.kind === "raster" && l.smart && <p className="hint" data-testid="smart-hint">Objeto inteligente: conserva la imagen original; transforma, ajusta y aplica estilos sin perder calidad.</p>}
      {l.kind === "raster" && !l.adjustsBelow && !l.smart && <p className="hint">Capa de pintura · {l.width}×{l.height}</p>}
      {l.kind === "raster" && l.assetId && <button className="btn sm" onClick={() => useApp.getState().switchWorkspace("revelado")}>{l.adjustments ? "Editar en Revelado" : "Revelar esta foto"}</button>}
    </Section>
    {isRaster(workspace) && <AdjustSection l={l} />}
    {isRaster(workspace) && <FxSection l={l} />}
  </>);
}

export function HistoryPanel() {
  const { histLabels, histIndex, jumpHistory } = useApp();
  const flip = useFlip<HTMLOListElement>([histLabels.join("|")]);
  return (
    <Section title="Historial">
      <ol className="history" ref={flip}>
        {histLabels.map((t, i) => (
          <li key={i} data-flip={`${i}:${t}`} className={i === histIndex ? "on" : i > histIndex ? "future" : ""} onClick={() => jumpHistory(i)}>{t}</li>
        ))}
      </ol>
    </Section>
  );
}
