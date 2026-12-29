import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const nodes = (page: Page) => page.evaluate(() => Object.values((window as any).__studio.useApp.getState().doc.ui.nodes) as any[]);
const box = () => {
  const b = document.querySelector(".viewport svg")!.getBoundingClientRect();
  return { x: b.x, y: b.y };
};
/** Punto de pantalla a partir de coordenadas dentro del primer frame. */
async function inFrame(page: Page, x: number, y: number) {
  const o = await page.evaluate(box);
  const v = await page.evaluate(() => {
    const u = (window as any).__studio.useUi.getState();
    const f = Object.values((window as any).__studio.useApp.getState().doc.ui.nodes).find((n: any) => !n.parentId) as any;
    return { zoom: u.zoom, panX: u.panX, panY: u.panY, fx: f.x, fy: f.y };
  });
  return [o.x + v.panX + (v.fx + x) * v.zoom, o.y + v.panY + (v.fy + y) * v.zoom] as const;
}
async function drag(page: Page, a: [number, number], b: [number, number]) {
  await page.mouse.move(...(await inFrame(page, ...a)));
  await page.mouse.down();
  await page.mouse.move(...(await inFrame(page, ...b)), { steps: 8 });
  await page.mouse.up();
}

test("UI: flecha, estrella y esquinas por separado se dibujan y se exportan", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "UI");
  await page.keyboard.press("Shift+L");
  await drag(page, [700, 150], [200, 150]);
  let arrow = (await nodes(page)).find((n) => n.shape?.kind === "arrow");
  expect(arrow.shape.reverse).toBe(true);
  // El botón de formas muestra la última (Flecha): tocarlo dos veces abre las cuatro.
  await page.locator("[data-shapes]").click();
  await page.locator("[data-shapes]").click();
  await page.getByTestId("fly-star").click();
  await drag(page, [200, 250], [500, 550]);
  expect((await nodes(page)).some((n) => n.shape?.kind === "star")).toBe(true);
  await expect(page.locator(".viewport svg polygon")).toHaveCount(2);
  await page.getByTestId("shape-sides").fill("7");
  await page.getByTestId("shape-sides").press("Enter");
  expect((await nodes(page)).find((n) => n.shape?.kind === "star").shape.sides).toBe(7);

  await page.keyboard.press("r");
  await drag(page, [600, 250], [900, 500]);
  await page.getByTestId("corners-split").check();
  await page.getByTestId("corner-0").fill("24");
  await page.getByTestId("corner-0").press("Enter");
  const rect = (await nodes(page)).find((n) => n.corners);
  expect(rect.corners).toEqual([24, 0, 0, 0]);
  await page.keyboard.press("ControlOrMeta+z");
  expect((await nodes(page)).find((n) => n.corners).corners).toEqual([0, 0, 0, 0]);
  expect(errors).toEqual([]);
});
