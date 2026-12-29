import { expect, test } from "@playwright/test";
import { boot, createFromHome, addRectLayer } from "./helpers";

test.describe("clic secundario en escritorio", () => {
  test("Foto: sobre el lienzo ofrece las acciones de la capa; sin capa, seleccionar", async ({ page }) => {
    await boot(page);
    await createFromHome(page, "Foto");
    await page.locator(".viewport").click({ button: "right", position: { x: 40, y: 40 } });
    await expect(page.getByTestId("touch-ctx")).toBeVisible();
    await page.keyboard.press("Escape");
    await addRectLayer(page);
    await page.locator(".viewport").click({ button: "right", position: { x: 40, y: 40 } });
    const menu = page.getByTestId("touch-ctx");
    await expect(menu.getByTestId("ctx-dup")).toBeVisible();
    const before = await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.length);
    await menu.getByTestId("ctx-dup").click();
    expect(await page.evaluate(() => (window as any).__studio.useApp.getState().doc.layers.length)).toBe(before + 1);
  });

  test("el menú queda dentro de la ventana y la barra de herramientas no lo abre", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 600 });
    await boot(page);
    await createFromHome(page, "Foto");
    await addRectLayer(page);
    await page.locator(".layers li").first().click({ button: "right" });
    const b = (await page.getByTestId("touch-ctx").boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(1024);
    expect(b.y + b.height).toBeLessThanOrEqual(600);
    await page.keyboard.press("Escape");
    await page.locator('.toolbar [data-tool="move"]').click({ button: "right" });
    await expect(page.getByTestId("touch-ctx")).toHaveCount(0);
  });
});

test("cada modo tiene menú de clic secundario aunque no haya nada seleccionado", async ({ page }) => {
  for (const space of ["Foto", "Vector", "Revelado", "Video", "Motion", "UI / Web", "Contenido", "Marca"]) {
    await page.goto("/");
    await page.waitForFunction(() => !!(window as any).__studio);
    await page.locator("button.card", { hasText: space }).first().click();
    await page.getByTestId("np-create").click();
    await expect(page.locator("header.topbar .ws-tab.active")).toContainText(space);
    await page.locator(".ws").first().click({ button: "right" });
    await expect(page.locator(".touch-ctx"), space).toBeVisible();
  }
});
