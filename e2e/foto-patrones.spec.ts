import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

/** Cuántos valores distintos de rojo hay en una fila del centro del lienzo. */
const tones = async (page: Page) => {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForTimeout(60);
  return page.evaluate(() => {
    const c = document.querySelector("canvas")!;
    const row = c.getContext("2d")!.getImageData((c.width >> 1) - 60, c.height >> 1, 120, 1).data;
    let dark = 0;
    let light = 0;
    for (let i = 0; i < row.length; i += 4) row[i] < 80 ? dark++ : row[i] > 200 ? light++ : 0;
    return { dark, light };
  });
};

test("Patrones: rellenar, definir desde el lienzo y estampar", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => (window as any).__studio.useApp.getState().addPaintLayer());
  await page.keyboard.press("Shift+S");
  await page.getByTestId("pattern-fill").click();
  const filled = await tones(page);
  expect(filled.dark).toBeGreaterThan(10);
  expect(filled.light).toBeGreaterThan(10);
  await page.keyboard.press("ControlOrMeta+z");

  await page.getByTestId("pattern-pick").selectOption("diagonal");
  const b = (await page.locator(".viewport canvas").first().boundingBox())!;
  await page.mouse.move(b.x + b.width / 2 - 80, b.y + b.height / 2);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setOptions({ retouchStrength: 100, brushHardness: 100 }));
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 80, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  expect((await tones(page)).dark).toBeGreaterThan(5);

  await page.getByTestId("pattern-define").click();
  await expect(page.getByTestId("pattern-pick").locator("option:checked")).toHaveText("Patrón 1");
  await page.reload();
  expect(await page.evaluate(() => localStorage.getItem("estudio.patterns")?.includes("Patrón 1"))).toBe(true);
  expect(errors).toEqual([]);
});
