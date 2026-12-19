import { expect, test, type Page } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const info = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    const l = s.doc.layers.find((x: any) => x.id === s.activeLayerId);
    return { w: s.doc.width, h: s.doc.height, rot: l?.rotation ?? 0, x: l?.x };
  });

async function setup(page: Page) {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.addPaintLayer();
    s.setTool("crop");
    s.setCropRect({ x: 100, y: 100, width: 600, height: 400 });
  });
  return errors;
}

test.describe("Foto: enderezar al recortar", () => {
  test("el ángulo gira el contenido, se aplica con el recorte y se deshace", async ({ page }) => {
    const errors = await setup(page);
    const before = await info(page);
    await page.getByTestId("crop-angle").fill("10");
    expect((await info(page)).rot).toBe(10);
    await page.getByRole("button", { name: /Aplicar recorte/ }).click();
    const after = await info(page);
    expect(after.w).toBe(600);
    expect(after.h).toBe(400);
    expect(after.rot).toBe(10);
    await page.evaluate(() => (window as any).__studio.useApp.getState().undo());
    const undone = await info(page);
    expect(undone.w).toBe(before.w);
    expect(undone.rot).toBe(0);
    expect(errors).toEqual([]);
  });

  test("cancelar el recorte restaura el giro", async ({ page }) => {
    const errors = await setup(page);
    await page.getByTestId("crop-angle").fill("-7");
    expect((await info(page)).rot).toBe(-7);
    await page.getByRole("button", { name: "Cancelar" }).click();
    await expect.poll(async () => (await info(page)).rot).toBe(0);
    expect(errors).toEqual([]);
  });
});
