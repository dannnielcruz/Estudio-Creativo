import { tabList, useApp } from "../store";
import { Icon } from "./Icon";

/** Pestañas de documentos: aparecen solo cuando hay más de un proyecto abierto. Cada uno conserva su historial. */
export function DocTabs() {
  const doc = useApp((s) => s.doc);
  useApp((s) => s.tabsTick);
  const { switchTab, closeTab } = useApp.getState();
  const tabs = tabList();
  if (tabs.length < 2) return null;
  return (
    <div className="doc-tabs" role="tablist" aria-label="Proyectos abiertos" data-testid="doc-tabs">
      {tabs.map((t) => (
        <div key={t.id} className="doc-tab" role="tab" aria-selected={t.id === doc?.id} data-active={t.id === doc?.id} data-testid="doc-tab">
          <button className="doc-tab-name" onClick={() => void switchTab(t.id)} title={t.name}>{t.name}</button>
          <button className="doc-tab-x" aria-label={`Cerrar ${t.name}`} title="Cerrar pestaña" onClick={() => void closeTab(t.id)} data-testid="doc-tab-close"><Icon name="x" size={12} /></button>
        </div>
      ))}
    </div>
  );
}
