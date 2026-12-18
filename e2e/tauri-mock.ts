import type { Page } from "@playwright/test";

/**
 * Simula en la página los comandos de Rust de `src-tauri/src/cloud.rs` (carpetas de nube, lectura y
 * escritura con firma mtime/tamaño) y los diálogos del sistema, para probar de punta a punta el flujo
 * de la app de escritorio dentro de Chromium. La atomicidad y la autorización reales se prueban en
 * Rust (`cargo test`); aquí se prueba el comportamiento de la interfaz ante cada respuesta.
 */
export interface MockFolder {
  id: string;
  provider: string;
  label: string;
  path: string;
}

export async function installTauriMock(page: Page, folders: MockFolder[], seedDirs: string[] = [], aiPng = "") {
  await page.addInitScript(
    ({ folders, seedDirs, aiPng }) => {
      const w = window as any;
      let clock = 1_700_000_000_000_000; // µs; cada escritura avanza el reloj
      const files = new Map<string, { bytes: Uint8Array; mtime: number }>();
      const dirs = new Set<string>([...folders.map((f: MockFolder) => f.path), ...seedDirs]);
      const dirOf = (p: string) => p.slice(0, p.lastIndexOf("/"));
      const nameOf = (p: string) => p.slice(p.lastIndexOf("/") + 1);
      const stat = (p: string) => {
        const f = files.get(p);
        return f ? { mtime: f.mtime, size: f.bytes.length } : null;
      };
      const put = (p: string, bytes: Uint8Array) => {
        clock += 1000;
        files.set(p, { bytes, mtime: clock });
        let d = dirOf(p);
        while (d) {
          dirs.add(d);
          d = dirOf(d);
        }
      };
      const saveQueue: (string | null)[] = [];
      const openQueue: (string | null)[] = [];
      w.__aiMock = { keys: {} as Record<string, string>, requests: [] as any[] };
      w.__fs = {
        files,
        calls: [] as string[],
        saveQueue,
        openQueue,
        stat,
        exists: (p: string) => files.has(p),
        list: () => [...files.keys()],
        read: (p: string) => Array.from(files.get(p)?.bytes ?? []),
        put: (p: string, bytes: number[]) => put(p, new Uint8Array(bytes)),
        remove: (p: string) => {
          files.delete(p);
        },
        size: (p: string) => files.get(p)?.bytes.length ?? -1,
      };
      const entries = (dir: string) => {
        const out: any[] = [];
        const seen = new Set<string>();
        for (const d of dirs)
          if (dirOf(d) === dir && !seen.has(d)) {
            seen.add(d);
            out.push({ name: nameOf(d), path: d, is_dir: true, stat: null, placeholder: false });
          }
        for (const [p, f] of files)
          if (dirOf(p) === dir)
            out.push({ name: nameOf(p), path: p, is_dir: false, stat: { mtime: f.mtime, size: f.bytes.length }, placeholder: false });
        return out.sort((a, b) => Number(b.is_dir) - Number(a.is_dir) || a.name.localeCompare(b.name));
      };
      const insideRoot = (p: string) => folders.some((f: MockFolder) => p === f.path || p.startsWith(f.path + "/"));
      const invoke = async (cmd: string, args: any, opts?: { headers?: Record<string, string> }) => {
        w.__fs.calls.push(cmd);
        switch (cmd) {
          case "cloud_folders":
            return folders;
          case "cloud_list":
            if (!insideRoot(args.path)) throw "Esa carpeta no está dentro de una carpeta de nube.";
            return entries(args.path);
          case "cloud_scan":
            return [...files.entries()]
              .filter(([p]) => p.startsWith(args.path + "/"))
              .map(([p, f]) => ({
                name: nameOf(p),
                path: p,
                is_dir: false,
                stat: { mtime: f.mtime, size: f.bytes.length },
                placeholder: false,
              }))
              .sort((a, b) => b.stat.mtime - a.stat.mtime);
          case "project_stat":
            return stat(args.path);
          case "project_read": {
            const f = files.get(args.path);
            if (!f) throw "El archivo ya no existe.";
            return f.bytes.slice().buffer;
          }
          case "project_write": {
            const h = opts?.headers ?? {};
            const path = decodeURIComponent(h["x-path"]);
            const cur = stat(path);
            const bad =
              h["x-expect"] === "absent"
                ? !!cur
                : h["x-expect"] === "same"
                  ? !cur || cur.mtime !== Number(h["x-mtime"]) || cur.size !== Number(h["x-size"])
                  : false;
            if (bad) return { status: "conflict", current: cur };
            put(path, new Uint8Array(args));
            return { status: "ok", stat: stat(path) };
          }
          // IA: llavero y proxy del proveedor (la llave se queda "en Rust": la interfaz solo la guarda).
          case "ai_key_set":
            w.__aiMock.keys[args.provider] = args.key;
            return null;
          case "ai_key_has":
            return args.provider in w.__aiMock.keys;
          case "ai_key_clear":
            delete w.__aiMock.keys[args.provider];
            return null;
          case "ai_http":
            w.__aiMock.requests.push({ provider: args.provider, request: args.request });
            return { status: 200, content_type: "application/json", body: btoa(JSON.stringify({ data: [{ b64_json: aiPng }] })) };
          case "take_pending_opens":
            return [];
          case "plugin:event|listen":
            return 1;
          case "plugin:event|unlisten":
            return null;
          case "plugin:dialog|save":
            return saveQueue.shift() ?? null;
          case "plugin:dialog|open":
            return openQueue.shift() ?? null;
          default:
            throw `comando no simulado: ${cmd}`;
        }
      };
      w.__TAURI_INTERNALS__ = {
        invoke,
        transformCallback: () => 1,
        convertFileSrc: (p: string) => p,
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
      };
      w.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
    },
    { folders, seedDirs, aiPng },
  );
}

export const ICLOUD: MockFolder = { id: "icloud-0", provider: "icloud", label: "iCloud Drive", path: "/nube/iCloud" };
export const DROPBOX: MockFolder = { id: "dropbox-0", provider: "dropbox", label: "Dropbox", path: "/nube/Dropbox" };
