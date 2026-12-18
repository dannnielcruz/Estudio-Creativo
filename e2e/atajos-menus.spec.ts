import { expect, test } from "@playwright/test";
import { boot, createFromHome, app } from "./helpers";

test("cada modo tiene sus menús y los atajos dependen del modo", async ({ page }) => {
  const errors = await boot(page);
  await createFromHome(page, "Foto");
  await expect(page.getByTestId("layer-menu")).toBeVisible();

  // Pasar de modo cambia los menús (sin cerrar el proyecto) y los atajos Ctrl+Alt+N cambian de modo.
  const mod = process.platform === "darwin" ? "Meta" : "Control";
  await page.keyboard.press(`${mod}+Alt+2`);
  await expect(page.locator("header.topbar .ws-tab.active")).toContainText("Vector");
  await expect(page.getByTestId("mode-menubar")).toBeVisible();
  await expect(page.getByTestId("object-menu")).toBeVisible();
  await expect(page.getByTestId("layer-menu")).toHaveCount(0);

  await page.keyboard.press(`${mod}+Alt+4`);
  await expect(page.locator("header.topbar .ws-tab.active")).toContainText("Video");
  await expect(page.getByTestId("clip-menu")).toBeVisible();
  await page.getByTestId("clip-menu").click();
  await expect(page.getByRole("menuitem", { name: "Cortar en el cabezal" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Ctrl+K y Ctrl+F abren el buscador; en Video Ctrl+K ya no corta clips.
  await page.keyboard.press(`${mod}+k`);
  await expect(page.getByRole("dialog").first()).toBeVisible();
  await expect(page.getByRole("dialog").locator("input").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press(`${mod}+f`);
  await expect(page.getByRole("dialog").first()).toBeVisible();
  await expect(page.getByRole("dialog").locator("input").first()).toBeFocused();
  await page.keyboard.press("Escape");

  // Lista de atajos: se abre con Ctrl+/, abre en el modo actual, se puede buscar y cierra con Esc.
  await page.keyboard.press(`${mod}+/`);
  const dlg = page.getByTestId("shortcuts-dialog");
  await expect(dlg).toBeVisible();
  await expect(dlg.getByText("Cuchilla")).toBeVisible();
  await expect(dlg.getByText("Pincel", { exact: true })).toHaveCount(0);
  await dlg.getByLabel("Buscar atajos").fill("agrupar");
  await expect(dlg.getByText("Agrupar / desagrupar").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);

  // Atajo propio del modo: Foto, Ctrl+Alt+I abre Tamaño de imagen; en Video no hace nada.
  await page.keyboard.press(`${mod}+Alt+1`);
  await expect.poll(async () => (await app(page)).workspace).toBe("foto");
  await page.keyboard.press(`${mod}+Alt+i`);
  await expect(
    page
      .getByRole("dialog")
      .filter({ hasText: /tamaño/i })
      .first(),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
