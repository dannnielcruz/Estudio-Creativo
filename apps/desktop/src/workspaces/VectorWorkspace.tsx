import { useEffect } from "react";
import { VectorToolbar } from "../components/VectorToolbar";
import { VectorOptions } from "../components/VectorOptions";
import { VectorCanvas } from "../components/VectorCanvas";
import { GeneratorSection } from "../components/GeneratorSection";
import { VectorSymbols } from "../components/VectorSymbols";
import { VectorEnvelope, VectorLivePaint } from "../components/VectorAdvanced";
import { VectorAppearance, VectorArtboards, VectorEffects, VectorLayers, VectorText, VectorTransform } from "../components/VectorPanels";
import { HistoryPanel } from "../components/Panels";
import { useApp } from "../store";
import { useVector } from "../vectorStore";
import { PanelPin } from "../touch/PanelPin";

export function VectorWorkspace() {
  // Al entrar, conserva la capa activa como selección.
  useEffect(() => {
    const st = useApp.getState(); const v = useVector.getState();
    if (!v.sel.length && st.activeLayerId && st.doc?.layers.some((l) => l.id === st.activeLayerId)) v.setSel([st.activeLayerId]);
    if (!v.artboardId && st.doc) v.setArtboard(st.doc.artboards[0]?.id ?? null);
  }, []);
  return (
    <div className="ws ws-vector">
      <div className="workarea">
        <VectorOptions />
        <div className="ws-body">
          <VectorToolbar />
          <VectorCanvas />
          <aside className="sidepanel"><PanelPin side="right" />
            <VectorLayers />
            <VectorText />
            <VectorAppearance />
            <GeneratorSection />
            <VectorEnvelope />
            <VectorLivePaint />
            <VectorEffects />
            <VectorTransform />
            <VectorArtboards />
            <VectorSymbols />
            <HistoryPanel />
          </aside>
        </div>
      </div>
    </div>
  );
}
