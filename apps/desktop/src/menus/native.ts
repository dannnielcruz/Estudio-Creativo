/** Sincroniza el menú nativo (barra de menús de macOS, menú de la ventana en Windows) con el modo activo. */
import { runningInTauri } from "../platform";
import { useApp } from "../store";
import { useIcc } from "../icc";
import { useVector } from "../vectorStore";
import { useUi } from "../uiStore";
import { useVideo } from "../video/videoStore";
import { useMotion } from "../motion/motionStore";
import { useChrome } from "../chrome/chromeStore";
import { usePalette } from "../search/paletteStore";
import { useShortcuts } from "../shortcuts/dialogStore";
import { formatKeys } from "../shortcuts/keys";
import { modeMenus, viewMenu } from "./modes";
import type { MenuDef } from "./types";

interface NativeEntry { id?: string; label?: string; enabled?: boolean; sep?: boolean }
interface NativeGroup { label: string; items: NativeEntry[] }

/** Convierte los menús en datos para Rust y deja las acciones en `actions`, por id. */
export function buildNative(menus: MenuDef[], actions: Map<string, () => void>): NativeGroup[] {
  actions.clear();
  // En la barra nativa ya existen Archivo y Edición: los menús del modo con esos nombres se renombran para no repetirlos.
  const NAME: Record<string, string> = { edit: "Opciones", file: "Exportar" };
  return menus.map((m, i) => ({
    label: NAME[m.id] ?? m.label,
    items: m.items.map<NativeEntry>((it, j) => {
      if (it === "sep") return { sep: true };
      const id = `m:${i}:${j}`; actions.set(id, it.run);
      return { id, label: it.label + (it.keys ? `    ${formatKeys(it.keys)}` : ""), enabled: !it.disabled };
    }),
  }));
}

export function startNativeMenus(): () => void {
  if (!runningInTauri()) return () => {};
  const actions = new Map<string, () => void>(); let last = ""; let timer: ReturnType<typeof setTimeout> | undefined; let off = () => {}; let dead = false;
  const sync = async () => {
    const s = useApp.getState();
    const menus = s.screen === "editor" && s.doc ? [...modeMenus(s.workspace), viewMenu()] : [viewMenu()];
    const next = new Map<string, () => void>(); const groups = buildNative(menus, next);
    const sig = JSON.stringify(groups); if (sig === last) return; last = sig;
    actions.clear(); next.forEach((v, k) => actions.set(k, v));
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("set_mode_menus", { menus: groups }).catch(() => {});
  };
  const soon = () => { clearTimeout(timer); timer = setTimeout(() => void sync(), 150); };
  const unsubs = [useApp.subscribe(soon), useIcc.subscribe(soon), useVector.subscribe(soon), useUi.subscribe(soon), useVideo.subscribe(soon), useMotion.subscribe(soon), useChrome.subscribe(soon)];
  void (async () => {
    const { listen } = await import("@tauri-apps/api/event");
    const o = await listen<string>("menu", (e) => {
      if (e.payload === "help-shortcuts") useShortcuts.getState().show();
      else if (e.payload === "help-search") usePalette.getState().show();
      else actions.get(e.payload)?.();
    });
    if (dead) o(); else off = o;
  })();
  void sync();
  return () => { dead = true; clearTimeout(timer); unsubs.forEach((u) => u()); off(); };
}
