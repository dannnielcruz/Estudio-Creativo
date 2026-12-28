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
  saveAs(): void;
  cloudOpen(): void;
  cloudSave(): void;
  /** Un archivo entregado por el sistema (doble clic, "Abrir con…", "Compartir"). */
  openPath(path: string): Promise<unknown>;
  fail(message: string): void;
}

/** `true` en escritorio: el menú nativo atiende ⌘/Ctrl+N, O y S (el teclado de la web no debe repetirlos). Android no tiene menú nativo. */
export const hasNativeMenu = () => runningInTauri() && !/Android/i.test(navigator.userAgent);

const MENU: Record<string, keyof Pick<DesktopHandlers, "newProject" | "open" | "save" | "saveAs" | "cloudOpen" | "cloudSave" | "undo" | "redo">> = {
  "file-new": "newProject", "file-open": "open", "file-save": "save", "file-save-as": "saveAs",
  "file-cloud-open": "cloudOpen", "file-cloud-save": "cloudSave", "edit-undo": "undo", "edit-redo": "redo",
};

export async function initDesktop(h: DesktopHandlers): Promise<() => void> {
  if (!runningInTauri()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const { invoke } = await import("@tauri-apps/api/core");
  // Rust solo avisa; las rutas se recogen aquí, en orden y sin repetirse.
  let queue = Promise.resolve();
  const drain = () => {
    queue = queue.then(async () => { for (const p of await invoke<string[]>("take_pending_opens")) await h.openPath(p); })
      .catch(() => h.fail("No se pudo abrir el archivo."));
  };
  const offs = await Promise.all([
    listen<string>("menu", (e) => { const k = MENU[e.payload]; if (k) h[k](); }),
    listen("open-files", drain),
  ]);
  drain(); // Archivos recibidos mientras la interfaz arrancaba (doble clic con la app cerrada).
  return () => offs.forEach((off) => off());
}
