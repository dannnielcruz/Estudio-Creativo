// Videos cortos de los gestos en tablet: inercia, cajón que sigue al dedo, menú desde el dedo y cápsula arrastrable.
// Uso (con `pnpm dev` corriendo):  PW_CHROMIUM=/ruta/chromium node tools/design/videos-gestos.mjs <carpeta-salida>
import { chromium } from "@playwright/test";
import { mkdirSync, renameSync, rmSync } from "node:fs";

const out = process.argv[2] ?? "videos";
mkdirSync(out, { recursive: true });
const DOC = "/@fs" + new URL("../../packages/document/src/index.ts", import.meta.url).pathname;

async function record(theme) {
  const size = { width: 1280, height: 800 };
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM });
  const ctx = await browser.newContext({ viewport: size, hasTouch: true, recordVideo: { dir: `${out}/_tmp`, size } });
  await ctx.addInitScript((t) => localStorage.setItem("estudio.theme", t), theme);
  const page = await ctx.newPage();
  await page.goto("http://127.0.0.1:1420/?tablet=1");
  await page.waitForFunction(() => !!window.__studio);
  const wait = (ms = 900) => page.waitForTimeout(ms);
  await page.evaluate(async (DOC) => {
    const D = await import(/* @vite-ignore */ DOC);
    const st = window.__studio.useApp.getState();
    await st.openDocument(D.createDocument({ width: 1600, height: 1000, name: "Campaña otoño" }), "foto");
    for (const [name, fill, x] of [
      ["Fondo", "#7a5cf0", 160],
      ["Sol", "#e0559f", 520],
      ["Marco", "#2eaac4", 880],
    ])
      window.__studio.useApp
        .getState()
        .commit("Añadir " + name, (d) =>
          D.addLayer(d, D.newShapeLayer({ name, x, y: 280, shape: "rect", width: 520, height: 420, fill, radius: 60 }), null),
        );
  }, DOC);
  await wait(1200);

  const cdp = await ctx.newCDPSession(page);
  const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  // Un punto rojo marca el dedo, que el video no muestra.
  await page.evaluate(() => {
    const dot = document.createElement("div");
    dot.style.cssText =
      "position:fixed;z-index:9999;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:999px;background:rgb(255 70 70/.55);pointer-events:none;opacity:0;left:0;top:0";
    document.body.append(dot);
    const at = (e) => {
      const t = e.touches[0];
      dot.style.opacity = t ? "1" : "0";
      if (t) Object.assign(dot.style, { left: t.clientX + "px", top: t.clientY + "px" });
    };
    for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"]) window.addEventListener(type, at, true);
  });
  const swipe = async (x0, y0, x1, y1, steps = 10, pause = 16) => {
    await touch("touchStart", x0, y0);
    for (let i = 1; i <= steps; i++) {
      await touch("touchMove", x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
      await wait(pause);
    }
    await touch("touchEnd");
  };
  // Inercia: dos lanzamientos.
  await swipe(400, 420, 640, 420, 8);
  await wait(1800);
  await swipe(760, 420, 520, 420, 8);
  await wait(1800);
  // Cajón: se abre desde el borde, se asoma sin soltarlo del todo y se cierra con impulso.
  await swipe(1274, 300, 1080, 300, 16, 30);
  await wait(1200);
  const panel = await page.locator(".ws-body .sidepanel:not(.narrow)").first().boundingBox();
  const y = panel.y + 12;
  await swipe(panel.x + 20, y, panel.x + 90, y, 16, 40);
  await wait(1000);
  await swipe(panel.x + 20, y, panel.x + panel.width, y, 8);
  await wait(1200);
  // Menú que crece desde el dedo.
  await touch("touchStart", 620, 400);
  await wait(800);
  await touch("touchEnd");
  await wait(1200);
  await swipe(200, 200, 201, 200, 1);
  await wait();
  // Cápsula: aparece y se descarta hacia abajo.
  await page.evaluate(() => window.__studio.useApp.getState().toast("Proyecto guardado"));
  await wait(1000);
  const t = await page.locator(".toast:not([data-ghost])").boundingBox();
  await swipe(t.x + t.width / 2, t.y + 10, t.x + t.width / 2, t.y + 90, 14, 30);
  await wait(1500);

  // Pellizco pasado el máximo: resiste y vuelve.
  await page.evaluate(() => window.__studio.useApp.getState().setView({ zoom: 24, fitted: false }));
  await wait();
  const pinch = (type, d) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints:
        type === "touchEnd"
          ? []
          : [
              { x: 640 - d, y: 400, id: 1 },
              { x: 640 + d, y: 400, id: 2 },
            ],
    });
  await pinch("touchStart", 40);
  for (let i = 1; i <= 24; i++) {
    await pinch("touchMove", 40 + i * 10);
    await wait(30);
  }
  await wait(500);
  await pinch("touchEnd", 0);
  await wait(1200);
  // Avance de una tarea larga dentro de la cápsula.
  for (let i = 0; i <= 8; i++) {
    await page.evaluate(async (i) => (await import("/src/content/contentStore.ts")).useContent.setState({ busy: `Exportando ${i}/8` }), i);
    await wait(250);
  }
  await wait(700);
  await page.evaluate(async () => (await import("/src/content/contentStore.ts")).useContent.setState({ busy: null }));
  await wait();

  const video = page.video();
  await ctx.close();
  await browser.close();
  renameSync(await video.path(), `${out}/gestos-tablet-${theme === "light" ? "claro" : "oscuro"}.webm`);
}

for (const theme of ["light", "dark"]) await record(theme);
rmSync(`${out}/_tmp`, { recursive: true, force: true });
