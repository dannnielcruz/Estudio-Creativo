import { Toolbar } from "../components/Toolbar";
import { PhotoMenus } from "../components/PhotoMenus";
import { OptionsBar } from "../components/OptionsBar";
import { CanvasView } from "../components/CanvasView";
import { ChannelsPanel } from "../components/ChannelsPanel";
import { HistoryPanel, LayersPanel, PropertiesPanel } from "../components/Panels";
import { PanelPin } from "../touch/PanelPin";

export function PhotoWorkspace() {
  return (
    <div className="ws ws-photo">
      <PhotoMenus />
      <div className="ws-body workarea">
        <Toolbar />
        <div className="photo-center">
          <div className="optionsbar-slot"><OptionsBar /></div>
          <CanvasView />
        </div>
        <aside className="sidepanel"><PanelPin side="right" />
          <LayersPanel />
          <ChannelsPanel />
          <PropertiesPanel />
          <HistoryPanel />
        </aside>
      </div>
    </div>
  );
}
