/**
 * Registro local de fallos. Se queda en este equipo (localStorage); la app no lo envía a ningún sitio.
 * Solo guarda datos técnicos: ni nombres de proyectos ni su contenido.
 */
import { useApp } from "../store";

const KEY = "estudio.errores.v1";
const MAX = 20;

export interface ErrorEntry {
  at: string;
  kind: "pantalla" | "modo" | "error" | "promesa" | "proceso";
  message: string;
  stack?: string;
  where: string;
}

export function readErrors(): ErrorEntry[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}

function context(): string {
  try {
    const s = useApp.getState();
    const doc = s.doc ? `${s.doc.width}×${s.doc.height}, ${s.doc.layers.length} capas` : "sin proyecto";
    return `${s.screen} · ${s.workspace} · herramienta ${s.wsUi[s.workspace].tool} · ${doc}`;
  } catch { return "desconocido"; }
}

export function logError(kind: ErrorEntry["kind"], error: unknown, extra = "") {
  const e = error as { message?: string; stack?: string } | undefined;
  const entry: ErrorEntry = {
    at: new Date().toISOString(), kind,
    message: String(e?.message ?? error).slice(0, 500),
    stack: `${e?.stack ?? ""}${extra}`.slice(0, 3000) || undefined,
    where: context(),
  };
  const all = readErrors();
  // Un fallo que se repite en bucle no debe borrar los anteriores.
  const last = all.at(-1);
  if (last && last.message === entry.message && last.kind === entry.kind && Date.parse(entry.at) - Date.parse(last.at) < 5000) return;
  try { localStorage.setItem(KEY, JSON.stringify([...all, entry].slice(-MAX))); } catch { /* sin espacio */ }
}

export async function errorReport(): Promise<string> {
  let version = "web";
  if ("__TAURI_INTERNALS__" in window) version = await import("@tauri-apps/api/app").then((m) => m.getVersion()).catch(() => "?");
  const head = `Estudio Creativo ${version}\n${navigator.userAgent}\nVentana ${innerWidth}×${innerHeight} a ${devicePixelRatio}x\n`;
  const body = readErrors().map((e) => `\n[${e.at}] ${e.kind}: ${e.message}\n${e.where}\n${e.stack ?? ""}`).join("\n");
  return head + (body || "\nSin fallos registrados.") + "\n";
}

/** Los errores que no tumban la pantalla (eventos, temporizadores, promesas) también quedan anotados. */
export function installErrorLog() {
  window.addEventListener("error", (ev) => { if (ev.error) logError("error", ev.error); });
  window.addEventListener("unhandledrejection", (ev) => logError("promesa", ev.reason));
}
