import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, DOC } from "./helpers";

/* La obra vive en su propia caja (el visor): a los extremos y con zoom no sale de ella,
   y ni las barras superiores ni las herramientas ni los paneles la tapan. */

const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-X910) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36";
const EQUIPOS = [
  { nombre: "escritorio", query: "/", viewport: { width: 1400, height: 900 }, hasTouch: false, userAgent: undefined },
  { nombre: "tablet horizontal", query: "/?tablet=1", viewport: { width: 1280, height: 800 }, hasTouch: true, userAgent: ANDROID },
  { nombre: "tablet vertical", query: "/?tablet=1", viewport: { width: 800, height: 1280 }, hasTouch: true, userAgent: ANDROID },
  { nombre: "DeX", query: "/", viewport: { width: 1920, height: 1080 }, hasTouch: false, userAgent: ANDROID },
];

const magenta = (page: Page) =>
  page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const st = (window as any).__studio.useApp.getState();
    const l = D.newShapeLayer({ x: 0, y: 0, shape: "rect" });
    Object.assign(l, { width: st.doc.width, height: st.doc.height, fill: "#ff00ff", stroke: null, strokeWidth: 0 });
    st.commit("Forma", (d: any) => D.addLayer(d, l, null));
    (window as any).__studio.useVector.getState().setSel([]);
  }, DOC);

/** Centra la obra en (fx, fy) de la caja (0 a 1); con `k` = 1 la cubre. */
const place = (page: Page, fx: number, fy: number, k: number) =>
  page.evaluate(
    ([fx, fy, k]) => {
      const st = (window as any).__studio.useApp.getState();
      const d = st.doc;
      const v = document.querySelector(".ws .viewport")!.getBoundingClientRect();
      const zoom = Math.max(v.width / d.width, v.height / d.height) * k!;
      st.setView({ zoom, rot: 0, fitted: false, panX: v.width * fx! - (d.width * zoom) / 2, panY: v.height * fy! - (d.height * zoom) / 2 });
    },
    [fx, fy, k],
  );

/** Píxeles magenta puros fuera y dentro de la caja. */
async function count(page: Page) {
  await page.waitForTimeout(120);
  const png = (await page.screenshot({ scale: "css", animations: "disabled" })).toString("base64");
  return page.evaluate(async (png) => {
    const img = await createImageBitmap(await (await fetch("data:image/png;base64," + png)).blob());
    const c = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
    c.drawImage(img, 0, 0);
    const px = c.getImageData(0, 0, img.width, img.height).data;
    const v = document.querySelector(".ws .viewport")!.getBoundingClientRect();
    // Las miniaturas y muestras de color de los paneles repiten los colores de la obra: no cuentan.
    const panels = [...document.querySelectorAll(".ws .sidepanel")].map((n) => n.getBoundingClientRect());
    const box: number[][] = [];
    let out = 0;
    let inn = 0;
    for (let y = 0; y < img.height; y++)
      for (let x = 0; x < img.width; x++) {
        const i = (y * img.width + x) * 4;
        if (!(px[i]! > 225 && px[i + 1]! < 40 && px[i + 2]! > 225)) continue;
        if (x >= Math.floor(v.left) && x < Math.ceil(v.right) && y >= Math.floor(v.top) && y < Math.ceil(v.bottom)) inn++;
        else if (!panels.some((t) => x >= t.left - 1 && x <= t.right + 1 && y >= t.top - 1 && y <= t.bottom + 1)) {
          out++;
          box.push([x, y]);
        }
      }
    const xs = box.map((b) => b[0]!);
    const ys = box.map((b) => b[1]!);
    return { out, inn, where: out ? [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].join(" ") : "" };
  }, png);
}

/** Barras y paneles que tocan la caja. */
const covering = (page: Page) =>
  page.evaluate(() => {
    const v = document.querySelector(".ws .viewport")!.getBoundingClientRect();
    // En la tablet en vertical las herramientas y sus opciones flotan dentro del espacio de trabajo (30-12-2026).
    const floating = document.querySelector(".app[data-sheet]") ? "" : ", .ws .optionsbar, .ws .toolbar";
    const sel = "header.topbar, .doc-tabs, .photo-menus, .ws .sidepanel" + floating;
    return [...document.querySelectorAll<HTMLElement>(sel)]
      .filter((n) => {
        if (getComputedStyle(n).visibility === "hidden") return false;
        const r = n.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.left < v.right - 1 && r.right > v.left + 1 && r.top < v.bottom - 1 && r.bottom > v.top + 1;
      })
      .map((n) => n.className);
  });

for (const e of EQUIPOS)
  for (const modo of ["Foto", "Vector"])
    test(`recorte: ${modo} en ${e.nombre}, a los cuatro extremos y con zoom`, async ({ browser }) => {
      const ctx = await browser.newContext({
        viewport: e.viewport,
        hasTouch: e.hasTouch,
        ...(e.userAgent ? { userAgent: e.userAgent } : {}),
      });
      const page = await ctx.newPage();
      if (e.query !== "/") await page.addInitScript((q) => history.replaceState(null, "", q), e.query);
      const errors = await boot(page);
      await createFromHome(page, modo);
      await page.waitForTimeout(500);
      await magenta(page);
      expect(await covering(page), "ninguna barra ni panel tapa la caja").toEqual([]);
      for (const [donde, fx, fy, k] of [
        ["izquierda", 0, 0.5, 1],
        ["derecha", 1, 0.5, 1],
        ["arriba", 0.5, 0, 1],
        ["abajo", 0.5, 1, 1],
        ["zoom", 0.5, 0.5, 6],
      ] as const) {
        await place(page, fx, fy, k);
        await expect.poll(async () => (await count(page)).inn, { message: donde }).toBeGreaterThan(500);
        const r = await count(page);
        expect(r.where, `${donde}: nada fuera de la caja`).toBe("");
      }
      expect(errors).toEqual([]);
      await ctx.close();
    });
