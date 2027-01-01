import { useState } from "react";
import { NOT_PER_LETTER, toastOnce, textColorTarget, useTextColorTarget } from "../../textColor";
import { holdTextFocus } from "../../textFocus";
import { TypographyPanel, applyParagraph, keepCaret, paragraphValue, type Caret, type TextPatch } from "../TypographyPanel";
import { useUiText } from "../../uiStore";
import { patchByRid, uiStyled, styleRange, type TextRun } from "@estudio/document";
import { StyledTextarea } from "../StyledTextarea";
import { FontSelect } from "../FontSelect";
import { previewText } from "../../textPreview";
import { APP_INTER, SYSTEM_INTER } from "@estudio/document";
import {
  addComponentProp, ancestorsOf, instanceProp, removeComponentProp, setInstanceProp, swapChoices, type ComponentProp,
  addLayoutGrid, addVariant, alignNodes, applyStyle, defaultAutoLayout, DEVICES, DEVICE_KIND_LABEL, deviceById, detachInstance, hasOverride, instancesOf, overrideCount,
  removeLayoutGrid, resetOverrides, variantsOf, setResponsive, addResponsiveVariant, BREAKPOINTS, setDevice, setNodeMode, setInstanceVariant, setLayoutProp, updateLayoutGrid, variantsOfSet, defaultGradient, isGradient, type AlignHow, SHAPE_KINDS, UI_SHAPE_NAMES, defaultShape, type Corners,
  type Effect, type LNode, type Paint, type UiData, type UiNode, type Sizing,
} from "@estudio/document";
import { useApp } from "../../store";
import { useUi } from "../../uiStore";
import {
  commitUi, createComponentFromSelection, duplicateSelection, exportFrame, exportHtml, exportReact, getUi, groupSelection, layoutPage, loadDemo, patchLive, patchSelection, previewUi, setImageFor, toggleAutoLayout,
  topFrameOf, ungroupSelection, deleteSelection,
} from "../../uiActions";
import { addScreen } from "@estudio/document";
import { findIn, pathTo } from "../../uiGeometry";
import { pickFiles } from "../../platform";
import { Section } from "../Panels";
import { UiIcon } from "./UiIcon";
import { ColorField, NumField, Seg, useLive } from "./fields";
import { PanelPin } from "../../touch/PanelPin";

function useCtx() {
  const doc = useApp((s) => s.doc); const sel = useUi((s) => s.sel); const pageId = useUi((s) => s.pageId);
  const ui = doc!.ui!; const layouts = layoutPage(ui, pageId!);
  const ls = sel.map((id) => findIn(layouts, id)).filter((l): l is LNode => !!l);
  const cur = ls[0] ?? null; const path = cur ? pathTo(layouts, cur.id) : []; const parent = path.length > 1 ? path[path.length - 2] : null;
  const real = !!cur && !!ui.nodes[cur.id]; // no es hijo interno de una instancia
  return { ui, doc: doc!, ls, cur, parent, real, layouts, pageId: pageId! };
}

export function UiDesignPanel() {
  const c = useCtx();
  const { cur } = c;
  if (!cur) return <EmptySelection />;
  const n = cur.node; const isFrame = n.type === "frame"; const isInstance = n.type === "frame" && !!cur.rn.inInstance && cur.rn.inInstance === cur.id;
  const top = !c.parent;
  return (
    <aside className="sidepanel ui-panel" data-testid="ui-design-panel"><PanelPin side="right" />
      <div className="ui-selhead"><UiIcon name={n.componentId ? "component" : isInstance ? "instance" : isFrame ? "frame" : n.type === "text" ? "type" : n.type === "image" ? "image" : n.type === "ellipse" ? "ellipse" : "rect"} size={16} />
        <b>{c.ls.length > 1 ? `${c.ls.length} elementos` : n.name}</b>
        <span className="grow" />
        <button className="icon-btn sm" title="Duplicar (Ctrl/⌘+D)" onClick={() => duplicateSelection()}><UiIcon name="copy" size={15} /></button>
        <button className="icon-btn sm" title="Eliminar (Supr)" onClick={deleteSelection}><UiIcon name="trash" size={15} /></button>
      </div>
      {c.ls.length > 1 && <AlignSection />}
      {c.ls.length === 1 && <>
        {c.real && !top && c.parent && !c.parent.node.layout && <AlignSection />}
        {top && isFrame && <DeviceSection />}
        {top && isFrame && <ResponsiveSection />}
        {isFrame && <ModeSection />}
        <PositionSection />
        {isFrame && !isInstance && <AutoLayoutSection />}
        <ComponentSection />
        <ComponentPropsSection />
        <AppearanceSection />
        {n.type === "text" && <TextSection />}
        {n.type === "image" && <ImageSection />}
        <FillSection />
        <StrokeSection />
        <EffectsSection />
        {isFrame && !isInstance && <GridsSection />}
        {top && isFrame && <ExportSection />}
      </>}
      {c.ls.length > 1 && <div className="side-body"><div className="btn-row">
        <button className="btn sm" onClick={groupSelection} title="Agrupar en un frame (Ctrl/⌘+G)">Agrupar</button>
        <button className="btn sm" onClick={ungroupSelection}>Desagrupar</button>
      </div></div>}
    </aside>
  );
}

// ---------- Sin selección ----------

function EmptySelection() {
  const doc = useApp((s) => s.doc)!; const ui = doc.ui!; const pageId = useUi((s) => s.pageId)!;
  const [dev, setDev] = [useUi((s) => s.zoom) && "iphone-15", () => {}] as const; void dev; void setDev;
  const add = (id: string) => { let made = ""; commitUi("Agregar pantalla", (u) => { const r = addScreen(u, pageId, { deviceId: id }); made = r.id; return r.ui; }); useUi.getState().setSel([made]); useUi.getState().fit(); };
  return (
    <aside className="sidepanel ui-panel" data-testid="ui-design-panel"><PanelPin side="right" />
      <Section title="Agregar pantalla">
        {(["phone", "tablet", "desktop", "other"] as const).map((k) => (
          <div key={k} className="dev-group"><span className="hint small">{DEVICE_KIND_LABEL[k]}</span>
            <div className="dev-list">{DEVICES.filter((d) => d.kind === k && !d.legacy).map((d) => <button key={d.id} className="btn sm" onClick={() => add(d.id)} title={`${d.w} × ${d.h}`} data-device={d.id}><UiIcon name="device" size={14} /> {d.name}</button>)}</div>
          </div>
        ))}
        <button className="btn sm" onClick={() => { commitUi("Agregar pantalla", (u) => addScreen(u, pageId, { w: 800, h: 600, name: "Frame personalizado" }).ui); useUi.getState().fit(); }}>Tamaño personalizado</button>
      </Section>
      <Section title="Atajos" defaultOpen={false}>
        <p className="hint small">V mover · F frame · R rectángulo · O elipse · T texto · H mano · Espacio = mover vista · Ctrl/⌘ + rueda = zoom · Ctrl/⌘+G agrupar · Mayús+A auto layout · Ctrl/⌘+Alt+K crear componente · Doble clic = entrar a un grupo o editar texto.</p>
      </Section>
      <Section title="Ejemplo">
        <p className="hint small">¿Quieres ver cómo funciona? Carga una app de 3 pantallas con componentes, estilos y prototipo.</p>
        <button className="btn sm" onClick={loadDemo} data-act="demo">Cargar diseño de ejemplo</button>
      </Section>
      <span className="hint small" style={{ padding: "0 16px 16px" }}>{Object.keys(ui.nodes).length} elementos · {Object.keys(ui.components).length} componentes</span>
    </aside>
  );
}

// ---------- Alinear ----------

const ALIGNS: { how: AlignHow; icon: string; label: string }[] = [
  { how: "left", icon: "alignLeft", label: "Alinear a la izquierda" }, { how: "hcenter", icon: "alignCenterX", label: "Centrar horizontalmente" }, { how: "right", icon: "alignRight", label: "Alinear a la derecha" },
  { how: "top", icon: "alignTop", label: "Alinear arriba" }, { how: "vmiddle", icon: "alignCenterY", label: "Centrar verticalmente" }, { how: "bottom", icon: "alignBottom", label: "Alinear abajo" },
];
function AlignSection() {
  const c = useCtx(); const ids = c.ls.filter((l) => c.ui.nodes[l.id]).map((l) => l.id);
  return (
    <div className="side-body align-row">
      <div className="btn-row align">{ALIGNS.map((a) => <button key={a.how} className="icon-btn sm" title={a.label} data-align={a.how}
        onClick={() => commitUi("Alinear", (u) => alignNodes(u, ids, a.how, ids.length > 1 ? "selection" : "parent"))}><UiIcon name={a.icon} size={16} /></button>)}</div>
    </div>
  );
}

// ---------- Dispositivo ----------

function ModeSection() {
  const c = useCtx(); const n = c.cur!.node; const id = c.cur!.id;
  const modes = useApp((st) => st.doc?.ui?.styles.modes);
  if (!c.real || !modes || modes.length < 2) return null;
  return (
    <Section title="Modo de color">
      <label className="opt">Modo de este frame
        <select value={n.mode ?? ""} data-testid="frame-mode" onChange={(e) => commitUi("Modo del frame", (u) => setNodeMode(u, id, e.target.value || null))}>
          <option value="">Heredar del diseño</option>
          {modes.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </label>
    </Section>
  );
}

function DeviceSection() {
  const c = useCtx(); const n = c.cur!.node; const id = c.cur!.id;
  if (!c.real) return null;
  return (
    <Section title="Pantalla">
      <label className="opt">Dispositivo
        <select value={n.device ?? ""} onChange={(e) => e.target.value && commitUi("Cambiar dispositivo", (u) => setDevice(u, id, e.target.value))} data-testid="device-select">
          <option value="">Personalizado</option>
          {(["phone", "tablet", "desktop", "other"] as const).map((k) => <optgroup key={k} label={DEVICE_KIND_LABEL[k]}>{DEVICES.filter((d) => d.kind === k && (!d.legacy || d.id === n.device)).map((d) => <option key={d.id} value={d.id}>{d.name} · {d.w}×{d.h}</option>)}</optgroup>)}
        </select>
      </label>
      <div className="btn-row">
        <button className="btn sm" onClick={() => commitUi("Girar", (u) => ({ ...u, nodes: { ...u.nodes, [id]: { ...u.nodes[id], w: u.nodes[id].h, h: u.nodes[id].w, device: undefined } } }))}>Girar</button>
        {deviceById(n.device) && <span className="hint small">{deviceById(n.device)!.w} × {deviceById(n.device)!.h}</span>}
      </div>
    </Section>
  );
}

// ---------- Posición, tamaño, restricciones ----------

const SIZING: { id: Sizing; label: string }[] = [{ id: "fixed", label: "Fijo" }, { id: "hug", label: "Ajustar" }, { id: "fill", label: "Llenar" }];

function PositionSection() {
  const c = useCtx(); const cur = c.cur!; const n = cur.node; const inAuto = !!c.parent?.node.layout; const top = !c.parent;
  const wLocked = n.type === "frame" && !!n.layout && n.sizeW === "hug" ? false : false; void wLocked;
  const live = (p: Partial<UiNode>) => patchLive(p);
  const sizingOpts = SIZING.filter((s) => s.id !== "fill" || inAuto).filter((s) => s.id !== "hug" || n.type === "text" || (n.type === "frame" && !!n.layout));
  return (
    <Section title="Diseño">
      <div className="grid2">
        <NumField label="X" value={top ? n.x : cur.x} onLive={(v) => live({ x: v })} disabled={inAuto || !c.real} title={inAuto ? "La posición la decide el auto layout" : "Posición X"} testid="pos-x" />
        <NumField label="Y" value={top ? n.y : cur.y} onLive={(v) => live({ y: v })} disabled={inAuto || !c.real} testid="pos-y" />
        <NumField label="An" value={cur.w} min={1} onLive={(v) => live({ w: v, sizeW: "fixed" })} title="Ancho" testid="size-w" />
        <NumField label="Al" value={cur.h} min={1} onLive={(v) => live({ h: v, sizeH: "fixed" })} title="Alto" testid="size-h" />
      </div>
      <div className="grid2">
        <select value={n.sizeW} onChange={(e) => patchSelection({ sizeW: e.target.value as Sizing, w: Math.round(cur.w) }, "Tamaño")} title="Ancho" data-testid="sizing-w">{sizingOpts.map((s) => <option key={s.id} value={s.id}>Ancho: {s.label}</option>)}{!sizingOpts.some((s) => s.id === n.sizeW) && <option value={n.sizeW}>Ancho: {SIZING.find((s) => s.id === n.sizeW)?.label}</option>}</select>
        <select value={n.sizeH} onChange={(e) => patchSelection({ sizeH: e.target.value as Sizing, h: Math.round(cur.h) }, "Tamaño")} title="Alto" data-testid="sizing-h">{sizingOpts.map((s) => <option key={s.id} value={s.id}>Alto: {s.label}</option>)}{!sizingOpts.some((s) => s.id === n.sizeH) && <option value={n.sizeH}>Alto: {SIZING.find((s) => s.id === n.sizeH)?.label}</option>}</select>
      </div>
      {c.real && !top && c.parent?.node.layout?.grid && <NumField label="Columnas que ocupa" value={n.colSpan ?? 1} min={1} onLive={(v) => live({ colSpan: Math.max(1, Math.min(24, Math.round(v))) })} testid="col-span" />}
      {c.real && !top && c.parent && !c.parent.node.layout && c.parent.node.type === "frame" && (
        <div className="constraints">
          <span className="hint small">Restricciones</span>
          <div className="grid2">
            <select value={n.constraints.h} onChange={(e) => patchSelection({ constraints: { ...n.constraints, h: e.target.value as UiNode["constraints"]["h"] } }, "Restricciones")} data-testid="constraint-h">
              <option value="left">Izquierda</option><option value="right">Derecha</option><option value="leftright">Izq. y der.</option><option value="center">Centro</option><option value="scale">Escala</option></select>
            <select value={n.constraints.v} onChange={(e) => patchSelection({ constraints: { ...n.constraints, v: e.target.value as UiNode["constraints"]["v"] } }, "Restricciones")} data-testid="constraint-v">
              <option value="top">Arriba</option><option value="bottom">Abajo</option><option value="topbottom">Arriba y abajo</option><option value="center">Centro</option><option value="scale">Escala</option></select>
          </div>
        </div>
      )}
    </Section>
  );
}

// ---------- Auto layout ----------

function AutoLayoutSection() {
  const c = useCtx(); const id = c.cur!.id; const n = c.cur!.node; const L = n.layout; const { live, end } = useLive("Auto layout");
  const set = (p: Partial<NonNullable<UiNode["layout"]>>) => live(() => previewUi((u) => setLayoutProp(u, id, p)));
  if (!c.real) return null;
  return (
    <Section title="Auto layout" actions={<button className={"icon-btn sm" + (L ? " lit" : "")} title="Activar o quitar auto layout (Mayús+A)" onClick={toggleAutoLayout} data-act="autolayout"><UiIcon name={L ? "minus" : "plus"} size={15} /></button>}>
      {!L && <p className="hint small">Ordena los hijos automáticamente en fila o columna con espacio y relleno. Mayús+A lo activa.</p>}
      {L && <>
        <div className="btn-row">
          <Seg value={L.dir} options={[{ id: "column", label: <UiIcon name="column" size={15} />, title: "Vertical" }, { id: "row", label: <UiIcon name="row" size={15} />, title: "Horizontal" }]} onChange={(v) => { commitUi("Dirección", (u) => setLayoutProp(u, id, { dir: v })); }} />
          <NumField label="Espacio" value={L.gap} min={0} onLive={(v) => set({ gap: v })} testid="al-gap" />
        </div>
        <div className="grid2">
          <NumField label="↑" value={L.padT} min={0} onLive={(v) => set({ padT: v })} title="Relleno superior" /><NumField label="→" value={L.padR} min={0} onLive={(v) => set({ padR: v })} title="Relleno derecho" />
          <NumField label="↓" value={L.padB} min={0} onLive={(v) => set({ padB: v })} title="Relleno inferior" /><NumField label="←" value={L.padL} min={0} onLive={(v) => set({ padL: v })} title="Relleno izquierdo" />
        </div>
        <label className="opt chk"><input type="checkbox" data-testid="al-grid" checked={!!L.grid} onChange={(e) => commitUi("Cuadrícula", (u) => setLayoutProp(u, id, e.target.checked ? { grid: { cols: 3 }, wrap: false } : { grid: undefined }))} /> Cuadrícula (CSS Grid)</label>
        {L.grid && <NumField label="Columnas" value={L.grid.cols} min={1} onLive={(v) => set({ grid: { cols: Math.max(1, Math.min(24, Math.round(v))) } })} testid="al-cols" />}
        {L.grid && <NumField label="Espacio entre filas" value={L.counterGap ?? L.gap} min={0} onLive={(v) => set({ counterGap: v })} testid="al-cgap" />}
        {!L.grid && <label className="opt chk"><input type="checkbox" data-testid="al-wrap" checked={!!L.wrap} onChange={(e) => commitUi("Ajuste de línea", (u) => setLayoutProp(u, id, { wrap: e.target.checked }))} /> Ajustar a otra línea</label>}
        {!L.grid && L.wrap && <NumField label="Espacio entre líneas" value={L.counterGap ?? L.gap} min={0} onLive={(v) => set({ counterGap: v })} testid="al-cgap" />}
        <label className="opt">Alinear (principal)
          <select value={L.primary} onChange={(e) => commitUi("Alineación", (u) => setLayoutProp(u, id, { primary: e.target.value as typeof L.primary }))} data-testid="al-primary">
            <option value="start">Inicio</option><option value="center">Centro</option><option value="end">Fin</option><option value="between">Espacio entre</option></select></label>
        <label className="opt">Alinear (cruzada)
          <select value={L.counter} onChange={(e) => commitUi("Alineación", (u) => setLayoutProp(u, id, { counter: e.target.value as typeof L.counter }))} data-testid="al-counter">
            <option value="start">Inicio</option><option value="center">Centro</option><option value="end">Fin</option></select></label>
        <button className="link" onClick={() => end()} hidden>.</button>
      </>}
      <label className="opt chk"><input type="checkbox" checked={n.clip} onChange={(e) => patchSelection({ clip: e.target.checked }, "Recortar contenido")} /> Recortar contenido</label>
    </Section>
  );
}

// ---------- Componentes ----------

function ComponentSection() {
  const c = useCtx(); const cur = c.cur!; const n = cur.node; const ui = c.ui;
  const isInstance = !!cur.rn.inInstance && cur.rn.inInstance === cur.id; const real = ui.nodes[cur.id];
  const comp = n.componentId ? ui.components[n.componentId] : isInstance ? ui.components[n.instanceOf ?? ""] : undefined;
  if (!c.real) return null;
  if (!comp) {
    if (n.type === "instance") return null;
    return <Section title="Componente"><button className="btn sm" onClick={createComponentFromSelection} data-act="make-component" title="Ctrl/⌘+Alt+K"><UiIcon name="component" size={15} /> Crear componente</button></Section>;
  }
  const set = comp.setId ? ui.componentSets[comp.setId] : null;
  const instId = real?.type === "instance" ? real.id : null;
  const goMain = () => { useUi.getState().setSel([comp.rootId]); };
  return (
    <Section title={n.componentId ? "Componente principal" : "Instancia"}>
      <div className="comp-card"><UiIcon name={n.componentId ? "component" : "instance"} size={16} /><b>{comp.name}</b><span className="hint small">{instancesOf(ui, comp.id).length} instancias</span></div>
      {set && instId && Object.entries(set.props).map(([prop, values]) => (
        <label key={prop} className="opt">{prop}
          <select value={comp.variant?.[prop] ?? ""} onChange={(e) => commitUi("Cambiar variante", (u) => setInstanceVariant(u, instId, { [prop]: e.target.value }))} data-testid={`variant-${prop}`}>
            {values.map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
      ))}
      {n.componentId && <VariantAdder compId={comp.id} />}
      <div className="btn-row">
        {instId && <button className="btn sm" onClick={goMain}>Ir al principal</button>}
        {instId && <button className="btn sm" onClick={() => commitUi("Desvincular instancia", (u) => detachInstance(u, instId))} data-act="detach"><UiIcon name="detach" size={14} /> Desvincular</button>}
        {instId && real && overrideCount(real) > 0 && <button className="btn sm" onClick={() => commitUi("Restablecer cambios", (u) => resetOverrides(u, instId))}>Restablecer ({overrideCount(real)})</button>}
        {instId && real && Object.keys(real.overrides).length === 0 && <span className="hint small">Sin cambios propios</span>}
      </div>
      {n.componentId && variantsOfSet(ui, comp.setId ?? "").length > 0 && <span className="hint small">Variantes: {variantsOfSet(ui, comp.setId!).map((v) => Object.values(v.variant ?? {}).join(", ")).join(" · ")}</span>}
      {instId && <span className="hint small">Edita textos y colores de la instancia seleccionando sus hijos (doble clic).</span>}
      {void hasOverride}
    </Section>
  );
}

/** Propiedades de componente: exponer desde un nodo interno, editar en la instancia, listar en el principal. */
function ComponentPropsSection() {
  const c = useCtx(); const cur = c.cur!; const ui = c.ui; const real = ui.nodes[cur.id];
  if (!c.real || !real) return null;
  const owner = [real, ...ancestorsOf(ui, real.id)].find((x) => x.componentId);
  const ownerComp = owner?.componentId ? ui.components[owner.componentId] : undefined;
  const inst = real.type === "instance" && real.instanceOf ? ui.components[real.instanceOf] : undefined;
  const list = (inst ?? (owner && owner.id === real.id ? ownerComp : undefined))?.props ?? [];
  const canExpose = !!ownerComp && real.type !== "instance" ? real.id !== owner!.id : !!ownerComp && real.id !== owner!.id;
  if (!list.length && !canExpose) return null;
  const expose = (kind: ComponentProp["kind"]) => commitUi("Exponer propiedad", (u) => addComponentProp(u, ownerComp!.id, kind, real.id)?.ui ?? u);
  return (
    <Section title="Propiedades del componente">
      {inst && list.map((p) => {
        const v = instanceProp(real, p); const set = (val: boolean | string | undefined) => commitUi("Cambiar propiedad", (u) => setInstanceProp(u, real.id, p.id, val));
        return (
          <label key={p.id} className="opt" data-prop={p.name}>{p.name}
            {p.kind === "bool" && <input type="checkbox" checked={!!v} onChange={(e) => set(e.target.checked)} data-testid="prop-bool" />}
            {p.kind === "text" && <input key={String(v)} defaultValue={String(v)} onBlur={(e) => e.target.value !== v && set(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} data-testid="prop-text" />}
            {p.kind === "swap" && <select value={String(v)} onChange={(e) => set(e.target.value)} data-testid="prop-swap">{swapChoices(ui, inst.id).map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select>}
          </label>
        );
      })}
      {!inst && list.map((p) => (
        <div key={p.id} className="comp-card"><b>{p.name}</b><span className="hint small">{p.kind === "bool" ? "Mostrar/ocultar" : p.kind === "text" ? "Texto" : "Intercambio"}</span>
          <button className="icon-btn sm" title="Quitar propiedad" onClick={() => commitUi("Quitar propiedad", (u) => removeComponentProp(u, ownerComp!.id, p.id))}><UiIcon name="trash" size={13} /></button></div>
      ))}
      {canExpose && <div className="btn-row">
        <button className="btn sm" onClick={() => expose("bool")} data-act="prop-bool" title="Mostrar u ocultar este elemento desde cada instancia">Exponer visibilidad</button>
        {real.type === "text" && <button className="btn sm" onClick={() => expose("text")} data-act="prop-text" title="Cambiar este texto desde cada instancia">Exponer texto</button>}
      </div>}
      {canExpose && real.type === "instance" && <button className="btn sm" onClick={() => expose("swap")} data-act="prop-swap" title="Cambiar qué componente hay aquí desde cada instancia">Exponer intercambio</button>}
    </Section>
  );
}

function VariantAdder({ compId }: { compId: string }) {
  const ui = getUi()!; const comp = ui.components[compId];
  const existing = comp.setId ? Object.keys(ui.componentSets[comp.setId].props) : [];
  const add = () => {
    const prop = (document.getElementById("var-prop") as HTMLInputElement).value.trim() || existing[0] || "Estilo";
    const val = (document.getElementById("var-val") as HTMLInputElement).value.trim(); if (!val) return;
    let made = ""; commitUi("Agregar variante", (u) => { const r = addVariant(u, compId, { [prop]: val }); if (r) made = u.components[compId].rootId; return r ? r.ui : u; }); void made;
    useUi.getState().fit();
  };
  return (
    <div className="var-add">
      <span className="hint small">Agregar variante</span>
      <div className="grid2"><input id="var-prop" placeholder="Propiedad" defaultValue={existing[0] ?? "Estilo"} /><input id="var-val" placeholder="Valor (p. ej. Hover)" /></div>
      <button className="btn sm" onClick={add} data-act="add-variant"><UiIcon name="variant" size={14} /> Crear variante</button>
    </div>
  );
}

// ---------- Apariencia ----------

function AppearanceSection() {
  const c = useCtx(); const n = c.cur!.node; const live = (p: Partial<UiNode>) => patchLive(p);
  const patch = (p: Partial<UiNode>) => patchSelection(p, "Apariencia");
  const rounded = (n.type === "rect" && !n.shape) || n.type === "frame" || n.type === "image";
  return (
    <Section title="Apariencia">
      <div className="grid2">
        <NumField label="Opac." value={Math.round(n.opacity * 100)} min={0} max={100} suffix="%" onLive={(v) => live({ opacity: v / 100 })} testid="opacity" />
        {rounded && !n.corners && <NumField label="Radio" value={n.radius} min={0} onLive={(v) => live({ radius: v })} testid="radius" />}
      </div>
      {rounded && (<>
        <label className="opt"><input type="checkbox" data-testid="corners-split" checked={!!n.corners} onChange={(e) => patch({ corners: e.target.checked ? [n.radius, n.radius, n.radius, n.radius] : undefined })} /> Esquinas por separado</label>
        {n.corners && <div className="grid2">{["Sup. izq.", "Sup. der.", "Inf. der.", "Inf. izq."].map((label, i) => (
          <NumField key={label} label={label} value={n.corners![i]} min={0} testid={`corner-${i}`} onLive={(v) => live({ corners: n.corners!.map((r, j) => (j === i ? v : r)) as Corners })} />
        ))}</div>}
      </>)}
      {n.shape && (<>
        <div className="seg sm">{SHAPE_KINDS.map((k) => <button key={k} className={n.shape!.kind === k ? "on" : ""} onClick={() => patch({ shape: defaultShape(k) })}>{UI_SHAPE_NAMES[k]}</button>)}</div>
        <div className="grid2">
          {(n.shape.kind === "polygon" || n.shape.kind === "star") && <NumField label={n.shape.kind === "star" ? "Puntas" : "Lados"} value={n.shape.sides ?? 3} min={3} max={60} testid="shape-sides" onLive={(v) => live({ shape: { ...n.shape!, sides: v } })} />}
          {n.shape.kind === "star" && <NumField label="Interior" value={Math.round((n.shape.ratio ?? 0.45) * 100)} min={5} max={100} suffix="%" onLive={(v) => live({ shape: { ...n.shape!, ratio: v / 100 } })} />}
          {(n.shape.kind === "line" || n.shape.kind === "arrow") && <NumField label="Grosor" value={n.shape.ratio ?? 4} min={1} max={200} testid="shape-weight" onLive={(v) => live({ shape: { ...n.shape!, ratio: v } })} />}
        </div>
        {(n.shape.kind === "line" || n.shape.kind === "arrow") && <label className="opt"><input type="checkbox" checked={!!n.shape.reverse} onChange={(e) => patch({ shape: { ...n.shape!, reverse: e.target.checked } })} /> Invertir el sentido</label>}
      </>)}
    </Section>
  );
}

// ---------- Estilos / relleno ----------

function StylePicker({ kind }: { kind: "fill" | "stroke" | "text" | "effect" }) {
  const c = useCtx(); const n = c.cur!.node; const ui = c.ui;
  const list = kind === "text" ? Object.values(ui.styles.texts) : kind === "effect" ? Object.values(ui.styles.effects) : Object.values(ui.styles.colors);
  if (!list.length) return null;
  const cur = n.styles[kind] ?? "";
  return (
    <select className="style-pick" value={cur} onChange={(e) => { const v = e.target.value; const styles = { ...n.styles }; if (v) styles[kind] = v; else delete styles[kind]; patchSelection({ styles }, "Aplicar estilo"); }} title="Estilo compartido" data-testid={`style-${kind}`}>
      <option value="">Sin estilo</option>{list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
}
void applyStyle;

function PaintEditor({ label, paint, onLive, onCommit, kind, linked }: { label: string; paint: Paint | null; onLive(p: Paint | null): void; onCommit(p: Paint | null): void; kind: "fill" | "stroke"; linked: boolean }) {
  const g = isGradient(paint) ? paint : null; const solid = typeof paint === "string";
  return (
    <div className="paint">
      <div className="paint-head"><b>{label}</b>
        <Seg value={paint === null ? "none" : g ? "gradient" : "solid"} options={[{ id: "none", label: "Ninguno" }, { id: "solid", label: "Sólido" }, { id: "gradient", label: "Degradado" }]}
          onChange={(m) => onCommit(m === "none" ? null : m === "solid" ? (solid ? paint : g?.stops[0].color ?? "#6d5efc") : g ?? defaultGradient(solid ? (paint as string) : "#6d5efc"))} /></div>
      {solid && <div className="btn-row"><ColorField alpha value={paint as string} disabled={linked} onLive={(v) => onLive(v)} title={label} /><input className="hex" value={(paint as string).toUpperCase()} disabled={linked} onChange={(e) => /^#[0-9a-f]{6,8}$/i.test(e.target.value) && onCommit(e.target.value)} /><StylePicker kind={kind} /></div>}
      {g && (
        <div className="grad">
          <div className="btn-row"><Seg value={g.type} options={[{ id: "linear", label: "Lineal" }, { id: "radial", label: "Radial" }]} onChange={(t) => onCommit({ ...g, type: t })} />
            {g.type === "linear" && <NumField label="°" value={g.angle} onLive={(v) => onLive({ ...g, angle: v })} />}</div>
          {g.stops.map((s, i) => (
            <div key={i} className="btn-row"><ColorField alpha value={s.color} onLive={(v) => onLive({ ...g, stops: g.stops.map((x, j) => (j === i ? { ...x, color: v } : x)) })} />
              <NumField value={Math.round(s.offset * 100)} min={0} max={100} suffix="%" onLive={(v) => onLive({ ...g, stops: g.stops.map((x, j) => (j === i ? { ...x, offset: v / 100 } : x)) })} />
              {g.stops.length > 2 && <button className="icon-btn sm" onClick={() => onCommit({ ...g, stops: g.stops.filter((_, j) => j !== i) })}><UiIcon name="x" size={13} /></button>}</div>
          ))}
          <button className="btn sm" onClick={() => onCommit({ ...g, stops: [...g.stops, { offset: 0.5, color: "#ffffff" }].sort((a, b) => a.offset - b.offset) })}>+ Color</button>
        </div>
      )}
      {linked && <span className="hint small">Vinculado a un estilo: cámbialo en Recursos → Estilos.</span>}
    </div>
  );
}

function FillSection() {
  const c = useCtx(); const n = c.cur!.node; const id = c.cur!.id;
  const picked = useTextColorTarget(id);
  // Con letras seleccionadas, el color va solo a ellas.
  const toLetters = (p: typeof n.fill, live: boolean) => {
    const t = textColorTarget(id);
    if (!t) return false;
    if (typeof p !== "string") { toastOnce(NOT_PER_LETTER); return true; }
    t.set(p, live);
    if (!live) t.end();
    return true;
  };
  return (
    <Section title={n.type === "text" ? "Color del texto" : "Relleno"}>
      <div style={{ display: "contents" }} data-text-style={picked ? true : undefined} onMouseDown={picked ? holdTextFocus : undefined}>
        <PaintEditor label={n.type === "text" ? "Color" : "Relleno"} kind="fill" paint={picked?.color ?? n.fill} linked={!!n.styles.fill} onLive={(p) => { if (!toLetters(p, true)) patchLive({ fill: p }); }} onCommit={(p) => { if (!toLetters(p, false)) patchSelection({ fill: p }, "Relleno"); }} />
      </div>
    </Section>
  );
}
function StrokeSection() {
  const c = useCtx(); const n = c.cur!.node; if (n.type === "text") return null;
  return (
    <Section title="Borde" defaultOpen={!!n.stroke}>
      <PaintEditor label="Borde" kind="stroke" paint={n.stroke} linked={!!n.styles.stroke} onLive={(p) => patchLive({ stroke: p })} onCommit={(p) => patchSelection({ stroke: p, strokeWidth: n.strokeWidth || 1 }, "Borde")} />
      {n.stroke && <NumField label="Grosor" value={n.strokeWidth} min={0} onLive={(v) => patchLive({ strokeWidth: v })} />}
    </Section>
  );
}

// ---------- Efectos ----------

function EffectsSection() {
  const c = useCtx(); const n = c.cur!.node; const linked = !!n.styles.effect;
  const set = (effects: Effect[], commit = false) => (commit ? patchSelection({ effects }, "Efectos") : patchLive({ effects }));
  const upd = (i: number, p: Partial<Extract<Effect, { kind: "shadow" }>> & { radius?: number }, commit = false) => set(n.effects.map((e, j) => (j === i ? ({ ...e, ...p } as Effect) : e)), commit);
  return (
    <Section title="Efectos" defaultOpen={n.effects.length > 0} actions={<>
      <button className="icon-btn sm" title="Agregar sombra" onClick={() => set([...n.effects, { kind: "shadow", x: 0, y: 4, blur: 12, spread: 0, color: "#00000040" }], true)} data-act="add-shadow"><UiIcon name="plus" size={15} /></button></>}>
      <StylePicker kind="effect" />
      {n.effects.map((e, i) => (
        <div key={i} className="effect-row">
          {e.kind === "shadow" ? (<>
            <div className="grid2"><NumField label="X" value={e.x} onLive={(v) => upd(i, { x: v })} /><NumField label="Y" value={e.y} onLive={(v) => upd(i, { y: v })} />
              <NumField label="Desen." value={e.blur} min={0} onLive={(v) => upd(i, { blur: v })} /><NumField label="Exp." value={e.spread} onLive={(v) => upd(i, { spread: v })} /></div>
            <div className="btn-row"><ColorField alpha title="Color de la sombra" value={e.color} disabled={linked} onLive={(v) => upd(i, { color: v })} />
              <NumField label="Alfa" value={e.color.length === 9 ? Math.round(parseInt(e.color.slice(7), 16) / 2.55) : 100} min={0} max={100} suffix="%" onLive={(v) => upd(i, { color: e.color.slice(0, 7) + Math.round(v * 2.55).toString(16).padStart(2, "0") })} />
              <button className="icon-btn sm" onClick={() => set(n.effects.filter((_, j) => j !== i), true)} title="Quitar"><UiIcon name="trash" size={14} /></button></div>
          </>) : (<div className="btn-row"><NumField label="Desenfoque" value={e.radius} min={0} onLive={(v) => upd(i, { radius: v })} /><button className="icon-btn sm" onClick={() => set(n.effects.filter((_, j) => j !== i), true)}><UiIcon name="trash" size={14} /></button></div>)}
        </div>
      ))}
      {!n.effects.length && <button className="btn sm" onClick={() => set([{ kind: "blur", radius: 8 }], true)}>+ Desenfoque</button>}
    </Section>
  );
}

// ---------- Texto ----------

const FONTS = [APP_INTER, SYSTEM_INTER, "Georgia, serif", "ui-monospace, Menlo, Consolas, monospace", "'Helvetica Neue', Arial, sans-serif", "'Trebuchet MS', sans-serif"];

function TextSection() {
  const c = useCtx(); const n = c.cur!.node; const linked = !!n.styles.text; const live = (p: Partial<UiNode>) => patchLive(p);
  const { live: lv } = useLive("Texto");
  const [panelSel, setPanelSel] = useState<Caret>(null);
  const canvas = useUiText((s) => (s.rid === c.cur!.id && s.draft ? s : null));
  const styled = canvas?.draft ?? uiStyled(n);
  const at = canvas ? canvas.sel : panelSel;
  const caret: Caret = at && { start: Math.min(at.start, styled.text.length), end: Math.min(at.end, styled.text.length) };
  const sel = caret ?? { start: 0, end: 0 };
  const setRuns = (runs: TextRun[] | undefined) => (canvas ? canvas.setRuns(runs) : commitUi("Estilo de texto", (u) => patchByRid(u, c.cur!.id, { runs: runs ?? [] })));
  const whole = ({ align, weight, bold: _b, ...rest }: TextPatch) => { canvas?.flush(); patchSelection({
    ...rest, ...(align ? { textAlign: align } : {}),
    // El grosor de todo el nodo es su «Peso», que va de 300 a 800.
    ...(weight ? { fontWeight: Math.min(800, Math.max(300, weight)) as UiNode["fontWeight"] } : {}),
  }, "Tipografía"); };
  return (
    <Section title="Texto">
      <StyledTextarea key={c.cur!.id} rows={2} value={styled} previewId={c.cur!.id} onSel={setPanelSel} onChange={(e) => lv(() => patchLive({ text: e.target.value }))} onKeyDown={(e) => e.stopPropagation()} data-testid="text-content"
        onRuns={(runs, live) => { if (canvas) canvas.setRuns(runs); else if (live) lv(() => patchLive({ runs: runs ?? [] })); else commitUi("Estilo de texto", (u) => patchByRid(u, c.cur!.id, { runs: runs ?? [] })); }} />
      <StylePicker kind="text" />
      <div className="opt">Fuente<FontSelect label="Fuente" testId="ui-font" value={n.fontFamily} extra={FONTS} disabled={linked} onChange={(fontFamily) => { canvas?.flush(); patchSelection({ fontFamily }, "Fuente"); }}
        onPreview={(css) => previewText(useUi.getState().sel, css ? { fontFamily: css } : null)} /></div>
      <div className="grid2">
        <NumField label="Tamaño" value={n.fontSize} min={4} disabled={linked} onLive={(v) => live({ fontSize: v })} testid="font-size" />
        <label className="num"><span>Peso</span><select value={n.fontWeight} disabled={linked} onChange={(e) => patchSelection({ fontWeight: Number(e.target.value) as UiNode["fontWeight"] }, "Peso")}>
          {[[300, "Ligero"], [400, "Normal"], [500, "Medio"], [600, "Seminegrita"], [700, "Negrita"], [800, "Extranegrita"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <NumField label="Interlín." value={n.lineHeight} step={0.1} min={0.5} disabled={linked} onLive={(v) => live({ lineHeight: v })} />
        <NumField label="Espaciado" value={n.letterSpacing} step={0.1} disabled={linked} onLive={(v) => live({ letterSpacing: v })} />
      </div>
      <div {...keepCaret}><Seg value={paragraphValue(styled, caret).align ?? "left"} options={[{ id: "left", label: "Izq." }, { id: "center", label: "Centro" }, { id: "right", label: "Der." }]} onChange={(v) => applyParagraph(styled, caret, { align: v, justify: "none" }, setRuns, whole)} /></div>
      <TypographyPanel value={styled} sel={sel} caret={caret} onRuns={setRuns} box={n.sizeW !== "hug"} underline onWhole={whole}
        onRange={(patch) => setRuns(styleRange(styled, sel.start, sel.end, patch))} />
    </Section>
  );
}

// ---------- Imagen ----------

function ImageSection() {
  const c = useCtx(); const n = c.cur!.node; const id = c.cur!.id;
  return (
    <Section title="Imagen">
      <div className="btn-row"><button className="btn sm" onClick={async () => { const f = await pickFiles("image/*"); if (f[0]) await setImageFor(id, f[0]); }}>{n.assetId ? "Cambiar imagen" : "Elegir imagen"}</button></div>
      <Seg value={n.fit} options={[{ id: "cover", label: "Cubrir" }, { id: "contain", label: "Contener" }, { id: "fill", label: "Estirar" }]} onChange={(v) => patchSelection({ fit: v }, "Ajuste de imagen")} />
    </Section>
  );
}

// ---------- Cuadrículas ----------

function GridsSection() {
  const c = useCtx(); const n = c.cur!.node; const id = c.cur!.id; if (!c.real) return null;
  return (
    <Section title="Cuadrículas de diseño" defaultOpen={n.grids.length > 0} actions={<button className="icon-btn sm" title="Agregar columnas" onClick={() => commitUi("Agregar cuadrícula", (u) => addLayoutGrid(u, id, "columns"))} data-act="add-grid"><UiIcon name="plus" size={15} /></button>}>
      {n.grids.length === 0 && <p className="hint small">Columnas, filas o cuadrícula para alinear tu diseño.</p>}
      {n.grids.map((g) => (
        <div key={g.id} className="grid-row">
          <div className="btn-row">
            <select value={g.kind} onChange={(e) => commitUi("Cuadrícula", (u) => updateLayoutGrid(u, id, g.id, { kind: e.target.value as typeof g.kind }))}><option value="columns">Columnas</option><option value="rows">Filas</option><option value="grid">Cuadrícula</option></select>
            <button className="icon-btn sm" onClick={() => commitUi("Cuadrícula", (u) => updateLayoutGrid(u, id, g.id, { visible: !g.visible }))} title="Mostrar u ocultar"><UiIcon name={g.visible ? "eyeOn" : "eyeOff"} size={14} /></button>
            <button className="icon-btn sm" onClick={() => commitUi("Quitar cuadrícula", (u) => removeLayoutGrid(u, id, g.id))}><UiIcon name="trash" size={14} /></button>
          </div>
          <div className="grid2">
            {g.kind === "grid" ? <NumField label="Tamaño" value={g.size} min={2} onLive={(v) => previewUi((u) => updateLayoutGrid(u, id, g.id, { size: v }))} />
              : <><NumField label="Cant." value={g.count} min={1} max={64} onLive={(v) => previewUi((u) => updateLayoutGrid(u, id, g.id, { count: v }))} /><NumField label="Canal" value={g.gutter} min={0} onLive={(v) => previewUi((u) => updateLayoutGrid(u, id, g.id, { gutter: v }))} /><NumField label="Margen" value={g.margin} min={0} onLive={(v) => previewUi((u) => updateLayoutGrid(u, id, g.id, { margin: v }))} /></>}
            <ColorField alpha value={g.color} onLive={(v) => previewUi((u) => updateLayoutGrid(u, id, g.id, { color: v }))} />
          </div>
        </div>
      ))}
    </Section>
  );
}

// ---------- Responsivo ----------

function ResponsiveSection() {
  const c = useCtx(); const id = c.cur!.id; const n = c.cur!.node; const ui = c.ui;
  const base = n.responsive ? ui.nodes[n.responsive.of] : null; const variants = variantsOf(ui, id);
  return (
    <Section title="Responsivo" defaultOpen={false}>
      {base && <>
        <p className="hint small">Versión de «{base.name}» para pantallas de {n.responsive!.minWidth}px o más. Lo que cambies aquí se exporta como @media.</p>
        <NumField label="Desde (px)" value={n.responsive!.minWidth} min={1} onLive={(v) => previewUi((u) => setResponsive(u, id, n.responsive!.of, v))} testid="bp-min" />
        <button className="btn sm" onClick={() => commitUi("Quitar punto de interrupción", (u) => setResponsive(u, id, null))}>Convertir en pantalla independiente</button>
      </>}
      {!base && <>
        <p className="hint small">Crea una versión de esta pantalla para otro ancho. Al exportar HTML, solo lo que difiere va dentro de @media.</p>
        <div className="btn-row wrap">{BREAKPOINTS.map((b) => <button key={b.id} className="btn sm" data-testid={`bp-${b.id}`} onClick={() => { let nid: string | null = null; commitUi("Versión responsiva", (u) => { const r = addResponsiveVariant(u, id, b.minWidth); nid = r.id; return r.ui; }); if (nid) useUi.getState().setSel([nid]); }}>{b.name}</button>)}</div>
        {variants.length > 0 && <span className="hint small">Versiones: {variants.map((v) => `${v.responsive!.minWidth}px`).join(" · ")}</span>}
      </>}
    </Section>
  );
}

// ---------- Exportar ----------

export function ExportSection() {
  const c = useCtx(); const id = topFrameOf(c.ui, c.cur?.id); if (!id) return null;
  return (
    <Section title="Exportar">
      <div className="btn-row wrap">{[1, 2, 3].map((s) => <button key={s} className="btn sm" onClick={() => exportFrame(id, "png", s)} data-export={`png-${s}`}>PNG {s}x</button>)}
        <button className="btn sm" onClick={() => exportFrame(id, "jpg", 1)}>JPG</button><button className="btn sm" onClick={() => exportFrame(id, "svg", 1)} data-export="svg">SVG</button></div>
      <div className="btn-row wrap">
        <button className="btn sm" onClick={() => void exportHtml(id, "pantalla")} data-export="html" title="Una página web con HTML y CSS, con sus versiones responsivas">Página HTML</button>
        <button className="btn sm" onClick={() => void exportHtml(null, "sitio")} data-export="site" title="Todas las pantallas como sitio estático en .zip, con los enlaces del prototipo">Sitio (.zip)</button>
        <button className="btn sm" onClick={() => void exportReact()} data-export="react" title="Proyecto de React en .zip: componentes con sus variantes, estilos, enlaces entre pantallas y versión adaptable">React (.zip)</button>
      </div>
    </Section>
  );
}
void defaultAutoLayout; void groupSelection;
export type { UiData };
