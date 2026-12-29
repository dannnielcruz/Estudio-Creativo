import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const red = async (page: Page) => {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForTimeout(60);
  return page.evaluate(() => {
    const c = document.querySelector("canvas")!;
    return c.getContext("2d")!.getImageData(c.width >> 1, c.height >> 1, 1, 1).data[0];
  });
};

test("El pincel de historial recupera cómo estaba la capa en un paso anterior", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const b = (await page.locator(".viewport canvas").first().boundingBox())!;
  const click = () => page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  const fill = (fg: string) =>
    page.evaluate((c) => {
      const s = (window as any).__studio.useApp.getState();
      s.setColors({ fg: c });
      s.setTool("bucket");
    }, fg);
  await page.evaluate(() => (window as any).__studio.useApp.getState().addPaintLayer());
  await fill("#ff0000");
  await click();
  const step = await page.evaluate(() => (window as any).__studio.useApp.getState().histIndex as number);
  await fill("#000000");
  await click();
  expect(await red(page)).toBeLessThan(40);
  await page.keyboard.press("Shift+Y");
  await page.getByTestId("history-source").selectOption(String(step));
  await page.evaluate(() => (window as any).__studio.useApp.getState().setOptions({ retouchStrength: 100, brushHardness: 100 }));
  await click();
  expect(await red(page)).toBeGreaterThan(200);
  await page.keyboard.press("ControlOrMeta+z");
  expect(await red(page)).toBeLessThan(40);
  expect(errors).toEqual([]);
});
