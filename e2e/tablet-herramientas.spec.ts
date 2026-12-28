import { expect, test, type Page } from "@playwright/test";
import { createFromHome, switchTo } from "./helpers";

/** Las herramientas de cada modo se encuentran a simple vista en la tablet, y el botón de panel nunca las deja sin salida. */
const ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-X916B) AppleWebKit/537.36 Chrome/130 Safari/537.36";
test.use({ viewport: { width: 1480, height: 924 } });

const open = async (page: Page, space: string, url = "/?tablet=1") => {
  await page.goto(url);
  await page.waitForFunction(() => !!(window as any).__studio);
  await createFromHome(page, space);
};
const panelButton = (page: Page) => page.getByRole("button", { name: "Mostrar u ocultar panel derecho" });

for (const [name, viewport] of [
  ["horizontal", { width: 1480, height: 924 }],
  ["vertical", { width: 924, height: 1480 }],
] as const) {
  test(`Revelado en tablet ${name}: Luz a la vista sin abrir nada`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await open(page, "Revelado");
    const exposure = page.locator(".reveal-side").getByText("Exposición");
    await expect(exposure).toBeInViewport();
    await panelButton(page).click();
    await expect(exposure).toBeHidden();
    await page.getByTestId("panel-restore").click();
    await expect(exposure).toBeInViewport();
  });
}

test("Tablet: el botón de panel abre y cierra el cajón", async ({ page }) => {
  await open(page, "Foto");
  await expect(page.getByTestId("handle-right")).toHaveText("Capas y ajustes");
  const panel = page.locator(".ws-photo .sidepanel");
  await panelButton(page).click();
  await expect(panel).toBeInViewport();
  await panelButton(page).click();
  await expect(panel).not.toBeInViewport();
  await switchTo(page, "Vector");
  await page.getByTestId("handle-right").click();
  await expect(page.locator(".ws-vector .sidepanel")).toBeInViewport();
});

test.describe("DeX (Android con la interfaz de escritorio)", () => {
  test.use({ userAgent: ANDROID });
  test("con el panel oculto queda una pestaña para recuperarlo", async ({ page }) => {
    await open(page, "Revelado", "/");
    await panelButton(page).click();
    await expect(page.locator(".reveal-side")).toBeHidden();
    await page.getByTestId("panel-restore").click();
    await expect(page.locator(".reveal-side")).toBeVisible();
  });
});
