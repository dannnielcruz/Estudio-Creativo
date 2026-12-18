import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const app = (page: Page) => page.evaluate(() => (window as any).__studio.useApp.getState());
const overlay = (page: Page) => page.getByTestId("vector-overlay");

test("Vector: texto con la herramienta T y giro libre con el asa", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Vector");
  const view = page.locator(".vector-view");
  const vb = (await view.boundingBox())!;

  // Texto: clic en el lienzo con la herramienta de texto.
  await page.locator('[data-tool="text"]').click();
  await page.mouse.click(vb.x + vb.width * 0.4, vb.y + vb.height * 0.4);
  await expect.poll(async () => (await app(page)).doc.layers.filter((l: any) => l.kind === "text").length).toBe(1);
  await page.getByRole("textbox", { name: "Texto" }).fill("Marca");
  await expect.poll(async () => (await app(page)).doc.layers.at(-1).text).toBe("Marca");
  await page.getByTestId("text-ls").fill("6");
  expect((await app(page)).doc.layers.at(-1).letterSpacing).toBe(6);

  // Giro libre arrastrando el asa de rotación (Mayús = saltos de 15°).
  const handle = page.getByTestId("rotate-handle");
  await expect(handle).toBeVisible();
  const h = (await handle.boundingBox())!;
  const bbox = (await overlay(page).locator("rect.bbox").boundingBox())!;
  const c = { x: bbox.x + bbox.width / 2, y: bbox.y + bbox.height / 2 };
  const r = Math.hypot(h.x + h.width / 2 - c.x, h.y + h.height / 2 - c.y);
  await page.keyboard.down("Shift");
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(c.x + r, c.y, { steps: 8 }); // de arriba a la derecha: 90°
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await expect.poll(async () => Math.round((await app(page)).doc.layers.at(-1).rotation)).toBe(90);

  // Deshacer vuelve al texto sin girar.
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await app(page)).doc.layers.at(-1).rotation ?? 0).toBe(0);
  expect(errors).toEqual([]);
});
