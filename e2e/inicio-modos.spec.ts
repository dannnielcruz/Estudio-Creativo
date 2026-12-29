import { expect, test } from "@playwright/test";
import { app, boot, switchTo } from "./helpers";

const MODES = ["foto", "dibujo", "vector", "revelado", "video", "motion", "ui", "contenido", "marca"];
const openedOn = async (page: import("@playwright/test").Page, mode: string) => {
  await expect(page.getByTestId("new-project")).toBeVisible();
  await expect(page.getByTestId(`np-mode-${mode}`)).toHaveAttribute("aria-checked", "true");
};

test.describe("Elegir un modo sin proyecto abierto pide la configuración del lienzo", () => {
  test("desde las tarjetas del inicio: cada modo llega preseleccionado y cancelar no crea nada", async ({ page }) => {
    const errors = await boot(page);
    for (const mode of MODES) {
      await page.locator(`.card[data-ws="${mode}"]`).click();
      await openedOn(page, mode);
      await page.getByTestId("new-project").getByRole("button", { name: "Cancelar" }).click();
      await expect(page.getByTestId("new-project")).toHaveCount(0);
      expect(await app(page)).toMatchObject({ screen: "home", name: undefined });
    }
    expect(errors).toEqual([]);
  });

  test("desde la barra superior: abre la configuración, Escape no crea y confirmar entra al modo", async ({ page }) => {
    const errors = await boot(page);
    await switchTo(page, "Video");
    await openedOn(page, "video");
    await page.keyboard.press("Escape");
    expect(await app(page)).toMatchObject({ screen: "home", name: undefined });
    await switchTo(page, "Vector");
    await openedOn(page, "vector");
    await page.getByTestId("np-create").click();
    await expect(page.getByTestId("new-project")).toHaveCount(0);
    await expect(page.locator("header.topbar .ws-tab.active")).toContainText("Vector");
    expect(errors).toEqual([]);
  });

  test("con un proyecto abierto la barra cambia de modo al instante, sin preguntar", async ({ page }) => {
    await boot(page);
    await page.locator('.card[data-ws="foto"]').click();
    await page.getByTestId("np-create").click();
    const { name } = await app(page);
    for (const label of ["Vector", "Video", "Foto"]) {
      await switchTo(page, label);
      await expect(page.locator("header.topbar .ws-tab.active")).toContainText(label);
      await expect(page.getByTestId("new-project")).toHaveCount(0);
    }
    // De vuelta en el inicio el proyecto sigue abierto: la barra regresa a él sin preguntar.
    await page.locator("header.topbar button.brand").click();
    await switchTo(page, "Motion");
    expect(await app(page)).toMatchObject({ screen: "editor", workspace: "motion", name });
    await expect(page.getByTestId("new-project")).toHaveCount(0);
  });

  test("el buscador «Ir a…» sin proyecto abierto también pide la configuración", async ({ page }) => {
    await boot(page);
    await page.getByTestId("search-open").click();
    await page.keyboard.type("Ir a Motion");
    await page.keyboard.press("Enter");
    await openedOn(page, "motion");
  });

  test("en tablet vertical la configuración cabe entera y se puede confirmar", async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 1280 });
    await boot(page);
    await page.goto("/?tablet=1");
    await page.locator('.card[data-ws="foto"]').click();
    await openedOn(page, "foto");
    const box = await page.getByTestId("np-create").boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(800);
    await page.getByTestId("np-create").click();
    await expect(page.locator("header.topbar .ws-tab.active")).toContainText("Foto");
  });
});
