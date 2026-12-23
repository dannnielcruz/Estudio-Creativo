// Video corto del buscador que sale de su botón (escritorio y tablet, claro y oscuro).
// Uso (con `pnpm dev` corriendo):  PW_CHROMIUM=/ruta/chromium node tools/design/video-buscador.mjs <carpeta-salida>
import { chromium } from "@playwright/test";
import { mkdirSync, renameSync, rmSync } from "node:fs";

const out = process.argv[2] ?? "videos";
mkdirSync(out, { recursive: true });
const DOC = "/@fs" + new URL("../../packages/document/src/index.ts", import.meta.url).pathname;

for (const [device, size] of [
  ["escritorio", { width: 1280, height: 800 }],
  ["tablet", { width: 1480, height: 924 }],
]) {
  for (const theme of ["light", "dark"]) {
    const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM });
    const ctx = await browser.newContext({ viewport: size, hasTouch: device === "tablet", recordVideo: { dir: `${out}/_tmp`, size } });
    await ctx.addInitScript((t) => localStorage.setItem("estudio.theme", t), theme);
    const page = await ctx.newPage();
    await page.goto("http://127.0.0.1:1420/" + (device === "tablet" ? "?tablet=1" : ""));
    await page.waitForFunction(() => !!window.__studio);
    await page.evaluate(async (DOC) => {
      const D = await import(/* @vite-ignore */ DOC);
      await window.__studio.useApp.getState().openDocument(D.createDocument({ width: 1600, height: 1000, name: "Campaña" }), "foto");
    }, DOC);
    await page.waitForTimeout(1200);
    // Dos veces a velocidad normal y una a cámara lenta para ver el recorrido.
    for (const rate of [1, 1, 0.2]) {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Animation.enable");
      await cdp.send("Animation.setPlaybackRate", { playbackRate: rate });
      await page.getByTestId("search-open").click();
      await page.waitForTimeout(700 / rate);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(600 / rate);
    }
    const video = page.video();
    await ctx.close();
    await browser.close();
    renameSync(await video.path(), `${out}/buscador-${device}-${theme === "light" ? "claro" : "oscuro"}.webm`);
  }
}
rmSync(`${out}/_tmp`, { recursive: true, force: true });
