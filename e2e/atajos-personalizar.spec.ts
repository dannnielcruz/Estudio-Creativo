import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const tool = (page: import("@playwright/test").Page) => page.evaluate(() => (window as any).__studio.useApp.getState().wsUi.foto.tool);

test("Atajos: las teclas de herramienta se personalizan (intercambian si chocan) y se recuerdan", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await page.keyboard.press("b");
  expect(await tool(page)).toBe("brush");

  await page.keyboard.press("Control+/");
  await expect(page.getByTestId("shortcuts-dialog")).toBeVisible();
  await page.getByTestId("sc-custom-toggle").click();
  // Pincel pasa a la Y; la que tenía la Y (ojos rojos) recibe la B.
  await page.getByTestId("sc-key-foto-brush").click();
  await page.keyboard.press("y");
  await expect(page.getByTestId("sc-key-foto-brush")).toHaveText("Y");
  await expect(page.getByTestId("sc-key-foto-redeye")).toHaveText("B");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("shortcuts-dialog")).toBeHidden();

  await page.keyboard.press("v");
  await page.keyboard.press("y");
  expect(await tool(page)).toBe("brush");
  await page.keyboard.press("b");
  expect(await tool(page)).toBe("redeye");
  await expect(page.locator('button[data-tool="brush"], .toolbar button[title^="Pincel"]').first()).toHaveAttribute("title", /\(Y\)/);

  // Se recuerdan al recargar y se pueden restablecer.
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__studio);
  expect(await page.evaluate(() => localStorage.getItem("estudio.toolkeys.v1"))).toContain('"brush":"y"');
  await page.evaluate(() => (window as any).__studio.useApp.getState().goHome?.());
  expect(errors).toEqual([]);
});
