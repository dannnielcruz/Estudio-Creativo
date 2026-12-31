import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome, DOC } from "./helpers";
import { installTauriMock } from "./tauri-mock";

/* Trazo de ancho variable (ADR 0132): puntos en el lienzo, perfiles, presión del lápiz y salida a SVG/PDF. */
const SHOTS = process.env.CAPTURAS;
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

const path = (page: Page) =>
  page.evaluate(() =>
    (window as any).__studio.useApp
      .getState()
      .doc.layers.filter((l: any) => l.kind === "path")
      .at(-1),
  );

/** Una recta horizontal de 400 px y 20 px de grosor, seleccionada. */
const addLine = (page: Page) =>
  page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const s = (window as any).__studio;
    const st = s.useApp.getState();
    const x = st.doc.width / 2 - 200,
      y = st.doc.height / 2;
    const layer = D.newPathLayer({ subpaths: D.linePath(400, 0), x, y, fill: null, stroke: "#111111", strokeWidth: 20 });
    st.commit("Recta", (d: any) => D.addLayer(d, layer, null));
    s.useVector.getState().setSel([layer.id]);
  }, DOC);

/** Coordenadas de pantalla de un punto de la capa. */
const screen = (page: Page, dx: number, dy: number) =>
  page.evaluate(
    ([dx, dy]) => {
      const st = (window as any).__studio.useApp.getState();
      const view = st.wsUi.vector.view,
        l = st.doc.layers.filter((x: any) => x.kind === "path").at(-1);
      const r = document.querySelector(".vector-view")!.getBoundingClientRect();
      return { x: r.left + view.panX + (l.x + dx) * view.zoom, y: r.top + view.panY + (l.y + dy) * view.zoom };
    },
    [dx, dy],
  );

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
}

test("Vector: se crean, ensanchan, mueven y borran puntos de ancho; perfiles y exportación", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Vector");
  await addLine(page);
  await page.keyboard.press("Shift+W");
  await expect(page.locator('[title^="Anchura del trazo"]').first()).toBeVisible();

  // Arrastrar desde el centro hacia fuera engrosa solo ahí.
  await drag(page, await screen(page, 200, 0), await screen(page, 200, 30));
  let l = await path(page);
  expect(l.widths).toHaveLength(3);
  expect(l.widths[1].t).toBeCloseTo(0.5, 1);
  expect(l.widths[1].l).toBeGreaterThan(3);
  expect(l.widths[1].r).toBe(l.widths[1].l);
  expect(l.widths[0]).toEqual({ t: 0, l: 1, r: 1 });
  await expect(page.getByTestId("width-handle")).toHaveCount(3);
  await shot(page, "ancho-puntos");

  // Alt cambia un solo lado.
  const side = l.widths[1].l * 10;
  await page.keyboard.down("Alt");
  await drag(page, await screen(page, 200, side), await screen(page, 200, side - 20));
  await page.keyboard.up("Alt");
  l = await path(page);
  expect(l.widths[1].l).toBeLessThan(l.widths[1].r);

  // El cuadrado mueve el punto a lo largo del trazado.
  await drag(page, await screen(page, 200, 0), await screen(page, 300, 0));
  l = await path(page);
  expect(l.widths[1].t).toBeCloseTo(0.75, 1);

  // Panel: valores exactos y guardar como perfil propio.
  await page.getByTestId("width-l").fill("5");
  await page.getByTestId("width-l").press("Enter");
  expect((await path(page)).widths[1].l).toBeCloseTo(0.5, 2);
  await page.getByTestId("width-name").fill("Mi firma");
  await page.locator('[data-act="width-save"]').click();
  await expect(page.getByTestId("width-profile").locator("option", { hasText: "Mi firma" })).toHaveCount(1);

  // Supr borra el punto, no el objeto.
  await page.keyboard.press("Delete");
  l = await path(page);
  expect(l.widths).toHaveLength(2);

  // Deshacer lo devuelve.
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  expect((await path(page)).widths).toHaveLength(3);

  await page.getByTestId("width-profile").selectOption("both");
  expect((await path(page)).widths.map((w: any) => w.l)).toEqual([0, 1, 0]);
  await page.getByTestId("width-profile").selectOption("end");
  await page.locator('[data-act="width-flip"]').click();
  expect((await path(page)).widths.map((w: any) => w.l)).toEqual([0, 1]);
  await page.getByTestId("width-profile").selectOption("uniform");
  expect((await path(page)).widths).toBeUndefined();
  await page.getByTestId("width-profile").selectOption({ label: "Mi firma" });
  expect((await path(page)).widths).toHaveLength(3);
  await shot(page, "ancho-perfil");

  const out = await page.evaluate(async (DOC) => {
    const D: any = await import(/* @vite-ignore */ DOC);
    const doc = (window as any).__studio.useApp.getState().doc;
    const pdf = await D.encodePdfVector(doc, { deflate: async (b: Uint8Array) => b, rasterize: async () => null });
    const reopened = await D.openProject((await D.writeProjectPackage(doc)).bytes);
    return { svg: D.exportSvg(doc), raster: pdf.rasterLayers, vector: pdf.vectorLayers, widths: reopened.doc.layers.at(-1).widths };
  }, DOC);
  expect(out.svg).not.toContain("stroke-width");
  expect(out.svg).toContain('fill="#111111"');
  expect(out.raster).toBe(0);
  expect(out.vector).toBeGreaterThan(0);
  expect(out.widths).toHaveLength(3);

  // Contorno de trazo conserva la forma variable como relleno.
  await page.locator('[data-act="outline-stroke"]').click();
  const shape = await path(page);
  expect(shape.stroke).toBeNull();
  expect(shape.widths).toBeUndefined();
  expect(shape.subpaths.length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

/** Trazo con eventos de S Pen (presión real), que page.mouse no sabe emitir. */
const penStroke = (page: Page) =>
  page.evaluate(async () => {
    const el = document.querySelector(".vector-view")!;
    const r = el.getBoundingClientRect();
    (el as any).setPointerCapture = () => {};
    const send = (type: string, i: number, pressure: number) =>
      el.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 7,
          pointerType: "pen",
          bubbles: true,
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          pressure,
          clientX: r.left + r.width * 0.3 + i * 5,
          clientY: r.top + r.height / 2 + Math.sin(i / 8) * 40,
        }),
      );
    send("pointerdown", 0, 0.1);
    for (let i = 1; i <= 50; i++) {
      send("pointermove", i, 0.1 + (i / 50) * 0.8);
      await new Promise((res) => requestAnimationFrame(res));
    }
    send("pointerup", 50, 0);
  });

test("Vector: la presión del S Pen se convierte en ancho y se puede apagar", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Vector");
  await page.keyboard.press("n");
  await penStroke(page);
  const l = await path(page);
  expect(l.widths.length).toBeGreaterThanOrEqual(2);
  expect(l.widths.at(-1).l).toBeGreaterThan(l.widths[0].l * 3);
  await page.getByTestId("vector-pressure").uncheck();
  await penStroke(page);
  expect((await path(page)).widths).toBeUndefined();
  expect(errors).toEqual([]);
});

test.describe("tablet vertical", () => {
  test.use({
    viewport: { width: 1048, height: 1678 },
    hasTouch: true,
    userAgent: "Mozilla/5.0 (Linux; Android 14; SM-X916B) AppleWebKit/537.36 Chrome/130 Safari/537.36",
  });
  test("la herramienta funciona con el dedo, con alto contraste y la interfaz al 130 %", async ({ page }) => {
    await installTauriMock(page, []);
    await page.addInitScript(() => localStorage.setItem("estudio.touch.v1", JSON.stringify({ fingerMode: "tool" })));
    await page.addInitScript(() => localStorage.setItem("estudio.appearance.v1", JSON.stringify({ uiScale: 1.3, highContrast: true })));
    await page.goto("/?tablet=1");
    await page.waitForFunction(() => !!(window as any).__studio);
    await createFromHome(page, "Vector");
    await addLine(page);
    await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("width"));
    const a = await screen(page, 200, 0),
      b = await screen(page, 200, 40);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, p?: { x: number; y: number }) =>
      cdp.send("Input.dispatchTouchEvent", { type: type as any, touchPoints: p ? [p] : [] });
    await touch("touchStart", a);
    for (let i = 1; i <= 8; i++) await touch("touchMove", { x: a.x, y: a.y + ((b.y - a.y) * i) / 8 });
    await touch("touchEnd");
    const l = await path(page);
    expect(l.widths).toHaveLength(3);
    expect(l.widths[1].l).toBeGreaterThan(2);
    await shot(page, "ancho-tablet-vertical");
  });
});
