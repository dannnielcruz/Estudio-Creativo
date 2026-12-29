import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, DOC } from "./helpers";

/* La obra se recorta en el espacio de trabajo: pasa bajo las barras de dentro y nunca llega
   a la barra superior, las pestañas, la barra de menús ni el fondo. */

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

/** Centra la obra en (fx, fy) del visor (0 a 1); con `k` = 1 cubre el espacio de trabajo. */
const place = (page: Page, fx: number, fy: number, k: number) =>
  page.evaluate(
    ([fx, fy, k]) => {
      const st = (window as any).__studio.useApp.getState();
      const d = st.doc;
      const a = document.querySelector(".workarea")!.getBoundingClientRect();
      const v = document.querySelector(".workarea .viewport")!.getBoundingClientRect();
      const zoom = Math.max(a.width / d.width, a.height / d.height) * k!;
      st.setView({ zoom, rot: 0, fitted: false, panX: v.width * fx! - (d.width * zoom) / 2, panY: v.height * fy! - (d.height * zoom) / 2 });
    },
    [fx, fy, k],
  );

/** Píxeles magenta puros fuera y dentro del espacio de trabajo, y dentro pero fuera del visor. */
async function count(page: Page) {
  await page.waitForTimeout(120);
  const png = (await page.screenshot({ scale: "css", animations: "disabled" })).toString("base64");
  return page.evaluate(async (png) => {
    const img = await createImageBitmap(await (await fetch("data:image/png;base64," + png)).blob());
    const c = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
    c.drawImage(img, 0, 0);
    const px = c.getImageData(0, 0, img.width, img.height).data;
    const a = document.querySelector(".workarea")!.getBoundingClientRect();
    const v = document.querySelector(".workarea .viewport")!.getBoundingClientRect();
    const inside = (r: DOMRect, x: number, y: number) =>
      x >= Math.floor(r.left) && x < Math.ceil(r.right) && y >= Math.floor(r.top) && y < Math.ceil(r.bottom);
    let out = 0,
      inn = 0,
      under = 0;
    for (let y = 0; y < img.height; y++)
      for (let x = 0; x < img.width; x++) {
        const i = (y * img.width + x) * 4;
        if (!(px[i]! > 225 && px[i + 1]! < 40 && px[i + 2]! > 225)) continue;
        if (!inside(a, x, y)) out++;
        else if (inside(v, x, y)) inn++;
        else under++;
      }
    return { out, inn, under };
  }, png);
}

for (const e of EQUIPOS)
  for (const modo of ["Foto", "Vector"])
    test(`recorte: ${modo} en ${e.nombre}, a los cuatro extremos y con zoom`, async ({ browser }) => {
      const ctx = await browser.newContext({
        viewport: e.viewport,
        hasTouch: e.hasTouch,
        ...(e.userAgent ? { userAgent: e.userAgent } : {}),
      });
      await ctx.addInitScript(() => localStorage.setItem("estudio.appearance.v1", JSON.stringify({ glass: "always" })));
      const page = await ctx.newPage();
      if (e.query !== "/") await page.addInitScript((q) => history.replaceState(null, "", q), e.query);
      const errors = await boot(page);
      await createFromHome(page, modo);
      await page.waitForTimeout(500);
      await magenta(page);
      // El recuadro empieza bajo la barra de menús.
      const top = await page.evaluate(() => ({
        area: document.querySelector(".workarea")!.getBoundingClientRect().top,
        arriba: Math.max(
          ...[...document.querySelectorAll("header.topbar, .doc-tabs, .photo-menus")].map((n) => n.getBoundingClientRect().bottom),
        ),
      }));
      expect(top.area).toBeGreaterThanOrEqual(top.arriba);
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
        expect(r.out, `${donde}: nada fuera del espacio de trabajo`).toBe(0);
        if (k > 1) expect(r.under, "pasa por debajo de las barras de dentro").toBeGreaterThan(200);
      }
      expect(errors).toEqual([]);
      await ctx.close();
    });
