// Levanta la app en modo desarrollo (Vite) y la abre en un navegador sin ventana, sin salida a internet.
import { constants, copyFileSync, rmSync } from "node:fs";
import { createServer as netServer } from "node:net";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const bridgeFile = fileURLToPath(new URL("../bridge/bridge.ts", import.meta.url));

const freePort = () =>
  new Promise((res, rej) => {
    const s = netServer().on("error", rej);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => res(port));
    });
  });

export async function startApp(sandbox) {
  const port = await freePort();
  const vite = await createServer({
    root: `${repo}apps/desktop`,
    configFile: `${repo}apps/desktop/vite.config.ts`,
    cacheDir: `${repo}node_modules/.vite-mcp`,
    logLevel: "silent", // stdout es del protocolo MCP
    server: { port, strictPort: true, host: "127.0.0.1", hmr: false, watch: null, fs: { allow: [repo] } },
    // Todo lo que la app carga bajo demanda, preparado de antemano para que no recargue a mitad de una tarea.
    optimizeDeps: {
      entries: ["index.html", bridgeFile],
      include: ["ag-psd", "mediabunny", "lcms-wasm", "@jsquash/webp", "polygon-clipping", "fflate"],
    },
  });
  let browser;
  try {
    await vite.listen();
    const origin = `http://127.0.0.1:${port}`;
    // Sin una configuración regional UTF-8, Chromium nombra «download» a los archivos con acentos.
    browser = await chromium.launch({
      executablePath: process.env.PW_CHROMIUM || undefined,
      env: { ...process.env, LANG: "C.UTF-8", LC_ALL: "C.UTF-8" },
    });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, locale: "es-MX" });
    // La interfaz de control no habla con nadie: solo con el servidor local.
    await context.route(
      (url) => url.origin !== origin && !/^(data|blob):/.test(url.protocol),
      (route) => route.abort(),
    );
    const page = await context.newPage();

    const errors = [],
      saved = [],
      pending = [];
    let target = null,
      choosing = false;
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("filechooser", () => {
      if (!choosing) errors.push("La app pidió elegir un archivo: usa las herramientas de archivos o interactuar con «archivo».");
    });
    page.on("dialog", (d) => {
      errors.push(`La app mostró un diálogo del navegador: ${d.message()}`);
      void d.dismiss();
    });
    page.on("download", (d) => {
      const want = target;
      target = null;
      pending.push(
        (async () => {
          const path = want?.path ?? sandbox.free(d.suggestedFilename());
          const tmp = await d.path();
          // Sin permiso expreso, la copia falla si el archivo apareció entretanto.
          if (want?.overwrite) rmSync(path, { force: true });
          copyFileSync(tmp, path, constants.COPYFILE_EXCL);
          saved.push(path);
        })().catch((e) => errors.push(`No se pudo guardar la descarga: ${e.message}`)),
      );
    });

    const load = async () => {
      await page.goto(origin);
      await page.locator("button.card").first().waitFor({ timeout: 90_000 });
      await page.evaluate(
        async (url) => {
          await import(/* @vite-ignore */ url);
        },
        `/@fs${bridgeFile.startsWith("/") ? "" : "/"}${bridgeFile}`,
      );
    };
    // La primera vez Vite puede optimizar dependencias y pedir una recarga.
    for (let i = 0; ; i++) {
      try {
        await load();
        break;
      } catch (e) {
        if (i >= 2) throw e;
        await page.waitForTimeout(1500);
      }
    }

    return {
      page,
      /** Llama a una función del puente (ver bridge/bridge.ts). */
      call: (name, ...args) => page.evaluate(([n, a]) => window.__mcp[n](...a), [name, args]),
      async setFiles(paths) {
        await page.evaluate(() => window.__mcp.input());
        await page.locator("#mcp-archivo").setInputFiles(paths);
      },
      /** Hace `click` y elige `file` en el selector que se abre. */
      async chooseFile(file, click) {
        choosing = true;
        try {
          const chooser = page.waitForEvent("filechooser", { timeout: 5000 });
          chooser.catch(() => {});
          await click();
          await (await chooser).setFiles(file);
        } finally {
          choosing = false;
        }
      },
      /** Ejecuta `fn` y espera la descarga que provoca, guardándola en `path`. */
      async downloadTo(path, overwrite, fn) {
        target = { path, overwrite };
        try {
          const event = page.waitForEvent("download", { timeout: 0 });
          event.catch(() => {});
          const out = await fn();
          // Algunos exportadores terminan antes de entregar el archivo; si fallan, no hay que esperar sin fin.
          let timer;
          await Promise.race([
            event,
            new Promise((_, rej) => {
              timer = setTimeout(() => rej(new Error("La app no entregó ningún archivo.")), 120_000);
            }),
          ]).finally(() => clearTimeout(timer));
          await Promise.all(pending);
          return out;
        } finally {
          target = null;
        }
      },
      /** Descargas y errores desde la última vez que se preguntó. */
      async drain() {
        await Promise.all(pending);
        pending.length = 0;
        return { archivos: saved.splice(0), errores: errors.splice(0) };
      },
      async close() {
        await browser.close();
        await vite.close();
      },
    };
  } catch (e) {
    await browser?.close();
    await vite.close();
    throw e;
  }
}
