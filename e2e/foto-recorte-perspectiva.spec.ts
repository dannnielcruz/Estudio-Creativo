import { expect, test } from "@playwright/test";
import path from "node:path";
import { boot } from "./helpers";

test("Recortar en perspectiva: las cuatro esquinas pasan a ser el lienzo", async ({ page }) => {
  const errors = await boot(page);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Abrir/ }).first().click()]);
  await chooser.setFiles(path.join(process.cwd(), "e2e", "fixtures", "prueba.dng"));
  await page.getByTestId("raw-open").click();
  await page.getByTestId("reveal-crop").click();
  const before = await page.evaluate(() => (window as any).__studio.useApp.getState().doc.width);
  await page.evaluate(async () => {
    const m: any = await import("/src/photoOps.ts");
    m.usePhotoDialog.getState().open("perspCrop");
  });
  const corner = page.getByTestId("persp-point-0");
  await corner.focus();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.getByTestId("persp-size")).toBeVisible();
  await page.getByRole("button", { name: /Aplicar|Aceptar/ }).click();
  const after = await page.evaluate(() => {
    const d = (window as any).__studio.useApp.getState().doc;
    return { w: d.width, lw: d.layers[0].width, x: d.layers[0].x };
  });
  expect(after.lw).toBeLessThan(before);
  expect(after.w).toBe(after.lw);
  expect(after.x).toBe(0);
  expect(errors).toEqual([]);
});
