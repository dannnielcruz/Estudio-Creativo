import { expect, test } from "@playwright/test";
import { createFromHome } from "./helpers";

test.use({ viewport: { width: 1480, height: 924 } });

async function bootTablet(page: import("@playwright/test").Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?tablet=1");
  await page.waitForFunction(() => !!(window as any).__studio);
  return errors;
}
test("Tablet: las herramientas miden al menos 48 px y en escritorio no hay pestañas", async ({ page }) => {
  await bootTablet(page);
  await createFromHome(page, "Foto");
  const box = await page.locator(".toolbar .tool").first().boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(48);
  expect(box!.height).toBeGreaterThanOrEqual(48);
  await page.goto("/?");
  await page.evaluate(() => localStorage.setItem("estudio.touch.v1", JSON.stringify({ tabletMode: "off" })));
  await page.goto("/");
  await expect(page.locator(".app")).toHaveAttribute("data-input", "pointer");
  await expect(page.locator(".panel-handle")).toHaveCount(0);
});

test.describe("DeX: ratón conectado", () => {
  test.use({ userAgent: "Mozilla/5.0 (Linux; Android 14; SM-X916B) AppleWebKit/537.36 Chrome/130 Safari/537.36" });
  test("la interfaz pasa a escritorio al usar el ratón y se puede fijar a mano", async ({ page }) => {
    await page.goto("/");
    await page.waitForFunction(() => !!(window as any).__studio);
    await expect(page.locator(".app")).toHaveAttribute("data-input", "touch"); // Android sin ratón = tablet
    await page.mouse.move(300, 300);
    await page.mouse.move(340, 320);
    await expect(page.locator(".app")).toHaveAttribute("data-input", "pointer");
    // Fijarla a «Tablet» con el selector de Apariencia.
    await page.getByTestId("appearance-open").click();
    await page.getByTestId("layout-on").click();
    await expect(page.locator(".app")).toHaveAttribute("data-input", "touch");
    await page.getByTestId("layout-auto").click();
    await expect(page.locator(".app")).toHaveAttribute("data-input", "pointer"); // ratón aún activo
  });
});
