/** Abstracción web / Tauri para abrir y guardar archivos. */
const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const runningInTauri = isTauri;

function browserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function saveFile(opts: {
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
    await writeFile(path, new Uint8Array(await opts.blob.arrayBuffer()));
    return true;
  }
  browserDownload(opts.blob, opts.defaultName);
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
