import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const st = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    return { fg: s.fg, bg: s.bg, w: s.doc.width, h: s.doc.height, layers: s.doc.layers.length, active: s.activeLayerId };
  });
const setTool = (page: Page, tool: string) => page.evaluate((t) => (window as any).__studio.useApp.getState().setTool(t), tool);
const setColors = (page: Page, c: { fg?: string; bg?: string }) =>
  page.evaluate((c) => (window as any).__studio.useApp.getState().setColors(c), c);
const rect = () => {
  const b = document.querySelector("canvas")!.getBoundingClientRect();
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};

/** Píxel RGBA (fracciones 0..1) del bitmap de la capa activa. */
const px = (page: Page, fx: number, fy: number) =>
  page.evaluate(
    ([fx, fy]) => {
      const s = (window as any).__studio.useApp.getState();
      const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
      const bmp = (window as any).__studio.getBitmap(l.assetId);
      if (!bmp) return [-1, -1, -1, -1];
      return Array.from(bmp.getContext("2d").getImageData(Math.floor(bmp.width * fx), Math.floor(bmp.height * fy), 1, 1).data) as number[];
    },
    [fx, fy],
  );

async function click(page: Page, fx: number, fy: number, alt = false) {
  const r = await page.evaluate(rect);
  if (alt) await page.keyboard.down("Alt");
  await page.mouse.click(r.x + r.w * fx, r.y + r.h * fy);
  if (alt) await page.keyboard.up("Alt");
}
async function drag(page: Page, x0: number, y0: number, x1: number, y1: number) {
  const r = await page.evaluate(rect);
  await page.mouse.move(r.x + r.w * x0, r.y + r.h * y0);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(r.x + r.w * (x0 + ((x1 - x0) * i) / 6), r.y + r.h * (y0 + ((y1 - y0) * i) / 6));
  await page.mouse.up();
}
const menu = async (page: Page, id: string) => {
  await page.getByTestId("image-menu").click();
  await page.getByTestId(id).click();
};

test.describe("Foto: herramientas básicas", () => {
  test("bote, cuentagotas y degradado", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.evaluate(() => (window as any).__studio.useApp.getState().addPaintLayer());
    await setColors(page, { fg: "#ff0000", bg: "#0000ff" });

    // Bote: una capa vacía se rellena entera.
    await setTool(page, "bucket");
    await click(page, 0.5, 0.5);
    expect(await px(page, 0.1, 0.1)).toEqual([255, 0, 0, 255]);
    expect(await px(page, 0.9, 0.9)).toEqual([255, 0, 0, 255]);

    // Cuentagotas: toma el rojo visible como principal y, con Alt, el de fondo.
    await setColors(page, { fg: "#00ff00", bg: "#00ff00" });
    await setTool(page, "eyedropper");
    await click(page, 0.3, 0.3);
    expect((await st(page)).fg).toBe("#ff0000");
    await click(page, 0.6, 0.6, true);
    expect((await st(page)).bg).toBe("#ff0000");

    // Degradado lineal de izquierda a derecha: rojo → azul.
    await setColors(page, { fg: "#ff0000", bg: "#0000ff" });
    await setTool(page, "gradient");
    await drag(page, 0.1, 0.5, 0.9, 0.5);
    const left = await px(page, 0.12, 0.5),
      right = await px(page, 0.88, 0.5),
      mid = await px(page, 0.5, 0.5);
    expect(left[0]).toBeGreaterThan(200);
    expect(left[2]).toBeLessThan(60);
    expect(right[2]).toBeGreaterThan(200);
    expect(right[0]).toBeLessThan(60);
    expect(mid[0]).toBeGreaterThan(80);
    expect(mid[2]).toBeGreaterThan(80);

    // Deshacer revierte el degradado.
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect(await px(page, 0.88, 0.5)).toEqual([255, 0, 0, 255]);
    expect(errors).toEqual([]);
  });

  test("el bote respeta la selección y la región contigua", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.addPaintLayer();
      s.setColors({ fg: "#00aa00" });
      s.setTool("bucket");
      const d = (window as any).__studio.useApp.getState().doc;
      s.setSelection({ x: 0, y: 0, width: d.width / 2, height: d.height });
    });
    await click(page, 0.25, 0.5);
    expect(await px(page, 0.2, 0.5)).toEqual([0, 170, 0, 255]);
    expect((await px(page, 0.8, 0.5))[3]).toBe(0);
    expect(errors).toEqual([]);
  });

  test("voltear y girar la capa", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.addPaintLayer();
      s.setColors({ fg: "#ff0000" });
      s.setTool("bucket");
      const d = s.doc;
      s.setSelection({ x: 0, y: 0, width: Math.round(d.width / 4), height: d.height });
    });
    await click(page, 0.1, 0.5);
    await page.evaluate(() => (window as any).__studio.useApp.getState().setSelection(null));
    expect((await px(page, 0.1, 0.5))[3]).toBe(255);
    await menu(page, "img-flip-h");
    expect((await px(page, 0.1, 0.5))[3]).toBe(0);
    expect(await px(page, 0.9, 0.5)).toEqual([255, 0, 0, 255]);
    // Girar 90° intercambia ancho y alto de la capa.
    const before = await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
      return [l.width, l.height];
    });
    await menu(page, "img-rot-cw");
    const after = await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
      return [l.width, l.height];
    });
    expect(after).toEqual([before[1], before[0]]);
    // La franja que estaba a la derecha ahora queda abajo.
    expect((await px(page, 0.5, 0.9))[3]).toBe(255);
    expect((await px(page, 0.5, 0.1))[3]).toBe(0);
    expect(errors).toEqual([]);
  });

  test("transformar capa con escala y ángulo", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.addPaintLayer();
      s.setTool("bucket");
    });
    await click(page, 0.5, 0.5);
    const before = await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
      return [l.width, l.height];
    });
    await menu(page, "img-transform");
    await page.getByTestId("tf-scale").fill("50");
    await page.getByTestId("tf-angle").fill("90");
    await page.getByTestId("photo-dialog-ok").click();
    const after = await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
      return [l.width, l.height];
    });
    expect(after).toEqual([Math.ceil(before[1] / 2), Math.ceil(before[0] / 2)]);
    expect(errors).toEqual([]);
  });

  test("tamaño de imagen y de lienzo", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page, "Foto");
    await page.evaluate(() => {
      const s = (window as any).__studio.useApp.getState();
      s.addPaintLayer();
    });
    const s0 = await st(page);
    await menu(page, "img-size");
    await page.getByTestId("size-w").fill(String(Math.round(s0.w / 2)));
    await page.getByTestId("photo-dialog-ok").click();
    const s1 = await st(page);
    expect(s1.w).toBe(Math.round(s0.w / 2));
    expect(Math.abs(s1.h - s0.h / 2)).toBeLessThanOrEqual(1);
    const l = await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers[0]);
    expect(Math.abs(l.width - s1.w)).toBeLessThanOrEqual(1);

    await menu(page, "img-canvas");
    await page.getByTestId("size-w").fill(String(s1.w + 100));
    await page.getByTestId("size-h").fill(String(s1.h + 50));
    await page.getByTestId("photo-dialog-ok").click();
    const s2 = await st(page);
    expect([s2.w, s2.h]).toEqual([s1.w + 100, s1.h + 50]);
    const l2 = await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers[0]);
    expect([l2.x, l2.y]).toEqual([50, 25]);
    // Deshacer vuelve al tamaño anterior.
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    expect((await st(page)).w).toBe(s1.w);
    expect(errors).toEqual([]);
  });
});
