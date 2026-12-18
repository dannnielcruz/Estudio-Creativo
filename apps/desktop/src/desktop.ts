/**
 * Puente con la app de escritorio (Tauri): menú nativo y apertura de archivos desde el sistema.
 * Es independiente del formato del proyecto: entrega un `File` y deja que `openFile` decida.
 * En el navegador no hace nada.
 */
import { runningInTauri } from "./platform";

export interface DesktopHandlers {
  newProject(): void;
  open(): void;
  save(): void;
  undo(): void;
  redo(): void;
  openFile(file: File): Promise<void>;
  fail(message: string): void;
}

/** `true` en escritorio: el menú nativo atiende ⌘/Ctrl+N, O y S (el teclado de la web no debe repetirlos). */
export const hasNativeMenu = runningInTauri;

const MENU: Record<string, keyof Pick<DesktopHandlers, "newProject" | "open" | "save" | "undo" | "redo">> = {
  "file-new": "newProject", "file-open": "open", "file-save": "save", "edit-undo": "undo", "edit-redo": "redo",
};

async function openPath(path: string, h: DesktopHandlers) {
  try {
    const { readFile } = await import("@tauri-apps/plugin-fs");
    const bytes = await readFile(path);
    const name = path.split(/[\\/]/).pop() || "proyecto.estudio";
    await h.openFile(new File([bytes], name));
  } catch {
    h.fail("No se pudo abrir el archivo.");
  }
}

export async function initDesktop(h: DesktopHandlers): Promise<() => void> {
  if (!runningInTauri()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const { invoke } = await import("@tauri-apps/api/core");
  const offs = await Promise.all([
    listen<string>("menu", (e) => { const k = MENU[e.payload]; if (k) h[k](); }),
    listen<string[]>("open-files", (e) => { for (const p of e.payload) void openPath(p, h); }),
  ]);
  // Archivos recibidos mientras la interfaz arrancaba (doble clic con la app cerrada).
  for (const p of await invoke<string[]>("take_pending_opens")) await openPath(p, h);
  return () => offs.forEach((off) => off());
}
