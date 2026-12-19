import { useApp } from "../store";
import { useIcc } from "../icc";
import { useVector } from "../vectorStore";
import { useUi } from "../uiStore";
import { useVideo } from "../video/videoStore";
import { useMotion } from "../motion/motionStore";
import { useChrome } from "../chrome/chromeStore";
import { Icon } from "./Icon";
import { Menu, type MenuItem } from "../chrome/Menu";
import { modeMenus } from "../menus/modes";
import { formatKeys } from "../shortcuts/keys";
import { usePalette } from "../search/paletteStore";
import { useShortcuts } from "../shortcuts/dialogStore";
import type { WorkspaceId } from "../workspaces";

/** Etiqueta de menú: ícono + nombre + flecha, para que se lea como menú desplegable. */
const T = ({ icon, label }: { icon: string; label: string }) => <><Icon name={icon} size={15} />{label}<span className="menu-caret"><Icon name="chevron" size={12} /></span></>;

/** Barra de menús del modo activo (Capa, Filtro… en Foto; Objeto, Trazado… en Vector; Clip, Reproducción… en Video). Siempre visible. */
export function ModeMenus({ ws }: { ws: WorkspaceId }) {
  // Se suscribe a lo que cambia el contenido o la disponibilidad de los menús.
  useApp((s) => s.doc); useApp((s) => s.activeLayerId); useApp((s) => s.showRulers); useApp((s) => s.gridSize); useApp((s) => s.snapEdges); useApp((s) => s.proofCmyk);
  useIcc((s) => s.profile); useVector((s) => s.sel); useUi((s) => s.sel); useVideo((s) => s.snap); useChrome((s) => s.panelCollapsed); useUi((s) => s.showGrids); useMotion((s) => s.selKeys);
  if (!useApp.getState().doc) return null;
  const mac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);
  return (
    <nav className="photo-menus menubar mode-menus" role="menubar" aria-label="Menús del modo" data-testid={ws === "foto" ? "photo-menubar" : "mode-menubar"}>
      {modeMenus(ws).map((m) => (
        <Menu key={m.id} testid={m.id + "-menu"} trigger={<T icon={m.icon} label={m.label} />}
          items={m.items.map<MenuItem>((it) => it === "sep" ? { label: "", onClick() {}, sep: true } : { label: it.label, onClick: it.run, disabled: it.disabled, testid: it.testid, keys: it.keys ? formatKeys(it.keys) : undefined })} />
      ))}
      <span className="grow" />
      <button className="btn menubar-search" onClick={() => useShortcuts.getState().show()} title="Lista de atajos de teclado (Ctrl/⌘ /)" data-testid="shortcuts-open"><Icon name="list" size={15} /> Atajos</button>
      <button className="btn menubar-search" onClick={() => usePalette.getState().show()} title="Buscar cualquier función (Ctrl/⌘ K o F)"><Icon name="search" size={15} /> ¿Buscas algo? <kbd>{mac ? "⌘K" : "Ctrl K"}</kbd></button>
    </nav>
  );
}

export const PhotoMenus = () => <ModeMenus ws="foto" />;
