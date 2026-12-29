import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const rectOf = () => {
  const b = document.querySelector("canvas")!.getBoundingClientRect();
  return { x: b.x, y: b.y, w: b.width, h: b.height };
};
const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    const m = s.selMask;
    return {
      tool: s.wsUi.foto.tool,
      layers: s.doc.layers.length,
      box: m ? { x: m.x / s.doc.width, y: m.y / s.doc.height, w: m.width / s.doc.width, h: m.height / s.doc.height } : null,
    };
  });
/** Píxel del bitmap de la capa activa (fracciones 0..1). */
const px = (page: Page, fx: number, fy: number) =>
  page.evaluate(
    ([fx, fy]) => {
      const s = (window as any).__studio.useApp.getState();
      const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
      const bmp = (window as any).__studio.getBitmap(l.assetId);
      return Array.from(bmp.getContext("2d").getImageData(Math.floor(bmp.width * fx), Math.floor(bmp.height * fy), 1, 1).data) as number[];
    },
    [fx, fy],
  );
async function at(page: Page, fx: number, fy: number) {
  const r = await page.evaluate(rectOf);
  return [r.x + r.w * fx, r.y + r.h * fy] as const;
}
async function click(page: Page, fx: number, fy: number) {
  await page.mouse.click(...(await at(page, fx, fy)));
}
async function drag(page: Page, a: [number, number], b: [number, number]) {
  await page.mouse.move(...(await at(page, ...a)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, ...b)), { steps: 10 });
  await page.mouse.up();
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
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  return errors;
}

test("lazo poligonal: ⇧L, vértices, ⌫ y Enter; también con el botón Cerrar", async ({ page }) => {
  const errors = await twoColors(page);
  await page.keyboard.press("Shift+L");
  expect((await state(page)).tool).toBe("polyLasso");
  await click(page, 0.2, 0.2);
  await click(page, 0.6, 0.2);
  await click(page, 0.9, 0.9);
  const layers = (await state(page)).layers;
  await page.keyboard.press("Backspace"); // quita el último punto, no la capa
  expect((await state(page)).layers).toBe(layers);
  await click(page, 0.6, 0.6);
  await click(page, 0.2, 0.6);
  await page.keyboard.press("Enter");
  let box = (await state(page)).box!;
  expect(box.x).toBeCloseTo(0.2, 1);
  expect(box.w).toBeCloseTo(0.4, 1);
  expect(box.h).toBeCloseTo(0.4, 1);
  // Cerrar tocando el botón de la barra (tablet, sin teclado).
  await click(page, 0.1, 0.1);
  await click(page, 0.3, 0.1);
  await click(page, 0.3, 0.3);
  await page.getByTestId("poly-close").click();
  box = (await state(page)).box!;
  expect(box.x).toBeCloseTo(0.1, 1);
  expect(box.w).toBeCloseTo(0.2, 1);
  // Esc descarta lo que está a medias.
  await click(page, 0.5, 0.5);
  await expect(page.getByTestId("poly-lasso")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("poly-lasso")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("selección rápida: pintar elige hasta el borde y Alt resta", async ({ page }) => {
  const errors = await twoColors(page);
  await page.keyboard.press("Shift+W");
  expect((await state(page)).tool).toBe("quickSelect");
  await drag(page, [0.2, 0.2], [0.2, 0.8]);
  let box = (await state(page)).box!;
  expect(box.x).toBeCloseTo(0, 1);
  expect(box.x + box.w).toBeCloseTo(0.5, 1); // no salta al azul
  await page.keyboard.down("Alt");
  await drag(page, [0.2, 0.05], [0.2, 0.95]);
  await page.keyboard.up("Alt");
  const after = (await state(page)).box;
  expect(after === null || after.w * after.h < box.w * box.h).toBe(true);
  expect(errors).toEqual([]);
});

test("desenfocar mezcla el borde y la esponja quita color; todo se deshace", async ({ page }) => {
  const errors = await twoColors(page);
  await page.evaluate(() =>
    (window as any).__studio.useApp.getState().setOptions({ retouchSize: 160, retouchStrength: 100, brushHardness: 100 }),
  );
  await page.keyboard.press("Shift+R");
  expect((await state(page)).tool).toBe("blurBrush");
  for (let i = 0; i < 3; i++) await drag(page, [0.5, 0.3], [0.5, 0.7]);
  const edge = await px(page, 0.499, 0.5);
  expect(edge[2]).toBeGreaterThan(20);
  await page.keyboard.press("Shift+R");
  await page.keyboard.press("Shift+R");
  expect((await state(page)).tool).toBe("sponge");
  await drag(page, [0.2, 0.3], [0.2, 0.7]);
  const gray = await px(page, 0.2, 0.5);
  expect(gray[1]).toBeGreaterThan(20);
  await page.keyboard.press("ControlOrMeta+z");
  expect((await px(page, 0.2, 0.5))[1]).toBeLessThan(10);
  expect(errors).toEqual([]);
});
