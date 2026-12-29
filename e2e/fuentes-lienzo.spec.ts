import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

// En Mac, un lienzo fuera de la página no puede usar las tipografías del usuario. Aquí (Chromium) no se puede ver
// ese fallo, así que se comprueba la condición que lo evita: la letra siempre se fija con el lienzo conectado.
test("Exportar con texto: la letra se fija con el lienzo conectado y no quedan lienzos retenidos", async ({ page }) => {
  await page.addInitScript(() => {
    const seen = ((window as any).__fontSets = { total: 0, detached: 0 });
    const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, "font")!;
    Object.defineProperty(CanvasRenderingContext2D.prototype, "font", {
      ...d,
      set(value: string) {
        seen.total++;
        if (!(this as CanvasRenderingContext2D).canvas.isConnected) seen.detached++;
        d.set!.call(this, value);
      },
    });
  });
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.keyboard.press("t");
  const box = (await page.locator(".viewport canvas").first().boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.getByTestId("text-canvas-input").fill("¡Vacante!");
  await page.keyboard.press("Escape");
  await page.evaluate(() => Object.assign((window as any).__fontSets, { total: 0, detached: 0 }));

  await page.getByRole("button", { name: /Exportar/ }).click();
  await Promise.all([page.waitForEvent("download"), page.getByText("PNG (con transparencia)").click()]);

  const seen = await page.evaluate(() => (window as any).__fontSets);
  expect(seen.total).toBeGreaterThan(0);
  expect(seen.detached).toBe(0);
  await expect(page.locator("[data-font-host] canvas")).toHaveCount(0);
  expect(errors).toEqual([]);
});
