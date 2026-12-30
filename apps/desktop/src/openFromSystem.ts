/**
 * Un archivo que llega desde fuera (doble clic, "Abrir con…", "Compartir"): siempre como proyecto
 * propio, sin meterse en el que esté abierto, y en el modo que le toca.
 */
import { EMPTY_FILE_MESSAGE } from "@estudio/document";
import { fileKind, mimeFor } from "./fileTypes";
import { fileActions } from "./fileStore";
import { fileName } from "./platform";
import { sessionRecovered } from "./recovery/session";
import { useApp } from "./store";

export async function readPathAsFile(path: string): Promise<File> {
  const { readFile } = await import("@tauri-apps/plugin-fs");
  const name = await fileName(path);
  const bytes = await readFile(path);
  const type = mimeFor(name);
  // Un proyecto renombrado al pasarlo por WhatsApp, correo o una nube puede llegar sin `.estudio`:
  // si no es un formato conocido pero es un paquete zip, se intenta abrir como proyecto.
  const zip = !type && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
  return new File([bytes], zip ? `${name}.estudio` : name, { type });
}

/** Ancho y alto de un video, para crear el proyecto a su medida (vertical u horizontal). */
function videoSize(file: File): Promise<{ width: number; height: number }> {
  const fallback = { width: 1920, height: 1080 };
  const url = URL.createObjectURL(file), v = document.createElement("video");
  return new Promise<{ width: number; height: number }>((done) => {
    const timer = setTimeout(() => done(fallback), 8000);
    v.onloadedmetadata = () => { clearTimeout(timer); done(v.videoWidth && v.videoHeight ? { width: v.videoWidth, height: v.videoHeight } : fallback); };
    v.onerror = () => { clearTimeout(timer); done(fallback); };
    v.preload = "metadata"; v.src = url;
  }).finally(() => { v.removeAttribute("src"); URL.revokeObjectURL(url); });
}

export async function openSystemFile(file: File): Promise<void> {
  const app = useApp.getState();
  const kind = fileKind(file.name);
  if (!file.size) return app.toast(EMPTY_FILE_MESSAGE, "error");
  switch (kind) {
    case "project": await app.openProjectBytes(new Uint8Array(await file.arrayBuffer())); return;
    case "psd": await (await import("./psdImport")).openPsdFile(file); return;
    case "svg": await (await import("./vectorActions")).importSvgFile(file, { asNew: true }); return;
    case "eps": await (await import("./vectorActions")).importEpsFile(file, { asNew: true }); return;
    case "raw": (await import("./rawImport")).useRaw.getState().ask(file, true); return;
    case "image": await app.openFile(file); return;
    case "video":
    case "audio": {
      const size = kind === "video" ? await videoSize(file) : { width: 1920, height: 1080 };
      app.newProject({ name: file.name.replace(/\.[^.]+$/, ""), ...size, background: null }, "video");
      await (await import("./video/videoStore")).importFiles([file], { addToTimeline: true, at: 0 });
      return;
    }
    default: app.toast("Formato no compatible.", "error");
  }
}

export async function openSystemPath(path: string): Promise<void> {
  // Si la app está recuperando el proyecto anterior, el archivo pedido va después y queda delante.
  await sessionRecovered();
  // En escritorio el proyecto recuerda su archivo para guardar encima. En Android la ruta es una copia.
  if (fileKind(path) === "project" && !/Android/i.test(navigator.userAgent)) { await fileActions.openPath(path); return; }
  try { await openSystemFile(await readPathAsFile(path)); }
  catch (e) { useApp.getState().toast((e as Error).message || "No se pudo abrir el archivo.", "error"); }
}
