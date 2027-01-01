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

export interface MockProvider {
  provider: string;
  label: string;
  configured: boolean;
}
export interface MockAccount {
  id: string;
  provider: string;
  name: string;
}
export interface MockRemote {
  providers?: MockProvider[];
  accounts?: MockAccount[];
}
export const PROVIDERS: MockProvider[] = [
  { provider: "gdrive", label: "Google Drive", configured: true },
  { provider: "onedrive", label: "OneDrive", configured: true },
  { provider: "dropbox", label: "Dropbox", configured: false },
];
export const ANA: MockAccount = { id: "gdrive:ana", provider: "gdrive", name: "ana@example.com" };

export async function installTauriMock(page: Page, folders: MockFolder[], seedDirs: string[] = [], aiPng = "", remote: MockRemote = {}) {
  await page.addInitScript(
    ({ folders, seedDirs, aiPng, remote }) => {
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
      const speech = (w.__speech = { have: new Set<string>(), calls: [] as any[], words: [] as any[], hold: false, stop: false });
      w.__aiMock = { keys: {} as Record<string, string>, requests: [] as any[] };
      // Figma (simula src-tauri/src/figma.rs): la llave se queda "en Rust"; la interfaz no puede leerla.
      w.__figma = { token: "", file: null, images: {}, png: "", status: 200, retry: null, hold: false, calls: [] as any[] };
      // Nombre visible de cada dirección `content://` (lo da Android al pedir `basename`).
      const names = new Map<string, string>();
      w.__fs = {
        files,
        names,
        /** Tipografías «instaladas» en este equipo: `familia|negrita|cursiva` → bytes. */
        fonts: new Map<string, number[]>(),
        failWrite: false,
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
      // ---- Publicar en redes (simula src-tauri/src/publish/; la lógica real se prueba con cargo test) ----
      const pub = (w.__publish = {
        accounts: {} as Record<string, any>,
        sends: [] as any[],
        staged: 0,
        outcomes: [] as any[],
        opened: [] as string[],
        expiresInDays: null as number | null,
      });
      const publishCmd = async (cmd: string, args: any) => {
        const nets = [
          ["facebook", "Facebook", true],
          ["youtube", "YouTube", true],
          ["instagram", "Instagram", true],
          ["linkedin", "LinkedIn", true],
          ["tiktok", "TikTok", false],
          ["pinterest", "Pinterest", false],
          ["x", "X", false],
        ] as const;
        const connect = (n: string, id: string, name: string) => (pub.accounts[n] = { id, name, expires_at: null });
        switch (cmd) {
          case "publish_status":
            return nets.map(([network, label, enabled]) => ({
              network,
              label,
              enabled,
              account: pub.accounts[network] ?? null,
              expires_in_days: pub.accounts[network] ? pub.expiresInDays : null,
              first_upload: !pub.sends.some((x) => x.network === network),
            }));
          case "publish_stage":
            return `s${++pub.staged}`;
          case "publish_facebook_pages":
            return [{ id: "P1", name: "Marea Estudio" }];
          case "publish_facebook_connect":
            return connect("facebook", "P1", "Marea Estudio");
          case "publish_instagram_connect":
            return connect("instagram", "IG1", "@marea");
          case "publish_linkedin_connect":
            return connect("linkedin", "abc", "Dani");
          case "publish_open":
            pub.opened.push(args.url);
            return null;
          case "publish_youtube_connect":
            return connect("youtube", "C1", "Canal de Marea");
          case "publish_cancel_connect":
            return null;
          case "publish_test":
            return pub.accounts[args.network];
          case "publish_disconnect":
            delete pub.accounts[args.network];
            return null;
          case "publish_send": {
            pub.sends.push(args);
            return pub.outcomes.shift() ?? { kind: "published", url: "https://example.com/publicacion", already: false };
          }
        }
      };

      // ---- Cuentas de nube (simula src-tauri/src/accounts.rs y remote.rs) ----
      const providers = remote.providers ?? [];
      const accounts: any[] = [...(remote.accounts ?? [])];
      const nodes = new Map<string, Map<string, any>>(); // cuenta → id → {id,name,parent,is_dir,bytes,rev}
      let revN = 100;
      let loginWait: { resolve(a: any): void; reject(e: string): void; provider: string } | null = null;
      let early: string | null = null;
      const finish = (name: string) => {
        const p = loginWait!.provider;
        // Volver a conectar la misma cuenta conserva su id (como accounts.rs) y le devuelve la sesión.
        const same = accounts.find((x) => x.provider === p && x.name === name);
        const a = same ?? { id: `${p}:nuevo`, provider: p, name };
        if (same) expired.delete(same.id);
        else accounts.push(a);
        loginWait!.resolve(a);
        loginWait = null;
      };
      const expired = new Set<string>();
      const tree = (acc: string) => {
        if (!nodes.has(acc)) nodes.set(acc, new Map());
        return nodes.get(acc)!;
      };
      const addNode = (acc: string, n: any) => {
        tree(acc).set(n.id, { parent: null, is_dir: false, bytes: new Uint8Array(), rev: String(++revN), ...n });
      };
      w.__remote = {
        calls: [] as string[],
        writes: [] as any[],
        seed: (acc: string, list: any[]) => list.forEach((n) => addNode(acc, { ...n, bytes: new Uint8Array(n.bytes ?? []) })),
        // Termina el inicio de sesión en curso (o el siguiente, si la interfaz aún no llegó a pedirlo).
        complete: (name = "nuevo@example.com") => {
          if (!loginWait) {
            early = name;
            return;
          }
          finish(name);
        },
        expire: (acc: string) => expired.add(acc),
        renew: (acc: string) => expired.delete(acc),
        touch: (acc: string, id: string) => {
          tree(acc).get(id).rev = String(++revN);
        },
        drop: (acc: string, id: string) => tree(acc).delete(id),
        find: (acc: string, name: string) => [...tree(acc).values()].find((n) => n.name === name) ?? null,
        bytes: (acc: string, id: string) => Array.from(tree(acc).get(id)?.bytes ?? []),
        names: (acc: string) => [...tree(acc).values()].map((n) => n.name),
      };
      const reauth = () => {
        throw "REAUTH:La sesión de esta cuenta caducó. Vuelve a conectarla.";
      };
      const remoteCmd = async (cmd: string, args: any, h: Record<string, string>) => {
        w.__remote.calls.push(cmd);
        switch (cmd) {
          case "accounts_providers":
            return providers;
          case "accounts_list":
            return accounts.map((a) => ({ ...a }));
          case "account_connect": {
            const p = providers.find((x: any) => x.provider === args.provider);
            if (!p?.configured)
              throw `${p?.label ?? args.provider} todavía no está configurado en esta versión de la app (falta registrar la aplicación y su identificador de cliente).`;
            return new Promise((resolve, reject) => {
              loginWait = { resolve, reject, provider: args.provider };
              if (early) {
                const n = early;
                early = null;
                setTimeout(() => finish(n), 50);
              }
            });
          }
          case "account_cancel_connect":
            loginWait?.reject("Se canceló el inicio de sesión.");
            loginWait = null;
            return null;
          case "account_disconnect": {
            const i = accounts.findIndex((a) => a.id === args.account);
            if (i >= 0) accounts.splice(i, 1);
            return null;
          }
        }
        const acc = args?.account ?? h["x-account"];
        if (!accounts.some((a) => a.id === acc)) throw "Esa cuenta ya no está conectada.";
        if (expired.has(acc)) reauth();
        const t = tree(acc);
        switch (cmd) {
          case "remote_list":
            return [...t.values()]
              .filter((n) => (n.parent ?? null) === (args.parent ?? null) && (n.is_dir || !args.projectsOnly || /\.estudio$/i.test(n.name)))
              .map((n) => ({
                id: n.id,
                name: n.name,
                is_dir: n.is_dir,
                size: n.is_dir ? null : n.bytes.length,
                modified: "2026-12-01T10:00:00Z",
                rev: n.rev,
              }))
              .sort((a, b) => Number(b.is_dir) - Number(a.is_dir) || a.name.localeCompare(b.name));
          case "remote_stat": {
            const n = t.get(args.id);
            return n ? { id: n.id, name: n.name, size: n.bytes.length, rev: n.rev } : null;
          }
          case "remote_read": {
            const n = t.get(args.id);
            if (!n) throw "El archivo ya no existe en la nube.";
            return n.bytes.slice().buffer;
          }
          case "remote_write": {
            const name = decodeURIComponent(h["x-name"]);
            const parent = h["x-parent"] ? decodeURIComponent(h["x-parent"]) : null;
            let id = h["x-id"] ? decodeURIComponent(h["x-id"]) : null;
            const exp = h["x-expect"];
            const byName = [...t.values()].find((n) => !n.is_dir && n.name === name && (n.parent ?? null) === parent);
            if (exp === "absent" && byName) return { status: "conflict", current: byName.rev };
            if (exp === "same") {
              const cur = id ? t.get(id) : null;
              if (!cur) return { status: "conflict", current: null };
              if (cur.rev !== decodeURIComponent(h["x-rev"])) return { status: "conflict", current: cur.rev };
            }
            if (exp === "force" && !id && byName) id = byName.id;
            const bytes = new Uint8Array(args);
            w.__remote.writes.push({ acc, name, parent, id, exp, size: bytes.length });
            if (id && t.has(id)) {
              Object.assign(t.get(id), { bytes, rev: String(++revN), name });
            } else {
              id = `n${++revN}`;
              addNode(acc, { id, name, parent, bytes });
            }
            return { status: "ok", id, rev: t.get(id!)!.rev };
          }
        }
        throw `comando no simulado: ${cmd}`;
      };

      // ---- Agentes (simula src-tauri/src/agents/; permisos y canal se prueban en Rust) ----
      const agents = (w.__agents = {
        enabled: false,
        list: [] as any[],
        project: null as string | null,
        replies: [] as any[],
        forgotten: [] as string[],
        log: [] as string[],
      });
      const agentStatus = () => ({
        enabled: agents.enabled,
        agents: agents.list.map((a) => ({ ...a })),
        dir: "/datos/agents",
        bridge: "/app/estudio-mcp",
        log: agents.log,
      });
      const agentCmd = (cmd: string, args: any) => {
        switch (cmd) {
          case "agent_enable":
            agents.enabled = args.enabled;
            return agentStatus();
          case "agent_pair":
            agents.list.push({
              id: "a1",
              name: args.name,
              projectId: agents.project,
              expiresAt: Date.now() / 1000 + 8 * 3600,
              paused: false,
              exportDir: args.export ? "/salida" : null,
              importDir: args.import ? "/entrada" : null,
            });
            return "a1";
          case "agent_pause":
            agents.list.find((a) => a.id === args.id).paused = args.paused;
            return agentStatus();
          case "agent_revoke":
            agents.list = agents.list.filter((a) => a.id !== args.id);
            return agentStatus();
          case "agent_project":
            agents.project = args.id;
            return null;
          case "agent_forget_project":
            agents.forgotten.push(args.id);
            return null;
          case "agent_reply":
            agents.replies.push(args);
            return null;
          default:
            return agentStatus();
        }
      };
      /** Rust entrega a la ventana una petición ya autorizada. */
      w.__agentRequest = (payload: unknown) => callbacks[listeners.get("agent-request")!]?.({ event: "agent-request", id: 1, payload });

      const callbacks: ((e: unknown) => void)[] = [];
      const listeners = new Map<string, number>();
      /** El sistema entrega archivos con la app ya abierta. */
      w.__openFromSystem = (paths: string[]) => {
        (w.__opens ??= []).push(...paths);
        callbacks[listeners.get("open-files")!]?.({ event: "open-files", payload: null });
      };
      const insideRoot = (p: string) => folders.some((f: MockFolder) => p === f.path || p.startsWith(f.path + "/"));
      // Envíos por trozos de la tablet (simula src-tauri/src/ipc_body.rs).
      const staged = new Map<string, number[]>();
      let stagedN = 0;
      const invoke = async (cmd: string, args: any, opts?: { headers?: Record<string, string> }) => {
        w.__fs.calls.push(cmd);
        if (cmd === "stage_begin") {
          staged.set(`a${++stagedN}`, []);
          return `a${stagedN}`;
        }
        if (cmd === "stage_chunk") {
          const to = staged.get(args.id);
          if (!to || to.length !== args.offset) throw "Los datos llegaron incompletos o dañados. Inténtalo de nuevo.";
          for (const c of atob(args.data)) to.push(c.charCodeAt(0));
          return null;
        }
        if (cmd === "stage_drop") {
          staged.delete(args.id);
          return null;
        }
        const stagedId = opts?.headers?.["x-staged"];
        if (stagedId) {
          const bytes = staged.get(stagedId);
          if (!bytes || bytes.length !== Number(opts!.headers!["x-staged-size"])) throw "Los datos llegaron incompletos o dañados.";
          staged.delete(stagedId);
          args = new Uint8Array(bytes);
        }
        // Como en Android: ningún archivo llega de golpe en el cuerpo (cerraría la app con uno grande).
        else if (args instanceof Uint8Array && args.length && /Android/i.test(navigator.userAgent))
          throw `la tablet debe mandar «${cmd}» por trozos`;
        if (/^(accounts_|account_|remote_)/.test(cmd)) return remoteCmd(cmd, args, opts?.headers ?? {});
        if (cmd.startsWith("publish_")) return publishCmd(cmd, args);
        if (cmd.startsWith("agent_")) return agentCmd(cmd, args);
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
          // Objetos inteligentes vinculados (simula src-tauri/src/links.rs): solo rutas registradas con el selector.
          case "link_register": {
            if (!/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(args.path))
              throw "Solo se pueden vincular imágenes (PNG, JPG, WebP, GIF, BMP, AVIF).";
            if (!files.has(args.path)) throw "El archivo no existe.";
            (w.__links ??= new Set()).add(args.path);
            return stat(args.path);
          }
          case "link_stat":
            if (!(w.__links ??= new Set()).has(args.path)) throw "Ese archivo no está vinculado. Vuelve a elegirlo con el selector.";
            return stat(args.path);
          case "link_read": {
            if (!(w.__links ??= new Set()).has(args.path)) throw "Ese archivo no está vinculado. Vuelve a elegirlo con el selector.";
            const f = files.get(args.path);
            if (!f) throw "El archivo vinculado ya no existe.";
            return f.bytes.slice().buffer;
          }
          case "figma_token_set":
            w.__figma.token = args.token;
            return null;
          case "figma_token_has":
            return !!w.__figma.token;
          case "figma_token_clear":
            w.__figma.token = "";
            return null;
          case "figma_get":
            w.__figma.calls.push(args.what + ":" + args.fileKey);
            while (w.__figma.hold) await new Promise((r) => setTimeout(r, 20));
            if (w.__figma.status !== 200) return { status: w.__figma.status, retry_after: w.__figma.retry, body: "" };
            return {
              status: 200,
              retry_after: null,
              body: JSON.stringify(args.what === "file" ? w.__figma.file : { meta: { images: w.__figma.images } }),
            };
          case "figma_image":
            w.__figma.calls.push("image:" + args.url);
            return { mime: "image/png", data: w.__figma.png };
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
          // Voz a texto (simula src-tauri/src/speech.rs). `__speech.hold` deja el trabajo en espera.
          case "speech_models":
            return Object.entries({ base: 60, small: 190, turbo: 574 }).map(([id, n]) => ({
              id,
              bytes: n * 1_000_000,
              downloaded: speech.have.has(id),
            }));
          case "speech_download":
            speech.stop = false;
            args.progress.onmessage(20_000_000);
            while (speech.hold) await new Promise((r) => setTimeout(r, 20));
            if (speech.stop) throw "cancelado";
            speech.have.add(args.id);
            return null;
          case "speech_delete":
            speech.have.delete(args.id);
            return null;
          case "speech_cancel":
            speech.stop = true;
            speech.hold = false;
            return null;
          case "speech_release":
            return null;
          case "speech_transcribe": {
            const h = opts?.headers ?? {};
            const audio = new Float32Array(args.buffer, args.byteOffset, args.byteLength / 4);
            speech.calls.push({
              model: h["x-model"],
              language: h["x-lang"],
              samples: audio.length,
              peak: audio.reduce((m, x) => Math.max(m, Math.abs(x)), 0),
            });
            while (speech.hold) await new Promise((r) => setTimeout(r, 20));
            if (speech.stop && h["x-first"] !== "1") throw "cancelado";
            return { language: "es", words: speech.words[speech.calls.length - 1] ?? [] };
          }
          case "system_fonts":
            return ["Zapfino Test Sans", "Ábaco Display"];
          // Archivos que entrega el sistema (simula src-tauri/src/opener.rs): `__opens` es la cola pendiente.
          case "take_pending_opens":
            return (w.__opens ??= []).splice(0);
          // Tableta gráfica por red (simula src-tauri/src/pen_net.rs).
          case "pen_net_listen":
            return { port: 50123, code: "482913", addrs: ["192.168.1.20:50123"] };
          case "pen_net_connect":
            if (args.code !== "482913") throw "El código no coincide. Copia el que muestra el otro equipo.";
            return null;
          case "pen_net_send":
          case "pen_net_stop":
            return null;
          case "plugin:event|listen":
            listeners.set(args.event, args.handler);
            return 1;
          case "plugin:event|unlisten":
            return null;
          case "plugin:dialog|save":
            return saveQueue.shift() ?? null;
          case "plugin:dialog|open":
            return openQueue.shift() ?? null;
          case "plugin:fs|read_file": {
            const f = files.get(args.path);
            if (!f) throw "El archivo ya no existe.";
            return f.bytes.slice().buffer;
          }
          // Guardar en la tablet (simula src-tauri/src/content.rs; sus fallos se prueban en Rust). `failWrite` lo corta.
          case "font_file": {
            const bytes = w.__fs.fonts.get(`${args.family}|${args.bold ? 1 : 0}|${args.italic ? 1 : 0}`);
            if (!bytes) throw "tipografía no encontrada";
            const out = new Uint8Array(4 + bytes.length); // 4 bytes: número de cara
            out.set(bytes, 4);
            return out.buffer;
          }
          case "content_write": {
            if (w.__fs.failWrite) throw "No se pudo guardar: se cortó. El archivo anterior se conservó.";
            put(decodeURIComponent(opts?.headers?.["x-uri"] ?? ""), new Uint8Array(args));
            return null;
          }
          case "plugin:path|basename":
            return names.get(args.path) ?? (files.has(args.path) ? "Proyecto.estudio" : nameOf(args.path));
          default:
            throw `comando no simulado: ${cmd}`;
        }
      };
      w.__TAURI_INTERNALS__ = {
        invoke,
        transformCallback: (cb: (e: unknown) => void) => callbacks.push(cb) - 1,
        convertFileSrc: (p: string) => p,
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
      };
      w.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
    },
    { folders, seedDirs, aiPng, remote },
  );
}

export const ICLOUD: MockFolder = { id: "icloud-0", provider: "icloud", label: "iCloud Drive", path: "/nube/iCloud" };
export const DROPBOX: MockFolder = { id: "dropbox-0", provider: "dropbox", label: "Dropbox", path: "/nube/Dropbox" };
