import {
  addInteraction, allScreens, flowEdges, parseRid, variantsOfSet, reachableScreens, removeInteraction, setFlowStart, startFrame, updateInteraction, validatePrototype,
  type Interaction, type TransitionType,
} from "@estudio/document";
import { useApp } from "../../store";
import { useUi } from "../../uiStore";
import { commitUi } from "../../uiActions";
import { Section } from "../Panels";
import { UiIcon } from "./UiIcon";
import { NumField } from "./fields";
import { PanelPin } from "../../touch/PanelPin";

const TRIGGERS: { id: Interaction["trigger"]; label: string }[] = [{ id: "click", label: "Al hacer clic" }, { id: "hover", label: "Al pasar el cursor" }, { id: "after", label: "Después de un tiempo" }, { id: "press", label: "Mientras se presiona" }];
const TRANSITIONS: { id: TransitionType; label: string }[] = [
  { id: "instant", label: "Instantánea" }, { id: "dissolve", label: "Disolver" }, { id: "slide-left", label: "Deslizar a la izquierda" }, { id: "slide-right", label: "Deslizar a la derecha" }, { id: "slide-up", label: "Deslizar hacia arriba" }, { id: "slide-down", label: "Deslizar hacia abajo" }, { id: "smart", label: "Animación inteligente" },
];

export function UiProtoPanel() {
  const doc = useApp((s) => s.doc)!; const ui = doc.ui!; const sel = useUi((s) => s.sel);
  const screens = allScreens(ui); const start = startFrame(ui);
  const issues = validatePrototype(ui); const reach = reachableScreens(ui);
  const p = sel[0] ? parseRid(ui, sel[0]) : null; const nodeId = p ? (p.kind === "node" ? p.id : p.instId) : null; const node = nodeId ? ui.nodes[nodeId] : null;
  const setPlaying = useUi((s) => s.setPlaying);
  // estados a los que puede cambiar: las variantes de la instancia (o del componente principal) elegido
  const compId = node?.instanceOf ?? node?.componentId; const setId = compId ? ui.components[compId]?.setId : undefined;
  const states = setId ? variantsOfSet(ui, setId) : [];
  const stateName = (v: Record<string, string> | undefined) => Object.values(v ?? {}).join(", ") || "Predeterminado";
  return (
    <aside className="sidepanel ui-panel" data-testid="ui-proto-panel"><PanelPin side="right" />
      <div className="side-body proto-play">
        <button className="btn primary" onClick={() => setPlaying(true)} disabled={!screens.length} data-act="play"><UiIcon name="playBtn" size={15} /> Reproducir prototipo</button>
        <span className="hint small">Se inicia en “{start?.name ?? "—"}”. Atajo: Ctrl/⌘+Intro.</span>
      </div>
      <Section title={node ? `Interacciones · ${node.name}` : "Interacciones"}>
        {!node && <p className="hint small">Selecciona un elemento (un botón, por ejemplo) y arrastra el círculo de su borde derecho hasta otra pantalla para conectarlo.</p>}
        {node && setId && <p className="hint small">Para estados interactivos, agrega una interacción y elige «Cambiar a estado». Si la pones en el componente principal de cada variante, todas sus instancias la heredan.</p>}
        {node && node.interactions.length === 0 && <p className="hint small">Sin interacciones. Arrastra el círculo hacia una pantalla o agrega una aquí.</p>}
        {node && node.interactions.map((i) => (
          <div key={i.id} className="inter-card" data-testid="interaction">
            <div className="btn-row"><select value={i.trigger} data-testid="inter-trigger" onChange={(e) => commitUi("Interacción", (u) => updateInteraction(u, node.id, i.id, { trigger: e.target.value as Interaction["trigger"] }))}>{TRIGGERS.filter((t) => t.id !== "press" || i.action === "variant").map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
              <button className="icon-btn sm" title="Quitar" onClick={() => commitUi("Quitar interacción", (u) => removeInteraction(u, node.id, i.id))}><UiIcon name="trash" size={14} /></button></div>
            {i.trigger === "after" && <NumField label="Espera" value={i.delay} min={0} step={100} suffix="ms" onLive={(v) => commitUi("Interacción", (u) => updateInteraction(u, node.id, i.id, { delay: v }))} />}
            <label className="opt">Acción
              <select value={i.action === "back" ? "back" : i.action === "variant" ? "state:" + (states.find((c) => stateName(c.variant) === stateName(i.variant))?.id ?? "") : i.target ?? ""} data-testid="inter-target" onChange={(e) => {
                const v = e.target.value;
                const patch: Partial<Interaction> = v.startsWith("state:") ? { action: "variant", target: null, variant: ui.components[v.slice(6)]?.variant ?? {}, transition: { ...i.transition, type: i.transition.type === "instant" ? "instant" : "dissolve" } }
                  : v === "back" ? { action: "back", target: null, variant: undefined } : { action: "navigate", target: v || null, variant: undefined };
                if (patch.action !== "variant" && i.trigger === "press") patch.trigger = "click";
                commitUi("Interacción", (u) => updateInteraction(u, node.id, i.id, patch));
              }}>
                <option value="">Navegar a… (elige)</option><option value="back">Volver</option>
                {states.map((c) => <option key={c.id} value={"state:" + c.id}>Cambiar a estado {stateName(c.variant)}</option>)}
                {screens.map((s) => <option key={s.id} value={s.id}>Ir a {s.name}</option>)}</select></label>
            <label className="opt">Transición
              <select value={i.transition.type} onChange={(e) => commitUi("Transición", (u) => updateInteraction(u, node.id, i.id, { transition: { ...i.transition, type: e.target.value as TransitionType } }))}>{TRANSITIONS.filter((t) => i.action !== "variant" || t.id === "instant" || t.id === "dissolve").map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
            {i.transition.type !== "instant" && <div className="grid2"><NumField label="Duración" value={i.transition.duration} min={50} max={2000} step={50} suffix="ms" onLive={(v) => commitUi("Transición", (u) => updateInteraction(u, node.id, i.id, { transition: { ...i.transition, duration: v } }))} />
              <select value={i.transition.easing} onChange={(e) => commitUi("Transición", (u) => updateInteraction(u, node.id, i.id, { transition: { ...i.transition, easing: e.target.value as Interaction["transition"]["easing"] } }))}>
                <option value="ease-out">Salida suave</option><option value="ease-in">Entrada suave</option><option value="ease-in-out">Entrada y salida</option><option value="ease">Suave</option><option value="linear">Lineal</option></select></div>}
          </div>
        ))}
        {node && <button className="btn sm" onClick={() => commitUi("Agregar interacción", (u) => addInteraction(u, node.id).ui)} data-act="add-interaction"><UiIcon name="plus" size={14} /> Agregar interacción</button>}
      </Section>
      <Section title="Flujo">
        <label className="opt">Pantalla de inicio
          <select value={start?.id ?? ""} onChange={(e) => commitUi("Pantalla de inicio", (u) => setFlowStart(u, e.target.value))} data-testid="flow-start">{screens.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <ul className="flow-list">
          {screens.map((s) => (
            <li key={s.id} className={reach.has(s.id) ? "" : "dim"}>
              <button className="link" onClick={() => { useUi.getState().setSel([s.id]); }}>{s.name}</button>
              <span className="hint small">{flowEdges(ui).filter((e) => e.from === s.id).length} salidas{!reach.has(s.id) && screens.length > 1 ? " · sin conexión" : ""}</span>
            </li>
          ))}
        </ul>
        {issues.length > 0 && <div className="issues" data-testid="proto-issues">{issues.map((x, k) => <div key={k} className="issue" onClick={() => useUi.getState().setSel([x.nodeId])}>⚠ {x.message}</div>)}</div>}
        {issues.length === 0 && screens.length > 0 && <span className="hint small">✓ El prototipo no tiene problemas.</span>}
      </Section>
    </aside>
  );
}
