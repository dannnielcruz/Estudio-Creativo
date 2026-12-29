import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const centre = async (page: Page) => {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForTimeout(60);
  return page.evaluate(() => {
    const c = document.querySelector("canvas")!;
    return c.getContext("2d")!.getImageData(c.width >> 1, c.height >> 1, 1, 1).data[0];
  });
};

test("Parche: la mancha seleccionada se cubre con una zona limpia", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  const b = (await page.locator(".viewport canvas").first().boundingBox())!;
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  // fondo gris con un punto negro en el centro
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setColors({ fg: "#999999" });
    s.setTool("bucket");
  });
  await page.mouse.click(cx, cy);
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.setColors({ fg: "#000000" });
    s.setOptions({ brushSize: 20, brushHardness: 100, brushOpacity: 100 });
    s.setTool("brush");
  });
  await page.mouse.click(cx, cy);
  expect(await centre(page)).toBeLessThan(40);
  await page.evaluate(() => (window as any).__studio.useApp.getState().setTool("marquee"));
  await page.mouse.move(cx - 30, cy - 30);
  await page.mouse.down();
  await page.mouse.move(cx + 30, cy + 30, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.press("Shift+J");
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 120, cy, { steps: 6 });
  await expect(page.getByTestId("patch-source")).toBeVisible();
  await page.mouse.up();
  const after = await centre(page);
  expect(after).toBeGreaterThan(140);
  expect(after).toBeLessThan(165);
  await page.keyboard.press("ControlOrMeta+z");
  expect(await centre(page)).toBeLessThan(40);
  expect(errors).toEqual([]);
});
