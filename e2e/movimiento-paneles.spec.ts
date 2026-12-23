import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test("un diálogo al cerrarse deja una copia inerte que no estorba y desaparece", async ({ page }) => {
  const errors = await boot(page);
  await page.getByRole("button", { name: "Crear proyecto" }).first().click();
  await expect(page.getByTestId("new-project")).toBeVisible();
  await page.keyboard.press("Escape");
  // La copia no se confunde con el diálogo (sin testid ni rol) y la tarjeta de debajo ya recibe el clic.
  await expect(page.getByTestId("new-project")).toHaveCount(0);
  await createFromHome(page, "Foto");
  await expect(page.locator("[data-ghost]")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("los avisos salen en una sola cápsula abajo y el error se queda delante", async ({ page }) => {
  await boot(page);
  await createFromHome(page, "Foto");
  await page.evaluate(() => {
    const s = (window as any).__studio.useApp.getState();
    s.toast("No se pudo exportar.", "error");
    s.toast("Exportado como PNG");
  });
  await expect(page.locator(".toasts > .toast:not([data-ghost])")).toHaveCount(1);
  await expect(page.locator(".toast.error")).toContainText("No se pudo exportar");
  const box = (await page.locator(".toast.error").boundingBox())!;
  expect(box.y).toBeGreaterThan(page.viewportSize()!.height / 2);
  await page.locator(".toast.error").click();
  await expect(page.locator(".toast")).toContainText("Exportado como PNG");
});
