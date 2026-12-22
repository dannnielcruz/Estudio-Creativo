// Videos cortos del movimiento de controles, menús y buscador, en claro, oscuro, escritorio y tablet.
// Uso (con `pnpm dev` corriendo):  PW_CHROMIUM=/ruta/chromium node tools/design/videos-movimiento.mjs <carpeta-salida>
import { chromium } from "@playwright/test";
import { mkdirSync, renameSync, rmSync } from "node:fs";

const out = process.argv[2] ?? "videos";
mkdirSync(out, { recursive: true });
const DOC = "/@fs" + new URL("../../packages/document/src/index.ts", import.meta.url).pathname;

// Marca visible del puntero o del dedo (Playwright no lo dibuja en la grabación).
const CURSOR = `(() => { const c = document.createElement("div"); c.style.cssText = "position:fixed;z-index:99999;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:rgba(122,92,240,.35);box-shadow:0 0 0 2px #7a5cf0;pointer-events:none;left:-50px;top:-50px"; addEventListener("DOMContentLoaded", () => document.body.appendChild(c)); addEventListener("pointermove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; }, true); addEventListener("pointerdown", () => { c.style.scale = ".6"; }, true); addEventListener("pointerup", () => { c.style.scale = "1"; }, true); })();`;

async function record(theme, device) {
  const tablet = device === "tablet";
  const size = tablet ? { width: 1480, height: 924 } : { width: 1280, height: 800 };
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM });
  const ctx = await browser.newContext({ viewport: size, hasTouch: tablet, recordVideo: { dir: `${out}/_tmp`, size } });
  await ctx.addInitScript((t) => localStorage.setItem("estudio.theme", t), theme);
  await ctx.addInitScript(CURSOR);
  const page = await ctx.newPage();
  await page.goto("http://127.0.0.1:1420/" + (tablet ? "?tablet=1" : ""));
  await page.waitForFunction(() => !!window.__studio);
  await page.evaluate(async (DOC) => {
    const D = await import(/* @vite-ignore */ DOC);
    await window.__studio.useApp.getState().openDocument(D.createDocument({ width: 1600, height: 1000, name: "Campaña otoño" }), "foto");
  }, DOC);
  await page.waitForTimeout(900);

  const press = async (loc, wait = 700) => {
    if (!(await loc.isVisible())) return console.warn("no visible:", String(loc));
    const b = await loc.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
    await page.mouse.down();
    await page.waitForTimeout(140);
    await page.mouse.up();
    await page.waitForTimeout(wait);
  };
  const tab = (name) => page.locator("nav.switcher button.ws-tab", { hasText: name }).first();
  const byWs = (id) => page.locator(`nav.switcher button[data-ws="${id}"]`);

  // Rail: cambios seguidos, con uno a medio camino.
  for (const id of ["vector", "revelado"]) await press(byWs(id));
  await press(byWs("ui"), 60);
  await press(byWs("foto"), 900);
  // Apariencia: el popover nace del botón; interruptores.
  await press(page.getByTestId("appearance-open"), 800);
  await press(page.getByTestId("sounds-toggle"), 600);
  await press(page.getByTestId("sounds-toggle"), 600);
  await press(page.getByTestId("appearance-open"), 700);
  // Buscador: sale del botón, crece con los resultados y regresa.
  const search = page.getByTestId("search-open");
  if (await search.isVisible()) await press(search, 700);
  else await page.keyboard.press("Control+k").then(() => page.waitForTimeout(700));
  await page.keyboard.type("expor", { delay: 140 });
  await page.waitForTimeout(700);
  for (let i = 0; i < 5; i++) await page.keyboard.press("Backspace").then(() => page.waitForTimeout(120));
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(800);
  // Menú de exportar: abre, cierra, y exporta (palomita en el aviso).
  const exportar = page
    .locator("header.topbar .tb-file.tb-wrap .menu > button, header.topbar [data-testid=menu-open]")
    .locator("visible=true")
    .first();
  await press(exportar, 800);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);
  await page.evaluate(() => window.__studio.useApp.getState().toast("Exportado como PNG"));
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__studio.useApp.getState().toast("No se pudo exportar.", "error"));
  await page.waitForTimeout(1400);
  await page.waitForTimeout(2600); // que se retiren los avisos: tapan el rail en la tablet
  if (await tab("Video").isVisible()) {
    await press(tab("Video"), 900);
    await press(page.getByTestId("play"), 700);
    await press(page.getByTestId("play"), 700);
  }

  const video = page.video();
  await ctx.close();
  await browser.close();
  renameSync(await video.path(), `${out}/controles-${device}-${theme === "light" ? "claro" : "oscuro"}.webm`);
}

for (const device of ["escritorio", "tablet"]) for (const theme of ["light", "dark"]) await record(theme, device);
rmSync(`${out}/_tmp`, { recursive: true, force: true });
