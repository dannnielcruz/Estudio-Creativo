/**
 * Volver a donde se estaba cuando la app tuvo que recargarse: porque la persona pulsó «Reiniciar»
 * tras un fallo, o porque macOS cerró el proceso que dibuja la interfaz (Rust la recarga sola).
 * El proyecto sale de la copia de autoguardado.
 */
import { runningInTauri } from "../platform";
import { useSession } from "../multiwin/session";
import { useApp } from "../store";
import { useFile } from "../fileStore";
import { takeUpdateSession, type UpdateSession } from "../updateSession";
import type { WorkspaceId } from "../workspaces";
import { logError } from "./errorLog";

const SESSION = "estudio.sesion.v1";
const RELOAD = "estudio.recuperar";
const HISTORY = "estudio.recuperaciones";
/** Si se recupera tantas veces en este plazo, el propio proyecto puede estar provocando el fallo: se queda en Inicio. */
const LOOP_MAX = 2, LOOP_MS = 120_000;

interface Session { id: string; workspace: WorkspaceId }

/** Recarga la interfaz y vuelve a abrir el proyecto. */
export async function restartApp() {
  // Se espera al guardado para no perder nada; si no responde, se recarga igual.
  await Promise.race([useApp.getState().flush().catch(() => {}), new Promise((r) => setTimeout(r, 8000))]);
  try { sessionStorage.setItem(RELOAD, "1"); } catch { /* noop */ }
  location.reload();
}

/** Las ventanas secundarias se vuelven a unir solas por su dirección; solo la principal reabre proyectos. */
const isSecondWindow = () => new URLSearchParams(location.search).size > 0;

function remember() {
  const s = useApp.getState();
  if (useSession.getState().role === "mirror") return;
  try {
    if (s.screen === "editor" && s.doc) {
      const next = JSON.stringify({ id: s.doc.id, workspace: s.workspace } satisfies Session);
      if (localStorage.getItem(SESSION) !== next) localStorage.setItem(SESSION, next);
    } else localStorage.removeItem(SESSION);
  } catch { /* noop */ }
}

/** Tras instalar una actualización: las pestañas que había, con la activa delante y su archivo en disco. */
async function reopenAfterUpdate(s: UpdateSession) {
  const app = useApp.getState();
  for (const id of s.tabs) if (id !== s.id) await app.openRecent(id);
  await useApp.getState().openRecent(s.id, s.workspace);
  if (useApp.getState().doc?.id !== s.id) return;
  if (s.ref) useFile.setState({ ref: s.ref });
  useApp.getState().toast("Actualizamos la app y reabrimos tu proyecto.");
}

async function reason(): Promise<"reinicio" | "proceso" | null> {
  let flag = false;
  try { flag = sessionStorage.getItem(RELOAD) === "1"; sessionStorage.removeItem(RELOAD); } catch { /* noop */ }
  if (flag) return "reinicio";
  if (!runningInTauri()) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  return (await invoke<boolean>("take_web_crash").catch(() => false)) ? "proceso" : null;
}

let recovery: Promise<void> | null = null;
/** Se cumple cuando ya no queda proyecto anterior por reabrir. */
export const sessionRecovered = () => recovery?.catch(() => {}) ?? Promise.resolve();

export function startSessionRecovery() {
  if (!recovery && !isSecondWindow()) recovery = recover();
  return recovery ?? Promise.resolve();
}

async function recover() {
  let saved: Session | null = null;
  try { saved = JSON.parse(localStorage.getItem(SESSION) ?? "null"); } catch { /* noop */ }
  const updated = takeUpdateSession();
  const why = await reason();
  useApp.subscribe(remember);
  if (updated) {
    if (!useApp.getState().doc) await reopenAfterUpdate(updated);
    return;
  }
  if (!why) return;
  if (why === "proceso") logError("proceso", "El sistema cerró el proceso de la interfaz y la app se recargó.");
  if (!saved || useApp.getState().doc) return;
  const now = Date.now();
  let recent: number[] = [];
  try { recent = (JSON.parse(localStorage.getItem(HISTORY) ?? "[]") as number[]).filter((t) => now - t < LOOP_MS); } catch { /* noop */ }
  try { localStorage.setItem(HISTORY, JSON.stringify([...recent, now])); } catch { /* noop */ }
  if (recent.length >= LOOP_MAX) { useApp.getState().toast("La app falló varias veces seguidas. Tu proyecto está en Recientes.", "error"); return; }
  await useApp.getState().openRecent(saved.id, saved.workspace);
  if (useApp.getState().doc) useApp.getState().toast("Recuperamos tu proyecto desde el autoguardado.");
}
