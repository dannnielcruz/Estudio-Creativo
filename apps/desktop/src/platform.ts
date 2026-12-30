/** Abstracción web / Tauri para abrir y guardar archivos. */
import { withTask } from "./busy";
const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const runningInTauri = isTauri;
/** La app instalada en la tablet (también en DeX). */
export const androidApp = () => isTauri() && /Android/i.test(navigator.userAgent);
/** Android entrega los archivos del selector como direcciones `content://`, no como rutas del disco. */
export const isContentUri = (path: string) => path.startsWith("content:");

/** Nombre visible (con extensión) de una ruta o de una dirección `content://`. */
export async function fileName(path: string): Promise<string> {
  if (isContentUri(path)) {
    const { basename } = await import("@tauri-apps/api/path");
    return basename(path);
  }
  return path.split(/[\\/]/).pop() || "archivo";
}

function browserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Android: escribe sobre una dirección `content://` con `content.rs`, que relee lo escrito y, si no está
 * completo, restaura lo que hubiera. Solo termina sin error si el archivo quedó entero.
 */
export async function writeContentUri(uri: string, bytes: Uint8Array): Promise<void> {
  const { invokeBytes } = await import("./ipcBytes");
  try { await invokeBytes("content_write", bytes, { "x-uri": encodeURIComponent(uri) }); }
  catch (e) { throw new Error(typeof e === "string" ? e : (e as Error).message, { cause: e }); }
}

export async function saveFile(opts: {
  blob: Blob; defaultName: string; filterName: string; extensions: string[];
}): Promise<boolean> {
  return withTask("un archivo que se está guardando", () => writeOne(opts));
}

async function writeOne(opts: {
  blob: Blob; defaultName: string; filterName: string; extensions: string[];
}): Promise<boolean> {
  if (isTauri()) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const { writeFile } = await import("@tauri-apps/plugin-fs");
    const path = await save({
      defaultPath: opts.defaultName,
      filters: [{ name: opts.filterName, extensions: opts.extensions }],
    });
    if (!path) return false;
    const bytes = new Uint8Array(await opts.blob.arrayBuffer());
    // En la tablet, `writeFile` recorta antes de tener los datos y no comprueba nada.
    if (isContentUri(path)) await writeContentUri(path, bytes);
    else await writeFile(path, bytes);
    return true;
  }
  browserDownload(opts.blob, opts.defaultName);
  return true;
}

/**
 * Guarda varios archivos sueltos. En escritorio pide una carpeta una sola vez; en el navegador los descarga
 * uno tras otro; en Android (sin selector de carpeta) pide dónde guardar cada uno.
 */
export async function saveFiles(files: { name: string; blob: Blob }[]): Promise<boolean> {
  return withTask("varios archivos que se están guardando", () => writeMany(files));
}

async function writeMany(files: { name: string; blob: Blob }[]): Promise<boolean> {
  if (isTauri() && !/Android/i.test(navigator.userAgent)) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const { writeFile } = await import("@tauri-apps/plugin-fs");
    const dir = await open({ directory: true, title: "Carpeta donde guardar las láminas" });
    if (typeof dir !== "string") return false;
    for (const f of files) await writeFile(`${dir}/${f.name}`, new Uint8Array(await f.blob.arrayBuffer()));
    return true;
  }
  for (const f of files) {
    const ext = f.name.split(".").pop()!;
    if (!(await saveFile({ blob: f.blob, defaultName: f.name, filterName: ext.toUpperCase(), extensions: [ext] }))) return false;
    if (!isTauri()) await new Promise((r) => setTimeout(r, 120));
  }
  return true;
}

export interface PickedFile { name: string; file: File }

/** Selector de archivos nativo del navegador (también funciona dentro de Tauri). */
export function pickFiles(accept: string, multiple = false, directory = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file"; input.multiple = multiple || directory;
    if (directory) (input as HTMLInputElement & { webkitdirectory: boolean }).webkitdirectory = true; else input.accept = accept;
    input.style.display = "none";
    input.onchange = () => { resolve(Array.from(input.files ?? [])); input.remove(); };
    input.oncancel = () => { resolve([]); input.remove(); };
    document.body.appendChild(input);
    input.click();
  });
}

export const readFileAsDataURL = (file: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
