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

async function drag(page: Page, a: [number, number], b: [number, number]) {
  const r = await page.evaluate(rectOf);
  await page.mouse.move(r.x + r.w * a[0], r.y + r.h * a[1]);
  await page.mouse.down();
  await page.mouse.move(r.x + r.w * ((a[0] + b[0]) / 2), r.y + r.h * ((a[1] + b[1]) / 2), { steps: 6 });
  await page.mouse.move(r.x + r.w * b[0], r.y + r.h * b[1], { steps: 6 });
  await page.mouse.up();
}

test("sello de clonar copia el color del origen", async ({ page }) => {
  const errors = await twoColors(page);
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setSelection(null);
    s.setOptions({ retouchSize: 120, retouchStrength: 100, brushHardness: 100 });
    s.setTool("clone");
  });
  expect((await px(page, 0.8, 0.5))[2]).toBeGreaterThan(200);
  await page.keyboard.down("Alt");
  await click(page, 0.25, 0.5);
  await page.keyboard.up("Alt");
  await drag(page, [0.7, 0.5], [0.8, 0.5]);
  const c = await px(page, 0.75, 0.5);
  expect(c[0]).toBeGreaterThan(200);
  expect(c[2]).toBeLessThan(60);
  expect(errors).toEqual([]);
});

test("esquivar aclara y quemar oscurece", async ({ page }) => {
  const errors = await twoColors(page);
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setSelection(null);
    s.setOptions({ retouchSize: 120, retouchStrength: 100, brushHardness: 100, dodgeMode: "dodge" });
    s.setTool("dodge");
  });
  const before = await px(page, 0.25, 0.5);
  await drag(page, [0.2, 0.5], [0.3, 0.5]);
  const lighter = await px(page, 0.25, 0.5);
  expect(lighter[1]).toBeGreaterThan(before[1] + 20);
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setOptions({ dodgeMode: "burn" });
  });
  await drag(page, [0.2, 0.5], [0.3, 0.5]);
  const darker = await px(page, 0.25, 0.5);
  expect(darker[1]).toBeLessThan(lighter[1]);
  expect(errors).toEqual([]);
});

test("dedo mezcla colores y respeta la selección", async ({ page }) => {
  const errors = await twoColors(page);
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setSelection(null);
    s.setOptions({ retouchSize: 100, retouchStrength: 100, brushHardness: 100 });
    s.setTool("smudge");
  });
  await drag(page, [0.35, 0.5], [0.7, 0.5]);
  const c = await px(page, 0.6, 0.5);
  expect(c[0]).toBeGreaterThan(100); // el rojo se arrastró hacia la zona azul
  // Con selección en la parte baja, un trazo arriba no cambia nada.
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setSelection({ x: 0, y: s.doc.height * 0.8, width: s.doc.width, height: s.doc.height * 0.2 });
  });
  const keep = await px(page, 0.9, 0.2);
  await drag(page, [0.6, 0.2], [0.95, 0.2]);
  expect(await px(page, 0.9, 0.2)).toEqual(keep);
  expect(errors).toEqual([]);
});
