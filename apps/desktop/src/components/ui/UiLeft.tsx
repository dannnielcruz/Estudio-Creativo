import { useFlip } from "../../chrome/flip";
import { copyOnDrop } from "../../dragMods";
import { useEffect, useRef, useState } from "react";
import { useReveal } from "../../chrome/reveal";
import { LayerName, useRename } from "../../chrome/rename";
import {
  addColorStyle, addEffectStyle, addMode, addPage, colorIn, removeMode, renameMode, setActiveMode, setColorInMode, tokensCss, addTextStyle, brandPalette, HARMONY_LABELS, instancesOf, instantiate, removePage, removeStyle, renamePage, syncBrandStyles,
  updateColorStyle, nodesUsingStyle, renameKeepingSmartPairs, ensureLibraryId, buildLibrary, parseLibrary, importLibrary, type Harmony, type LNode, type UiNode, type UiData,
} from "@estudio/document";
import { findIn } from "../../uiGeometry";
import { pickFiles, saveFile } from "../../platform";
import { useApp } from "../../store";
import { useUi } from "../../uiStore";
import { commitUi, createComponentFromSelection, dropNode, getUi, layoutPage, patchSelection } from "../../uiActions";
import { HistoryPanel, Section } from "../Panels";
import { UiIcon } from "./UiIcon";
import { ColorField } from "./fields";
import { ColorControl } from "../../color";
import { PanelPin } from "../../touch/PanelPin";

export function UiLeft() {
  const tab = useUi((s) => s.leftTab); const setTab = useUi((s) => s.setLeftTab);
  return (
    <aside className="sidepanel narrow ui-left" data-testid="ui-left"><PanelPin side="left" />
      <div className="ui-tabs"><button className={tab === "layers" ? "on" : ""} onClick={() => setTab("layers")}>Capas</button><button className={tab === "assets" ? "on" : ""} onClick={() => setTab("assets")} data-testid="tab-assets">Recursos</button></div>
      <PagesSection />
      {tab === "layers" ? <><LayersTree /><HistoryPanel /></> : <><ComponentsList /><StylesPanel /></>}
    </aside>
  );
}

function PagesSection() {
  const doc = useApp((s) => s.doc)!; const ui = doc.ui!; const pageId = useUi((s) => s.pageId); const setPage = useUi((s) => s.setPage);
  const [editing, setEditing] = useState<string | null>(null);
  const flip = useFlip<HTMLUListElement>([ui.pages.map((p) => p.id).join(",")]);
  return (
    <Section title="Páginas" actions={<button className="icon-btn sm" title="Nueva página" data-act="add-page" onClick={() => { let id = ""; commitUi("Nueva página", (u) => { const r = addPage(u); id = r.id; return r.ui; }); setPage(id); }}><UiIcon name="plus" size={15} /></button>}>
      <ul className="layers abs pages" ref={flip}>
        {ui.pages.map((p) => (
          <li key={p.id} data-flip={p.id} className={p.id === pageId ? "on" : ""} onClick={() => setPage(p.id)} onDoubleClick={() => setEditing(p.id)}>
            <UiIcon name="page" size={14} />
            {editing === p.id ? <input autoFocus defaultValue={p.name} onBlur={(e) => { commitUi("Renombrar página", (u) => renamePage(u, p.id, e.target.value)); setEditing(null); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
              : <span className="lname">{p.name}</span>}
            {ui.pages.length > 1 && <button className="icon-btn sm" title="Eliminar página" onClick={(e) => { e.stopPropagation(); commitUi("Eliminar página", (u) => removePage(u, p.id)); if (p.id === pageId) setPage(ui.pages.find((x) => x.id !== p.id)!.id); }}><UiIcon name="x" size={12} /></button>}
          </li>
        ))}
      </ul>
    </Section>
  );
}

// ---------- Árbol de capas ----------

function LayersTree() {
  const doc = useApp((s) => s.doc)!; const ui = doc.ui!; const { pageId, sel } = useUi();
  const layouts = layoutPage(ui, pageId!);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const dragRid = useRef<string | null>(null);
  const tree = useRef<HTMLUListElement>(null);
  const last = sel.at(-1);
  // Elegido en el lienzo: se despliegan sus contenedores para que la fila exista.
  useEffect(() => {
    if (!last) return;
    const path = (nodes: LNode[]): string[] | null => {
      for (const n of nodes) { if (n.id === last) return []; const p = path(n.children); if (p) return [n.id, ...p]; }
      return null;
    };
    const up = path(layoutPage(ui, pageId!)) ?? [];
    setClosed((c) => (up.some((id) => c.has(id)) ? new Set([...c].filter((id) => !up.includes(id))) : c));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);
  useReveal(tree, last, sel, closed);
  const toggle = (id: string) => setClosed((c) => { const n = new Set(c); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const click = (e: React.MouseEvent, id: string) => { const s = useUi.getState().sel; useUi.getState().setSel(e.shiftKey || e.metaKey || e.ctrlKey ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) : [id]); };
  const renaming = useRename((s) => s.id);
  const rename = (id: string, name: string) => {
    let done: ReturnType<typeof renameKeepingSmartPairs> | undefined;
    commitUi("Renombrar capa", (u) => (done = renameKeepingSmartPairs(u, id, name)).ui);
    const toast = useApp.getState().toast;
    if (done?.repaired) toast("Ese nombre ya lo usa otra capa: revisa la animación inteligente.");
    else if (done?.partners) toast(`También se renombró ${done.partners === 1 ? "su pareja" : `a sus ${done.partners} parejas`} de la animación inteligente.`);
  };
  const flag = (id: string, key: "visible" | "locked", label: string) => commitUi(label, (u) => ({ ...u, nodes: { ...u.nodes, [id]: { ...u.nodes[id], [key]: !u.nodes[id][key] } } }));
  // Fila de un nodo real; los hijos internos de instancias salen del layout (solo lectura).
  const row = (id: string, depth: number, inst?: LNode): React.ReactNode => {
    const real = inst ? undefined : ui.nodes[id]; const l = inst ?? findIn(layouts, id); const n: UiNode | undefined = real ?? l?.node; if (!n) return null;
    const kids: (string | LNode)[] = inst ? [...inst.children].reverse() : real!.type === "instance" ? [...(l?.children ?? [])].reverse() : [...real!.children].reverse();
    const rid = inst ? inst.id : id;
    const icon = n.componentId ? "component" : n.instanceOf || n.type === "instance" ? "instance" : n.type === "frame" ? (n.layout ? "autolayout" : "frame") : n.type === "text" ? "type" : n.type === "image" ? "image" : n.type === "ellipse" ? "ellipse" : "rect";
    return (
      <li key={rid} className="tree-item">
        <div className={"tree-row" + (sel.includes(rid) ? " on" : "") + (n.componentId || n.instanceOf ? " comp" : "") + (!n.visible ? " dim" : "")} style={{ paddingLeft: 6 + depth * 14 }} onClick={(e) => click(e, rid)}
          draggable={!!real && renaming !== rid} onDragStart={() => { dragRid.current = rid; }} onDragOver={(e) => { if (real && dragRid.current) e.preventDefault(); }}
          onDrop={(e) => { const from = dragRid.current; dragRid.current = null; if (real && from) dropNode(from, rid, copyOnDrop(e)); }}
          onMouseEnter={() => useUi.getState().setHover(rid)} onMouseLeave={() => useUi.getState().setHover(null)} data-layer={rid} data-reveal={rid}>
          <button className={"tw" + (kids.length ? "" : " empty")} aria-label={closed.has(rid) ? "Desplegar" : "Plegar"} aria-hidden={!kids.length || undefined} tabIndex={kids.length ? undefined : -1} onClick={(e) => { e.stopPropagation(); toggle(rid); }}><span style={{ transform: closed.has(rid) ? "none" : "rotate(90deg)", display: "inline-flex" }}><UiIcon name="chevron" size={12} /></span></button>
          <UiIcon name={icon} size={14} />{real ? <LayerName id={rid} name={n.name} onRename={(v) => rename(rid, v)} /> : <span className="lname">{n.name}</span>}
          {real && <>
            <button className={"icon-btn sm" + (n.visible ? " hide-until-hover" : " lit")} title={n.visible ? "Ocultar" : "Mostrar"} onClick={(e) => { e.stopPropagation(); flag(id, "visible", "Visibilidad"); }}><UiIcon name={n.visible ? "eyeOn" : "eyeOff"} size={13} /></button>
            <button className={"icon-btn sm" + (n.locked ? " lit" : " hide-until-hover")} title={n.locked ? "Desbloquear" : "Bloquear"} onClick={(e) => { e.stopPropagation(); flag(id, "locked", "Bloquear"); }}><UiIcon name={n.locked ? "lock" : "unlock"} size={13} /></button></>}
        </div>
        {kids.length > 0 && !closed.has(rid) && <ul>{kids.map((k) => (typeof k === "string" ? row(k, depth + 1) : row(k.id, depth + 1, k)))}</ul>}
      </li>
    );
  };
  const page = ui.pages.find((p) => p.id === pageId) ?? ui.pages[0];
  return (
    <Section title="Capas">
      <ul className="tree" data-testid="ui-layers" ref={tree} data-layer-list>
        {page.roots.length === 0 && <li className="empty">Sin elementos en esta página.</li>}
        {[...page.roots].reverse().map((r) => row(r, 0))}
      </ul>
    </Section>
  );
}

// ---------- Componentes ----------

function ComponentsList() {
  const doc = useApp((s) => s.doc)!; const ui = doc.ui!; const sel = useUi((s) => s.sel); const pageId = useUi((s) => s.pageId)!;
  const comps = Object.values(ui.components);
  const insert = (id: string) => {
    const target = sel[0] && ui.nodes[sel[0]]?.type === "frame" && !ui.nodes[sel[0]].componentId ? sel[0] : null;
    let made = ""; commitUi("Insertar componente", (u) => { const root = u.nodes[u.components[id].rootId];
      const r = instantiate(u, id, target, { x: target ? 16 : root.x, y: target ? 16 : root.y + root.h + 60, pageId }); if (r) made = r.id; return r ? r.ui : u; });
    if (made) useUi.getState().setSel([made]);
  };
  return (
    <Section title="Componentes" actions={<button className="icon-btn sm" title="Crear componente desde la selección" onClick={createComponentFromSelection} data-act="make-component-left"><UiIcon name="component" size={15} /></button>}>
      {comps.length === 0 && <p className="hint small">Selecciona un frame o grupo y pulsa ◆ para crear tu primer componente.</p>}
      <ul className="comp-list" data-testid="ui-components">
        {comps.map((c) => (
          <li key={c.id}>
            <button className="comp-item" onClick={() => insert(c.id)} title="Insertar una instancia">
              <UiIcon name="component" size={15} /><span className="lname">{c.name}</span><em>{instancesOf(ui, c.id).length}</em>
            </button>
            <button className="icon-btn sm" title="Ir al componente principal" onClick={() => { useUi.getState().setSel([c.rootId]); }}><UiIcon name="cursor" size={13} /></button>
          </li>
        ))}
      </ul>
      <LibraryActions />
    </Section>
  );
}

/** Publicar los componentes y estilos como biblioteca (.estudio-lib) e importarla en otros proyectos. */
function LibraryActions() {
  const doc = useApp((s) => s.doc)!; const ui = doc.ui!; const toast = useApp((s) => s.toast);
  const imported = [...new Set(Object.values(ui.components).filter((c) => c.source).map((c) => c.source!.lib))].length;
  const publish = async () => {
    const withId = ensureLibraryId(ui);
    if (withId !== ui) commitUi("Identidad de biblioteca", (u) => ensureLibraryId(u));
    const lib = buildLibrary(withId, doc.assets, doc.name || "Biblioteca");
    if (!lib || !lib.components.length) { toast("Crea al menos un componente propio para publicar una biblioteca.", "error"); return; }
    const blob = new Blob([JSON.stringify(lib)], { type: "application/json" });
    if (await saveFile({ blob, defaultName: `${doc.name || "biblioteca"}.estudio-lib`, filterName: "Biblioteca de Estudio Creativo", extensions: ["estudio-lib", "json"] }))
      toast(`Biblioteca publicada: ${lib.components.length} componentes y ${lib.styles.colors.length + lib.styles.texts.length + lib.styles.effects.length} estilos.`);
  };
  const load = async () => {
    const [f] = await pickFiles(".estudio-lib,.json"); if (!f) return;
    let lib; try { lib = parseLibrary(JSON.parse(await f.text())); } catch { lib = null; }
    if (!lib) { toast("Ese archivo no es una biblioteca válida (o es de una versión más nueva).", "error"); return; }
    let msg = "";
    useApp.getState().commit("Importar biblioteca", (d) => {
      if (!d.ui) return d; const r = importLibrary(d.ui, lib!);
      const assets = { ...d.assets }; for (const [id, a] of Object.entries(r.assets)) if (!assets[id]) assets[id] = a;
      msg = `«${lib!.name}»: ${r.added} componentes nuevos, ${r.updated} actualizados${r.styles ? `, ${r.styles} estilos` : ""}.`;
      return { ...d, assets, ui: r.ui };
    });
    if (msg) toast(msg);
  };
  return (
    <div className="btn-row wrap" data-testid="ui-library">
      <button className="btn sm" onClick={() => void publish()} title="Guarda tus componentes y estilos en un archivo para usarlos en otros proyectos" data-act="lib-publish">Publicar biblioteca</button>
      <button className="btn sm" onClick={() => void load()} title="Trae componentes y estilos de otro proyecto; si ya los tienes, se actualizan" data-act="lib-import">Importar biblioteca</button>
      {imported > 0 && <span className="hint small">{imported} {imported === 1 ? "biblioteca importada" : "bibliotecas importadas"}</span>}
    </div>
  );
}

// ---------- Estilos ----------

function StylesPanel() {
  const doc = useApp((s) => s.doc)!; const ui = doc.ui!; const fg = useApp((s) => s.fg);
  const [base, setBase] = useState(ui.styles.brand?.base ?? fg); const [harmony, setHarmony] = useState<Harmony>(ui.styles.brand?.harmony ?? "analogous");
  const colors = Object.values(ui.styles.colors); const texts = Object.values(ui.styles.texts); const effects = Object.values(ui.styles.effects);
  const cur = useUi((s) => s.sel[0]); const curNode = cur ? layoutPage(ui, useUi.getState().pageId!).flatMap(function f(l: LNode): LNode[] { return [l, ...l.children.flatMap(f)]; }).find((l) => l.id === cur)?.node : undefined;
  const pal = brandPalette(base, harmony);
  const apply = (kind: "fill" | "stroke" | "text" | "effect", id: string) => { if (!curNode) return; patchSelection({ styles: { ...curNode.styles, [kind]: id } }, "Aplicar estilo"); };
  return (
    <>
      <Section title="Paleta de Marca">
        <p className="hint small">Crea estilos de color vinculados a una paleta. Si luego cambias la paleta, todo el diseño se actualiza.</p>
        <div className="btn-row"><div className="opt">Base<ColorControl label="Color base" testid="brand-base" value={base} onChange={setBase} /></div>
          <button className="btn sm" title="Usar el color principal de Foto" onClick={() => setBase(fg)}>Usar color de Foto</button></div>
        <select value={harmony} onChange={(e) => setHarmony(e.target.value as Harmony)} data-testid="brand-harmony">{(Object.keys(HARMONY_LABELS) as Harmony[]).map((h) => <option key={h} value={h}>{HARMONY_LABELS[h]}</option>)}</select>
        <div className="pal-strip">{pal.map((c, i) => <i key={i} style={{ background: c }} title={c} />)}</div>
        <button className="btn sm primary" onClick={() => commitUi(ui.styles.brand ? "Actualizar paleta de Marca" : "Crear estilos de Marca", (u) => syncBrandStyles(u, base, harmony))} data-act="sync-brand">{ui.styles.brand ? "Actualizar estilos vinculados" : "Crear estilos de color"}</button>
        {ui.styles.brand && <span className="hint small">Vinculado a {ui.styles.brand.base.toUpperCase()} · {HARMONY_LABELS[ui.styles.brand.harmony]}</span>}
      </Section>
      <Section title="Modos de color" defaultOpen={ui.styles.modes.length > 1} actions={<button className="icon-btn sm" title="Nuevo modo (por ejemplo Oscuro)" data-act="add-mode" onClick={() => commitUi("Nuevo modo", (u) => { const r = addMode(u, ui.styles.modes.length === 1 ? "Oscuro" : `Modo ${u.styles.modes.length + 1}`); return setActiveMode(r.ui, r.id); })}><UiIcon name="plus" size={15} /></button>}>
        <p className="hint small">Cada estilo de color puede valer distinto en cada modo. El modo activo cambia todo el diseño; un frame puede fijar el suyo.</p>
        <ul className="style-list" data-testid="modes">
          {ui.styles.modes.map((m, i) => (
            <li key={m.id}>
              <button className={"chip" + (ui.styles.activeMode === m.id ? " on" : "")} aria-pressed={ui.styles.activeMode === m.id} data-testid="mode-chip" onClick={() => commitUi("Cambiar de modo", (u) => setActiveMode(u, m.id))}>{m.name}</button>
              <input className="style-name" aria-label="Nombre del modo" defaultValue={m.name} onBlur={(e) => e.target.value !== m.name && commitUi("Renombrar modo", (u) => renameMode(u, m.id, e.target.value))} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
              {i > 0 && <button className="icon-btn sm" title="Quitar modo" onClick={() => commitUi("Quitar modo", (u) => removeMode(u, m.id))}><UiIcon name="x" size={12} /></button>}
            </li>
          ))}
        </ul>
        <button className="btn sm" data-testid="copy-tokens" disabled={colors.length === 0} onClick={() => { void navigator.clipboard?.writeText(tokensCss(ui)); useApp.getState().toast("Variables CSS copiadas."); }}>Copiar variables CSS</button>
      </Section>
      <Section title="Estilos de color" actions={<button className="icon-btn sm" title="Nuevo estilo con el color de la selección" data-act="add-color-style" onClick={() => { const v = typeof curNode?.fill === "string" ? curNode.fill : "#6d5efc"; commitUi("Nuevo estilo de color", (u) => addColorStyle(u, `Color ${Object.keys(u.styles.colors).length + 1}`, v).ui); }}><UiIcon name="plus" size={15} /></button>}>
        {colors.length === 0 && <p className="hint small">Aún no hay estilos de color.</p>}
        <ul className="style-list" data-testid="color-styles">
          {colors.map((s) => (
            <li key={s.id}>
              <button className="swatch-btn" style={{ background: typeof colorIn(ui, s, ui.styles.activeMode) === "string" ? (colorIn(ui, s, ui.styles.activeMode) as string) : "linear-gradient(135deg,#888,#ddd)" }} title="Aplicar como relleno (Alt = borde)" onClick={(e) => apply(e.altKey ? "stroke" : "fill", s.id)} />
              <input className="style-name" defaultValue={s.name} onBlur={(e) => e.target.value !== s.name && commitUi("Renombrar estilo", (u) => ({ ...u, styles: { ...u.styles, colors: { ...u.styles.colors, [s.id]: { ...s, name: e.target.value } } } }))} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
              {(!s.source || ui.styles.activeMode !== ui.styles.modes[0].id) && typeof colorIn(ui, s, ui.styles.activeMode) === "string" && <ColorField alpha value={colorIn(ui, s, ui.styles.activeMode) as string} onLive={(v) => commitUi("Editar estilo", (u) => setColorInMode(u, s.id, u.styles.activeMode, v))} />}
              {s.source && <span className="tag" title="Vinculado a la paleta de Marca">Marca</span>}
              <em title="Elementos que lo usan">{nodesUsingStyle(ui, "fill", s.id).length + nodesUsingStyle(ui, "stroke", s.id).length}</em>
              <button className="icon-btn sm" title="Eliminar estilo" onClick={() => commitUi("Eliminar estilo", (u) => removeStyle(u, "colors", s.id))}><UiIcon name="x" size={12} /></button>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Estilos de texto" actions={<button className="icon-btn sm" title="Nuevo estilo con el texto seleccionado" data-act="add-text-style" disabled={curNode?.type !== "text"} onClick={() => curNode && commitUi("Nuevo estilo de texto", (u) => addTextStyle(u, `Texto ${Object.keys(u.styles.texts).length + 1}`, { fontFamily: curNode.fontFamily, fontSize: curNode.fontSize, fontWeight: curNode.fontWeight, lineHeight: curNode.lineHeight, letterSpacing: curNode.letterSpacing }).ui)}><UiIcon name="plus" size={15} /></button>}>
        {texts.length === 0 && <p className="hint small">Selecciona un texto y pulsa + para guardar su tipografía como estilo.</p>}
        <ul className="style-list">
          {texts.map((s) => (
            <li key={s.id}><button className="text-style" onClick={() => apply("text", s.id)} title="Aplicar al texto seleccionado" style={{ fontWeight: s.fontWeight, fontFamily: s.fontFamily }}>Aa</button>
              <span className="lname">{s.name}</span><em>{s.fontSize}/{Math.round(s.fontSize * s.lineHeight)}</em>
              <button className="icon-btn sm" onClick={() => commitUi("Eliminar estilo", (u) => removeStyle(u, "texts", s.id))}><UiIcon name="x" size={12} /></button></li>
          ))}
        </ul>
      </Section>
      <Section title="Estilos de efecto" defaultOpen={effects.length > 0} actions={<button className="icon-btn sm" title="Nuevo estilo con los efectos de la selección" disabled={!curNode?.effects.length} data-act="add-effect-style" onClick={() => curNode && commitUi("Nuevo estilo de efecto", (u) => addEffectStyle(u, `Efecto ${Object.keys(u.styles.effects).length + 1}`, curNode.effects).ui)}><UiIcon name="plus" size={15} /></button>}>
        <ul className="style-list">
          {effects.map((s) => (<li key={s.id}><button className="text-style" onClick={() => apply("effect", s.id)} title="Aplicar a la selección">fx</button><span className="lname">{s.name}</span>
            <button className="icon-btn sm" onClick={() => commitUi("Eliminar estilo", (u) => removeStyle(u, "effects", s.id))}><UiIcon name="x" size={12} /></button></li>))}
        </ul>
      </Section>
    </>
  );
}
void getUi;
export type { UiData };
