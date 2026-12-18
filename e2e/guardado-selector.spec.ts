import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

test.describe("selector de modos y aviso de guardado", () => {
  test("clic en la píldora activa abre el selector y permite cambiar de modo", async ({ page }) => {
    const errors = await boot(page);
    await createFromHome(page);
    await page.locator("header.topbar .ws-tab.active").click();
    const picker = page.getByTestId("ws-picker");
    await expect(picker).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    await page.locator("header.topbar .ws-tab.active").click();
    await page.getByTestId("ws-pick-vector").click();
    await expect(page.locator("header.topbar .ws-tab.active")).toContainText("Vector");
    expect(errors).toEqual([]);
  });

  test("el aviso de error de guardado se puede descartar", async ({ page }) => {
    await boot(page);
    await createFromHome(page);
    await page.evaluate(() => (window as any).__studio.useApp.setState({ saveStatus: "error", saveError: "No se pudo guardar: prueba" }));
    await expect(page.getByTestId("save-dismiss")).toBeVisible();
    await page.getByTestId("save-dismiss").click();
    await expect(page.getByTestId("save-dismiss")).toBeHidden();
  });
});
