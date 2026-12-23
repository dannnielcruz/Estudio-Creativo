import type { StudioDocument } from "@estudio/document";
import { runningInTauri } from "../platform";
import { diffNotices, planNotices } from "./notifyPlan";

/**
 * Notificaciones del sistema (complemento oficial de Tauri). En Android quedan programadas y suenan con la app
 * cerrada; en Mac y Windows el complemento no programa, así que solo se muestran con la app abierta.
 */
export type NoticeTarget = "web" | "desktop" | "android";
export const noticeTarget = (): NoticeTarget => (!runningInTauri() ? "web" : /Android/i.test(navigator.userAgent) ? "android" : "desktop");

let asked = false;
async function allowed() {
  const n = await import("@tauri-apps/plugin-notification");
  if (await n.isPermissionGranted()) return true;
  if (asked) return false;
  asked = true;
  return (await n.requestPermission()) === "granted";
}

/** Escritorio: si la ventana no está al frente, el aviso sale también como notificación del sistema. */
export async function notifyIfAway(title: string, body: string) {
  if (noticeTarget() !== "desktop" || (document.visibilityState === "visible" && document.hasFocus())) return;
  try {
    const n = await import("@tauri-apps/plugin-notification");
    if (await allowed()) n.sendNotification({ title, body });
  } catch { /* sin notificaciones del sistema: queda el aviso dentro de la app */ }
}

const KEY = "estudio.programados";
const load = (): Record<string, Record<string, string>> => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {}; } catch { return {}; } };

let queue: Promise<unknown> = Promise.resolve();
/** Android: deja programados los recordatorios futuros de este proyecto y quita los que ya no valen. */
export function syncNotices(doc: StudioDocument) {
  if (noticeTarget() !== "android") return;
  queue = queue.then(async () => {
    const all = load();
    const { cancel, add, next } = diffNotices(all[doc.id] ?? {}, planNotices(doc, new Date()));
    if (!cancel.length && !add.length) return;
    const n = await import("@tauri-apps/plugin-notification");
    if (add.length && !(await allowed())) return;
    if (cancel.length) await n.cancel(cancel);
    for (const x of add) n.sendNotification({ id: x.id, title: x.title, body: x.body, schedule: n.Schedule.at(new Date(x.at), false, true) });
    all[doc.id] = next;
    localStorage.setItem(KEY, JSON.stringify(all));
  }).catch(() => { /* permiso denegado o complemento no disponible */ });
}
