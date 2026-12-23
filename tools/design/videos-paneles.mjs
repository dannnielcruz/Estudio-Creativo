// Videos cortos de paneles, hojas, listas, diálogos, avisos, Escuela e ida y vuelta al Inicio.
// Uso (con `pnpm dev` corriendo):  PW_CHROMIUM=/ruta/chromium node tools/design/videos-paneles.mjs <carpeta-salida>
import { chromium } from "@playwright/test";
import { mkdirSync, renameSync, rmSync } from "node:fs";

const out = process.argv[2] ?? "videos";
mkdirSync(out, { recursive: true });
const DOC = "/@fs" + new URL("../../packages/document/src/index.ts", import.meta.url).pathname;

async function record(theme, device) {
  const tablet = device === "tablet";
  const size = tablet ? { width: 1480, height: 924 } : { width: 1280, height: 800 };
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM });
  const ctx = await browser.newContext({ viewport: size, hasTouch: tablet, recordVideo: { dir: `${out}/_tmp`, size } });
  await ctx.addInitScript((t) => localStorage.setItem("estudio.theme", t), theme);
  const page = await ctx.newPage();
  await page.goto("http://127.0.0.1:1420/" + (tablet ? "?tablet=1" : ""));
  await page.waitForFunction(() => !!window.__studio);
  const wait = (ms = 800) => page.waitForTimeout(ms);
  const click = async (loc, ms = 800) => {
    const target = loc.locator("visible=true").first();
    if (!(await target.count())) return console.warn("no visible:", String(loc));
    await target.click();
    await wait(ms);
  };
  await page.evaluate(async (DOC) => {
    const D = await import(/* @vite-ignore */ DOC);
    await window.__studio.useApp.getState().openDocument(D.createDocument({ width: 1600, height: 1000, name: "Campaña otoño" }), "foto");
  }, DOC);
  await wait(1200);
  const drawer = (side) =>
    page
      .evaluate(async (side) => (await import("/src/touch/touchStore.ts")).useTouch.getState().setDrawer(side), side)
      .then(() => wait(900));
  // El primer movimiento del ratón cierra los cajones (detecta DeX): se hace antes de abrirlos.
  await page.mouse.move(5, 5);
  if (tablet) await drawer("right");
  // Capas: aparecen y las demás hacen sitio; el historial crece.
  const add = (name, fill, x) =>
    page.evaluate(
      async ([DOC, name, fill, x]) => {
        const D = await import(/* @vite-ignore */ DOC);
        window.__studio.useApp
          .getState()
          .commit("Añadir " + name, (d) =>
            D.addLayer(d, D.newShapeLayer({ name, x, y: 200, shape: "rect", width: 520, height: 420, fill, radius: 60 }), null),
          );
      },
      [DOC, name, fill, x],
    );
  for (const [n, c, x] of [
    ["Fondo", "#7a5cf0", 160],
    ["Sol", "#e0559f", 520],
    ["Marco", "#2eaac4", 880],
  ])
    await add(n, c, x).then(() => wait(700));
  await click(page.locator(".side-toggle", { hasText: "Propiedades" }));
  await click(page.locator(".side-toggle", { hasText: "Propiedades" }));
  if (tablet) {
    await drawer(null);
    await click(page.getByTestId("menu-open"), 900);
    await click(page.locator(".menu-sheet .ms-head").nth(1), 800);
    await page.keyboard.press("Escape");
    await wait();
  } else {
    await page.keyboard.press("Control+.");
    await wait(900);
    await page.keyboard.press("Control+.");
    await wait(900);
  }
  // Avisos: una cápsula que cambia de forma.
  await page.evaluate(() => window.__studio.useApp.getState().toast("Exportado como PNG"));
  await wait(900);
  await page.evaluate(() => window.__studio.useApp.getState().toast("Exportado como PDF de 3 páginas, con los textos como texto real."));
  await wait(1400);
  // Inicio: el lienzo regresa a su miniatura y vuelve a crecer al abrirla.
  await page.evaluate(() => window.__studio.useApp.getState().goHome());
  await wait(1400);
  await click(page.getByTestId("recent-thumb"), 1400);
  await page.evaluate(() => window.__studio.useApp.getState().goHome());
  await wait(1200);
  // Diálogo y Escuela.
  await click(page.getByRole("button", { name: "Crear proyecto" }), 900);
  await page.keyboard.press("Escape");
  await wait();
  await page.evaluate(async () => (await import("/src/school/schoolStore.ts")).useSchool.getState().openCatalog());
  await wait(900);
  await click(page.locator(".school .lesson"), 900);
  await click(page.locator(".school button", { hasText: "Cursos" }), 900);
  await page.keyboard.press("Escape");
  await wait();

  const video = page.video();
  await ctx.close();
  await browser.close();
  renameSync(await video.path(), `${out}/paneles-${device}-${theme === "light" ? "claro" : "oscuro"}.webm`);
}

for (const device of ["escritorio", "tablet"]) for (const theme of ["light", "dark"]) await record(theme, device);
rmSync(`${out}/_tmp`, { recursive: true, force: true });
