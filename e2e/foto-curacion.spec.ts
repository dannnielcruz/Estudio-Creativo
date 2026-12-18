import { expect, test, type Page } from "@playwright/test";
import { DOC, boot, createFromHome } from "./helpers";

const rectOf = () => {
  const b = document.querySelector("canvas")!.getBoundingClientRect();
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};
const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());
const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
/** Píxel del bitmap de la capa activa (fracciones 0..1). */
const px = (page: Page, fx: number, fy: number) =>
  page.evaluate(
    ([fx, fy]) => {
      const s = (window as any).__studio.useApp.getState();
      const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
      const bmp = (window as any).__studio.getBitmap(l.assetId);
      return bmp
        ? (Array.from(bmp.getContext("2d").getImageData(Math.floor(bmp.width * fx), Math.floor(bmp.height * fy), 1, 1).data) as number[])
        : [-1, -1, -1, -1];
    },
    [fx, fy],
  );
/** Color visible en el lienzo principal. */
const seen = async (page: Page, fx: number, fy: number) => {
  await frames(page);
  await page.waitForTimeout(40);
  return page.evaluate(
    ([fx, fy]) => {
      const c = document.querySelector("canvas")!;
      return Array.from(c.getContext("2d")!.getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data) as number[];
    },
    [fx, fy],
  );
};
async function click(page: Page, fx: number, fy: number) {
  const r = await page.evaluate(rectOf);
  await page.mouse.click(r.x + r.w * fx, r.y + r.h * fy);
}
/** Mitad izquierda roja, mitad derecha azul, en una capa de pintura. */
async function twoColors(page: Page) {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setTool("bucket");
    s.setSelection({ x: 0, y: 0, width: s.doc.width / 2, height: s.doc.height });
    s.setColors({ fg: "#ff0000" });
  });
  await click(page, 0.25, 0.5);
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setSelection({ x: s.doc.width / 2, y: 0, width: s.doc.width / 2, height: s.doc.height });
    s.setColors({ fg: "#0000ff" });
  });
  await click(page, 0.75, 0.5);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setSelection(null));
  return errors;
}

test("curación puntual quita una mancha con el entorno", async ({ page }) => {
  const errors = await twoColors(page);
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setTool("bucket");
    s.setSelection({ x: s.doc.width * 0.24, y: s.doc.height * 0.48, width: 40, height: 40 });
    s.setColors({ fg: "#000000" });
  });
  await click(page, 0.25, 0.5);
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setSelection(null);
    s.setOptions({ retouchSize: 160, brushHardness: 100 });
    s.setTool("spot");
  });
  expect((await px(page, 0.2517, 0.5))[0]).toBeLessThan(40); // la mancha está
  await click(page, 0.2517, 0.5);
  await frames(page);
  const after = await px(page, 0.2517, 0.5);
  expect(after[0]).toBeGreaterThan(200);
  expect(after[2]).toBeLessThan(60);
  await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
  expect((await px(page, 0.2517, 0.5))[0]).toBeLessThan(40);
  expect(errors).toEqual([]);
});

test("ojos rojos neutraliza el rojo y deja el azul", async ({ page }) => {
  const errors = await twoColors(page);
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setOptions({ retouchSize: 400, brushHardness: 100 });
    s.setTool("redeye");
  });
  await click(page, 0.25, 0.5);
  await frames(page);
  expect((await px(page, 0.25, 0.5))[0]).toBeLessThan(120);
  expect((await px(page, 0.75, 0.5)).slice(0, 3)).toEqual([0, 0, 255]);
  expect(errors).toEqual([]);
});

test("pincel corrector conserva el tono del destino", async ({ page }) => {
  const errors = await twoColors(page);
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setOptions({ retouchSize: 120, retouchStrength: 100, brushHardness: 100 });
    s.setTool("heal");
  });
  await page.keyboard.down("Alt");
  await click(page, 0.25, 0.5);
  await page.keyboard.up("Alt");
  await click(page, 0.75, 0.5); // pinta en la zona azul con origen rojo plano
  await frames(page);
  const c = await px(page, 0.75, 0.5);
  expect(c[2]).toBeGreaterThan(200); // sigue azul: no se copió el rojo
  expect(c[0]).toBeLessThan(60);
  expect(errors).toEqual([]);
});
