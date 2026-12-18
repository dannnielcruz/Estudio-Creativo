// Videos cortos de "Tinta y luz": (1) switch de espacio, (2) hover/press en botones, herramientas, capas y línea de tiempo.
// Uso (con `pnpm dev` corriendo):  PW_CHROMIUM=/ruta/chromium node tools/design/videos.mjs <carpeta-salida>
import { chromium } from "@playwright/test";
import { mkdirSync, renameSync, rmSync } from "node:fs";

const out = process.argv[2] ?? "videos";
mkdirSync(out, { recursive: true });
const BASE = "http://127.0.0.1:1420/";
const DOC = "/@fs" + new URL("../../packages/document/src/index.ts", import.meta.url).pathname;
const theme = process.argv[3] ?? "light";

// Cursor visible en la grabación (Playwright no lo dibuja)
const CURSOR = `(() => { const c = document.createElement("div"); c.style.cssText = "position:fixed;z-index:99999;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:rgba(122,92,240,.35);box-shadow:0 0 0 2px #7a5cf0;pointer-events:none;transition:scale .09s;left:-50px;top:-50px"; addEventListener("DOMContentLoaded", () => document.body.appendChild(c)); addEventListener("pointermove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; }, true); addEventListener("pointerdown", () => { c.style.scale = ".6"; }, true); addEventListener("pointerup", () => { c.style.scale = "1"; }, true); })();`;

async function session(name, fn) {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM });
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    recordVideo: { dir: `${out}/_tmp`, size: { width: 1280, height: 800 } },
  });
  await ctx.addInitScript((t) => localStorage.setItem("estudio.theme", t), theme);
  await ctx.addInitScript(CURSOR);
  const page = await ctx.newPage();
  await page.goto(BASE);
  await page.waitForFunction(() => !!window.__studio);
  await page.evaluate(async (DOC) => {
    const D = await import(/* @vite-ignore */ DOC);
    await window.__studio.useApp.getState().openDocument(D.createDocument({ width: 1600, height: 1000, name: "Campaña otoño" }), "foto");
    const s = window.__studio.useApp.getState();
    const add = (l) =>
      s.commit("Añadir " + ({ shape: "forma", text: "texto", path: "trazado" }[l.kind] ?? "capa") + " «" + (l.name ?? "") + "»", (d) =>
        D.addLayer(d, l, null),
      );
    add(D.newShapeLayer({ x: 140, y: 140, shape: "rect", width: 900, height: 620, fill: "#7a5cf0", radius: 48 }));
    add(D.newShapeLayer({ x: 760, y: 420, shape: "ellipse", width: 520, height: 520, fill: "#e0559f" }));
    add(D.newTextLayer({ x: 200, y: 260, text: "Otoño 24", fontSize: 150, color: "#ffffff", bold: true }));
  }, DOC);
  await page.waitForTimeout(800);
  await fn(page);
  const vid = page.video();
  await ctx.close();
  await browser.close();
  renameSync(await vid.path(), `${out}/${name}.webm`);
}

const glide = async (page, loc, hold = 0) => {
  const b = await loc.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 14 });
  await page.waitForTimeout(380);
  if (hold) {
    await page.mouse.down();
    await page.waitForTimeout(hold);
    await page.mouse.up();
    await page.waitForTimeout(300);
  }
};

const only = process.env.ONLY;
if (!only || only === "switch")
  await session(`switch-de-espacio-${theme}`, async (page) => {
    for (const sp of ["Vector", "Revelado", "Video", "Motion", "UI / Web", "Marca", "Foto"]) {
      await glide(page, page.locator("nav.switcher button.ws-tab", { hasText: sp }), 120);
      await page.waitForTimeout(900);
    }
  });

if (!only || only === "hover")
  await session(`hover-y-press-${theme}`, async (page) => {
    const tools = page.locator(".toolbar .tool:not(.tiny)");
    for (let i = 0; i < 5; i++) await glide(page, tools.nth(i), i % 2 ? 260 : 0);
    await glide(page, tools.nth(2), 300); // pincel: aparecen las opciones flotantes
    const sliders = page.locator(".optionsbar input[type=range]");
    if (await sliders.count()) {
      const b = await sliders.first().boundingBox();
      await page.mouse.move(b.x + 30, b.y + b.height / 2, { steps: 10 });
      await page.mouse.down();
      await page.mouse.move(b.x + 90, b.y + b.height / 2, { steps: 12 });
      await page.waitForTimeout(500);
      await page.mouse.up();
    }
    const layers = page.locator(".layers li");
    for (let i = 0; i < Math.min(3, await layers.count()); i++) await glide(page, layers.nth(i), 200);
    await glide(page, page.getByRole("button", { name: "Guardar", exact: true }), 0);
    await glide(page, page.getByRole("button", { name: "Exportar" }), 0);
    await page.getByRole("button", { name: "Exportar" }).click();
    await page.waitForTimeout(700);
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(500);
    await page.keyboard.press("Escape");
    await glide(page, page.getByRole("button", { name: "Deshacer" }), 0);
    await page.waitForTimeout(700);
    await glide(page, page.locator(".side-toggle").first(), 200);
    await page.waitForTimeout(500);
    await glide(page, page.locator(".side-toggle").first(), 200);
    // Línea de tiempo (Video)
    await page.locator("nav.switcher button.ws-tab", { hasText: "Video" }).click();
    await page.waitForTimeout(900);
    await page.locator('[data-testid="tab-titles"]').click();
    await page.locator('[data-testid="title-preset"]').first().click();
    await page.waitForTimeout(500);
    await glide(page, page.locator(".clip").first(), 250);
    for (const n of ["Cortar", "Borrar", "Duplicar"])
      await glide(page, page.getByRole("button", { name: new RegExp(`^${n}`) }).first(), n === "Cortar" ? 260 : 0);
    await glide(page, page.locator(".tl-head button").first(), 200);
    await page.waitForTimeout(500);
  });

// Colapso del panel derecho y modo enfoque: el botón «+ Imagen» y las islas deslizan con --t-panel
if (!only || only === "colapso")
  await session(`colapso-y-enfoque-${theme}`, async (page) => {
    await page.waitForTimeout(600);
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press("Control+.");
      await page.waitForTimeout(900);
      await page.keyboard.press("Control+.");
      await page.waitForTimeout(900);
    }
    await page.keyboard.press("Control+\\");
    await page.waitForTimeout(1100);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(1100);
  });
