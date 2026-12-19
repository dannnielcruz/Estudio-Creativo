import { expect, test } from "@playwright/test";
import { boot, createFromHome } from "./helpers";

const sel = (page: import("@playwright/test").Page) => page.evaluate(() => (window as any).__studio.useApp.getState().selection);

test("Atajos: cualquier comando del buscador puede tener su combinación propia", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  expect(await sel(page)).toBeNull();

  await page.keyboard.press("Control+/");
  await page.getByTestId("sc-cmd-toggle").click();
  await page.getByTestId("sc-cmd-search").fill("seleccionar todo");
  await page.getByTestId("sc-cmd-seleccion.todo").click();
  // Una letra sola no vale; una combinación ocupada tampoco.
  await page.keyboard.press("q");
  await expect(page.getByTestId("sc-cmd-msg")).toContainText("Ctrl");
  await page.keyboard.press("Control+z");
  await expect(page.getByTestId("sc-cmd-msg")).toContainText("ya la usa");
  await page.keyboard.press("Control+Alt+9");
  await expect(page.getByTestId("sc-cmd-seleccion.todo")).toContainText("9");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("shortcuts-dialog")).toBeHidden();

  await page.keyboard.press("Control+Alt+9");
  await expect.poll(() => sel(page)).not.toBeNull();

  // Se recuerda al recargar y se puede quitar.
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("estudio.cmdkeys.v1") || "{}"));
  expect(stored["seleccion.todo"]).toBe("mod+alt+9");
  await page.keyboard.press("Control+/");
  await page.getByTestId("sc-cmd-toggle").click();
  await page.getByTestId("sc-cmd-reset").click();
  expect(await page.evaluate(() => localStorage.getItem("estudio.cmdkeys.v1"))).toBe("{}");
  expect(errors).toEqual([]);
});
