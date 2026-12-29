import { useState } from "react";
import { cssDecls, cssText, distancesToParent, frameToCode, type LNode } from "@estudio/document";
import { useApp } from "../../store";
import { useUi } from "../../uiStore";
import { layoutPage, topFrameOf } from "../../uiActions";
import { findIn, pathTo } from "../../uiGeometry";
import { Section } from "../Panels";
import { ExportSection } from "./UiDesign";
import { Seg } from "./fields";
import { PanelPin } from "../../touch/PanelPin";

async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); useApp.getState().toast("Copiado al portapapeles"); } catch { useApp.getState().toast("No se pudo copiar; selecciona el texto manualmente.", "error"); }
}

export function UiInspectPanel() {
  const doc = useApp((s) => s.doc)!; const ui = doc.ui!; const { sel, pageId } = useUi();
  const layouts = layoutPage(ui, pageId!); const cur = sel[0] ? findIn(layouts, sel[0]) : null;
  const [tab, setTab] = useState<"html" | "css">("css");
  if (!cur) return (
    <aside className="sidepanel ui-panel" data-testid="ui-inspect-panel"><PanelPin side="right" />
      <div className="side-body"><p className="hint small">Selecciona un elemento para ver sus medidas, su CSS y los estilos que usa. Con él seleccionado verás las distancias a los bordes de su contenedor.</p></div>
    </aside>
  );
  const path = pathTo(layouts, cur.id); const parent = path.length > 1 ? path[path.length - 2] : null; const n = cur.node;
  const d = distancesToParent(cur, parent); const css = cssText(cssDecls(cur, parent));
  const topId = topFrameOf(ui, cur.id); const top = topId ? layouts.find((l) => l.id === topId) : null;
  const code = top ? frameToCode(top) : null;
  const used = [n.styles.fill && ui.styles.colors[n.styles.fill]?.name, n.styles.stroke && ui.styles.colors[n.styles.stroke]?.name, n.styles.text && ui.styles.texts[n.styles.text]?.name, n.styles.effect && ui.styles.effects[n.styles.effect]?.name].filter(Boolean) as string[];
  const comp = n.componentId ? ui.components[n.componentId] : n.instanceOf ? ui.components[n.instanceOf] : null;
  return (
    <aside className="sidepanel ui-panel" data-testid="ui-inspect-panel"><PanelPin side="right" />
      <div className="ui-selhead"><b>{n.name}</b><span className="tag">{n.type === "frame" && n.layout ? "auto layout" : n.type}</span></div>
      <Section title="Medidas">
        <dl className="specs">
          <dt>Posición</dt><dd>{Math.round(cur.x)}, {Math.round(cur.y)}</dd><dt>Tamaño</dt><dd>{Math.round(cur.w)} × {Math.round(cur.h)}</dd>
          {d && <><dt>Al borde</dt><dd>↑{Math.round(d.top)} →{Math.round(d.right)} ↓{Math.round(d.bottom)} ←{Math.round(d.left)}</dd></>}
          {n.layout && <><dt>Auto layout</dt><dd>{n.layout.dir === "row" ? "Horizontal" : "Vertical"} · espacio {n.layout.gap} · relleno {n.layout.padT}/{n.layout.padR}/{n.layout.padB}/{n.layout.padL}</dd></>}
          {n.type === "text" && <><dt>Tipografía</dt><dd>{n.fontFamily.split(",")[0]} {n.fontWeight} · {n.fontSize}/{Math.round(n.fontSize * n.lineHeight)}</dd></>}
          {comp && <><dt>Componente</dt><dd>{comp.name}</dd></>}
          {used.length > 0 && <><dt>Estilos</dt><dd>{used.join(", ")}</dd></>}
        </dl>
      </Section>
      <Section title="CSS" actions={<button className="btn sm" onClick={() => copy(css)} data-act="copy-css">Copiar</button>}>
        <pre className="code" data-testid="css-code">{css}</pre>
      </Section>
      {code && (
        <Section title={`Código de “${top!.node.name}”`} defaultOpen={false} actions={<button className="btn sm" onClick={() => copy(tab === "html" ? code.html : code.css)} data-act="copy-code">Copiar</button>}>
          <Seg<"html" | "css"> value={tab} options={[{ id: "css", label: "CSS" }, { id: "html", label: "HTML" }]} onChange={setTab} />
          <pre className="code tall" data-testid="frame-code">{tab === "html" ? code.html : code.css}</pre>
        </Section>
      )}
      <ExportSection />
    </aside>
  );
}
export type { LNode };
