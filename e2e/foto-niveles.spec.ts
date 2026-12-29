import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

/** Color visible en el centro del lienzo. */
const seen = async (page: Page) => {
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  await page.waitForTimeout(60);
  return page.evaluate(() => {
    const c = document.querySelector("canvas")!;
    return Array.from(c.getContext("2d")!.getImageData(c.width >> 1, c.height >> 1, 1, 1).data) as number[];
  });
};

test("⌘L crea la capa de niveles; negro de entrada y mapa de degradado cambian la imagen y se deshacen", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setColors({ fg: "#808080" });
    s.setTool("bucket");
  });
  const b = (await page.locator(".viewport canvas").first().boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  expect((await seen(page))[0]).toBeGreaterThan(120);
  const layers = () => page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.length as number);
  const before = await layers();
  await page.keyboard.press("ControlOrMeta+l");
  expect(await layers()).toBe(before + 1);
  await expect(page.getByTestId("levels-panel")).toBeVisible();
  const black = page.getByTestId("levels-panel").getByRole("slider", { name: "Negro de entrada" });
  await black.fill("100");
  await black.press("ArrowRight");
  expect((await seen(page))[0]).toBeLessThan(80);
  await page.getByTestId("gradient-map").check();
  const mapped = await seen(page);
  expect(mapped[0] !== mapped[2]).toBe(true);
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  expect((await seen(page))[0]).toBeGreaterThan(120);
  expect(errors).toEqual([]);
});

test("Reemplazar color y Color selectivo cambian la imagen", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setColors({ fg: "#d33a2c" });
    s.setTool("bucket");
  });
  const b = (await page.locator(".viewport canvas").first().boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.keyboard.press("ControlOrMeta+l");
  await page.getByTestId("replace-color").check();
  const hue = page.getByTestId("replace-panel").getByRole("slider", { name: "Tono nuevo" });
  await hue.fill("120");
  await hue.press("ArrowRight");
  const green = await seen(page);
  expect(green[1]).toBeGreaterThan(green[0]);
  await page.getByTestId("selective-range").selectOption("greens");
  const black = page.getByTestId("selective-panel").getByRole("slider", { name: "Negro" });
  await black.fill("100");
  await black.press("ArrowLeft");
  expect((await seen(page))[1]).toBeLessThan(green[1] - 12);
  expect(errors).toEqual([]);
});
