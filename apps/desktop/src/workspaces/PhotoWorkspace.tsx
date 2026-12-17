import { Toolbar } from "../components/Toolbar";
import { OptionsBar } from "../components/OptionsBar";
import { CanvasView } from "../components/CanvasView";
import { HistoryPanel, LayersPanel, PropertiesPanel } from "../components/Panels";

export function PhotoWorkspace() {
  return (
    <div className="ws ws-photo">
      <OptionsBar />
      <div className="ws-body">
        <Toolbar />
        <CanvasView />
        <aside className="sidepanel">
          <LayersPanel />
          <PropertiesPanel />
          <HistoryPanel />
        </aside>
      </div>
    </div>
  );
}
