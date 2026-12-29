import { expect, test, type Page } from "@playwright/test";
import { addRectLayer, boot, createFromHome } from "./helpers";

const mask = (page: Page) =>
  page.evaluate(() => {
    const m = (window as any).__studio.useApp.getState().selMask;
    return m ? { x: m.x, y: m.y, w: m.width, h: m.height } : null;
  });
/** Punto de pantalla de un punto del documento. */
const at = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) => {
      const c = document.querySelector<HTMLCanvasElement>(".stage canvas")!;
      const b = c.getBoundingClientRect();
      return [b.x + (x * b.width) / c.width, b.y + (y * b.height) / c.height] as [number, number];
    },
    [x, y],
  );
const rect = (page: Page) =>
  page.evaluate(() => {
    const l = (window as any).__studio.useApp.getState().doc.layers.at(-1);
    return { x: l.x, y: l.y, w: l.width, h: l.height };
  });

test("Foto: el lazo magnético se pega al borde y la máscara rápida se pinta", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await addRectLayer(page);
  const r = await rect(page);

  await page.keyboard.press("Shift+L");
  await page.keyboard.press("Shift+L");
  expect(await page.evaluate(() => (window as any).__studio.useApp.getState().wsUi.foto.tool)).toBe("magLasso");
  // Recorre las cuatro esquinas unos píxeles por dentro: el contorno debe irse al borde real.
  const pts: [number, number][] = [
    [r.x + 4, r.y + 4],
    [r.x + r.w - 4, r.y + 3],
    [r.x + r.w - 3, r.y + r.h - 4],
    [r.x + 3, r.y + r.h - 3],
  ];
  await page.mouse.click(...(await at(page, ...pts[0])));
  for (const p of pts.slice(1)) {
    await page.mouse.move(...(await at(page, ...p)), { steps: 6 });
    await page.mouse.down();
    await page.mouse.up();
  }
  await expect(page.getByTestId("mag-lasso")).toBeVisible();
  await page.keyboard.press("Enter");
  const m = (await mask(page))!;
  expect(Math.abs(m.x - r.x)).toBeLessThanOrEqual(8);
  expect(Math.abs(m.y - r.y)).toBeLessThanOrEqual(8);
  expect(Math.abs(m.w - r.w)).toBeLessThanOrEqual(12);
  expect(Math.abs(m.h - r.h)).toBeLessThanOrEqual(12);

  // Máscara rápida: sin selección, pintar de negro protege esa zona y el resto queda seleccionado.
  await page.keyboard.press("Control+d");
  await page.keyboard.press("Shift+Q");
  await expect(page.getByTestId("quick-mask")).toBeVisible();
  await page.evaluate(() => (window as any).__studio.useApp.getState().setColors({ fg: "#000000" }));
  const doc = await page.evaluate(() => {
    const d = (window as any).__studio.useApp.getState().doc;
    return { w: d.width, h: d.height, layers: d.layers.length };
  });
  await page.mouse.move(...(await at(page, 2, doc.h / 2)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, doc.w - 2, doc.h / 2)), { steps: 12 });
  await page.mouse.up();
  await page.keyboard.press("Shift+Q");
  await expect(page.getByTestId("quick-mask")).toHaveCount(0);
  const painted = await page.evaluate(
    ([x, y]) => {
      const m = (window as any).__studio.useApp.getState().selMask;
      return m ? m.data[(y - m.y) * m.width + (x - m.x)] : -1;
    },
    [Math.floor(doc.w / 2), Math.floor(doc.h / 2)],
  );
  expect(painted).toBeLessThan(50);
  expect(await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.length)).toBe(doc.layers);
  expect(errors).toEqual([]);
});
